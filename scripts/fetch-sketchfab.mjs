#!/usr/bin/env node
/* ==========================================================================
   Sketchfab CC0 / CC-BY Model Fetcher for Blacksite Portfolio FPS
   - Reads SKETCHFAB_API_TOKEN from .env (or process.env); NEVER prints it.
   - Downloads GLB archives immediately before signed links expire.
   - Writes models into assets/models/sketchfab/, updates src/assets/manifest.json,
     and appends missing attribution lines to CREDITS.md.
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const QUEUE_PATH = path.join(ROOT, 'scripts', 'sketchfab-manifest.json');
const MANIFEST_PATH = path.join(ROOT, 'src', 'assets', 'manifest.json');
const CREDITS_PATH = path.join(ROOT, 'CREDITS.md');
const OUT_DIR = path.join(ROOT, 'assets', 'models', 'sketchfab');

function readToken() {
  if (process.env.SKETCHFAB_API_TOKEN && process.env.SKETCHFAB_API_TOKEN.trim()) {
    return process.env.SKETCHFAB_API_TOKEN.trim();
  }
  if (!fs.existsSync(ENV_PATH)) return '';
  for (const rawLine of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (key === 'SKETCHFAB_API_TOKEN') {
      return line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return '';
}

function tryResizeTextures(glbPath) {
  try {
    const tmpPath = `${glbPath}.tmp.glb`;
    execFileSync(
      'npx',
      ['--no-install', '@gltf-transform/cli', 'resize', glbPath, tmpPath, '--width', '1024', '--height', '1024'],
      { stdio: 'pipe' }
    );
    if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 0) {
      fs.renameSync(tmpPath, glbPath);
      return true;
    }
  } catch {
    // Keep original GLB; glb.js clamps embedded textures to 1024px at runtime
  }
  return false;
}

async function main() {
  const token = readToken();
  if (!token) {
    console.error(
      'Missing SKETCHFAB_API_TOKEN in .env.\n' +
      '1. Copy your free API token from https://sketchfab.com/settings/password\n' +
      '2. Save it in .env as: SKETCHFAB_API_TOKEN=<your_token>\n' +
      '3. Re-run: npm run fetch:sketchfab'
    );
    process.exit(1);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const queue = JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  let credits = fs.readFileSync(CREDITS_PATH, 'utf8');
  const existingById = new Map((manifest.assets || []).map((a) => [a.id, a]));
  const newCredits = [];

  for (const item of queue.models || []) {
    const destPath = path.join(ROOT, item.targetFile);
    console.log(`Fetching ${item.name} (${item.uid})...`);

    const dlMetaRes = await fetch(`https://api.sketchfab.com/v3/models/${item.uid}/download`, {
      headers: { Authorization: `Token ${token}` },
    });
    if (dlMetaRes.status === 401) {
      console.error('Sketchfab returned 401 Unauthorized. Check your token in .env (or use an OAuth access token).');
      process.exit(1);
    }
    if (!dlMetaRes.ok) {
      console.warn(`  Skipping ${item.id}: HTTP ${dlMetaRes.status}`);
      continue;
    }

    const dlMeta = await dlMetaRes.json();
    const glbUrl = dlMeta.glb && dlMeta.glb.url;
    if (!glbUrl) {
      console.warn(`  Skipping ${item.id}: no direct GLB archive returned.`);
      continue;
    }

    const binRes = await fetch(glbUrl);
    if (!binRes.ok) {
      console.warn(`  Failed downloading GLB for ${item.id}: HTTP ${binRes.status}`);
      continue;
    }

    const buf = Buffer.from(await binRes.arrayBuffer());
    fs.writeFileSync(destPath, buf);
    const resized = tryResizeTextures(destPath);
    const sizeBytes = fs.statSync(destPath).size;
    console.log(`  Saved ${item.targetFile} (${(sizeBytes / 1048576).toFixed(2)} MB${resized ? ', resized to 1K' : ''})`);

    const entry = {
      id: item.id,
      file: item.targetFile,
      author: item.author,
      source: 'Sketchfab',
      license: item.license,
      role: item.role,
      uid: item.uid,
      url: item.url,
      sizeBytes,
      downloaded: true,
    };
    existingById.set(item.id, entry);

    if (!credits.includes(item.uid)) {
      newCredits.push(`| ${item.name} | \`${item.targetFile}\` | ${item.author} ([Sketchfab](${item.url})) | ${item.license} |`);
    }
  }

  manifest.assets = Array.from(existingById.values());
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  if (newCredits.length > 0) {
    const sectionHeader = '## Sketchfab Downloaded Models (`assets/models/sketchfab/`)';
    if (!credits.includes(sectionHeader)) {
      credits += `\n${sectionHeader}\n\n| Asset | File | Author | Licence |\n| --- | --- | --- | --- |\n`;
    }
    credits += newCredits.join('\n') + '\n';
    fs.writeFileSync(CREDITS_PATH, credits, 'utf8');
  }

  console.log('Done! Reload http://127.0.0.1:4173/ to load the downloaded Sketchfab models.');
}

main().catch((err) => {
  console.error('Sketchfab fetch failed:', err.message);
  process.exit(1);
});
