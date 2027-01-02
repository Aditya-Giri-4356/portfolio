/* ==========================================================================
   3D World Builder — Architectural Building, Gun Viewmodel, Articulated Guards,
   Project Terminals, Volumetric Flashlight & Particle FX
   ========================================================================== */
(() => {
  'use strict';

  const T = window.THREE;

  function makeCanvas(w, h, draw, linear = false) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    draw(ctx, w, h);
    const tex = new T.CanvasTexture(cv);
    if (!linear) tex.colorSpace = T.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Deterministic 2D tileable FBM helper for realistic procedural PBR textures
  function seededHash2(ix, iy, seed = 1337) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function tileNoise(x, y, period, seed = 1337) {
    const x0 = ((Math.floor(x) % period) + period) % period;
    const y0 = ((Math.floor(y) % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y1 = (y0 + 1) % period;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = seededHash2(x0, y0, seed);
    const b = seededHash2(x1, y0, seed);
    const c = seededHash2(x0, y1, seed);
    const d = seededHash2(x1, y1, seed);
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  }

  function tileFbm(u, v, octaves = 4, basePeriod = 8, seed = 1337) {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let p = basePeriod;
    for (let i = 0; i < octaves; i++) {
      sum += tileNoise(u * p, v * p, p, seed + i * 97) * amp;
      norm += amp;
      p *= 2;
      amp *= 0.5;
    }
    return sum / norm;
  }

  function createNormalAndRoughMaps(w, h, sampleFn, strength = 2.8, baseRough = 0.68) {
    const heights = new Float32Array(w * h);
    const roughs = new Float32Array(w * h);
    const metals = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const res = sampleFn(x, y, w, h);
        const idx = y * w + x;
        if (typeof res === 'number') {
          heights[idx] = res;
          roughs[idx] = Math.max(0.08, Math.min(0.96, baseRough + (0.5 - res) * 0.34));
          metals[idx] = 0.04;
        } else {
          heights[idx] = res.h;
          roughs[idx] = res.r;
          metals[idx] = res.m;
        }
      }
    }
    const normalTex = makeCanvas(w, h, (c) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const xm = (x - 1 + w) % w;
          const xp = (x + 1) % w;
          const ym = (y - 1 + h) % h;
          const yp = (y + 1) % h;
          const dx = (heights[y * w + xp] - heights[y * w + xm]) * strength;
          const dy = (heights[yp * w + x] - heights[ym * w + x]) * strength;
          const nx = -dx;
          const ny = -dy;
          const nz = 1.0;
          const inv = 1 / Math.hypot(nx, ny, nz);
          const idx = (y * w + x) * 4;
          d[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
          d[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
          d[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
          d[idx + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }, true);

    const roughTex = makeCanvas(w, h, (c) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let i = 0; i < w * h; i++) {
        const v = Math.max(18, Math.min(250, Math.round(roughs[i] * 255)));
        const idx = i * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = v;
        d[idx + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }, true);

    const metalTex = makeCanvas(w, h, (c) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let i = 0; i < w * h; i++) {
        const v = Math.max(0, Math.min(255, Math.round(metals[i] * 255)));
        const idx = i * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = v;
        d[idx + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }, true);

    normalTex.wrapS = normalTex.wrapT = T.RepeatWrapping;
    roughTex.wrapS = roughTex.wrapT = T.RepeatWrapping;
    metalTex.wrapS = metalTex.wrapT = T.RepeatWrapping;
    return { normalTex, roughTex, metalTex };
  }

  function createGridTexture(bld) {
    // Packed RGBA CanvasTexture (flipY = false, A = 255) for exact GPU 3D DDA Ray Tracing:
    // R = wall occupancy, G = prop/obstacle height normalized, B = light/terminal/lobby tag
    const data = new Uint8Array(bld.COLS * bld.ROWS * 4);
    for (let r = 0; r < bld.ROWS; r++) {
      for (let c0 = 0; c0 < bld.COLS; c0++) {
        const cell = bld.grid[r][c0];
        const idx = (r * bld.COLS + c0) * 4;
        data[idx] = cell === bld.WALL ? 255 : 0;
        data[idx + 1] = 0;
        data[idx + 2] = cell === bld.LOBBY ? 95 : ((cell === bld.DARK_ROOM || cell === bld.PROJECT_ROOM) ? 32 : 0);
        data[idx + 3] = 255;
      }
    }
    for (const pr of bld.props) {
      const cell = bld.worldToCell(pr.x, pr.z);
      if (cell.r >= 0 && cell.r < bld.ROWS && cell.c >= 0 && cell.c < bld.COLS) {
        const idx = (cell.r * bld.COLS + cell.c) * 4;
        const hNorm = Math.min(255, Math.max(24, Math.round((pr.h / bld.WALL_H) * 255)));
        data[idx + 1] = Math.max(data[idx + 1], hNorm);
      }
    }
    for (const term of bld.terminals) {
      const cell = bld.worldToCell(term.x, term.z);
      if (cell.r >= 0 && cell.r < bld.ROWS && cell.c >= 0 && cell.c < bld.COLS) {
        const idx = (cell.r * bld.COLS + cell.c) * 4;
        data[idx + 1] = Math.max(data[idx + 1], 112);
        data[idx + 2] = 150;
      }
    }
    for (const cl of bld.corridorLights) {
      const cell = bld.worldToCell(cl.x, cl.z);
      if (cell.r >= 0 && cell.r < bld.ROWS && cell.c >= 0 && cell.c < bld.COLS) {
        const idx = (cell.r * bld.COLS + cell.c) * 4;
        data[idx + 2] = 255;
      }
    }
    const tex = makeCanvas(bld.COLS, bld.ROWS, (c) => {
      const img = c.createImageData(bld.COLS, bld.ROWS);
      img.data.set(data);
      c.putImageData(img, 0, 0);
    }, true);
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.minFilter = T.NearestFilter;
    tex.magFilter = T.NearestFilter;
    return tex;
  }

  let sharedBloomTex = null;
  function getBloomTexture() {
    if (sharedBloomTex) return sharedBloomTex;
    sharedBloomTex = makeCanvas(128, 128, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.42)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.10)');
      g.addColorStop(1, 'rgba(255,255,255,0.0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    });
    return sharedBloomTex;
  }

  function createBloomSprite(color, scale, opacity = 0.55) {
    const mat = new T.SpriteMaterial({
      map: getBloomTexture(),
      color,
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const sp = new T.Sprite(mat);
    sp.scale.set(scale, scale, 1);
    return sp;
  }

  function createArchitecturalTextures() {
    // 512x512 COD-style weathered poured concrete walls with tie-holes, grime drips, cracks, steel kickplate
    const wallTex = makeCanvas(512, 512, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        const v = y / h;
        const streakMask = tileFbm(0, v * 0.15, 3, 4, 211);
        const topGrime = Math.max(0, 1 - v / 0.16);
        const bottomDamp = Math.max(0, (v - 0.72) / 0.28);
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const coarse = tileFbm(u, v, 4, 6, 101);
          const fine = tileFbm(u, v, 3, 24, 307);
          const dripCol = tileFbm(u * 2.5, v * 0.22, 3, 12, 509);
          const vertStreak = Math.max(0, dripCol - 0.52) * 1.4 * (0.35 + streakMask * 0.65);

          // Concrete base tone (realistic weathered industrial grey-slate)
          let lum = 88 + coarse * 38 + (fine - 0.5) * 22;
          lum -= vertStreak * 36 + topGrime * 22 + bottomDamp * 26;

          // Poured concrete expansion panel joints (2x3 slabs)
          const isVSeam = x < 3 || x > w - 3 || Math.abs(x - w / 2) < 2;
          const isHSeam = y < 3 || Math.abs(y - 168) < 2 || Math.abs(y - 336) < 2;
          if (isVSeam || isHSeam) lum *= 0.48;

          const idx = (y * w + x) * 4;
          d[idx] = Math.max(18, Math.min(205, Math.round(lum * 0.96)));
          d[idx + 1] = Math.max(20, Math.min(210, Math.round(lum * 1.00)));
          d[idx + 2] = Math.max(22, Math.min(216, Math.round(lum * 1.04)));
          d[idx + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);

      // Formwork tie-rod recessed bolt holes + subtle organically varied seepage drips
      const tieRows = [84, 252, 404];
      const tieCols = [64, 192, 320, 448];
      for (const ty of tieRows) {
        for (const tx of tieCols) {
          const rnd = seededHash2(tx, ty, 521);
          const dripLen = 14 + Math.round(rnd * 38);
          const dripAlpha = 0.14 + rnd * 0.22;
          const dripGrad = c.createLinearGradient(tx, ty, tx, ty + dripLen);
          dripGrad.addColorStop(0, `rgba(32, 29, 25, ${dripAlpha.toFixed(2)})`);
          dripGrad.addColorStop(1, 'rgba(32, 29, 25, 0.0)');
          c.fillStyle = dripGrad;
          c.fillRect(tx - 2 - (rnd > 0.5 ? 1 : 0), ty, 4 + (rnd > 0.65 ? 2 : 0), dripLen);

          c.fillStyle = rnd > 0.4 ? '#2a2f35' : '#21252b';
          c.beginPath();
          c.arc(tx, ty, 4.2 + rnd * 1.4, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = 'rgba(150, 160, 170, 0.2)';
          c.lineWidth = 1.0;
          c.stroke();
        }
      }

      // Organic hairline concrete cracks
      c.strokeStyle = 'rgba(20, 23, 27, 0.55)';
      c.lineWidth = 1.3;
      const crackPaths = [
        [[110, 45], [122, 86], [116, 128], [134, 166]],
        [[360, 172], [352, 224], [368, 270], [358, 326]],
        [[258, 290], [278, 332], [270, 384]]
      ];
      for (const path of crackPaths) {
        c.beginPath();
        c.moveTo(path[0][0], path[0][1]);
        for (let k = 1; k < path.length; k++) c.lineTo(path[k][0], path[k][1]);
        c.stroke();
      }

      // Lower brushed galvanized steel baseboard + industrial caution stripe
      c.fillStyle = '#2d333b';
      c.fillRect(0, h - 52, w, 52);
      c.fillStyle = '#434b56';
      c.fillRect(0, h - 52, w, 4);
      c.save();
      c.beginPath();
      c.rect(0, h - 48, w, 12);
      c.clip();
      c.fillStyle = '#1b1f24';
      c.fillRect(0, h - 48, w, 12);
      c.fillStyle = 'rgba(218, 160, 36, 0.85)';
      for (let cx = -32; cx < w + 32; cx += 24) {
        c.beginPath();
        c.moveTo(cx, h - 36);
        c.lineTo(cx + 12, h - 36);
        c.lineTo(cx + 22, h - 48);
        c.lineTo(cx + 10, h - 48);
        c.closePath();
        c.fill();
      }
      c.restore();

      // Subtle painted stencil marking
      c.fillStyle = 'rgba(185, 195, 204, 0.22)';
      c.font = '700 13px monospace';
      c.fillText('SEC-B // LVL-02', 22, 318);
    });

    // 512x512 crisp COD architectural concrete-slate floor slabs (repeated per 3.8m cell)
    const floorTex = makeCanvas(512, 512, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      const tileSize = 128;
      for (let y = 0; y < h; y++) {
        const v = y / h;
        const ty = Math.floor(y / tileSize);
        const ly = y % tileSize;
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const tx = Math.floor(x / tileSize);
          const lx = x % tileSize;
          const tileSeed = seededHash2(tx, ty, 777);
          const tileTint = (tileSeed - 0.5) * 18;
          const aggregate = tileFbm(u, v, 4, 8, 401);
          const grit = tileFbm(u, v, 3, 32, 619);
          const polishStreak = tileFbm(u * 0.5 + 0.2 * v, v * 2.5, 2, 16, 823);

          let lum = 84 + tileTint + aggregate * 28 + (grit - 0.5) * 16 + (polishStreak - 0.5) * 10;
          const edgeDist = Math.min(lx, tileSize - 1 - lx, ly, tileSize - 1 - ly);
          // Deep mortar grout joint + subtle lighter chamfered inner edge highlight
          if (edgeDist < 3) {
            lum *= 0.34;
          } else if (edgeDist < 6) {
            lum *= 1.12;
          } else if (edgeDist < 12) {
            lum *= 0.90;
          }

          // Expansion steel joint strip across center cell seam
          if (Math.abs(y - 256) < 4 || Math.abs(x - 256) < 3) {
            lum = 94 + (grit - 0.5) * 12;
          }

          const idx = (y * w + x) * 4;
          d[idx] = Math.max(16, Math.min(210, Math.round(lum * 0.95)));
          d[idx + 1] = Math.max(18, Math.min(215, Math.round(lum * 1.00)));
          d[idx + 2] = Math.max(20, Math.min(222, Math.round(lum * 1.06)));
          d[idx + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);

      // Subtle heavy tread/pallet skid marks across polished slabs
      c.strokeStyle = 'rgba(18, 22, 27, 0.24)';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(28, 162);
      c.bezierCurveTo(135, 178, 220, 232, 338, 248);
      c.moveTo(290, 72);
      c.bezierCurveTo(345, 108, 398, 172, 468, 212);
      c.stroke();

      // Faded tactical industrial floor stripe along slab border
      c.fillStyle = 'rgba(186, 140, 46, 0.34)';
      c.fillRect(18, 22, 86, 5);
      c.fillRect(408, h - 27, 86, 5);

      // Recessed cast-iron slotted floor drain grate in slab (1,1)
      c.fillStyle = '#1b2028';
      c.fillRect(166, 166, 52, 52);
      c.strokeStyle = '#6c7684';
      c.lineWidth = 3;
      c.strokeRect(166, 166, 52, 52);
      c.fillStyle = '#090c10';
      for (let sx = 173; sx < 214; sx += 8) {
        c.fillRect(sx, 173, 4, 38);
      }
    });

    // 256x256 Call of Duty style weathered olive/slate polymer & painted steel supply crate texture
    const crateTex = makeCanvas(256, 256, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        const v = y / h;
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const n = tileFbm(u, v, 4, 8, 911);
          const fine = tileFbm(u, v, 2, 24, 991);
          const edgeWear = (x < 18 || x > w - 18 || y < 18 || y > h - 18) ? 1 : 0;
          let r = 64 + n * 24 + (fine - 0.5) * 12;
          let g = 72 + n * 26 + (fine - 0.5) * 12;
          let b = 60 + n * 20 + (fine - 0.5) * 10;
          if (edgeWear) {
            r *= 0.72;
            g *= 0.72;
            b *= 0.74;
          }
          const idx = (y * w + x) * 4;
          d[idx] = Math.min(255, Math.round(r));
          d[idx + 1] = Math.min(255, Math.round(g));
          d[idx + 2] = Math.min(255, Math.round(b));
          d[idx + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);

      // Molded polymer/steel horizontal ribs
      for (let ry = 44; ry <= h - 56; ry += 34) {
        c.fillStyle = 'rgba(18, 21, 20, 0.55)';
        c.fillRect(24, ry, w - 48, 8);
        c.fillStyle = 'rgba(130, 140, 128, 0.25)';
        c.fillRect(24, ry + 8, w - 48, 3);
      }

      // Chipped brushed steel corner brackets
      c.strokeStyle = '#6f7982';
      c.lineWidth = 4;
      c.strokeRect(10, 10, w - 20, h - 20);
      c.fillStyle = '#5c6670';
      [[10, 10], [w - 38, 10], [10, h - 38], [w - 38, h - 38]].forEach(([bx, by]) => {
        c.fillRect(bx, by, 28, 28);
      });

      // Caution / military logistics stripe & crisp stencil label
      c.fillStyle = '#d49a28';
      c.fillRect(26, h - 42, w - 52, 8);
      c.fillStyle = 'rgba(232, 236, 224, 0.68)';
      c.font = '700 15px monospace';
      c.fillText('USAMMO // 5.56', 48, 36);
      c.font = '600 11px monospace';
      c.fillText('BLK-07  CLASS-III', 48, h - 48);
    });

    // 256x512 brushed dark gunmetal military server / electrical rack
    const rackTex = makeCanvas(256, 512, (c, w, h) => {
      c.fillStyle = '#20262f';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const y = Math.random() * h;
        const v = 28 + Math.floor(Math.random() * 18);
        c.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
        c.fillRect(0, y, w, 1);
      }
      c.strokeStyle = '#4f5a69';
      c.lineWidth = 5;
      c.strokeRect(5, 5, w - 10, h - 10);
      for (let y = 26; y < h - 30; y += 38) {
        c.fillStyle = '#29323e';
        c.fillRect(18, y, w - 36, 28);
        c.fillStyle = '#0e1218';
        for (let x = 58; x < w - 28; x += 10) {
          c.fillRect(x, y + 6, 6, 5);
          c.fillRect(x + 3, y + 15, 6, 5);
        }
        c.fillStyle = y % 76 === 26 ? '#5ef2e4' : '#ffb83c';
        c.fillRect(26, y + 10, 10, 6);
      }
    });

    // Generate high-res normal, roughness, and metalness maps for all materials
    const wallMaps = createNormalAndRoughMaps(256, 256, (x, y, w, h) => {
      const u = x / w;
      const v = y / h;
      const isKickplate = y >= h - 26;
      const isVSeam = x < 2 || x > w - 2 || Math.abs(x - w / 2) < 1.2;
      const isHSeam = y < 2 || Math.abs(y - 84) < 1.2 || Math.abs(y - 168) < 1.2;
      const n = tileFbm(u, v, 4, 8, 101);
      const grain = tileFbm(u, v, 3, 32, 307);
      let heightVal = 0.52 + (n - 0.5) * 0.22 + (grain - 0.5) * 0.14;
      if (isVSeam || isHSeam) heightVal = 0.14;
      if (isKickplate) heightVal = Math.abs(y - (h - 26)) < 2 ? 0.72 : 0.62;
      return {
        h: heightVal,
        r: isKickplate ? 0.34 : Math.max(0.38, Math.min(0.92, 0.74 + (0.5 - n) * 0.28)),
        m: isKickplate ? 0.86 : 0.03
      };
    }, 3.1, 0.74);

    const floorMaps = createNormalAndRoughMaps(256, 256, (x, y, w, h) => {
      const u = x / w;
      const v = y / h;
      const tile = 64;
      const lx = x % tile;
      const ly = y % tile;
      const edge = Math.min(lx, tile - 1 - lx, ly, tile - 1 - ly);
      const n = tileFbm(u, v, 4, 8, 401);
      const micro = tileFbm(u, v, 3, 32, 619);
      const isSeamStrip = Math.abs(y - 128) < 2 || Math.abs(x - 128) < 2;
      const isDrain = x > 83 && x < 109 && y > 83 && y < 109;
      let heightVal = 0.58 + (n - 0.5) * 0.14 + (micro - 0.5) * 0.10;
      if (edge < 2) heightVal = 0.08;
      else if (edge < 4) heightVal = 0.72;
      if (isSeamStrip) heightVal = 0.66;
      if (isDrain && x % 4 < 2) heightVal = 0.16;
      return {
        h: heightVal,
        // Crisp semi-gloss polished industrial tile slabs + matte grout joints
        r: isSeamStrip ? 0.24 : isDrain ? 0.30 : (edge < 2 ? 0.88 : Math.max(0.16, Math.min(0.56, 0.30 + (0.5 - n) * 0.32))),
        m: (isDrain || isSeamStrip) ? 0.86 : 0.07
      };
    }, 3.6, 0.32);

    const crateMaps = createNormalAndRoughMaps(256, 256, (x, y, w, h) => {
      const u = x / w;
      const v = y / h;
      const isFrame = x < 14 || x > w - 14 || y < 14 || y > h - 14;
      const isCorner = (x < 38 || x > w - 38) && (y < 38 || y > h - 38);
      let isRib = false;
      for (let ry = 44; ry <= h - 56; ry += 34) {
        if (x > 24 && x < w - 24 && y >= ry && y <= ry + 9) isRib = true;
      }
      const grain = tileFbm(u, v, 3, 18, 911);
      const heightVal = isCorner ? 0.82 : isFrame ? 0.74 : isRib ? 0.26 : 0.52 + (grain - 0.5) * 0.12;
      return {
        h: heightVal,
        r: (isCorner || isFrame) ? 0.38 : 0.68 + (0.5 - grain) * 0.16,
        m: (isCorner || isFrame) ? 0.82 : 0.16
      };
    }, 3.2, 0.64);

    const rackMaps = createNormalAndRoughMaps(256, 256, (x, y, w) => {
      const isFrame = x < 12 || x > w - 12;
      const louver = (y % 38 < 26 && x > 56 && x < w - 26 && (x % 10 < 6));
      return {
        h: isFrame ? 0.78 : louver ? 0.22 : 0.64,
        r: isFrame ? 0.28 : 0.44,
        m: isFrame ? 0.90 : 0.68
      };
    }, 2.6, 0.42);

    // Hazard caution lintel stripe texture for doorways
    const hazardTex = makeCanvas(256, 64, (c, w, h) => {
      c.fillStyle = '#181c22';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#df9f1f';
      for (let cx = -64; cx < w + 64; cx += 40) {
        c.beginPath();
        c.moveTo(cx, h);
        c.lineTo(cx + 20, h);
        c.lineTo(cx + 48, 0);
        c.lineTo(cx + 28, 0);
        c.closePath();
        c.fill();
      }
      c.fillStyle = 'rgba(0,0,0,0.38)';
      c.fillRect(0, 0, w, 6);
      c.fillRect(0, h - 6, w, 6);
    });

    // Weathered wall breaker box panel texture
    const breakerTex = makeCanvas(128, 192, (c, w, h) => {
      c.fillStyle = '#5c646d';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#2d333a';
      c.lineWidth = 6;
      c.strokeRect(4, 4, w - 8, h - 8);
      c.strokeStyle = '#3a414a';
      c.lineWidth = 3;
      c.strokeRect(14, 16, w - 28, h - 32);
      // Yellow HV warning triangle placard
      c.fillStyle = '#e0a422';
      c.beginPath();
      c.moveTo(w / 2, 42);
      c.lineTo(w / 2 + 22, 80);
      c.lineTo(w / 2 - 22, 80);
      c.closePath();
      c.fill();
      c.fillStyle = '#1b1f24';
      c.font = '700 18px sans-serif';
      c.textAlign = 'center';
      c.fillText('!', w / 2, 74);
      // Metal latch & louvers
      c.fillStyle = '#252b32';
      c.fillRect(w - 28, h / 2 - 14, 8, 28);
      for (let ly = 112; ly < 154; ly += 8) c.fillRect(28, ly, w - 56, 3);
    });

    // Killhouse plywood training sheet texture (warm desaturated timber grain + studs + stencil)
    const plywoodTex = makeCanvas(256, 256, (c, w, h) => {
      const img = c.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const v = y / h;
          const grain = tileFbm(u * 0.45, v * 3.8, 3, 12, 607);
          const fine = tileFbm(u, v, 2, 32, 811);
          const l = 104 + grain * 42 + (fine - 0.5) * 16;
          const idx = (y * w + x) * 4;
          d[idx] = Math.min(220, Math.round(l * 1.12));
          d[idx + 1] = Math.min(200, Math.round(l * 0.94));
          d[idx + 2] = Math.min(165, Math.round(l * 0.72));
          d[idx + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
      c.strokeStyle = 'rgba(42, 32, 20, 0.55)';
      c.lineWidth = 4;
      c.strokeRect(2, 2, w - 4, h - 4);
      // Horizontal frame cleat + screw heads
      c.fillStyle = 'rgba(65, 50, 32, 0.45)';
      c.fillRect(0, h * 0.5 - 6, w, 12);
      c.fillStyle = '#312b22';
      [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14], [14, h / 2], [w - 14, h / 2]].forEach(([sx, sy]) => {
        c.beginPath(); c.arc(sx, sy, 3, 0, Math.PI * 2); c.fill();
      });
      c.fillStyle = 'rgba(38, 32, 24, 0.36)';
      c.font = '700 18px monospace';
      c.fillText('KH-RANGE // 04', 24, 46);
    });

    // Burlap sandbag weave texture
    const sandbagTex = makeCanvas(128, 128, (c, w, h) => {
      c.fillStyle = '#7d735c';
      c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        c.fillStyle = y % 6 === 0 ? 'rgba(45,40,30,0.22)' : 'rgba(180,168,140,0.14)';
        c.fillRect(0, y, w, 2);
      }
      for (let x = 0; x < w; x += 4) {
        c.fillStyle = 'rgba(35,30,22,0.14)';
        c.fillRect(x, 0, 1, h);
      }
    });

    // IPSC killhouse cardboard silhouette shooting target texture
    const targetTex = makeCanvas(128, 192, (c, w, h) => {
      c.fillStyle = '#9c8663';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#3b3022';
      c.lineWidth = 4;
      c.strokeRect(4, 4, w - 8, h - 8);
      // Center torso silhouette + scoring zones
      c.fillStyle = '#2d2821';
      c.beginPath();
      c.roundRect(22, 54, w - 44, 108, 14);
      c.fill();
      c.beginPath();
      c.roundRect(42, 16, w - 84, 38, 8);
      c.fill();
      c.strokeStyle = '#c9b38c';
      c.lineWidth = 2;
      c.strokeRect(42, 74, 44, 58);
      c.beginPath(); c.arc(w / 2, 102, 10, 0, Math.PI * 2); c.stroke();
      // Subtle bullet holes
      c.fillStyle = '#14110e';
      [[62, 98], [69, 105], [58, 110], [64, 34]].forEach(([bx, by]) => {
        c.beginPath(); c.arc(bx, by, 2.5, 0, Math.PI * 2); c.fill();
      });
    });

    return {
      wallTex, floorTex, crateTex, rackTex,
      wallMaps, floorMaps, crateMaps, rackMaps,
      hazardTex, breakerTex,
      plywoodTex, sandbagTex, targetTex
    };
  }

  function makeDoorHeaderTexture(projectName, accent) {
    return makeCanvas(512, 128, (c, w, h) => {
      c.fillStyle = '#141a22';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#5b6776';
      c.lineWidth = 6;
      c.strokeRect(5, 5, w - 10, h - 10);
      c.strokeStyle = accent || '#8ce9ff';
      c.lineWidth = 2;
      c.strokeRect(15, 15, w - 30, h - 30);

      // Subtle glowing inner glass backdrop
      const grad = c.createLinearGradient(0, 15, 0, h - 15);
      grad.addColorStop(0, 'rgba(195, 240, 255, 0.22)');
      grad.addColorStop(0.5, 'rgba(165, 225, 248, 0.10)');
      grad.addColorStop(1, 'rgba(195, 240, 255, 0.20)');
      c.fillStyle = grad;
      c.fillRect(16, 16, w - 32, h - 32);

      c.fillStyle = '#e7f8ff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const upper = String(projectName || 'SECTOR').toUpperCase();
      c.font = upper.length > 14 ? '800 32px system-ui, sans-serif' : '800 42px system-ui, sans-serif';
      c.fillText(upper, w / 2, h / 2 + 2);
    });
  }

  function makeTerminalTexture(project, unlocked, gridOn = true) {
    return makeCanvas(512, 320, (c, w, h) => {
      c.fillStyle = gridOn ? '#090d14' : '#120b0b';
      c.fillRect(0, 0, w, h);
      // Subtle grid
      c.strokeStyle = gridOn ? 'rgba(255,255,255,0.05)' : 'rgba(248,113,113,0.08)';
      c.lineWidth = 1;
      for (let x = 0; x < w; x += 32) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, h);
        c.stroke();
      }
      for (let y = 0; y < h; y += 32) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
      const isOff = !gridOn && !unlocked;
      const frameCol = isOff ? '#ef4444' : project.accent;
      // Accent frame
      c.strokeStyle = frameCol;
      c.lineWidth = 6;
      c.strokeRect(10, 10, w - 20, h - 20);

      // Header bar
      c.fillStyle = frameCol;
      c.fillRect(10, 10, w - 20, 46);
      c.fillStyle = '#070a10';
      c.font = 'bold 20px monospace';
      c.fillText(
        isOff ? 'POWER OFFLINE // GRID TRIPPED' : (unlocked ? 'BREACHED // ACCESS GRANTED' : 'LOCKED PROJECT TERMINAL'),
        24,
        40
      );

      // Project title
      c.fillStyle = isOff ? '#fca5a5' : '#ece6d8';
      c.font = 'bold 46px sans-serif';
      c.fillText(project.name, 26, 122);

      // Sub + status
      c.fillStyle = frameCol;
      c.font = 'bold 18px monospace';
      c.fillText(isOff ? 'ERR_NO_240V · AUXILIARY LOCKOUT' : project.status, 26, 158);

      // Stack preview
      c.fillStyle = '#a2adbd';
      c.font = '18px sans-serif';
      const line = isOff
        ? 'Restore tripped corridor switchboard with 60A fuse'
        : (project.tagline.length > 46 ? `${project.tagline.slice(0, 45)}…` : project.tagline);
      c.fillText(line, 26, 204);

      // Bottom prompt
      c.fillStyle = isOff ? 'rgba(239, 68, 68, 0.24)' : (unlocked ? 'rgba(111, 231, 221, 0.2)' : 'rgba(245, 166, 35, 0.22)');
      c.fillRect(26, 236, w - 52, 52);
      c.strokeStyle = isOff ? '#ef4444' : (unlocked ? '#6fe7dd' : '#f5a623');
      c.lineWidth = 2;
      c.strokeRect(26, 236, w - 52, 52);
      c.fillStyle = '#ece6d8';
      c.font = 'bold 20px monospace';
      c.fillText(isOff ? 'RESTORE MAIN BREAKER TO ACCESS' : (unlocked ? '[E] REOPEN DOSSIER' : '[E] OR SHOOT TO INSPECT'), 42, 269);
    });
  }

  function makeOpsDisplayTexture(info = {}) {
    const gridOn = info.gridOn !== false;
    const scanActive = !!info.scanActive;
    const hostiles = info.hostiles !== undefined ? info.hostiles : '--';
    const fuses = info.fuses !== undefined ? info.fuses : 0;
    const upsLabel = info.ups ? 'UPS BATTERY BACKUP' : 'BUILDING BUS 240V';
    const accent = !gridOn ? '#f59e0b' : (scanActive ? '#38bdf8' : '#34d399');
    return makeCanvas(512, 320, (c, w, h) => {
      c.fillStyle = !gridOn && !info.ups ? '#100c0a' : '#081018';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = accent;
      c.lineWidth = 5;
      c.strokeRect(10, 10, w - 20, h - 20);

      c.fillStyle = accent;
      c.fillRect(10, 10, w - 20, 44);
      c.fillStyle = '#070a10';
      c.font = 'bold 19px monospace';
      c.fillText(info.title || 'FACILITY OPS DISPLAY', 24, 38);

      c.fillStyle = !gridOn ? '#fca5a5' : '#6ee7b7';
      c.font = 'bold 28px monospace';
      c.fillText(!gridOn ? 'GRID: TRIPPED (0V)' : 'GRID: ONLINE (240V)', 26, 98);

      c.fillStyle = '#94a3b8';
      c.font = 'bold 16px monospace';
      c.fillText(`${upsLabel}  ·  HOSTILES: ${hostiles}  ·  FUSE: ${fuses}`, 26, 134);

      // Signal / voltage bar graph
      for (let i = 0; i < 12; i++) {
        const active = gridOn ? i < 11 : i < (info.ups ? 4 : 1);
        c.fillStyle = active ? accent : 'rgba(255,255,255,0.08)';
        c.fillRect(26 + i * 38, 158, 30, 26);
      }

      c.fillStyle = '#cbd5e1';
      c.font = '18px sans-serif';
      c.fillText(
        !gridOn
          ? 'FAULT: Main corridor breaker tripped. Insert 60A fuse.'
          : (scanActive ? 'TELEMETRY: Hostile heat signatures synced to radar.' : 'SECURITY: Motion sensors active across all wings.'),
        26,
        214
      );

      c.fillStyle = 'rgba(56, 189, 248, 0.16)';
      c.fillRect(26, 238, w - 52, 48);
      c.strokeStyle = accent;
      c.lineWidth = 2;
      c.strokeRect(26, 238, w - 52, 48);
      c.fillStyle = '#f8fafc';
      c.font = 'bold 19px monospace';
      c.fillText(!gridOn ? '[E] PING 60A FUSE & BREAKER ON RADAR' : '[E] RUN SECURITY RADAR SCAN (15s)', 38, 268);
    });
  }

  function makeCompanionScreenTexture(project, pageIdx = 0, gridOn = true) {
    const pages = [
      {
        kicker: `01 / 04 · BUILD SPECS`,
        title: project.name,
        lines: [
          project.tagline || '',
          ...(project.features || []).slice(0, 2),
          `Stack: ${(project.stack || []).join(' · ')}`
        ]
      },
      {
        kicker: `02 / 04 · ABOUT THE BUILDER`,
        title: 'Systems Developer',
        lines: [
          'Systems & full-stack developer based in India (IST).',
          'Turns low-level tools, offline crypto & AI workflows',
          'into fast, tactile apps — from Rust P2P to WebGL.',
          'Hobbyist street photographer & Debian home-lab builder.'
        ]
      },
      {
        kicker: `03 / 04 · ENGINEERING STACK`,
        title: 'Core Skills & Craft',
        lines: [
          'Languages: Rust, Python, TypeScript, Swift, C, GLSL',
          'Frameworks: Three.js, React 19, Textual, FastAPI, Tokio',
          'Focus: Encrypted P2P, TUIs, AI synthesis & security.',
          'Featured: TermGPS, Hopchat, FUSION-NOTES, SptTerm.'
        ]
      },
      {
        kicker: `04 / 04 · LINKS & PROFILE`,
        title: 'Links & Profile',
        lines: [
          'GitHub: github.com/Aditya-Giri-4356',
          'LinkedIn: linkedin.com/in/aditya-giri-794608360',
          'Photo: aditya-giri-4356.github.io/Photography_portfoilo',
          'Instagram: @adityagiri.4356'
        ]
      }
    ];
    const pIdx = ((pageIdx % pages.length) + pages.length) % pages.length;
    const pg = pages[pIdx];
    const accent = !gridOn ? '#ef4444' : (project.accent || '#6fe7dd');

    return makeCanvas(512, 320, (c, w, h) => {
      c.fillStyle = gridOn ? '#080d16' : '#140b0b';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = accent;
      c.lineWidth = 5;
      c.strokeRect(10, 10, w - 20, h - 20);

      // Header band
      c.fillStyle = accent;
      c.fillRect(10, 10, w - 20, 40);
      c.fillStyle = '#070a10';
      c.font = 'bold 18px monospace';
      c.fillText(!gridOn ? 'AUX DISPLAY // POWER OFFLINE' : pg.kicker, 22, 36);

      // Title
      c.fillStyle = '#f8fafc';
      c.font = 'bold 34px sans-serif';
      c.fillText(pg.title.slice(0, 26), 24, 92);

      // Content lines
      c.fillStyle = '#cbd5e1';
      c.font = '17px sans-serif';
      let yy = 132;
      for (const ln of pg.lines) {
        const clipped = ln.length > 46 ? `${ln.slice(0, 45)}…` : ln;
        c.fillText(clipped, 24, yy);
        yy += 30;
      }

      // Visual vertical scrollbar on right side showing scroll page 1..4
      c.fillStyle = 'rgba(255,255,255,0.10)';
      c.fillRect(w - 28, 66, 8, 174);
      c.fillStyle = accent;
      const thumbY = 66 + pIdx * 43;
      c.fillRect(w - 28, thumbY, 8, 42);

      // Bottom hint bar
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(22, 250, w - 62, 42);
      c.strokeStyle = accent;
      c.lineWidth = 1.5;
      c.strokeRect(22, 250, w - 62, 42);
      c.fillStyle = '#f8fafc';
      c.font = 'bold 16px monospace';
      c.fillText(!gridOn ? 'RESTORE MAIN BREAKER FIRST' : '[WHEEL / ↑↓] SCROLL · [E] OPEN BIO READER', 32, 276);
    });
  }

  function makeArrowSignTexture(accent, label, pointRight) {
    return makeCanvas(256, 128, (c, w, h) => {
      c.fillStyle = '#0c1119';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = accent;
      c.lineWidth = 4;
      c.strokeRect(4, 4, w - 8, h - 8);

      // Directional chevron
      c.fillStyle = accent;
      c.beginPath();
      if (pointRight) {
        c.moveTo(192, 26);
        c.lineTo(234, 64);
        c.lineTo(192, 102);
        c.lineTo(192, 80);
        c.lineTo(156, 80);
        c.lineTo(156, 48);
        c.lineTo(192, 48);
      } else {
        c.moveTo(64, 26);
        c.lineTo(22, 64);
        c.lineTo(64, 102);
        c.lineTo(64, 80);
        c.lineTo(100, 80);
        c.lineTo(100, 48);
        c.lineTo(64, 48);
      }
      c.closePath();
      c.fill();

      c.fillStyle = '#ece6d8';
      c.font = 'bold 22px sans-serif';
      const tx = pointRight ? 20 : 112;
      c.fillText(label.slice(0, 11), tx, 56);
      c.fillStyle = accent;
      c.font = 'bold 14px monospace';
      c.fillText('PROJECT ROOM', tx, 84);
    });
  }

  /* ========================================================================
     First-Person Tactical Arsenal Specs & 4x 3D Gun Viewmodels
     ======================================================================== */
  const WEAPONS = [
    {
      id: 'carbine',
      key: '1',
      name: 'MK-18 Carbine',
      shortName: 'MK-18',
      role: 'Assault Rifle',
      magSize: 24,
      fireDelay: 0.115,
      auto: true,
      pellets: 1,
      spread: 0.007,
      damage: 36,
      headDamage: 72,
      reloadTime: 0.95,
      recoilKick: 1.0,
      recoilPitch: 0.018,
      adsFov: 56,
      muzzleColor: 0xffe29a,
      sound: 'carbine',
      hipPos: [0.22, -0.21, -0.44],
      adsPos: [0, -0.079, -0.34]
    },
    {
      id: 'p90',
      key: '2',
      name: 'P90-X PDW',
      shortName: 'P90-X',
      role: 'SMG',
      magSize: 42,
      fireDelay: 0.072,
      auto: true,
      pellets: 1,
      spread: 0.016,
      damage: 24,
      headDamage: 48,
      reloadTime: 1.05,
      recoilKick: 0.68,
      recoilPitch: 0.011,
      adsFov: 60,
      muzzleColor: 0xffd28a,
      sound: 'smg',
      hipPos: [0.21, -0.20, -0.42],
      adsPos: [0, -0.082, -0.34]
    },
    {
      id: 'shotgun',
      key: '3',
      name: 'M870 Breacher',
      shortName: 'M870',
      role: 'Shotgun',
      magSize: 6,
      fireDelay: 0.64,
      auto: false,
      pellets: 8,
      spread: 0.056,
      damage: 21,
      headDamage: 38,
      reloadTime: 1.15,
      recoilKick: 1.95,
      recoilPitch: 0.048,
      adsFov: 62,
      muzzleColor: 0xffbe6b,
      sound: 'shotgun',
      hipPos: [0.22, -0.22, -0.43],
      adsPos: [0, -0.076, -0.35]
    },
    {
      id: 'sniper',
      key: '4',
      name: 'TAC-50 Recon',
      shortName: 'TAC-50',
      role: 'Marksman',
      magSize: 5,
      fireDelay: 0.78,
      auto: false,
      pellets: 1,
      spread: 0.001,
      damage: 98,
      headDamage: 180,
      reloadTime: 1.32,
      recoilKick: 2.15,
      recoilPitch: 0.056,
      adsFov: 36,
      muzzleColor: 0x9fe7ff,
      sound: 'sniper',
      hipPos: [0.23, -0.215, -0.44],
      adsPos: [0, -0.084, -0.31]
    }
  ];

  function createTorchConeMat() {
    return new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: {
        uColor: { value: new T.Color(0xffefc9) }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          float axial = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
          float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 2.2);
          float alpha = axial * fresnel * 0.085;
          gl_FragColor = vec4(uColor, alpha);
        }
      `
    });
  }

  // Baked indoor fluorescent corridor equirectangular IBL map (zero per-frame GPU cost)
  function createEnvironmentMap() {
    const tex = makeCanvas(256, 128, (c, w, h) => {
      // Top: cool dark ceiling + bright fluorescent tube strips; Mid: concrete walls; Bottom: damp dark floor
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, '#1e2836');
      grad.addColorStop(0.28, '#2d3948');
      grad.addColorStop(0.46, '#4c5662');
      grad.addColorStop(0.54, '#2a3038');
      grad.addColorStop(1.0, '#0f1318');
      c.fillStyle = grad;
      c.fillRect(0, 0, w, h);

      // Soft bright overhead fluorescent tubes at poles so metal barrels, scopes & crates glint realistically
      const drawTubeGlow = (cx, cy, rx, ry, col) => {
        c.save();
        c.translate(cx, cy);
        c.scale(rx, ry);
        const g = c.createRadialGradient(0, 0, 0.05, 0, 0, 1);
        g.addColorStop(0, col);
        g.addColorStop(0.35, 'rgba(190, 224, 248, 0.45)');
        g.addColorStop(1, 'rgba(190, 224, 248, 0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, 1, 0, Math.PI * 2);
        c.fill();
        c.restore();
      };
      drawTubeGlow(w * 0.25, h * 0.14, 52, 16, 'rgba(235, 248, 255, 0.95)');
      drawTubeGlow(w * 0.75, h * 0.14, 52, 16, 'rgba(235, 248, 255, 0.95)');
      drawTubeGlow(w * 0.50, h * 0.24, 34, 10, 'rgba(255, 226, 178, 0.65)');
      drawTubeGlow(w * 0.10, h * 0.48, 28, 18, 'rgba(130, 165, 198, 0.35)');
      drawTubeGlow(w * 0.62, h * 0.48, 32, 18, 'rgba(130, 165, 198, 0.32)');
    });
    tex.mapping = 303; // EquirectangularReflectionMapping
    tex.needsUpdate = true;
    return tex;
  }

  let sharedShadowTex = null;
  function createContactShadow(scaleX, scaleZ, opacity = 0.55) {
    if (!sharedShadowTex) {
      sharedShadowTex = makeCanvas(64, 64, (c, w, h) => {
        const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(0,0,0,0.88)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.42)');
        g.addColorStop(1, 'rgba(0,0,0,0.0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      });
    }
    const geo = new T.PlaneGeometry(scaleX, scaleZ);
    geo.rotateX(-Math.PI / 2);
    const mat = new T.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity,
      depthWrite: false
    });
    const m = new T.Mesh(geo, mat);
    m.position.y = 0.015;
    m.userData.sharedShadowTex = true;
    return m;
  }

  function createWeaponTextures() {
    const brushedMaps = createNormalAndRoughMaps(128, 128, (x, y, w, h) => {
      const streak = tileNoise(x * 0.04, y * 1.15, 32, 111) * 0.4 + tileNoise(x * 0.1, y * 2.1, 64, 223) * 0.25;
      return {
        h: 0.45 + streak * 0.22,
        r: Math.max(0.20, Math.min(0.46, 0.30 + (0.5 - streak) * 0.26)),
        m: 0.85
      };
    }, 1.4, 0.30);

    const polymerMaps = createNormalAndRoughMaps(128, 128, (x, y, w, h) => {
      const grit = tileFbm(x / w, y / h, 2, 32, 733);
      return {
        h: 0.5 + (grit - 0.5) * 0.32,
        r: Math.max(0.58, Math.min(0.90, 0.76 + (0.5 - grit) * 0.22)),
        m: 0.08
      };
    }, 1.8, 0.76);

    const clothMaps = createNormalAndRoughMaps(128, 128, (x, y) => {
      const warp = Math.sin(x * 1.1) * 0.5 + 0.5;
      const weft = Math.sin(y * 1.1) * 0.5 + 0.5;
      const weave = ((x + y) % 8 < 4 ? warp : weft) * 0.22;
      return { h: 0.45 + weave, r: 0.88 - weave * 0.2, m: 0.02 };
    }, 1.5, 0.88);

    return { brushedMaps, polymerMaps, clothMaps };
  }

  function buildWeaponViewModel() {
    const root = new T.Group();
    const gun = new T.Group();
    root.add(gun);

    const wTex = createWeaponTextures();
    const gunmetal = new T.MeshStandardMaterial({
      color: 0x3a4452,
      normalMap: wTex.brushedMaps.normalTex,
      roughnessMap: wTex.brushedMaps.roughTex,
      metalness: 0.78,
      roughness: 0.42
    });
    const darkMetal = new T.MeshStandardMaterial({
      color: 0x222831,
      normalMap: wTex.brushedMaps.normalTex,
      roughnessMap: wTex.brushedMaps.roughTex,
      metalness: 0.68,
      roughness: 0.46
    });
    const steelMat = new T.MeshStandardMaterial({
      color: 0x8a95a6,
      normalMap: wTex.brushedMaps.normalTex,
      roughnessMap: wTex.brushedMaps.roughTex,
      metalness: 0.88,
      roughness: 0.28
    });
    const polymer = new T.MeshStandardMaterial({
      color: 0x20252d,
      normalMap: wTex.polymerMaps.normalTex,
      roughnessMap: wTex.polymerMaps.roughTex,
      metalness: 0.10,
      roughness: 0.82
    });
    const whiteCerakote = new T.MeshStandardMaterial({
      color: 0xd0d5dc,
      normalMap: wTex.polymerMaps.normalTex,
      roughnessMap: wTex.polymerMaps.roughTex,
      metalness: 0.16,
      roughness: 0.44
    });
    const odPolymer = new T.MeshStandardMaterial({
      color: 0x4b5542,
      normalMap: wTex.polymerMaps.normalTex,
      roughnessMap: wTex.polymerMaps.roughTex,
      metalness: 0.12,
      roughness: 0.74
    });
    const gloveMat = new T.MeshStandardMaterial({
      color: 0x25282f,
      normalMap: wTex.clothMaps.normalTex,
      roughnessMap: wTex.clothMaps.roughTex,
      metalness: 0.04,
      roughness: 0.90
    });
    const sleeveMat = new T.MeshStandardMaterial({
      color: 0x313a47,
      normalMap: wTex.clothMaps.normalTex,
      roughnessMap: wTex.clothMaps.roughTex,
      metalness: 0.03,
      roughness: 0.92
    });
    const accentMat = new T.MeshBasicMaterial({ color: 0xf5a623 });
    const orangeMat = new T.MeshStandardMaterial({
      color: 0xd86924,
      normalMap: wTex.brushedMaps.normalTex,
      metalness: 0.28,
      roughness: 0.42
    });
    const crimsonShell = new T.MeshStandardMaterial({ color: 0xa82020, metalness: 0.15, roughness: 0.48 });

    const coneGeo = new T.ConeGeometry(1.55, 7.6, 24, 1, true);
    coneGeo.translate(0, -3.8, 0);
    coneGeo.rotateX(Math.PI / 2);
    const torchConeMat = createTorchConeMat();

    const addPart = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };

    const makeFlash = (parent, x, y, z, scale = 1, tint = 0xffd27a) => {
      const mf = new T.Group();
      mf.position.set(x, y, z);
      mf.visible = false;
      const fMat = new T.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: 0.92,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide
      });
      for (let i = 0; i < 3; i++) {
        const pl = new T.Mesh(new T.PlaneGeometry(0.24 * scale, 0.08 * scale), fMat);
        pl.rotation.z = (i * Math.PI) / 3;
        mf.add(pl);
      }
      mf.add(new T.Mesh(new T.SphereGeometry(0.045 * scale, 8, 8), new T.MeshBasicMaterial({ color: 0xffffff, blending: T.AdditiveBlending })));
      parent.add(mf);
      return mf;
    };

    const makeTorchModule = (parent, x, y, z) => {
      addPart(new T.CylinderGeometry(0.016, 0.016, 0.12, 10), darkMetal, x, y, z + 0.05, Math.PI / 2, 0, 0, parent);
      const lens = addPart(
        new T.CircleGeometry(0.013, 12),
        new T.MeshBasicMaterial({ color: 0xfff3d4 }),
        x, y, z - 0.012, 0, Math.PI, 0, parent
      );
      const cone = new T.Mesh(coneGeo, torchConeMat);
      cone.position.set(x, y, z - 0.016);
      parent.add(cone);
      return { lens, cone };
    };

    const addHoloSight = (parent, y, z, ringCol = 0xff6247) => {
      const sight = new T.Group();
      sight.position.set(0, y, z);
      parent.add(sight);
      addPart(new T.BoxGeometry(0.054, 0.014, 0.085), darkMetal, 0, -0.016, 0, 0, 0, 0, sight);
      addPart(new T.BoxGeometry(0.008, 0.044, 0.068), darkMetal, -0.024, 0.012, 0, 0, 0, 0, sight);
      addPart(new T.BoxGeometry(0.008, 0.044, 0.068), darkMetal, 0.024, 0.012, 0, 0, 0, 0, sight);
      addPart(new T.BoxGeometry(0.056, 0.008, 0.068), darkMetal, 0, 0.036, 0, 0, 0, 0, sight);
      addPart(new T.PlaneGeometry(0.04, 0.036), new T.MeshBasicMaterial({ color: 0x6fe7dd, transparent: true, opacity: 0.14, side: T.DoubleSide }), 0, 0.012, 0, 0, 0, 0, sight);
      addPart(new T.RingGeometry(0.008, 0.01, 20), new T.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, side: T.DoubleSide }), 0, 0.012, 0.001, 0, 0, 0, sight);
      addPart(new T.CircleGeometry(0.0018, 10), new T.MeshBasicMaterial({ color: 0xffe4b5, blending: T.AdditiveBlending, side: T.DoubleSide }), 0, 0.012, 0.002, 0, 0, 0, sight);
    };

    const addHands = (parent, rX, rY, rZ, lX, lY, lZ) => {
      const m1 = addPart(new T.BoxGeometry(0.066, 0.074, 0.08), gloveMat, rX, rY, rZ, -0.22, 0, 0, parent);
      const m2 = addPart(new T.CylinderGeometry(0.044, 0.052, 0.34, 10), sleeveMat, rX + 0.098, rY - 0.075, rZ + 0.165, 1.15, 0, -0.38, parent);
      const m3 = addPart(new T.BoxGeometry(0.072, 0.065, 0.09), gloveMat, lX, lY, lZ, 0.1, 0, 0, parent);
      const m4 = addPart(new T.CylinderGeometry(0.044, 0.054, 0.42, 10), sleeveMat, lX - 0.136, lY - 0.115, lZ + 0.22, 1.28, 0, 0.56, parent);
      m1.userData.isHand = m2.userData.isHand = m3.userData.isHand = m4.userData.isHand = true;
    };

    const models = [];

    // 1. MK-18 CARBINE
    {
      const g = new T.Group();
      addPart(new T.BoxGeometry(0.068, 0.072, 0.32), gunmetal, 0, 0, 0, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.062, 0.048, 0.24), darkMetal, 0, -0.052, 0.02, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.042, 0.014, 0.46), darkMetal, 0, 0.042, -0.07, 0, 0, 0, g);
      const bolt = addPart(new T.BoxGeometry(0.02, 0.022, 0.09), steelMat, 0.032, 0.008, -0.01, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.062, 0.064, 0.28), darkMetal, 0, 0.002, -0.29, 0, 0, 0, g);
      for (let i = 0; i < 4; i++) addPart(new T.BoxGeometry(0.066, 0.014, 0.03), accentMat, 0, 0.005, -0.21 - i * 0.052, 0, 0, 0, g);
      addPart(new T.CylinderGeometry(0.014, 0.014, 0.16, 12), gunmetal, 0, 0.008, -0.48, Math.PI / 2, 0, 0, g);
      addPart(new T.CylinderGeometry(0.026, 0.026, 0.19, 14), darkMetal, 0, 0.008, -0.6, Math.PI / 2, 0, 0, g);
      addPart(new T.TorusGeometry(0.025, 0.004, 8, 16), accentMat, 0, 0.008, -0.52, 0, 0, 0, g);
      const torch = makeTorchModule(g, -0.028, -0.032, -0.40);
      addPart(new T.BoxGeometry(0.024, 0.026, 0.075), polymer, 0.04, 0.01, -0.33, 0, 0, 0, g);
      addPart(new T.CircleGeometry(0.005, 8), new T.MeshBasicMaterial({ color: 0xff4d4d }), 0.04, 0.01, -0.369, 0, Math.PI, 0, g);
      addHoloSight(g, 0.068, -0.02, 0xff6247);
      addPart(new T.BoxGeometry(0.044, 0.13, 0.058), polymer, 0, -0.11, 0.09, -0.28, 0, 0, g);
      addPart(new T.BoxGeometry(0.04, 0.08, 0.046), polymer, 0, -0.068, -0.26, 0.22, 0, 0, g);
      addPart(new T.BoxGeometry(0.052, 0.09, 0.18), polymer, 0, -0.02, 0.23, 0, 0, 0, g);
      const mag = addPart(new T.BoxGeometry(0.038, 0.16, 0.068), darkMetal, 0, -0.14, -0.06, 0.14, 0, 0, g);
      addHands(g, 0.012, -0.115, 0.095, -0.014, -0.055, -0.26);
      const muzzleFlash = makeFlash(g, 0, 0.008, -0.71, 1.0, 0xffd27a);
      gun.add(g);
      models.push({ group: g, bolt, boltBaseZ: -0.01, mag, magBaseY: -0.14, torchLens: torch.lens, torchCone: torch.cone, muzzleFlash });
    }

    // 2. P90-X PDW (White Cerakote + Tactical Orange Futurism)
    {
      const g = new T.Group();
      g.visible = false;
      // Sleek white-cerakote bullpup receiver & thumbhole loop stock
      addPart(new T.BoxGeometry(0.070, 0.076, 0.42), whiteCerakote, 0, -0.006, 0.02, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.064, 0.046, 0.22), polymer, 0, -0.068, 0.12, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.052, 0.11, 0.056), whiteCerakote, 0, -0.088, -0.08, -0.34, 0, 0, g);
      // Forward thumbhole brace & muzzle shroud
      addPart(new T.BoxGeometry(0.058, 0.082, 0.13), darkMetal, 0, -0.055, -0.21, 0.18, 0, 0, g);
      addPart(new T.CylinderGeometry(0.016, 0.020, 0.14, 12), orangeMat, 0, 0.006, -0.30, Math.PI / 2, 0, 0, g);
      addPart(new T.CylinderGeometry(0.020, 0.020, 0.06, 12), darkMetal, 0, 0.006, -0.39, Math.PI / 2, 0, 0, g);
      // Top-mounted horizontal P90 magazine + orange ammo rail
      const mag = addPart(new T.BoxGeometry(0.056, 0.026, 0.28), orangeMat, 0, 0.036, -0.05, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.060, 0.012, 0.22), darkMetal, 0, 0.044, -0.07, 0, 0, 0, g);
      const bolt = addPart(new T.BoxGeometry(0.018, 0.018, 0.075), steelMat, 0.036, 0.012, -0.10, 0, 0, 0, g);
      // High-mounted reflex optic + side stripe trim
      addHoloSight(g, 0.072, -0.12, 0xff9a3c);
      addPart(new T.BoxGeometry(0.074, 0.012, 0.24), orangeMat, 0, -0.014, -0.02, 0, 0, 0, g);
      const torch = makeTorchModule(g, -0.036, -0.02, -0.25);
      addHands(g, 0.01, -0.092, -0.07, -0.016, -0.072, -0.21);
      const muzzleFlash = makeFlash(g, 0, 0.006, -0.44, 0.85, 0xffdca8);
      gun.add(g);
      models.push({ group: g, bolt, boltBaseZ: -0.10, mag, magBaseY: 0.036, torchLens: torch.lens, torchCone: torch.cone, muzzleFlash });
    }

    // 3. M870 BREACHER (Heavy Tactical Pump Shotgun)
    {
      const g = new T.Group();
      g.visible = false;
      // Steel receiver + rugged fixed/collapsed stock
      addPart(new T.BoxGeometry(0.074, 0.082, 0.26), gunmetal, 0, -0.004, 0.04, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.056, 0.095, 0.22), polymer, 0, -0.032, 0.25, -0.08, 0, 0, g);
      addPart(new T.BoxGeometry(0.046, 0.12, 0.056), polymer, 0, -0.11, 0.14, -0.36, 0, 0, g);
      // Long heavy gauge barrel + underbarrel tubular magazine
      addPart(new T.CylinderGeometry(0.018, 0.020, 0.56, 12), darkMetal, 0, 0.022, -0.34, Math.PI / 2, 0, 0, g);
      addPart(new T.CylinderGeometry(0.015, 0.015, 0.48, 10), gunmetal, 0, -0.018, -0.31, Math.PI / 2, 0, 0, g);
      // Breacher choke teeth ring
      addPart(new T.CylinderGeometry(0.022, 0.022, 0.04, 8), steelMat, 0, 0.022, -0.62, Math.PI / 2, 0, 0, g);
      // Reciprocating ribbed pump forend (uses bolt field so pumping animates cleanly!)
      const bolt = addPart(new T.BoxGeometry(0.068, 0.058, 0.20), polymer, 0, -0.025, -0.26, 0, 0, 0, g);
      for (let i = 0; i < 4; i++) addPart(new T.BoxGeometry(0.072, 0.062, 0.014), darkMetal, 0, -0.025, -0.19 - i * 0.042, 0, 0, 0, g);
      // Side saddle 12-gauge shell holder (red shells, animated smoothly as mag)
      const mag = new T.Group();
      mag.position.set(-0.042, -0.005, 0.02);
      g.add(mag);
      for (let i = 0; i < 4; i++) {
        addPart(new T.CylinderGeometry(0.008, 0.008, 0.046, 8), crimsonShell, 0, 0, -0.045 + i * 0.028, 0, 0, 0, mag);
      }
      // Tritium ghost-ring iron sight + amber front bead
      addPart(new T.RingGeometry(0.01, 0.014, 16), steelMat, 0, 0.062, 0.06, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.007, 0.022, 0.012), accentMat, 0, 0.052, -0.58, 0, 0, 0, g);
      const torch = makeTorchModule(g, 0.032, -0.018, -0.49);
      addHands(g, 0.012, -0.115, 0.145, -0.016, -0.045, -0.26);
      const muzzleFlash = makeFlash(g, 0, 0.022, -0.66, 1.45, 0xffae4a);
      gun.add(g);
      models.push({ group: g, bolt, boltBaseZ: -0.26, mag, magBaseY: -0.005, torchLens: torch.lens, torchCone: torch.cone, muzzleFlash });
    }

    // 4. TAC-50 RECON (Long-Range Bolt-Action Marksman Rifle + Magnified Scope)
    {
      const g = new T.Group();
      g.visible = false;
      // Olive-drab chassis + machined steel receiver + bipod + heavy fluted barrel
      addPart(new T.BoxGeometry(0.066, 0.072, 0.44), odPolymer, 0, -0.014, -0.03, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.056, 0.052, 0.24), steelMat, 0, 0.022, 0.0, 0, 0, 0, g);
      const bolt = addPart(new T.CylinderGeometry(0.008, 0.008, 0.065, 8), steelMat, 0.04, 0.022, 0.02, 0, 0, Math.PI / 2, g);
      // Long heavy barrel + slotted muzzle brake
      addPart(new T.CylinderGeometry(0.016, 0.021, 0.56, 12), gunmetal, 0, 0.024, -0.46, Math.PI / 2, 0, 0, g);
      addPart(new T.BoxGeometry(0.044, 0.034, 0.075), darkMetal, 0, 0.024, -0.76, 0, 0, 0, g);
      // Folded tactical bipod
      addPart(new T.CylinderGeometry(0.008, 0.008, 0.20, 8), darkMetal, -0.035, -0.045, -0.34, Math.PI / 2, 0, 0, g);
      addPart(new T.CylinderGeometry(0.008, 0.008, 0.20, 8), darkMetal, 0.035, -0.045, -0.34, Math.PI / 2, 0, 0, g);
      // Precision magnified Sniper Scope with glowing cyan reticle
      addPart(new T.CylinderGeometry(0.022, 0.022, 0.26, 14), darkMetal, 0, 0.074, -0.04, Math.PI / 2, 0, 0, g);
      addPart(new T.CylinderGeometry(0.029, 0.024, 0.08, 14), darkMetal, 0, 0.074, -0.19, Math.PI / 2, 0, 0, g);
      addPart(new T.CylinderGeometry(0.025, 0.022, 0.06, 14), darkMetal, 0, 0.074, 0.11, Math.PI / 2, 0, 0, g);
      addPart(new T.CircleGeometry(0.021, 16), new T.MeshBasicMaterial({ color: 0x4ee8d8, transparent: true, opacity: 0.22, side: T.DoubleSide }), 0, 0.074, -0.16, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.034, 0.002, 0.002), new T.MeshBasicMaterial({ color: 0x6fe7dd }), 0, 0.074, -0.02, 0, 0, 0, g);
      addPart(new T.BoxGeometry(0.002, 0.034, 0.002), new T.MeshBasicMaterial({ color: 0x6fe7dd }), 0, 0.074, -0.02, 0, 0, 0, g);
      // Grip, precision stock & box mag
      addPart(new T.BoxGeometry(0.044, 0.125, 0.056), polymer, 0, -0.11, 0.09, -0.26, 0, 0, g);
      addPart(new T.BoxGeometry(0.050, 0.095, 0.22), odPolymer, 0, -0.026, 0.26, 0, 0, 0, g);
      const mag = addPart(new T.BoxGeometry(0.044, 0.11, 0.095), darkMetal, 0, -0.10, -0.06, 0.08, 0, 0, g);
      const torch = makeTorchModule(g, -0.035, 0.005, -0.25);
      addHands(g, 0.012, -0.115, 0.095, -0.016, -0.045, -0.21);
      const muzzleFlash = makeFlash(g, 0, 0.024, -0.82, 1.35, 0x9fe7ff);
      gun.add(g);
      models.push({ group: g, bolt, boltBaseZ: 0.02, mag, magBaseY: -0.10, torchLens: torch.lens, torchCone: torch.cone, muzzleFlash });
    }

    // Upgrade ALL 4 first-person player guns with real Sketchfab CC Attribution firearm models!
    if (window.GLB) {
      const gunSwaps = [
        {
          idx: 0, url: 'assets/models/sketchfab/sf-rifle.glb',
          len: 0.78, rot: [0, Math.PI, 0], pos: [0.00, -0.02, -0.14],
          rHand: [0.004, -0.072, 0.08], lHand: [-0.006, -0.032, -0.16]
        },
        {
          idx: 1, url: 'assets/models/sketchfab/sf-p90.glb?v=2',
          len: 0.54, rot: [Math.PI * 0.5, 0, 0], pos: [0.00, -0.02, -0.10],
          rHand: [0.004, -0.068, 0.02], lHand: [-0.006, -0.042, -0.16]
        },
        {
          idx: 2, url: 'assets/models/sketchfab/sf-m870.glb',
          len: 0.86, rot: [0, Math.PI * 0.5, 0], pos: [0.00, -0.02, -0.16],
          rHand: [0.004, -0.068, 0.13], lHand: [-0.004, -0.024, -0.15]
        },
        {
          idx: 3, url: 'assets/models/sketchfab/sf-sniper.glb',
          len: 1.02, rot: [0, Math.PI, 0], pos: [0.00, -0.025, -0.18],
          rHand: [0.004, -0.070, 0.14], lHand: [-0.006, -0.026, -0.12]
        }
      ];
      for (const spec of gunSwaps) {
        const entry = models[spec.idx];
        if (!entry) continue;
        window.GLB.loadGLB(spec.url).then((asset) => {
          const g = asset.group;
          g.traverse((o) => {
            o.userData.sharedAsset = true;
            if (o.isMesh) {
              o.castShadow = false;
              o.receiveShadow = false;
              if (o.material && o.material.isMeshStandardMaterial) {
                o.material.roughness = Math.min(0.65, o.material.roughness ?? 0.5);
                o.material.metalness = Math.max(0.35, o.material.metalness ?? 0.55);
              }
            }
          });
          const bx = Math.max(0.01, asset.bounds.maxX - asset.bounds.minX);
          const by = Math.max(0.01, asset.bounds.maxY - asset.bounds.minY);
          const bz = Math.max(0.01, asset.bounds.maxZ - asset.bounds.minZ);
          const maxExtent = Math.max(bx, by, bz);
          const s = spec.len / maxExtent;
          const cx = (asset.bounds.minX + asset.bounds.maxX) * 0.5;
          const cy = (asset.bounds.minY + asset.bounds.maxY) * 0.5;
          const cz = (asset.bounds.minZ + asset.bounds.maxZ) * 0.5;

          const wrap = new T.Group();
          wrap.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
          wrap.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
          g.scale.setScalar(s);
          g.position.set(-cx * s, -cy * s, -cz * s);
          wrap.add(g);

          // Hide ALL procedural gun parts AND oversized old hand boxes; only keep muzzle flash & flashlight lens/cone
          for (const child of entry.group.children) {
            if (child === entry.muzzleFlash || child === entry.torchLens || child === entry.torchCone) continue;
            child.visible = false;
          }

          // Align muzzle flash & tactical light cleanly at the forward barrel tip
          const muzzleZ = spec.pos[2] - spec.len * 0.52;
          if (entry.muzzleFlash) entry.muzzleFlash.position.set(0, spec.pos[1] + 0.025, muzzleZ);
          if (entry.torchLens) entry.torchLens.position.set(0.026, spec.pos[1] + 0.01, muzzleZ + 0.14);
          if (entry.torchCone) entry.torchCone.position.set(0.026, spec.pos[1] + 0.01, muzzleZ + 0.09);

          // Fitted ergonomic right trigger glove + flush support palm/wrist seamlessly joined to tactical sleeves
          addPart(new T.BoxGeometry(0.044, 0.056, 0.062), gloveMat, spec.rHand[0], spec.rHand[1], spec.rHand[2], -0.18, 0, 0, entry.group);
          addPart(new T.CylinderGeometry(0.032, 0.042, 0.30, 12), sleeveMat, spec.rHand[0] + 0.065, spec.rHand[1] - 0.072, spec.rHand[2] + 0.13, 1.18, 0, -0.32, entry.group);
          addPart(new T.CylinderGeometry(0.026, 0.030, 0.072, 10), gloveMat, spec.lHand[0], spec.lHand[1], spec.lHand[2], 1.18, 0, 0.42, entry.group);
          addPart(new T.CylinderGeometry(0.032, 0.042, 0.38, 12), sleeveMat, spec.lHand[0] - 0.085, spec.lHand[1] - 0.088, spec.lHand[2] + 0.16, 1.24, 0, 0.48, entry.group);

          entry.group.add(wrap);
        }).catch(() => {});
      }
    }

    const vm = {
      root,
      gun,
      models,
      activeIdx: 0,
      bolt: models[0].bolt,
      boltBaseZ: models[0].boltBaseZ,
      mag: models[0].mag,
      magBaseY: models[0].magBaseY,
      torchLens: models[0].torchLens,
      torchCone: models[0].torchCone,
      muzzleFlash: models[0].muzzleFlash,
      setWeapon(idx) {
        const i = Math.max(0, Math.min(models.length - 1, idx));
        this.activeIdx = i;
        models.forEach((m, k) => {
          m.group.visible = k === i;
          m.muzzleFlash.visible = false;
        });
        const cur = models[i];
        this.bolt = cur.bolt;
        this.boltBaseZ = cur.boltBaseZ;
        this.mag = cur.mag;
        this.magBaseY = cur.magBaseY;
        this.torchLens = cur.torchLens;
        this.torchCone = cur.torchCone;
        this.muzzleFlash = cur.muzzleFlash;
      }
    };
    return vm;
  }

  /* ========================================================================
     3D Articulated Hostile Guard (Shared Geometries & Materials)
     ======================================================================== */
  let sharedEnemyAssets = null;
  function getEnemyAssets(uniforms) {
    if (sharedEnemyAssets) return sharedEnemyAssets;
    const laserGeo = new T.CylinderGeometry(0.008, 0.008, 1, 6);
    laserGeo.translate(0, 0.5, 0);
    laserGeo.rotateX(Math.PI / 2);
    sharedEnemyAssets = {
      armorMat: createActorShaderMaterial(0x181d25, false, uniforms),
      clothMat: createActorShaderMaterial(0x12161d, false, uniforms),
      skinMat: createActorShaderMaterial(0x8a6c58, true, uniforms),
      gunMat: createActorShaderMaterial(0x1a2029, false, uniforms),
      muzzleMat: new T.MeshBasicMaterial({ color: 0xffbe55, transparent: true, opacity: 0.9, blending: T.AdditiveBlending }),
      thighGeo: new T.BoxGeometry(0.165, 0.44, 0.19),
      shinGeo: new T.BoxGeometry(0.145, 0.42, 0.165),
      bootGeo: new T.BoxGeometry(0.165, 0.10, 0.27),
      kneePadGeo: new T.BoxGeometry(0.145, 0.11, 0.065),
      pouchGeo: new T.BoxGeometry(0.055, 0.16, 0.12),
      beltGeo: new T.BoxGeometry(0.44, 0.13, 0.27),
      torsoGeo: new T.BoxGeometry(0.5, 0.62, 0.3),
      skullGeo: new T.BoxGeometry(0.26, 0.28, 0.26),
      helmetGeo: new T.BoxGeometry(0.3, 0.16, 0.31),
      eyeGeo: new T.SphereGeometry(0.019, 8, 8),
      rArmGeo: new T.BoxGeometry(0.14, 0.15, 0.44),
      lArmGeo: new T.BoxGeometry(0.13, 0.14, 0.46),
      rifleRecGeo: new T.BoxGeometry(0.065, 0.088, 0.34),
      rifleBarrelGeo: new T.CylinderGeometry(0.016, 0.018, 0.34, 8),
      rifleSuppGeo: new T.CylinderGeometry(0.024, 0.024, 0.18, 10),
      rifleMagGeo: new T.BoxGeometry(0.036, 0.16, 0.065),
      rifleOpticGeo: new T.BoxGeometry(0.044, 0.048, 0.095),
      rifleStockGeo: new T.BoxGeometry(0.052, 0.095, 0.18),
      laserGeo,
      muzzleGeo: new T.SphereGeometry(0.11, 6, 6)
    };
    sharedEnemyAssets.rifleBarrelGeo.rotateX(Math.PI / 2);
    sharedEnemyAssets.rifleSuppGeo.rotateX(Math.PI / 2);
    return sharedEnemyAssets;
  }

  function createEnemyActor(spawn, uniforms, idx = 0) {
    const a = getEnemyAssets(uniforms);
    const root = new T.Group();
    root.position.set(spawn.x, 0, spawn.z);

    const torsoMat = a.armorMat.clone();
    torsoMat.uniforms.uEmissive = { value: new T.Color(0x000000) };
    const visorMat = new T.MeshBasicMaterial({ color: 0xff3b3b });

    // Articulated 2-bone combat legs (Hip -> Thigh + Drop Pouch -> Knee Pad + Shin -> Ankle Boot)
    const buildCombatLeg = (side) => {
      const hip = new T.Group();
      hip.position.set(side * 0.135, 0.88, 0);

      const thigh = new T.Mesh(a.thighGeo, a.clothMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hip.add(thigh);

      const pouch = new T.Mesh(a.pouchGeo, a.armorMat);
      pouch.position.set(side * 0.095, -0.22, 0.01);
      hip.add(pouch);

      const knee = new T.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);

      const pad = new T.Mesh(a.kneePadGeo, a.armorMat);
      pad.position.set(0, -0.02, 0.085);
      knee.add(pad);

      const shin = new T.Mesh(a.shinGeo, a.clothMat);
      shin.position.y = -0.21;
      shin.castShadow = true;
      knee.add(shin);

      const foot = new T.Group();
      foot.position.set(0, -0.41, 0);
      knee.add(foot);

      const boot = new T.Mesh(a.bootGeo, a.gunMat);
      boot.position.set(0, -0.02, 0.04);
      boot.castShadow = true;
      foot.add(boot);

      root.add(hip);
      return { hip, knee, foot };
    };

    const legL = buildCombatLeg(-1);
    const legR = buildCombatLeg(1);
    const leftLeg = legL.hip;
    const rightLeg = legR.hip;

    const pelvis = new T.Group();
    pelvis.position.set(0, 0.88, 0);
    const beltMesh = new T.Mesh(a.beltGeo, a.armorMat);
    beltMesh.castShadow = true;
    pelvis.add(beltMesh);
    root.add(pelvis);

    const upper = new T.Group();
    upper.position.set(0, 0.9, 0);
    root.add(upper);

    const torso = new T.Mesh(a.torsoGeo, torsoMat);
    torso.position.y = 0.31;
    torso.castShadow = true;
    upper.add(torso);

    const head = new T.Group();
    head.position.set(0, 0.76, 0);
    upper.add(head);
    const skull = new T.Mesh(a.skullGeo, a.skinMat);
    skull.castShadow = true;
    head.add(skull);
    const helmet = new T.Mesh(a.helmetGeo, a.armorMat);
    helmet.position.y = 0.09;
    helmet.castShadow = true;
    head.add(helmet);
    const eyeL = new T.Mesh(a.eyeGeo, visorMat);
    eyeL.position.set(-0.046, 0.02, 0.135);
    const eyeR = new T.Mesh(a.eyeGeo, visorMat);
    eyeR.position.set(0.046, 0.02, 0.135);
    const eyeBloom = createBloomSprite(0xff3b3b, 0.18, 0.22);
    eyeBloom.position.set(0, 0.02, 0.165);
    head.add(eyeL, eyeR, eyeBloom);

    // Soft grounding contact shadow beneath operator boots
    root.add(createContactShadow(0.95, 0.95, 0.62));

    const aimRig = new T.Group();
    aimRig.position.set(0.26, 0.48, 0.06);
    upper.add(aimRig);

    const rightArm = new T.Mesh(a.rArmGeo, a.clothMat);
    rightArm.position.set(0, -0.02, 0.18);
    aimRig.add(rightArm);

    const leftArm = new T.Mesh(a.lArmGeo, a.clothMat);
    leftArm.position.set(-0.34, -0.04, 0.22);
    leftArm.rotation.y = 0.36;
    aimRig.add(leftArm);

    // Multi-part tactical enemy carbine (receiver + barrel + suppressor + stock + optic + mag)
    const rifle = new T.Group();
    rifle.position.set(-0.14, 0.02, 0.32);
    const rRec = new T.Mesh(a.rifleRecGeo, a.gunMat);
    const rBarrel = new T.Mesh(a.rifleBarrelGeo, a.gunMat);
    rBarrel.position.set(0, 0.012, 0.29);
    const rSupp = new T.Mesh(a.rifleSuppGeo, a.armorMat);
    rSupp.position.set(0, 0.012, 0.44);
    const rMag = new T.Mesh(a.rifleMagGeo, a.armorMat);
    rMag.position.set(0, -0.095, 0.05);
    rMag.rotation.x = -0.18;
    const rOptic = new T.Mesh(a.rifleOpticGeo, a.armorMat);
    rOptic.position.set(0, 0.065, -0.01);
    const rStock = new T.Mesh(a.rifleStockGeo, a.clothMat);
    rStock.position.set(0, -0.01, -0.22);
    rifle.add(rRec, rBarrel, rSupp, rMag, rOptic, rStock);
    aimRig.add(rifle);

    const laserMat = new T.MeshBasicMaterial({
      color: 0xff2b2b,
      transparent: true,
      opacity: 0.2,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const laser = new T.Mesh(a.laserGeo, laserMat);
    laser.position.set(-0.14, 0.03, 0.7);
    laser.scale.set(1, 1, 10);
    aimRig.add(laser);

    const muzzle = new T.Mesh(a.muzzleGeo, a.muzzleMat);
    muzzle.position.set(-0.14, 0.03, 0.72);
    muzzle.visible = false;
    aimRig.add(muzzle);

    // Real Skeletal Animated Military Hostiles via Full Three.js GLTFLoader + AnimationMixer
    // Alternates Modern Army Soldier (23 clips: idle/walk/run/shoot/reload/death) & Futuristic Soldier (7 rifle clips)
    const loadAnimGLTF = (url) => {
      if (!window._animGltfCache) window._animGltfCache = new Map();
      if (!window._animGltfCache.has(url)) {
        const loader = new window.GLTFLoader();
        window._animGltfCache.set(url, new Promise((resolve, reject) => {
          loader.load(url, resolve, undefined, reject);
        }));
      }
      return window._animGltfCache.get(url);
    };

    if (window.GLTFLoader && window.SkeletonUtils) {
      const useArmy = idx % 2 === 0;
      const modelUrl = useArmy
        ? 'assets/models/sketchfab/sf-anim-army.glb'
        : 'assets/models/sketchfab/sf-anim-future.glb';
      loadAnimGLTF(modelUrl).then((gltf) => {
        if (!actorRef || !actorRef.root) return;
        const fig = window.SkeletonUtils.clone(gltf.scene);
        let rightHandBone = null;
        fig.traverse((obj) => {
          obj.userData.sharedAsset = true;
          if (obj.isBone && /RightHand$/i.test(obj.name)) rightHandBone = obj;
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (obj.material && obj.material.isMeshStandardMaterial) {
              obj.material.roughness = 0.68;
              if (obj.material.metalness > 0.45) obj.material.metalness = 0.25;
            }
          }
        });

        // Wire real AnimationMixer FIRST & pose frame 0 before measuring skeleton height!
        // (sf-anim-army's unposed bind pose is collapsed at 0.009 m while posed height is ~3.74 m.)
        const mixer = new T.AnimationMixer(fig);
        const findClip = (rx) => gltf.animations.find((c) => rx.test(c.name)) || null;
        const idleClip = findClip(useArmy ? /^idle simple$/i : /^rifle_stand$/i) || gltf.animations[0];
        const walkClip = findClip(useArmy ? /^simple walk$/i : /^rifle_run$/i) || idleClip;
        const runClip = findClip(useArmy ? /^run$/i : /^rifle_run$/i) || walkClip;
        const shootClip = findClip(useArmy ? /^simple shoot$/i : /^rifle_stand$/i) || idleClip;

        const actions = {};
        if (idleClip) actions.idle = mixer.clipAction(idleClip);
        if (walkClip) actions.walk = mixer.clipAction(walkClip);
        if (runClip) actions.run = mixer.clipAction(runClip);
        if (shootClip) actions.shoot = mixer.clipAction(shootClip);

        if (actions.idle) {
          actions.idle.play();
          actorRef.activeAction = actions.idle;
        }
        mixer.update(0.05);
        fig.updateMatrixWorld(true);

        // Measure posed skeleton bounds across Bone world positions (guarantees exact 1.82 m scale)
        const boneBox = new T.Box3();
        const wp = new T.Vector3();
        let boneCount = 0;
        fig.traverse((obj) => {
          if (obj.isBone) {
            obj.getWorldPosition(wp);
            boneBox.expandByPoint(wp);
            boneCount++;
          }
        });
        if (boneCount < 4) boneBox.setFromObject(fig);
        const boneSize = new T.Vector3();
        const boneCenter = new T.Vector3();
        boneBox.getSize(boneSize);
        boneBox.getCenter(boneCenter);
        const h = Math.max(0.5, boneSize.y + (boneCount >= 4 ? 0.14 : 0));
        const s = 1.82 / h;
        fig.scale.setScalar(s);
        fig.position.set(-boneCenter.x * s, -(boneBox.min.y - (boneCount >= 4 ? 0.05 : 0)) * s, -boneCenter.z * s);
        root.add(fig);

        // Hide procedural body shells while keeping visor glow, laser & muzzle
        pelvis.visible = false;
        upper.visible = false;
        leftLeg.visible = false;
        rightLeg.visible = false;

        // Attach rifle directly onto Army soldier's right hand bone (Future soldier includes its own integrated rifle)
        if (useArmy && rightHandBone && rifle) {
          const invS = 1 / Math.max(0.05, s);
          rifle.scale.setScalar(invS);
          rifle.position.set(0, 0.05 * invS, 0.08 * invS);
          rifle.rotation.set(-Math.PI * 0.42, 0, Math.PI * 0.04);
          rightHandBone.add(rifle);
        }

        actorRef.mixer = mixer;
        actorRef.animActions = actions;
        actorRef.animState = 'idle';

        // Re-attach aiming laser & muzzle directly onto animated root at shoulder/weapon height
        root.add(laser, muzzle);
        laser.position.set(0.14, 1.32, 0.68);
        muzzle.position.set(0.14, 1.32, 0.72);
        laser.visible = false;
        laserMat.opacity = 0.0;
      }).catch(() => {});
    }

    const actorRef = {
      root,
      pelvis,
      upper,
      head,
      leftLeg,
      rightLeg,
      leftKnee: legL.knee,
      rightKnee: legR.knee,
      leftFoot: legL.foot,
      rightFoot: legR.foot,
      aimRig,
      paceBias: 0.92 + (idx % 5) * 0.04,
      strideBlend: 0,
      laser,
      laserMat,
      visorMat,
      muzzle,
      torsoMat,
      x: spawn.x,
      z: spawn.z,
      yaw: Math.random() * Math.PI * 2,
      hp: 100,
      maxHp: 100,
      alive: true,
      deathT: 0,
      mode: spawn.mode,
      roomId: spawn.roomId,
      aiState: spawn.mode === 'ambush' ? 'waiting' : 'patrol',
      aimCharge: 0,
      fireCooldown: 0.4 + Math.random() * 0.4,
      burstLeft: 0,
      searchTarget: null,
      patrolTarget: null,
      walkPhase: Math.random() * 6.28,
      hurtFlash: 0,
      muzzleT: 0,
      lastKnownTimer: 0
    };
    return actorRef;
  }

  /* ========================================================================
     Custom GLSL Shaders: Procedural Noise, Normal/Roughness Maps, Grid AO,
     Soft Shadows, SSS, Planar Reflections, Water Caustics, Fresnel Rim,
     Volumetric Fog, Emissive Bloom & ACES Filmic Tone Mapping
     ======================================================================== */
  function createWorldUniforms() {
    return {
      uTime: { value: 0 },
      uTorchOn: { value: 1 },
      uTorchPos: { value: new T.Vector3() },
      uTorchDir: { value: new T.Vector3(0, 0, -1) },
      uMuzzlePos: { value: new T.Vector3() },
      uMuzzleInt: { value: 0 },
      uCorridorPos1: { value: new T.Vector3() },
      uCorridorCol1: { value: new T.Color(0xffb347) },
      uCorridorInt1: { value: 0 },
      uCorridorDist1: { value: 12 },
      uCorridorPos2: { value: new T.Vector3() },
      uCorridorCol2: { value: new T.Color(0x7aa2d8) },
      uCorridorInt2: { value: 0 },
      uCorridorDist2: { value: 10 },
      uTermPos: { value: new T.Vector3() },
      uTermCol: { value: new T.Color(0x6fe7dd) },
      uTermInt: { value: 0 },
      uFogColor: { value: new T.Color(0x05070c) },
      uFogNear: { value: 7.0 },
      uFogFar: { value: 34.0 },
      uDetail: { value: 1.0 },
      uGridPower: { value: 1.0 },
      uEmergencyPos: { value: new T.Vector3() },
      uEmergencyInt: { value: 0.0 },
      uBloodSpots: { value: Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, -999)) },
      uPlanarTex: { value: null },
      uHasPlanar: { value: 0.0 },
      uGridTex: { value: null },
      uGridDim: { value: new T.Vector2(27, 27) },
      uGridMetric: { value: new T.Vector2(3.8, 3.6) }
    };
  }

  const GLSL_NOISE = `
    float interleavedGradientNoise(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }
    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    vec2 hash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm2(vec2 p) {
      return vnoise(p) * 0.65 + vnoise(p * 2.13 + 7.4) * 0.35;
    }
    // Smooth, organic multi-octave wave caustics (zero Voronoi triangles or jagged cells)
    float waterCaustics(vec2 p, float t) {
      float w1 = sin(p.x * 2.8 + t * 1.45 + cos(p.y * 2.3 - t * 1.1) * 1.35);
      float w2 = sin(p.y * 3.1 - t * 1.25 + sin(p.x * 2.6 + t * 0.95) * 1.25);
      float w3 = sin((p.x * 2.1 - p.y * 2.4) + t * 1.65 + cos((p.x + p.y) * 1.7) * 0.9);
      float c = (w1 + w2 + w3) * 0.3333;
      return pow(clamp(0.5 + 0.5 * c, 0.0, 1.0), 4.5);
    }
  `;

  const GLSL_LIGHTING = `
    uniform float uTime;
    uniform float uTorchOn;
    uniform vec3 uTorchPos;
    uniform vec3 uTorchDir;
    uniform vec3 uMuzzlePos;
    uniform float uMuzzleInt;
    uniform vec3 uCorridorPos1;
    uniform vec3 uCorridorCol1;
    uniform float uCorridorInt1;
    uniform float uCorridorDist1;
    uniform vec3 uCorridorPos2;
    uniform vec3 uCorridorCol2;
    uniform float uCorridorInt2;
    uniform float uCorridorDist2;
    uniform vec3 uTermPos;
    uniform vec3 uTermCol;
    uniform float uTermInt;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform float uDetail;
    uniform float uGridPower;
    uniform vec3 uEmergencyPos;
    uniform float uEmergencyInt;
    uniform vec4 uBloodSpots[8];
    uniform sampler2D uGridTex;
    uniform vec2 uGridDim;
    uniform vec2 uGridMetric;

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec4 sampleCell(vec2 cellCoord) {
      vec2 uv = (floor(cellCoord) + 0.5) / uGridDim;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(1.0, 0.0, 0.0, 0.0);
      return texture2D(uGridTex, uv);
    }

    float isWallAt(vec2 xz) {
      vec2 cell = floor(xz / uGridMetric.x + uGridDim * 0.5);
      return step(0.5, sampleCell(cell).r);
    }

    // Real-time 3D Amanatides-Woo DDA Voxel + Sub-Cell Prop AABB Ray Tracer
    // hitType: 0 = maxDist/miss, 1 = wall, 2 = ceiling, 3 = floor, 4 = crate/rack/terminal
    int rtTrace(vec3 ro, vec3 rd, float maxDist, int maxSteps, out float tHit, out vec3 hitPos, out vec3 hitN, out vec4 hitCell) {
      float cellSize = uGridMetric.x;
      float wallH = uGridMetric.y;

      float tPlaneY = maxDist;
      int planeKind = 0;
      vec3 planeN = vec3(0.0, -1.0, 0.0);
      if (rd.y > 0.0005) {
        float tc = (wallH - ro.y) / rd.y;
        if (tc > 0.001 && tc < maxDist) {
          tPlaneY = tc;
          planeKind = 2;
          planeN = vec3(0.0, -1.0, 0.0);
        }
      } else if (rd.y < -0.0005) {
        float tf = (0.0 - ro.y) / rd.y;
        if (tf > 0.001 && tf < maxDist) {
          tPlaneY = tf;
          planeKind = 3;
          planeN = vec3(0.0, 1.0, 0.0);
        }
      }

      vec2 invD = vec2(
        abs(rd.x) > 0.00001 ? 1.0 / rd.x : 1e6,
        abs(rd.z) > 0.00001 ? 1.0 / rd.z : 1e6
      );
      float invDy = abs(rd.y) > 0.00001 ? 1.0 / rd.y : 1e6;
      vec2 stepDir = vec2(rd.x >= 0.0 ? 1.0 : -1.0, rd.z >= 0.0 ? 1.0 : -1.0);
      vec2 gPos = ro.xz / cellSize + uGridDim * 0.5;
      vec2 cell = floor(gPos);
      vec2 nextB = cell + step(0.0, stepDir);
      vec2 tMax = (nextB - gPos) * cellSize * invD;
      vec2 tDelta = abs(cellSize * invD);

      float t = 0.0;
      vec3 enterN = vec3(0.0, 1.0, 0.0);

      for (int i = 0; i < 18; i++) {
        if (i >= maxSteps) break;
        if (t > tPlaneY) {
          tHit = tPlaneY;
          hitPos = ro + rd * tHit;
          hitN = planeN;
          hitCell = sampleCell(floor(hitPos.xz / cellSize + uGridDim * 0.5));
          return planeKind;
        }

        float tNext = min(tMax.x, tMax.y);
        vec4 cData = sampleCell(cell);

        if (i > 0 && cData.r > 0.5) {
          tHit = t;
          hitPos = ro + rd * tHit;
          hitN = enterN;
          hitCell = cData;
          return 1;
        }

        // Exact analytical box trace against crates, racks, pillars & terminals inside this grid cell
        if (cData.g > 0.04) {
          float propH = cData.g * wallH;
          vec2 boxC = (cell + 0.5 - uGridDim * 0.5) * cellSize;
          float halfW = (cData.b > 0.48 && cData.b < 0.70) ? 0.58 : 0.70;
          vec3 bMin = vec3(boxC.x - halfW, 0.0, boxC.y - halfW);
          vec3 bMax = vec3(boxC.x + halfW, propH, boxC.y + halfW);
          vec3 t0 = (bMin - ro) * vec3(invD.x, invDy, invD.y);
          vec3 t1 = (bMax - ro) * vec3(invD.x, invDy, invD.y);
          vec3 tSm = min(t0, t1);
          vec3 tBg = max(t0, t1);
          float tbEnter = max(max(tSm.x, tSm.y), tSm.z);
          float tbExit = min(min(tBg.x, tBg.y), tBg.z);
          if (tbExit > max(tbEnter, 0.025) && tbEnter > 0.02 && tbEnter < min(tNext, tPlaneY)) {
            tHit = tbEnter;
            hitPos = ro + rd * tHit;
            if (tSm.x > tSm.y && tSm.x > tSm.z) hitN = vec3(-stepDir.x, 0.0, 0.0);
            else if (tSm.y > tSm.z) hitN = vec3(0.0, rd.y > 0.0 ? -1.0 : 1.0, 0.0);
            else hitN = vec3(0.0, 0.0, -stepDir.y);
            hitCell = cData;
            return 4;
          }
        }

        if (tNext > maxDist) break;

        if (tMax.x < tMax.y) {
          t = tMax.x;
          tMax.x += tDelta.x;
          cell.x += stepDir.x;
          enterN = vec3(-stepDir.x, 0.0, 0.0);
        } else {
          t = tMax.y;
          tMax.y += tDelta.y;
          cell.y += stepDir.y;
          enterN = vec3(0.0, 0.0, -stepDir.y);
        }
      }

      if (planeKind != 0 && tPlaneY <= maxDist) {
        tHit = tPlaneY;
        hitPos = ro + rd * tHit;
        hitN = planeN;
        hitCell = sampleCell(floor(hitPos.xz / cellSize + uGridDim * 0.5));
        return planeKind;
      }

      tHit = maxDist;
      hitPos = ro + rd * maxDist;
      hitN = -rd;
      hitCell = vec4(0.0);
      return 0;
    }

    // Radiance evaluation at a ray-traced bounce/reflection hit
    vec3 evalRTHitRadiance(int hitKind, vec3 hitPos, vec3 hitN, vec4 hitCell) {
      float cellSize = uGridMetric.x;
      if (hitKind == 2) {
        // Ceiling concrete coffers + emissive fluorescent tubes + lobby fixture
        vec2 cGrid = abs(fract(hitPos.xz * 0.5) - 0.5);
        float panel = smoothstep(0.42, 0.49, max(cGrid.x, cGrid.y));
        vec3 cCol = vec3(0.032, 0.038, 0.046) * (1.0 - panel * 0.55) * mix(0.18, 1.0, clamp(uGridPower, 0.0, 1.0));

        if (hitCell.b > 0.85) {
          vec2 cellIdx = floor(hitPos.xz / cellSize + uGridDim * 0.5);
          vec2 local = (fract(hitPos.xz / cellSize + uGridDim * 0.5) - 0.5) * cellSize;
          float openX = (1.0 - sampleCell(cellIdx + vec2(1.0, 0.0)).r) + (1.0 - sampleCell(cellIdx - vec2(1.0, 0.0)).r);
          float openZ = (1.0 - sampleCell(cellIdx + vec2(0.0, 1.0)).r) + (1.0 - sampleCell(cellIdx - vec2(0.0, 1.0)).r);
          // Single elongated twin fluorescent tube aligned to the corridor axis (never a "+" cross)
          float tubeShape = openX >= openZ
            ? smoothstep(0.24, 0.04, abs(local.y)) * smoothstep(0.85, 0.18, abs(local.x))
            : smoothstep(0.24, 0.04, abs(local.x)) * smoothstep(0.85, 0.18, abs(local.y));
          float halo = exp(-length(local) * 1.15);
          vec3 tubeHue = hitCell.b < 0.99 ? vec3(1.0, 0.88, 0.68) : vec3(0.84, 0.94, 1.0);
          cCol += tubeHue * (tubeShape * 2.4 + halo * 0.55) * clamp(uGridPower, 0.0, 1.4);
        } else if (hitCell.b > 0.25 && hitCell.b < 0.48) {
          vec2 local = (fract(hitPos.xz / cellSize + uGridDim * 0.5) - 0.5) * cellSize;
          cCol += vec3(1.0, 0.86, 0.62) * exp(-length(local) * 1.2) * 1.4 * clamp(uGridPower, 0.0, 1.4);
        }
        return cCol;
      }

      if (hitKind == 1) {
        // Weathered poured concrete wall + steel kickplate + direct light spill
        float horiz = abs(hitN.x) > 0.5 ? hitPos.z : hitPos.x;
        float seam = smoothstep(0.92, 0.99, abs(sin(horiz * 0.82)));
        vec3 wAlb = mix(vec3(0.18, 0.19, 0.21), vec3(0.08, 0.09, 0.10), seam * 0.45);
        if (hitPos.y < 0.34) wAlb = vec3(0.10, 0.11, 0.13);

        vec4 nearCell = sampleCell(floor((hitPos.xz + hitN.xz * 0.2) / cellSize + uGridDim * 0.5));
        vec3 cellCol = (nearCell.b > 0.80 || (nearCell.b > 0.25 && nearCell.b < 0.48))
          ? vec3(0.22, 0.26, 0.30) * mix(0.06, 1.0, clamp(uGridPower, 0.0, 1.0))
          : vec3(0.02, 0.025, 0.035) * mix(0.25, 1.0, clamp(uGridPower, 0.0, 1.0));
        float d1 = length(hitPos - uCorridorPos1);
        float d2 = length(hitPos - uCorridorPos2);
        vec3 l1 = uCorridorCol1 * uCorridorInt1 * clamp(1.0 - d1 / max(uCorridorDist1, 1.0), 0.0, 1.0) * 1.4;
        vec3 l2 = uCorridorCol2 * uCorridorInt2 * clamp(1.0 - d2 / max(uCorridorDist2, 1.0), 0.0, 1.0) * 1.3;
        float de = length(hitPos - uEmergencyPos);
        vec3 lE = vec3(1.0, 0.10, 0.10) * uEmergencyInt * clamp(1.0 - de / 13.5, 0.0, 1.0) * 1.3;
        vec3 tL = vec3(0.0);
        if (uTorchOn > 0.5) {
          float dt = length(hitPos - uTorchPos);
          float spot = smoothstep(0.84, 0.96, dot(normalize(hitPos - uTorchPos), normalize(uTorchDir)));
          tL = vec3(1.0, 0.95, 0.85) * spot * (1.0 / (1.0 + 0.08 * dt * dt)) * 1.65;
        }
        return wAlb * (cellCol + l1 + l2 + lE + tL);
      }

      if (hitKind == 4) {
        // Reflected Project Terminal screen or military crate/rack box
        if (hitCell.b > 0.48 && hitCell.b < 0.70 && hitPos.y > 0.95 && hitPos.y < 1.88) {
          return max(uTermCol, vec3(0.35, 0.85, 0.80)) * (1.35 + uTermInt * 0.9);
        }
        float d1 = length(hitPos - uCorridorPos1);
        float lit = clamp(1.0 - d1 / max(uCorridorDist1, 1.0), 0.0, 1.0) * uCorridorInt1;
        return vec3(0.14, 0.16, 0.13) * (0.14 + lit * 1.1 + uTermInt * 0.45);
      }

      if (hitKind == 3) {
        return vec3(0.04, 0.045, 0.055);
      }
      return vec3(0.0);
    }

    // Pixel-exact 3D ray-traced direct light visibility shadow with soft jittered penumbra
    float calcSoftShadow(vec3 wp, vec3 N, vec3 lPos) {
      if (uDetail < 0.35) return 1.0;
      vec3 toL = lPos - wp;
      float dist = length(toL);
      if (dist < 0.45) return 1.0;
      vec3 rd = toL / dist;
      float tHit;
      vec3 hPos;
      vec3 hN;
      vec4 hCell;
      int steps = uDetail > 0.6 ? 16 : 9;
      vec3 perp = normalize(cross(rd, vec3(0.0, 1.0, 0.0) + vec3(0.001, 0.0, 0.0)));
      float jit = (interleavedGradientNoise(gl_FragCoord.xy) - 0.5) * 0.055;
      vec3 origin = wp + N * 0.045 + perp * jit;
      int hit = rtTrace(origin, rd, dist - 0.14, steps, tHit, hPos, hN, hCell);
      if (hit == 1 || hit == 4) {
        float penumbra = smoothstep(0.0, 1.0, clamp(abs(hPos.y - lPos.y) * 0.22 + (dist - tHit) * 0.035, 0.0, 1.0));
        return mix(0.012, 0.13, penumbra);
      }
      return 1.0;
    }

    // High-angle soft directional architectural skylight/vent ray shadow
    float calcDirectionalShadow(vec3 wp, vec3 N) {
      vec3 sunDir = normalize(vec3(0.32, 0.92, 0.24));
      float tHit;
      vec3 hPos;
      vec3 hN;
      vec4 hCell;
      int hit = rtTrace(wp + N * 0.045, sunDir, 8.5, 8, tHit, hPos, hN, hCell);
      if (hit == 1 || hit == 4) return 0.14;
      return 1.0;
    }

    // Ray-traced hemisphere Ambient Occlusion + 1-Bounce Diffuse Global Illumination
    void calcRTIndirect(vec3 wp, vec3 N, out float rtAO, out vec3 rtGI) {
      if (uDetail <= 0.6) {
        float off = 0.68;
        float nWalls =
          isWallAt(wp.xz + vec2(off, 0.0)) +
          isWallAt(wp.xz - vec2(off, 0.0)) +
          isWallAt(wp.xz + vec2(0.0, off)) +
          isWallAt(wp.xz - vec2(0.0, off));
        float cornerAO = 1.0 - clamp(nWalls * 0.14, 0.0, 0.52);
        float baseAO = mix(1.0 - clamp(nWalls * 0.12, 0.0, 0.42), 1.0, smoothstep(0.0, 0.72, wp.y));
        float ceilAO = mix(0.68, 1.0, smoothstep(uGridMetric.y, uGridMetric.y - 0.65, wp.y));
        rtAO = cornerAO * baseAO * ceilAO;
        rtGI = vec3(0.0);
        return;
      }

      vec3 up = abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 T = normalize(cross(up, N));
      vec3 B = cross(N, T);
      float jit = interleavedGradientNoise(gl_FragCoord.xy) * 6.28318;

      float aoSum = 0.0;
      vec3 giSum = vec3(0.0);

      for (int k = 0; k < 3; k++) {
        float ang = jit + float(k) * 2.094395;
        float cosTheta = 0.42 + 0.22 * float(k);
        float sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
        vec3 rayDir = normalize(T * (cos(ang) * sinTheta) + B * (sin(ang) * sinTheta) + N * cosTheta);

        float tHit;
        vec3 hPos;
        vec3 hN;
        vec4 hCell;
        int hit = rtTrace(wp + N * 0.05, rayDir, 6.8, 6, tHit, hPos, hN, hCell);
        if (hit == 1 || hit == 4) {
          aoSum += smoothstep(0.25, 2.8, tHit);
        } else {
          aoSum += 1.0;
        }
        if (hit != 0) {
          giSum += evalRTHitRadiance(hit, hPos, hN, hCell) / (1.0 + 0.14 * tHit * tHit);
        }
      }

      rtAO = clamp(aoSum / 3.0, 0.18, 1.0);
      rtGI = (giSum / 3.0) * 0.46;
    }

    float calcGridAO(vec3 wp) {
      float rtAO;
      vec3 rtGI;
      calcRTIndirect(wp, vec3(0.0, 1.0, 0.0), rtAO, rtGI);
      return rtAO;
    }

    // Cook-Torrance GGX Microfacet PBR helpers
    float D_GGX(float ndh, float roughness) {
      float a = clamp(roughness, 0.05, 1.0);
      a *= a;
      float a2 = a * a;
      float denom = (ndh * ndh) * (a2 - 1.0) + 1.0;
      return a2 / (3.14159265 * denom * denom + 0.0001);
    }

    float G_SchlickGGX(float ndv, float roughness) {
      float r = roughness + 1.0;
      float k = (r * r) / 8.0;
      return ndv / (ndv * (1.0 - k) + k + 0.0001);
    }

    vec3 F_Schlick(float cosTheta, vec3 F0) {
      return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
    }

    vec3 evalBRDF(vec3 N, vec3 V, vec3 L, vec3 albedo, float roughness, float metalness, float sssAmt, float specBoost) {
      vec3 H = normalize(L + V);
      float ndl = max(dot(N, L), 0.0);
      float ndv = max(dot(N, V), 0.001);
      float ndh = max(dot(N, H), 0.0);
      float hdv = max(dot(H, V), 0.0);

      vec3 F0 = mix(vec3(0.045), albedo, metalness);
      float NDF = D_GGX(ndh, roughness);
      float G = G_SchlickGGX(ndv, roughness) * G_SchlickGGX(ndl, roughness);
      vec3 F = F_Schlick(hdv, F0);
      vec3 spec = (NDF * G * F) / (4.0 * ndv * ndl + 0.001);
      vec3 kD = (vec3(1.0) - F) * (1.0 - metalness);
      float sss = pow(clamp(dot(V, -L + N * 0.45), 0.0, 1.0), 3.0) * sssAmt;

      return (kD * albedo / 3.14159265 + spec * specBoost) * ndl * 2.25 + albedo * sss * 0.38;
    }

    vec3 evalPointLight(vec3 worldPos, vec3 N, vec3 V, vec3 lPos, vec3 lCol, float lInt, float lRange, vec3 albedo, float roughness, float metalness, float sssAmt, float specBoost, float shadow) {
      if (lInt <= 0.001) return vec3(0.0);
      vec3 toL = lPos - worldPos;
      float d = length(toL);
      if (d > lRange) return vec3(0.0);
      vec3 L = toL / max(d, 0.001);
      float fade = clamp(1.0 - d / lRange, 0.0, 1.0);
      float att = fade * fade / (1.0 + 0.11 * d * d);
      return lCol * lInt * att * shadow * evalBRDF(N, V, L, albedo, roughness, metalness, sssAmt, specBoost);
    }

    vec3 evalTorchLight(vec3 worldPos, vec3 N, vec3 V, vec3 albedo, float roughness, float metalness, float sssAmt, float specBoost, float shadow) {
      if (uTorchOn < 0.5) return vec3(0.0);
      vec3 fromTorch = worldPos - uTorchPos;
      float d = length(fromTorch);
      if (d > 28.0) return vec3(0.0);
      vec3 dirFrag = fromTorch / max(d, 0.001);
      vec3 L = -dirFrag;
      float cosAng = dot(dirFrag, normalize(uTorchDir));
      float innerSpot = smoothstep(0.935, 0.985, cosAng);
      float outerSpot = smoothstep(0.79, 0.935, cosAng);
      float spill = smoothstep(3.8, 0.35, d) * 0.16;
      float beam = outerSpot * 0.95 + innerSpot * 1.35 + spill;
      float att = 1.0 / (1.0 + 0.042 * d + 0.011 * d * d);
      vec3 brdf = evalBRDF(N, V, L, albedo, roughness, metalness, sssAmt, specBoost * (0.5 + outerSpot));
      return vec3(1.0, 0.95, 0.87) * beam * att * shadow * brdf * 2.85;
    }

    // Ray-marched volumetric fog scattering through flashlight cone & corridor lights
    vec3 calcVolumetricFog(vec3 worldPos) {
      vec3 ray = worldPos - cameraPosition;
      float totalD = min(length(ray), 22.0);
      vec3 rd = ray / max(length(ray), 0.001);
      int steps = uDetail > 0.6 ? 5 : 3;
      vec3 accum = vec3(0.0);
      float stepD = totalD / float(steps);
      for (int i = 0; i < 5; i++) {
        if (i >= steps) break;
        float dist = (float(i) + 0.5) * stepD;
        vec3 sp = cameraPosition + rd * dist;
        float mist = exp(-max(sp.y, 0.0) * 0.52) * (0.65 + 0.35 * vnoise(sp.xz * 0.38 + uTime * 0.06));
        if (uTorchOn > 0.5) {
          vec3 ft = sp - uTorchPos;
          float dt = length(ft);
          float spot = smoothstep(0.84, 0.96, dot(ft / max(dt, 0.001), normalize(uTorchDir)));
          accum += vec3(0.95, 0.90, 0.80) * spot * (1.0 / (1.0 + 0.09 * dt * dt)) * mist * 0.085;
        }
        if (uCorridorInt1 > 0.01) {
          float d1 = length(sp - uCorridorPos1);
          float f1 = clamp(1.0 - d1 / uCorridorDist1, 0.0, 1.0);
          accum += uCorridorCol1 * f1 * f1 * uCorridorInt1 * mist * 0.06;
        }
        if (uTermInt > 0.01) {
          float dT = length(sp - uTermPos);
          float fT = clamp(1.0 - dT / 5.0, 0.0, 1.0);
          accum += uTermCol * fT * fT * uTermInt * mist * 0.065;
        }
        if (uEmergencyInt > 0.01) {
          float dE = length(sp - uEmergencyPos);
          float fE = clamp(1.0 - dE / 12.5, 0.0, 1.0);
          accum += vec3(1.0, 0.08, 0.08) * fE * fE * uEmergencyInt * mist * 0.09;
        }
      }
      return accum * stepD * 0.095;
    }

    vec3 finalizeColor(vec3 hdrCol, float distCam) {
      float fogF = smoothstep(uFogNear, uFogFar, distCam);
      vec3 fogged = mix(hdrCol, uFogColor, fogF);
      // Soft HDR highlight bloom shoulder before ACES tone mapping
      float lum = dot(fogged, vec3(0.2126, 0.7152, 0.0722));
      vec3 bloomShoulder = fogged * smoothstep(0.85, 2.2, lum) * 0.24;
      vec3 mapped = acesFilm(fogged + bloomShoulder);
      // Restrained cinematic split-tone colour grade (cool-teal shadows, subtle warm tungsten highlights)
      float mlum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      vec3 gradeTint = mix(vec3(0.95, 0.99, 1.04), vec3(1.03, 1.0, 0.96), smoothstep(0.18, 0.78, mlum));
      mapped = clamp(mix(vec3(mlum), mapped, 0.92) * gradeTint, 0.0, 1.0);
      return pow(mapped, vec3(1.0 / 2.2));
    }

    vec3 evalAllLights(vec3 worldPos, vec3 N, vec3 albedo, float roughness, float metalness, float ao, float sssAmt, float specBoost, vec3 extraEmissive) {
      vec3 V = normalize(cameraPosition - worldPos);
      float ndv = max(dot(N, V), 0.0);
      vec3 F0 = mix(vec3(0.04), albedo, metalness);
      vec3 fresnel = F_Schlick(ndv, F0);

      float sunShadow = calcDirectionalShadow(worldPos, N);
      float torchShadow = calcSoftShadow(worldPos, N, uTorchPos);
      float corrShadow1 = calcSoftShadow(worldPos, N, uCorridorPos1);
      float corrShadow2 = calcSoftShadow(worldPos, N, uCorridorPos2);

      float rtAO;
      vec3 rtGI;
      calcRTIndirect(worldPos, N, rtAO, rtGI);
      float combinedAO = min(ao, rtAO);

      float skyNdl = max(dot(N, normalize(vec3(0.32, 0.92, 0.24))), 0.0);
      vec4 hereCell = sampleCell(floor(worldPos.xz / uGridMetric.x + uGridDim * 0.5));
      float isDarkZone = (hereCell.b > 0.06 && hereCell.b < 0.24) ? 0.06 : 1.0;
      float ambScale = mix(0.015, 1.0, clamp(uGridPower, 0.0, 1.0)) * isDarkZone;
      vec3 lit = albedo * (vec3(0.012, 0.016, 0.025) + vec3(0.016, 0.022, 0.032) * skyNdl * sunShadow + rtGI * mix(0.18, 1.0, isDarkZone)) * ambScale * combinedAO;

      vec3 tLight = evalTorchLight(worldPos, N, V, albedo, roughness, metalness, sssAmt, specBoost, torchShadow);
      vec3 cLight1 = evalPointLight(worldPos, N, V, uCorridorPos1, uCorridorCol1, uCorridorInt1, uCorridorDist1, albedo, roughness, metalness, sssAmt, specBoost, corrShadow1);
      vec3 cLight2 = evalPointLight(worldPos, N, V, uCorridorPos2, uCorridorCol2, uCorridorInt2, uCorridorDist2, albedo, roughness, metalness, sssAmt, specBoost, corrShadow2);
      vec3 emergL = evalPointLight(worldPos, N, V, uEmergencyPos, vec3(1.0, 0.08, 0.08), uEmergencyInt, 14.5, albedo, roughness, metalness, sssAmt, specBoost, 1.0);
      vec3 termL = evalPointLight(worldPos, N, V, uTermPos, uTermCol, uTermInt, 5.4, albedo, roughness, metalness, sssAmt, specBoost, 1.0);
      vec3 muzL = evalPointLight(worldPos, N, V, uMuzzlePos, vec3(1.0, 0.78, 0.45), uMuzzleInt, 11.5, albedo, roughness, metalness, sssAmt, specBoost, 1.0);

      lit += (tLight + cLight1 + cLight2 + emergL + termL + muzL) * (0.35 + 0.65 * combinedAO);
      // Grazing sky/corridor/emergency specular rim lift
      lit += (uCorridorCol1 * uCorridorInt1 * 0.045 + vec3(1.0, 0.08, 0.08) * uEmergencyInt * 0.032 + vec3(0.035, 0.055, 0.085) * ambScale) * fresnel * (1.0 - roughness * 0.7) * specBoost * combinedAO;
      lit += extraEmissive;
      lit += calcVolumetricFog(worldPos);

      float distCam = length(cameraPosition - worldPos);
      return finalizeColor(lit, distCam);
    }
  `;

  function createActorShaderMaterial(baseHex, isSkin, uniforms) {
    return new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uBaseColor: { value: new T.Color(baseHex) },
        uIsSkin: { value: isSkin ? 1.0 : 0.0 },
        uEmissive: { value: new T.Color(0x000000) }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uBaseColor;
        uniform float uIsSkin;
        uniform vec3 uEmissive;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE}
        ${GLSL_LIGHTING}

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = max(dot(N, V), 0.0);
          float rim = pow(1.0 - ndv, 3.2);
          float rough = uIsSkin > 0.5 ? 0.58 : 0.86;
          float metal = uIsSkin > 0.5 ? 0.0 : 0.06;
          float sss = uIsSkin > 0.5 ? 0.65 : 0.04;
          // Keep operator BDU cloth dark charcoal under flashlight (no chalky blowout)
          float weave = 0.90 + 0.16 * vnoise(vWorldPos.xz * 22.0 + vWorldPos.y * 18.0);
          vec3 baseAlb = uBaseColor * (uIsSkin > 0.5 ? 0.85 : 0.42 * weave);
          vec3 sssTint = uIsSkin > 0.5 ? vec3(0.24, 0.06, 0.04) * rim * 0.25 : vec3(0.08, 0.12, 0.18) * rim * 0.12;
          vec3 rimGlow = sssTint * (0.2 + clamp(uCorridorInt1 + uTermInt + uTorchOn * 0.35, 0.0, 1.0));
          vec3 col = evalAllLights(vWorldPos, N, baseAlb, rough, metal, 1.0, sss, uIsSkin > 0.5 ? 0.4 : 0.22, uEmissive + rimGlow);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
  }

  function createFloorShaderMaterial(floorTex, floorMaps, uniforms) {
    return new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uMap: { value: floorTex },
        uNormalMap: { value: floorMaps.normalTex },
        uRoughMap: { value: floorMaps.roughTex },
        uMetalMap: { value: floorMaps.metalTex }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying vec4 vClipPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 cp = projectionMatrix * viewMatrix * wp;
          vClipPos = cp;
          gl_Position = cp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform sampler2D uNormalMap;
        uniform sampler2D uRoughMap;
        uniform sampler2D uMetalMap;
        uniform sampler2D uPlanarTex;
        uniform float uHasPlanar;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying vec4 vClipPos;
        ${GLSL_NOISE}
        ${GLSL_LIGHTING}

        // Continuous 3x3-neighborhood water ripple heightfield (zero square/triangular cell-edge seams!)
        float waterHeight(vec2 wp, float t) {
          float h = 0.0;
          // Gentle multi-directional ambient liquid capillary waves
          h += sin(wp.x * 5.2 + t * 2.2) * cos(wp.y * 4.4 - t * 1.7) * 0.0022;
          h += sin((wp.x * 3.6 - wp.y * 4.1) + t * 2.8) * 0.0016;
          h += cos((wp.x * 6.8 + wp.y * 5.3) - t * 3.1) * 0.0010;

          // Seamless circular expanding drip ripples sampled across neighboring cells so rings never clip
          vec2 uv = wp * 0.68;
          vec2 cell = floor(uv);
          vec2 frac = fract(uv);
          for (int oy = -1; oy <= 1; oy++) {
            for (int ox = -1; ox <= 1; ox++) {
              vec2 nb = vec2(float(ox), float(oy));
              vec2 rnd = hash22(cell + nb);
              vec2 center = nb + 0.15 + rnd * 0.70;
              float phase = fract(t * 0.42 + rnd.x * 3.71 + rnd.y * 2.13);
              float dist = length(frac - center);
              float radius = phase * 0.88;
              float ring = exp(-pow((dist - radius) * 9.5, 2.0)) * pow(1.0 - phase, 1.6);
              h += sin((dist - radius) * 34.0) * ring * 0.0095;
            }
          }
          return h;
        }

        // Smooth central-difference surface normal from continuous ripple heightfield
        vec3 computeWaterNormal(vec2 wp, float t) {
          float e = 0.025;
          float hL = waterHeight(wp - vec2(e, 0.0), t);
          float hR = waterHeight(wp + vec2(e, 0.0), t);
          float hD = waterHeight(wp - vec2(0.0, e), t);
          float hU = waterHeight(wp + vec2(0.0, e), t);
          return normalize(vec3((hL - hR) / (2.0 * e), 1.0, (hD - hU) / (2.0 * e)));
        }

        // Smooth ray-traced 3D DDA water reflection (single crisp primary ray + soft glossy secondary sample)
        vec3 calcRTReflection(vec3 wp, vec3 N, vec3 V, float roughness, float reflStrength) {
          if (reflStrength <= 0.01) return vec3(0.0);
          vec3 R = reflect(-V, N);
          // Smoothly lift grazing rays above floor plane to prevent hard triangular horizon wedges
          if (R.y < 0.02) {
            R.y = 0.02 + 0.02 * smoothstep(-0.3, 0.02, R.y);
            R = normalize(R);
          }

          float tHit;
          vec3 hitPos;
          vec3 hitN;
          vec4 hitCell;
          int steps = uDetail > 0.55 ? 18 : 10;
          int hit = rtTrace(wp + vec3(0.0, 0.025, 0.0), R, 26.0, steps, tHit, hitPos, hitN, hitCell);
          vec3 refl = hit != 0 ? evalRTHitRadiance(hit, hitPos, hitN, hitCell) : vec3(0.02, 0.03, 0.04);

          // Second slightly offset ray for realistic glossy roughness spread on damp concrete / rippled water
          if (uDetail > 0.55) {
            vec3 R2 = normalize(R + vec3(0.025, 0.018, -0.025) * (0.35 + roughness * 2.5));
            float tHit2; vec3 hp2; vec3 hn2; vec4 hc2;
            int hit2 = rtTrace(wp + vec3(0.0, 0.025, 0.0), R2, 24.0, 12, tHit2, hp2, hn2, hc2);
            vec3 r2 = hit2 != 0 ? evalRTHitRadiance(hit2, hp2, hn2, hc2) : refl;
            refl = mix(refl, r2, clamp(0.28 + roughness * 0.65, 0.28, 0.55));
          }

          if (uTermInt > 0.01) {
            float tTerm = (1.42 - wp.y) / max(R.y, 0.05);
            vec2 termXZ = wp.xz + R.xz * clamp(tTerm, 0.1, 14.0);
            float dT = length(termXZ - uTermPos.xz);
            refl += uTermCol * exp(-dT * 1.15) * (0.85 + uTermInt) * smoothstep(1.5, 11.0, tHit + 2.0);
          }

          // Schlick Fresnel (realistic water IOR 1.333 => F0 = 0.020)
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.0);
          float roughAtten = pow(clamp(1.0 - roughness, 0.15, 1.0), 1.5);
          float distAtten = exp(-tHit * 0.036);
          return refl * max(fresnel, 0.08) * reflStrength * roughAtten * distAtten;
        }

        // Smooth organic puddle mask using layered sine waves + soft FBM (no blocky corners)
        float puddleField(vec2 wp) {
          float s = sin(wp.x * 0.42 + 0.7) * cos(wp.y * 0.37 - 0.4) * 0.20;
          s += sin((wp.x * 0.23 - wp.y * 0.31) + 1.4) * 0.14;
          float n = fbm2(wp * 0.22);
          return n * 0.74 + (0.5 + s) * 0.26;
        }

        void main() {
          vec2 baseUv = vWorldPos.xz / uGridMetric.x + 0.5;
          float pField = puddleField(vWorldPos.xz);
          float puddle = smoothstep(0.49, 0.58, pField);
          float damp = smoothstep(0.37, 0.54, pField);
          float waterDepth = smoothstep(0.49, 0.66, pField);

          // Continuous silky rippled water normal (zero jagged facets or cell edges)
          vec3 waterN = puddle > 0.01 ? computeWaterNormal(vWorldPos.xz, uTime) : vec3(0.0, 1.0, 0.0);

          // Subtle refractive underwater distortion bends floor grout lines smoothly under ripples
          vec2 refrUv = baseUv + waterN.xz * (0.016 * waterDepth);
          vec3 texCol = texture2D(uMap, refrUv).rgb;
          vec3 nMap = texture2D(uNormalMap, refrUv).xyz * 2.0 - 1.0;
          float roughSample = texture2D(uRoughMap, refrUv).r;
          float metalSample = texture2D(uMetalMap, refrUv).r;

          vec3 concreteN = normalize(vec3(nMap.x * 0.68, 1.0, nMap.y * 0.68));
          vec3 N = normalize(mix(concreteN, waterN, puddle));

          // Ray-traced Green Blood Splatters mixing organically with Water Puddles -> animated ripples & gradual return to clear water
          float bloodMask = 0.0;
          float bloodDepth = 0.0;
          vec2 bloodGrad = vec2(0.0);
          vec2 waveGrad = vec2(0.0);
          for (int bi = 0; bi < 8; bi++) {
            vec4 bs = uBloodSpots[bi];
            if (bs.z <= 0.01) continue;
            float age = max(0.0, uTime - bs.w);
            // Flooded puddles disperse & dilute green blood back to clear water over ~13.5s; dry concrete holds longer (~17.5s)
            float lifeDur = mix(17.5, 13.5, puddle);
            if (age >= lifeDur) continue;
            float grow = smoothstep(0.0, 0.55, age);
            float mixProgress = smoothstep(0.45, 7.2, age) * puddle;
            float dissolve = 1.0 - smoothstep(lifeDur * 0.42, lifeDur, age);
            float effR = bs.z * grow * (1.0 + mixProgress * 1.05);
            vec2 rel = vWorldPos.xz - bs.xy;
            float radialDist = length(rel);

            // Expanding kinetic impact wave ring across flooded puddle / wet splatter
            float waveR = 0.14 + age * 1.38;
            float ringEnv = exp(-pow((radialDist - waveR) * 5.0, 2.0)) * exp(-age * 1.05) * (0.35 + 0.65 * puddle);
            float ringSlope = cos((radialDist - waveR) * 28.0) * ringEnv * 0.12;
            waveGrad += normalize(rel + vec2(0.0004, 0.0003)) * ringSlope;

            // Domain-warped fluid swirls showing emerald ink filaments mixing into clear water
            vec2 swirlSeed = vec2(float(bi) * 3.17, float(bi) * 1.91);
            vec2 warp = vec2(
              fbm2(rel * 2.1 + swirlSeed + vec2(uTime * 0.14, -uTime * 0.09)),
              fbm2(rel * 2.1 - swirlSeed + vec2(-uTime * 0.11, uTime * 0.13))
            );
            vec2 advect = rel * (1.65 + mixProgress * 1.15) + (warp - 0.5) * (0.42 + 1.35 * puddle) + waterN.xz * (3.2 * puddle + 0.6);
            float swirlN = fbm2(advect);
            float tendrils = smoothstep(0.34, 0.78, swirlN);
            float distB = radialDist + (swirlN - 0.50) * effR * mix(0.62, 1.48, puddle);
            float droplets = smoothstep(0.73, 0.87, vnoise(rel * 4.5 + float(bi) * 5.1)) * (1.0 - smoothstep(effR * 0.60, effR * 1.85, radialDist));
            float dilution = mix(1.0, 0.24 + 0.76 * tendrils, smoothstep(0.9, 6.0, age) * puddle);
            float cov = (smoothstep(effR, effR * 0.20, distB) * 0.98 + droplets * 0.72 + ringEnv * 0.28) * dissolve * dilution;
            bloodMask = max(bloodMask, clamp(cov, 0.0, 1.0));
            float coreD = cov * (1.0 - smoothstep(0.0, effR * 0.95, radialDist)) * dissolve;
            bloodDepth = max(bloodDepth, coreD);
            bloodGrad += normalize(rel + vec2(0.0005, 0.0003)) * cov * (0.048 + 0.036 * (1.0 - mixProgress));
          }
          if (length(waveGrad) > 0.0001) {
            waterN = normalize(vec3(waterN.x + waveGrad.x, waterN.y, waterN.z + waveGrad.y));
            N = normalize(mix(N, waterN, max(puddle, bloodMask * 0.85)));
          }

          // Smooth overlapping sine-interference caustics bent by rippled normal
          float lightHere = clamp(uTorchOn * 0.55 + uCorridorInt1 * 0.44 + uCorridorInt2 * 0.30 + uTermInt * 0.52, 0.08, 1.2);
          vec3 causticCol = vec3(0.0);
          if ((puddle > 0.06 || bloodMask > 0.05) && uDetail > 0.45) {
            vec2 cUv = vWorldPos.xz * 1.4 + waterN.xz * 1.8;
            float cR = waterCaustics(cUv + vec2(0.025, 0.0), uTime);
            float cG = waterCaustics(cUv, uTime);
            float cB = waterCaustics(cUv - vec2(0.025, 0.012), uTime);
            causticCol = vec3(cR * 0.72, cG * 0.96, cB * 1.18) * max(waterDepth, bloodDepth * 0.65);
          }

          // Beer-Lambert water absorption + concrete porosity darkening around puddles
          vec3 absorbed = exp(-waterDepth * vec3(1.6, 0.85, 0.55));
          vec3 baseFloorAlbedo = texCol * mix(1.0, 0.28, damp * 0.55);
          vec3 clearWaterAlbedo = baseFloorAlbedo * absorbed * 0.62;
          vec3 albedo = mix(baseFloorAlbedo, clearWaterAlbedo, puddle);
          albedo += causticCol * 0.18 * lightHere;

          float roughness = mix(roughSample, 0.016, puddle);
          roughness = mix(roughness, 0.16, damp * (1.0 - puddle) * 0.65);
          float metalness = mix(metalSample, 0.04, puddle);

          // Blend Green Blood Depth Absorption, Wet Liquid Meniscus Normals & Water Mixing Plumes
          if (bloodMask > 0.005) {
            vec3 bloodN = normalize(mix(waterN, normalize(vec3(bloodGrad.x + waveGrad.x + waterN.x * 1.2, 1.0, bloodGrad.y + waveGrad.y + waterN.z * 1.2)), bloodMask));
            N = normalize(mix(N, bloodN, bloodMask));
            vec3 bloodAbsorb = exp(-bloodDepth * 2.9 * vec3(3.6, 0.34, 2.8));
            vec3 coreEmerald = mix(vec3(0.06, 0.64, 0.14), vec3(0.014, 0.18, 0.036), clamp(bloodDepth * 1.35, 0.0, 1.0));
            vec3 diluteWater = mix(coreEmerald, clearWaterAlbedo * vec3(0.55, 1.18, 0.62), puddle * 0.52);
            albedo = mix(albedo, mix(albedo * bloodAbsorb, diluteWater, 0.80), bloodMask);
            albedo += vec3(0.08, 0.56, 0.15) * causticCol * bloodMask * 0.85 * lightHere;
            roughness = mix(roughness, 0.016, bloodMask * 0.96);
            metalness = mix(metalness, 0.06, bloodMask);
          }

          vec3 V = normalize(cameraPosition - vWorldPos);
          float liquidMask = max(puddle, bloodMask);
          float ndvFloor = max(dot(N, V), 0.0);
          float fresnelFloor = 0.024 + 0.976 * pow(1.0 - ndvFloor, 4.0);

          // Hybrid Planar Mirror Reflections (actual 3D sprites, soldiers, banners, crates, lights) + Ray-Traced 3D DDA Reflections
          float tileSheen = smoothstep(0.54, 0.16, roughSample) * 0.38;
          float reflMask = mix(tileSheen, 1.34, max(puddle, bloodMask * 1.06));
          vec3 rtRefl = (uDetail > 0.4 || puddle > 0.08 || bloodMask > 0.05) ? calcRTReflection(vWorldPos, N, V, roughness, reflMask) : vec3(0.0);
          vec3 planarRefl = vec3(0.0);
          if (uHasPlanar > 0.5 && (uDetail > 0.4 || liquidMask > 0.04)) {
            vec2 screenUv = (vClipPos.xy / max(0.0001, vClipPos.w)) * 0.5 + 0.5;
            vec2 planarDistort = N.xz * mix(0.014, 0.068, liquidMask);
            vec2 planarUv = clamp(vec2(screenUv.x + planarDistort.x, 1.0 - screenUv.y - planarDistort.y), vec2(0.004), vec2(0.996));
            vec3 pSmp = texture2D(uPlanarTex, planarUv).rgb;
            if (roughness > 0.05) {
              float blurR = clamp(roughness * 0.016, 0.001, 0.008);
              pSmp = pSmp * 0.5 + 0.25 * (
                texture2D(uPlanarTex, clamp(planarUv + vec2(blurR, 0.0), vec2(0.004), vec2(0.996))).rgb +
                texture2D(uPlanarTex, clamp(planarUv - vec2(blurR, 0.0), vec2(0.004), vec2(0.996))).rgb
              );
            }
            vec3 pLin = pow(max(pSmp, vec3(0.0)), vec3(2.2));
            vec3 bloodMirrorTint = mix(vec3(1.0), vec3(0.60, 1.10, 0.68), bloodMask * 0.62);
            planarRefl = pLin * bloodMirrorTint * max(fresnelFloor, 0.14) * reflMask * mix(0.50, 1.16, liquidMask);
          }
          vec3 hybridRefl = mix(rtRefl, planarRefl * 0.84 + rtRefl * 0.36, uHasPlanar);

          // Sharp organic specular sparkles on water ripples & wet blood pools (Fresnel IOR ~1.36)
          vec3 Ltorch = normalize(uTorchPos - vWorldPos);
          vec3 Htorch = normalize(Ltorch + V);
          float rippleGlint = pow(max(dot(N, Htorch), 0.0), 210.0) * uTorchOn * liquidMask * 1.85;
          vec3 Lcor = normalize(uCorridorPos1 - vWorldPos);
          vec3 Hcor = normalize(Lcor + V);
          float corGlint = pow(max(dot(N, Hcor), 0.0), 140.0) * uCorridorInt1 * liquidMask * 0.68;
          vec3 Lemerg = normalize(uEmergencyPos - vWorldPos);
          vec3 Hemerg = normalize(Lemerg + V);
          float emergGlint = pow(max(dot(N, Hemerg), 0.0), 120.0) * uEmergencyInt * liquidMask * 0.32;

          vec3 emissiveBloom = hybridRefl
            + causticCol * 0.10 * lightHere
            + vec3(0.95, 0.98, 1.0) * rippleGlint
            + uCorridorCol1 * corGlint
            + vec3(1.0, 0.12, 0.12) * emergGlint;

          vec3 col = evalAllLights(vWorldPos, N, albedo, roughness, metalness, 1.0, max(puddle * 0.85, bloodMask * 0.72), mix(0.85, 2.05, liquidMask), emissiveBloom);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
  }

  function createWallShaderMaterial(wallTex, wallMaps, uniforms) {
    wallTex.wrapS = wallTex.wrapT = T.RepeatWrapping;
    return new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uMap: { value: wallTex },
        uNormalMap: { value: wallMaps.normalTex },
        uRoughMap: { value: wallMaps.roughTex },
        uMetalMap: { value: wallMaps.metalTex }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vec4 localPos = vec4(position, 1.0);
          vec3 localNorm = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNorm = mat3(instanceMatrix) * localNorm;
          #endif
          vec4 wp = modelMatrix * localPos;
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform sampler2D uNormalMap;
        uniform sampler2D uRoughMap;
        uniform sampler2D uMetalMap;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE}
        ${GLSL_LIGHTING}

        void main() {
          vec3 nAbs = abs(vWorldNormal);
          vec2 wUv = nAbs.x > 0.5 ? vec2(vWorldPos.z, vWorldPos.y) : vec2(vWorldPos.x, vWorldPos.y);
          wUv = wUv / vec2(3.8, 3.6);
          vec3 texCol = texture2D(uMap, wUv).rgb;
          vec3 nMap = texture2D(uNormalMap, wUv).xyz * 2.0 - 1.0;
          float roughSample = texture2D(uRoughMap, wUv).r;
          float metalSample = texture2D(uMetalMap, wUv).r;

          float horiz = nAbs.x > 0.5 ? vWorldPos.z : vWorldPos.x;
          float streakNoise = fbm2(vec2(horiz * 1.45, vWorldPos.y * 0.22));
          float dripMask = smoothstep(0.56, 0.80, streakNoise);
          float heightFade = smoothstep(3.1, 0.15, vWorldPos.y) * 0.72 + smoothstep(2.4, 3.6, vWorldPos.y) * 0.42;
          float wetness = clamp(dripMask * heightFade, 0.0, 1.0);

          vec3 tangent = nAbs.x > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
          vec3 bitangent = vec3(0.0, 1.0, 0.0);
          vec3 N = normalize(vWorldNormal + (tangent * nMap.x + bitangent * nMap.y) * mix(0.36, 0.16, wetness));

          // World-space macro concrete weathering breaks up cell-to-cell repetition
          float macroVar = 0.86 + 0.26 * fbm2(vec2(horiz * 0.21, vWorldPos.y * 0.16));
          float lowerMask = smoothstep(0.95, 0.0, vWorldPos.y) * wetness;
          float caust = (lowerMask > 0.02 && uDetail > 0.6) ? waterCaustics(vec2(horiz * 1.25, vWorldPos.y * 1.6), uTime) * lowerMask : 0.0;

          vec3 albedo = texCol * macroVar * mix(1.0, 0.54, wetness);
          float roughness = mix(roughSample, 0.16, wetness);
          float metalness = mix(metalSample, 0.05, wetness);
          float ao = calcGridAO(vWorldPos);
          vec3 causticBounce = vec3(0.12, 0.22, 0.28) * caust * 0.12 * (uTorchOn * 0.7 + uCorridorInt1 * 0.3);

          vec3 col = evalAllLights(vWorldPos, N, albedo, roughness, metalness, ao, wetness * 0.20, mix(0.65, 1.25, wetness), causticBounce);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
  }

  function createBloodWallShaderMaterial(bloodTex, uniforms) {
    return new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uBloodMap: { value: bloodTex }
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: T.DoubleSide,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uBloodMap;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;
        ${GLSL_NOISE}
        ${GLSL_LIGHTING}

        void main() {
          vec4 smp = texture2D(uBloodMap, vUv);
          float wallSpan = vWorldPos.x + vWorldPos.z;
          // Animated downward gravity drip streaks in world-space Y (works at any splatter rotation!)
          float vein = smoothstep(0.60, 0.86, fbm2(vec2(wallSpan * 5.4, vWorldPos.y * 1.8 + uTime * 0.16)));
          float centerBand = smoothstep(0.48, 0.12, length(vUv - 0.5));
          float alpha = clamp(smp.a + vein * centerBand * 0.42, 0.0, 1.0);
          if (alpha < 0.04) discard;
          vec3 N = normalize(vWorldNormal);
          // Micro-drip gravity normal tilt & Beer-Lambert optical thickness in center
          float depth = clamp(alpha * 1.45, 0.0, 1.0);
          vec3 perturb = vec3((fbm2(vUv * 6.0) - 0.5) * 0.24, -0.22 * depth, (fbm2(vUv * 6.0 + 4.1) - 0.5) * 0.24);
          N = normalize(N + perturb * 0.38);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = max(dot(N, V), 0.0);
          float fresnel = 0.024 + 0.976 * pow(1.0 - ndv, 4.0);
          vec3 baseCol = mix(vec3(0.06, 0.62, 0.14), smp.rgb, clamp(smp.a * 1.2, 0.0, 1.0));
          vec3 deepPigment = mix(baseCol, vec3(0.015, 0.18, 0.036), depth * 0.55);
          float ao = calcGridAO(vWorldPos);
          // Wet glossy Fresnel sheen from flashlight & corridor fixtures + full ray-traced shadows!
          vec3 sheen = (vec3(0.9, 1.0, 0.92) * uTorchOn * 0.20 + uCorridorCol1 * uCorridorInt1 * 0.10 + vec3(1.0, 0.1, 0.1) * uEmergencyInt * 0.10) * fresnel;
          vec3 col = evalAllLights(vWorldPos, N, deepPigment, 0.045, 0.05, ao, 0.48, 1.95, sheen);
          gl_FragColor = vec4(col, alpha * 0.94);
        }
      `
    });
  }

  function createCeilShaderMaterial(uniforms) {
    return new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        ${GLSL_NOISE}
        ${GLSL_LIGHTING}
        void main() {
          vec2 g = abs(fract(vWorldPos.xz * 0.5) - 0.5);
          float seam = smoothstep(0.45, 0.49, max(g.x, g.y));
          float damp = smoothstep(0.5, 0.78, fbm2(vWorldPos.xz * 0.3));
          vec3 albedo = mix(vec3(0.14, 0.16, 0.19), vec3(0.05, 0.06, 0.08), seam);
          albedo *= mix(1.0, 0.65, damp);
          float ao = calcGridAO(vWorldPos) * (1.0 - seam * 0.35);
          vec3 col = evalAllLights(vWorldPos, vec3(0.0, -1.0, 0.0), albedo, mix(0.80, 0.26, damp), 0.12, ao, 0.0, 0.65, vec3(0.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
  }

  function createWaterDropsSystem(uniforms, count = 210) {
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 22;
      positions[i * 3 + 1] = Math.random() * 3.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 22;
      speeds[i] = 4.2 + Math.random() * 3.2;
    }
    const geo = new T.BufferGeometry();
    const attr = new T.BufferAttribute(positions, 3);
    attr.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position', attr);

    const mat = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        uniform float uTorchOn;
        uniform vec3 uTorchPos;
        uniform vec3 uTorchDir;
        uniform vec3 uCorridorPos1;
        uniform float uCorridorInt1;
        uniform float uCorridorDist1;
        uniform vec3 uCorridorPos2;
        uniform float uCorridorInt2;
        uniform float uCorridorDist2;
        varying float vAlpha;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp;
          gl_Position = projectionMatrix * mv;
          float distCam = max(0.8, -mv.z);
          gl_PointSize = clamp(24.0 / distCam, 2.0, 10.0);

          float lit = 0.05;
          if (uTorchOn > 0.5) {
            vec3 toD = wp.xyz - uTorchPos;
            float dt = length(toD);
            float spot = smoothstep(0.82, 0.96, dot(toD / max(dt, 0.001), normalize(uTorchDir)));
            lit += spot * (1.0 / (1.0 + 0.08 * dt * dt)) * 1.4;
          }
          if (uCorridorInt1 > 0.01) {
            float d1 = length(wp.xyz - uCorridorPos1);
            lit += clamp(1.0 - d1 / uCorridorDist1, 0.0, 1.0) * 0.65;
          }
          if (uCorridorInt2 > 0.01) {
            float d2 = length(wp.xyz - uCorridorPos2);
            lit += clamp(1.0 - d2 / uCorridorDist2, 0.0, 1.0) * 0.65;
          }
          vAlpha = clamp(lit, 0.04, 0.92) * smoothstep(22.0, 4.0, distCam);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          // Crisp elongated falling water droplet streak with bright leading specular bead
          p.x *= 4.6;
          float d = length(p);
          float core = smoothstep(0.5, 0.06, d);
          if (core < 0.02) discard;
          float headBead = smoothstep(0.24, 0.0, length(p - vec2(0.0, 0.22)));
          float tailFade = smoothstep(-0.48, 0.20, p.y);
          vec3 col = mix(vec3(0.58, 0.80, 1.0), vec3(1.0, 1.0, 1.0), headBead);
          gl_FragColor = vec4(col, (core * tailFade * 0.75 + headBead * 0.55) * vAlpha);
        }
      `
    });

    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    return { points, positions, speeds, attr, count };
  }

  function createDustMotesSystem(uniforms, count = 120) {
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.25 + Math.random() * 3.0;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
      phases[i] = Math.random() * 6.28;
    }
    const geo = new T.BufferGeometry();
    const attr = new T.BufferAttribute(positions, 3);
    attr.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position', attr);

    const mat = new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        uniform float uTorchOn;
        uniform vec3 uTorchPos;
        uniform vec3 uTorchDir;
        varying float vAlpha;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp;
          gl_Position = projectionMatrix * mv;
          float distCam = max(0.8, -mv.z);
          gl_PointSize = clamp(16.0 / distCam, 1.5, 5.5);

          float lit = 0.0;
          if (uTorchOn > 0.5) {
            vec3 toM = wp.xyz - uTorchPos;
            float dm = length(toM);
            float spot = smoothstep(0.86, 0.97, dot(toM / max(dm, 0.001), normalize(uTorchDir)));
            lit = spot * smoothstep(14.0, 1.5, dm) * 0.42;
          }
          vAlpha = lit * smoothstep(0.6, 2.0, distCam);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float soft = smoothstep(0.5, 0.0, d);
          if (soft < 0.02 || vAlpha < 0.01) discard;
          gl_FragColor = vec4(0.95, 0.92, 0.84, soft * vAlpha);
        }
      `
    });

    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    return { points, positions, phases, attr, count };
  }

  /* ========================================================================
     Build Entire Randomized 3D Building in Three.js Scene
     Uses custom GLSL wet/ripple/damp-concrete shaders + pooled lights.
     ======================================================================== */
  function disposeBuildingWorld(world) {
    if (!world || !world.group) return;
    const shared = sharedEnemyAssets ? new Set(Object.values(sharedEnemyAssets)) : new Set();
    const bp = window._sharedBunkerPBR;
    if (bp) {
      [bp.steelMat, bp.frameMat, bp.ledClosedMat, bp.ledOpenMat, bp.map, bp.normalMap, bp.roughnessMap, bp.metalnessMap].forEach((x) => {
        if (x) shared.add(x);
      });
    }
    world.group.traverse((obj) => {
      if (obj.userData && obj.userData.sharedAsset) return;
      if (obj.geometry && !shared.has(obj.geometry)) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || shared.has(m)) continue;
        if (m.map && m.map !== sharedBloomTex && m.map !== sharedShadowTex && !shared.has(m.map)) m.map.dispose();
        if (m.normalMap && !shared.has(m.normalMap)) m.normalMap.dispose();
        if (m.roughnessMap && !shared.has(m.roughnessMap)) m.roughnessMap.dispose();
        if (m.metalnessMap && !shared.has(m.metalnessMap)) m.metalnessMap.dispose();
        if (m.uniforms) {
          if (m.uniforms.uMap && m.uniforms.uMap.value) m.uniforms.uMap.value.dispose();
          if (m.uniforms.uNormalMap && m.uniforms.uNormalMap.value) m.uniforms.uNormalMap.value.dispose();
          if (m.uniforms.uRoughMap && m.uniforms.uRoughMap.value) m.uniforms.uRoughMap.value.dispose();
          if (m.uniforms.uMetalMap && m.uniforms.uMetalMap.value) m.uniforms.uMetalMap.value.dispose();
        }
        m.dispose();
      }
    });
  }

  function buildBuildingWorld(bld, sharedUniforms) {
    const group = new T.Group();
    const tex = createArchitecturalTextures();
    const uniforms = sharedUniforms || createWorldUniforms();

    // Update grid occupancy texture for AO & soft architectural wall shadows
    if (uniforms.uGridTex.value) uniforms.uGridTex.value.dispose();
    uniforms.uGridTex.value = createGridTexture(bld);
    uniforms.uGridDim.value.set(bld.COLS, bld.ROWS);
    uniforms.uGridMetric.value.set(bld.CELL, bld.WALL_H);

    // Anisotropic filtering eliminates grazing moiré shimmer on concrete walls & tiled floors
    [tex.wallTex, tex.floorTex, tex.wallMaps.normalTex, tex.floorMaps.normalTex, tex.crateTex, tex.crateMaps.normalTex].forEach((tx) => {
      if (tx) tx.anisotropy = 4;
    });
    const wallMat = createWallShaderMaterial(tex.wallTex, tex.wallMaps, uniforms);

    tex.floorTex.wrapS = tex.floorTex.wrapT = T.RepeatWrapping;
    tex.floorTex.repeat.set(bld.COLS, bld.ROWS);
    const floorMat = createFloorShaderMaterial(tex.floorTex, tex.floorMaps, uniforms);
    const ceilMat = createCeilShaderMaterial(uniforms);

    const totalW = bld.COLS * bld.CELL;
    const totalD = bld.ROWS * bld.CELL;

    // Floor, hardware ShadowMaterial catcher (for soldiers, crates, doors, desks!) & Ceiling planes
    const floorGeo = new T.PlaneGeometry(totalW, totalD);
    const floor = new T.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);

    const shadowFloorMat = new T.ShadowMaterial({ opacity: 0.46, transparent: true, depthWrite: false });
    const shadowCatcher = new T.Mesh(floorGeo, shadowFloorMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.008;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.renderOrder = 1;
    group.add(shadowCatcher);

    const ceil = new T.Mesh(new T.PlaneGeometry(totalW, totalD), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = bld.WALL_H;
    group.add(ceil);

    // Instanced walls (one draw call for all grid WALL cells!)
    const wallCells = [];
    for (let r = 0; r < bld.ROWS; r++) {
      for (let c = 0; c < bld.COLS; c++) {
        if (bld.grid[r][c] === bld.WALL) wallCells.push([r, c]);
      }
    }

    const wallGeo = new T.BoxGeometry(bld.CELL, bld.WALL_H, bld.CELL);
    const wallInst = new T.InstancedMesh(wallGeo, wallMat, wallCells.length);
    const dummy = new T.Object3D();
    wallCells.forEach(([r, c], idx) => {
      const p = bld.cellToWorld(r, c);
      dummy.position.set(p.x, bld.WALL_H / 2, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wallInst.setMatrixAt(idx, dummy.matrix);
    });
    wallInst.instanceMatrix.needsUpdate = true;
    wallInst.computeBoundingSphere();
    group.add(wallInst);

    // 3D Architectural Structural Pilasters & Overhead Steel Conduit Beams (InstancedMesh)
    const trimMat = new T.MeshStandardMaterial({
      color: 0x3b4452,
      normalMap: tex.wallMaps.normalTex,
      roughnessMap: tex.wallMaps.roughTex,
      roughness: 0.62,
      metalness: 0.32
    });
    const pilasterSpots = [];
    const beamSpots = [];
    for (let r = 1; r < bld.ROWS - 1; r++) {
      for (let c = 1; c < bld.COLS - 1; c++) {
        if (bld.grid[r][c] === bld.WALL) continue;
        if (bld.grid[r][c] === bld.HALL && (r + c) % 2 === 0) {
          const horizHall = bld.grid[r][c - 1] !== bld.WALL || bld.grid[r][c + 1] !== bld.WALL;
          beamSpots.push({ r, c, horiz: horizHall });
        }
        if (bld.grid[r - 1][c] === bld.WALL && bld.grid[r][c - 1] === bld.WALL) pilasterSpots.push([r, c, -1, -1]);
        if (bld.grid[r + 1][c] === bld.WALL && bld.grid[r][c + 1] === bld.WALL) pilasterSpots.push([r, c, 1, 1]);
      }
    }
    if (pilasterSpots.length) {
      const pilGeo = new T.BoxGeometry(0.36, bld.WALL_H, 0.36);
      const pilInst = new T.InstancedMesh(pilGeo, trimMat, pilasterSpots.length);
      pilasterSpots.forEach(([r, c, dr, dc], i) => {
        const p = bld.cellToWorld(r, c);
        dummy.position.set(p.x + dc * (bld.CELL * 0.44), bld.WALL_H / 2, p.z + dr * (bld.CELL * 0.44));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pilInst.setMatrixAt(i, dummy.matrix);
      });
      pilInst.instanceMatrix.needsUpdate = true;
      pilInst.computeBoundingSphere();
      group.add(pilInst);
    }
    if (beamSpots.length) {
      const beamGeo = new T.BoxGeometry(bld.CELL, 0.22, 0.24);
      const beamInst = new T.InstancedMesh(beamGeo, trimMat, beamSpots.length);
      beamSpots.forEach(({ r, c, horiz }, i) => {
        const p = bld.cellToWorld(r, c);
        dummy.position.set(p.x, bld.WALL_H - 0.11, p.z);
        dummy.rotation.set(0, horiz ? Math.PI / 2 : 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        beamInst.setMatrixAt(i, dummy.matrix);
      });
      beamInst.instanceMatrix.needsUpdate = true;
      beamInst.computeBoundingSphere();
      group.add(beamInst);
    }

    // Interior cover props with full PBR maps (calibrated metalness for direct + flashlight illumination without blacking out)
    const crateMat = new T.MeshStandardMaterial({
      map: tex.crateTex,
      normalMap: tex.crateMaps.normalTex,
      roughnessMap: tex.crateMaps.roughTex,
      metalnessMap: tex.crateMaps.metalTex,
      color: 0xe6ebe0,
      roughness: 0.72,
      metalness: 0.28
    });
    const crateLidMat = new T.MeshStandardMaterial({
      map: tex.crateTex,
      normalMap: tex.crateMaps.normalTex,
      roughnessMap: tex.crateMaps.roughTex,
      metalnessMap: tex.crateMaps.metalTex,
      color: 0xf4f7ef,
      roughness: 0.66,
      metalness: 0.30
    });
    const crateMetalMat = new T.MeshStandardMaterial({
      color: 0x778390,
      normalMap: tex.rackMaps.normalTex,
      roughness: 0.40,
      metalness: 0.46
    });
    const ammoCaseMat = new T.MeshStandardMaterial({
      color: 0x5c6750,
      normalMap: tex.crateMaps.normalTex,
      roughnessMap: tex.crateMaps.roughTex,
      roughness: 0.62,
      metalness: 0.22
    });
    const rackMat = new T.MeshStandardMaterial({
      map: tex.rackTex,
      normalMap: tex.rackMaps.normalTex,
      roughnessMap: tex.rackMaps.roughTex,
      metalnessMap: tex.rackMaps.metalTex,
      color: 0xd0dae6,
      roughness: 0.56,
      metalness: 0.42
    });
    const pillarMat = new T.MeshStandardMaterial({
      map: tex.wallTex,
      normalMap: tex.wallMaps.normalTex,
      roughnessMap: tex.wallMaps.roughTex,
      metalnessMap: tex.wallMaps.metalTex,
      roughness: 0.78,
      metalness: 0.18
    });

    const unitBoxGeo = new T.BoxGeometry(1, 1, 1);
    const buildMilitaryCrate = (pr, idx) => {
      const cg = new T.Group();
      cg.position.set(pr.x, 0, pr.z);
      cg.rotation.y = ((idx % 3) - 1) * 0.14;

      // Ribbed main cargo hull
      const body = new T.Mesh(unitBoxGeo, crateMat);
      body.scale.set(pr.w * 0.93, pr.h * 0.72, pr.d * 0.93);
      body.position.y = pr.h * 0.36;
      body.castShadow = true;
      body.receiveShadow = true;
      cg.add(body);

      // Recessed dark gasket seam under lid
      const seam = new T.Mesh(unitBoxGeo, trimMat);
      seam.scale.set(pr.w * 0.95, pr.h * 0.05, pr.d * 0.95);
      seam.position.y = pr.h * 0.725;
      cg.add(seam);

      // Overhanging tactical lid
      const lid = new T.Mesh(unitBoxGeo, crateLidMat);
      lid.scale.set(pr.w * 1.0, pr.h * 0.22, pr.d * 1.0);
      lid.position.y = pr.h * 0.84;
      lid.castShadow = true;
      lid.receiveShadow = true;
      cg.add(lid);

      // Four steel vertical corner bumper posts
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      for (const [cx, cz] of corners) {
        const post = new T.Mesh(unitBoxGeo, crateMetalMat);
        post.scale.set(0.095, pr.h * 0.94, 0.095);
        post.position.set(cx * (pr.w * 0.455), pr.h * 0.47, cz * (pr.d * 0.455));
        cg.add(post);
      }

      // Front & rear steel cam-latches + side grab bars
      for (const side of [-1, 1]) {
        for (const lx of [-0.24, 0.24]) {
          const latch = new T.Mesh(unitBoxGeo, crateMetalMat);
          latch.scale.set(0.08, 0.17, 0.045);
          latch.position.set(lx * pr.w, pr.h * 0.70, side * (pr.d * 0.505));
          cg.add(latch);
        }
        const handle = new T.Mesh(unitBoxGeo, crateMetalMat);
        handle.scale.set(0.05, 0.06, 0.26);
        handle.position.set(side * (pr.w * 0.49), pr.h * 0.46, 0);
        cg.add(handle);
      }

      // Stacked smaller olive 5.56mm ammo box on top of alternating crates
      if (idx % 2 === 1) {
        const ammo = new T.Mesh(unitBoxGeo, ammoCaseMat);
        ammo.scale.set(0.56, 0.26, 0.34);
        ammo.position.set(0.12, pr.h * 0.95 + 0.13, -0.08);
        ammo.rotation.y = 0.26;
        ammo.castShadow = true;
        ammo.receiveShadow = true;
        cg.add(ammo);

        const ammoLid = new T.Mesh(unitBoxGeo, crateMetalMat);
        ammoLid.scale.set(0.59, 0.05, 0.37);
        ammoLid.position.set(0.12, pr.h * 0.95 + 0.265, -0.08);
        ammoLid.rotation.y = 0.26;
        cg.add(ammoLid);
      }

      cg.add(createContactShadow(pr.w * 1.45, pr.d * 1.45, 0.58));
      group.add(cg);
    };

    let crateCounter = 0;
    for (const pr of bld.props) {
      if (pr.kind === 'crate') {
        buildMilitaryCrate(pr, crateCounter++);
      } else {
        const mat = pr.kind === 'rack' ? rackMat : pillarMat;
        const mesh = new T.Mesh(unitBoxGeo, mat);
        mesh.scale.set(pr.w, pr.h, pr.d);
        mesh.position.set(pr.x, pr.h / 2, pr.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        const ps = createContactShadow(pr.w * 1.42, pr.d * 1.42, 0.54);
        ps.position.set(pr.x, 0.014, pr.z);
        group.add(ps);
      }
    }

    // 3D Fluorescent Tube Ceiling Fixtures + Emissive Bloom Halos (Lobby & lit Hallways only; rooms stay pitch black)
    const housingGeo = new T.BoxGeometry(1.52, 0.08, 0.30);
    const housingMat = new T.MeshStandardMaterial({ color: 0x49535f, roughness: 0.44, metalness: 0.38 });
    const tubeGeo = new T.CylinderGeometry(0.024, 0.024, 1.38, 8);
    tubeGeo.rotateZ(Math.PI / 2);
    const warmTubeMat = new T.MeshBasicMaterial({ color: 0xfff0d4 });
    const fluorTubeMat = new T.MeshBasicMaterial({ color: 0xe8f9ff });
    const corridorBlooms = [];

    for (const cl of bld.corridorLights) {
      const isWarm = cl.color === 0xffdfad || cl.color === 0xffb347;
      const cell = bld.worldToCell(cl.x, cl.z);
      const horizHall = bld.grid[cell.r] && bld.grid[cell.r][cell.c - 1] !== bld.WALL && bld.grid[cell.r][cell.c + 1] !== bld.WALL;
      const yaw = horizHall ? 0 : Math.PI / 2;

      const fixGroup = new T.Group();
      fixGroup.position.set(cl.x, bld.WALL_H - 0.05, cl.z);
      fixGroup.rotation.y = yaw;

      const housing = new T.Mesh(housingGeo, housingMat);
      fixGroup.add(housing);

      const tubeMat = isWarm ? warmTubeMat : fluorTubeMat;
      for (const tz of [-0.075, 0.075]) {
        const tube = new T.Mesh(tubeGeo, tubeMat);
        tube.position.set(0, -0.045, tz);
        fixGroup.add(tube);
      }
      group.add(fixGroup);

      // Core intense linear bloom + wide ambient ceiling bloom sprite
      const op1 = isWarm ? 0.56 : 0.62;
      const innerBloom = createBloomSprite(cl.color, 1.0, op1);
      innerBloom.scale.set(horizHall ? 2.8 : 1.3, 1.05, 1);
      innerBloom.position.set(cl.x, bld.WALL_H - 0.14, cl.z);
      group.add(innerBloom);

      const op2 = isWarm ? 0.24 : 0.26;
      const outerBloom = createBloomSprite(cl.color, 1.0, op2);
      outerBloom.scale.set(4.6, 2.3, 1);
      outerBloom.position.set(cl.x, bld.WALL_H - 0.24, cl.z);
      group.add(outerBloom);
      corridorBlooms.push({ inner: innerBloom, outer: outerBloom, op1, op2 });
    }

    // Wall/Ceiling Blinking Red Emergency Strobe Beacons (activated automatically during Voltage Surge & Blackout!)
    const emergencyBeacons = [];
    const emBaseGeo = new T.BoxGeometry(0.24, 0.08, 0.24);
    const emLensGeo = new T.CylinderGeometry(0.075, 0.09, 0.12, 10);
    const lobbyPtE = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
    const emCoords = [{ x: lobbyPtE.x, z: lobbyPtE.z - 4.2 }];
    for (let i = 0; i < bld.corridorLights.length; i += 2) {
      const cl = bld.corridorLights[i];
      if (Math.hypot(cl.x - lobbyPtE.x, cl.z - lobbyPtE.z) > 3.5) {
        emCoords.push({ x: cl.x + 0.65, z: cl.z });
      }
    }
    emCoords.forEach((ec, ei) => {
      const eg = new T.Group();
      eg.position.set(ec.x, bld.WALL_H - 0.06, ec.z);
      const baseM = new T.Mesh(emBaseGeo, housingMat);
      eg.add(baseM);
      const lensMat = new T.MeshBasicMaterial({ color: 0x3b0d0d });
      const lensM = new T.Mesh(emLensGeo, lensMat);
      lensM.position.y = -0.09;
      eg.add(lensM);
      const emBloom = createBloomSprite(0xff1e1e, 3.1, 0.0);
      emBloom.position.y = -0.18;
      emBloom.visible = false;
      eg.add(emBloom);
      group.add(eg);
      emergencyBeacons.push({
        x: ec.x,
        y: bld.WALL_H - 0.28,
        z: ec.z,
        phase: ei * 0.95,
        lensMat,
        bloom: emBloom
      });
    });

    // COD-style Environmental Wall Details: Twin Conduit Pipes, Doorway Hazard Lintels, Project Header Signs, Breaker Boxes, Fire Extinguishers
    const conduitMat = new T.MeshStandardMaterial({
      color: 0x6f7a87,
      roughness: 0.40,
      metalness: 0.45
    });
    const hazardMat = new T.MeshStandardMaterial({
      map: tex.hazardTex,
      roughness: 0.52,
      metalness: 0.16
    });
    const breakerMat = new T.MeshStandardMaterial({
      map: tex.breakerTex,
      normalMap: tex.rackMaps.normalTex,
      roughness: 0.48,
      metalness: 0.32
    });
    const extinguisherMat = new T.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.28,
      metalness: 0.32
    });

    // 1) Doorway steel trim + diagonal hazard lintel beams + illuminated Project doorway header signs
    const lintelGeo = new T.BoxGeometry(bld.CELL, 0.22, 0.16);
    const jambGeo = new T.BoxGeometry(0.14, 2.98, 0.16);
    const headerBackGeo = new T.BoxGeometry(1.88, 0.50, 0.08);
    const headerFaceGeo = new T.PlaneGeometry(1.78, 0.44);
    const beaconGeo = new T.CylinderGeometry(0.06, 0.075, 0.14, 10);
    const beaconMat = new T.MeshBasicMaterial({ color: 0xff3b3b });
    const nightBeacons = [];
    for (const rm of bld.rooms) {
      if (rm.type === bld.LOBBY) continue;
      for (const door of rm.doors) {
        const hallPos = bld.cellToWorld(door.r, door.c);
        const inPos = bld.cellToWorld(door.inR, door.inC);
        const dr = door.inR - door.r;
        const dc = door.inC - door.c;
        const doorX = (hallPos.x + inPos.x) * 0.5;
        const doorZ = (hallPos.z + inPos.z) * 0.5;
        const yaw = Math.atan2(-dc, -dr);

        const frame = new T.Group();
        frame.position.set(doorX, 0, doorZ);
        frame.rotation.y = yaw;

        const lintel = new T.Mesh(lintelGeo, hazardMat);
        lintel.position.set(0, 2.86, 0);
        frame.add(lintel);

        for (const sx of [-1, 1]) {
          const jamb = new T.Mesh(jambGeo, housingMat);
          jamb.position.set(sx * (bld.CELL * 0.5 - 0.07), 1.49, 0);
          frame.add(jamb);
        }

        if (rm.type === bld.PROJECT_ROOM && rm.project) {
          const signBack = new T.Mesh(headerBackGeo, housingMat);
          signBack.position.set(0, 3.24, 0.05);
          frame.add(signBack);

          const hTex = makeDoorHeaderTexture(rm.project.name, rm.project.accent);
          const signFace = new T.Mesh(headerFaceGeo, new T.MeshBasicMaterial({ map: hTex }));
          signFace.position.set(0, 3.24, 0.095);
          frame.add(signFace);

          const hBloom = createBloomSprite(0xc8f0ff, 1.0, 0.22);
          hBloom.scale.set(2.5, 0.85, 1);
          hBloom.position.set(0, 3.24, 0.16);
          frame.add(hBloom);
        } else if (rm.type === bld.DARK_ROOM) {
          // Night Training Area landmark: strobing red emergency doorway beacon
          const bMesh = new T.Mesh(beaconGeo, beaconMat);
          bMesh.position.set(0, 3.08, 0.06);
          frame.add(bMesh);
          const bBloom = createBloomSprite(0xff3b3b, 1.25, 0.38);
          bBloom.position.set(0, 3.08, 0.16);
          frame.add(bBloom);
          nightBeacons.push({ bloom: bBloom, phase: nightBeacons.length * 1.4 });
        }
        group.add(frame);
      }
    }

    // 2) Twin horizontal steel conduit pipes along hallway walls (single InstancedMesh draw call)
    const pipeSpots = [];
    const wallProps = [];
    const arrowKeys = new Set(bld.corridorArrows.map((a) => `${Math.round(a.x)},${Math.round(a.z)}`));
    const wallDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let r = 1; r < bld.ROWS - 1; r++) {
      for (let c = 1; c < bld.COLS - 1; c++) {
        const cell = bld.grid[r][c];
        if (cell !== bld.HALL && cell !== bld.LOBBY) continue;
        const hp = bld.cellToWorld(r, c);
        for (const [dr, dc] of wallDirs) {
          if (bld.grid[r + dr][c + dc] !== bld.WALL) continue;
          const wx = hp.x + dc * (bld.CELL * 0.5 - 0.04);
          const wz = hp.z + dr * (bld.CELL * 0.5 - 0.04);
          const alongZ = dc !== 0;
          pipeSpots.push({ x: wx, y: 2.66, z: wz, alongZ });
          pipeSpots.push({ x: wx, y: 2.75, z: wz, alongZ });

          if (cell === bld.HALL && ((r * 3 + c * 5 + Math.abs(dr) * 2) % 7 === 0) && wallProps.length < 9) {
            const k = `${Math.round(wx)},${Math.round(wz)}`;
            if (!arrowKeys.has(k)) {
              wallProps.push({ x: wx, z: wz, nx: -dc, nz: -dr });
            }
          }
        }
      }
    }
    if (pipeSpots.length) {
      const pipeGeo = new T.CylinderGeometry(0.028, 0.028, bld.CELL, 6);
      pipeGeo.rotateZ(Math.PI / 2);
      const pipeInst = new T.InstancedMesh(pipeGeo, conduitMat, pipeSpots.length);
      pipeSpots.forEach((ps, i) => {
        dummy.position.set(ps.x, ps.y, ps.z);
        dummy.rotation.set(0, ps.alongZ ? Math.PI / 2 : 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pipeInst.setMatrixAt(i, dummy.matrix);
      });
      pipeInst.instanceMatrix.needsUpdate = true;
      pipeInst.computeBoundingSphere();
      group.add(pipeInst);
    }

    // 3) Interactive Wall-Mounted Electrical Switchboards + fire extinguishers + status LEDs
    const breakerGeo = new T.BoxGeometry(0.42, 0.58, 0.14);
    const vPipeGeo = new T.CylinderGeometry(0.022, 0.022, 0.92, 6);
    const extTankGeo = new T.CylinderGeometry(0.082, 0.082, 0.46, 10);
    const extCapGeo = new T.SphereGeometry(0.082, 10, 6);
    const extNeckGeo = new T.CylinderGeometry(0.022, 0.022, 0.08, 6);
    const leverArmGeo = new T.BoxGeometry(0.036, 0.16, 0.08);
    const ledPillGeo = new T.BoxGeometry(0.14, 0.06, 0.06);
    const switchboards = [];

    // Ensure at least 1 switchboard exists on a verified corridor/lobby wall
    if (wallProps.length === 0) {
      const lr = bld.lobbyRoom;
      for (let r = lr.r; r <= lr.r + lr.h && wallProps.length === 0; r++) {
        for (let c = lr.c - 1; c <= lr.c + lr.w; c++) {
          if (bld.grid[r] && bld.grid[r][c] === bld.HALL) {
            const hp = bld.cellToWorld(r, c);
            for (const [dr, dc] of wallDirs) {
              if (bld.grid[r + dr] && bld.grid[r + dr][c + dc] === bld.WALL) {
                wallProps.push({ x: hp.x + dc * (bld.CELL * 0.5 - 0.04), z: hp.z + dr * (bld.CELL * 0.5 - 0.04), nx: -dc, nz: -dr });
                break;
              }
            }
            if (wallProps.length) break;
          }
        }
      }
    }

    // Choose the centrally located wallProp (near mid-facility, reachable quickly) as Main Switchboard
    const lCenter = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
    let mainIdx = 0;
    let bestSwScore = Infinity;
    wallProps.forEach((wp, wi) => {
      const d = Math.hypot(wp.x - lCenter.x, wp.z - lCenter.z);
      const score = Math.abs(d - 16);
      if (score < bestSwScore) { bestSwScore = score; mainIdx = wi; }
    });

    wallProps.forEach((wp, wi) => {
      const mount = new T.Group();
      mount.position.set(wp.x, 0, wp.z);
      mount.rotation.y = Math.atan2(wp.nx, wp.nz);

      const box = new T.Mesh(breakerGeo, breakerMat);
      box.position.set(-0.22, 1.56, 0.06);
      box.castShadow = true;
      mount.add(box);

      const isMain = wi === mainIdx;
      const ledMat = new T.MeshBasicMaterial({ color: 0x34d399 });
      const led = new T.Mesh(ledPillGeo, ledMat);
      led.position.set(-0.22, 1.90, 0.09);
      mount.add(led);

      const lever = new T.Mesh(leverArmGeo, new T.MeshStandardMaterial({ color: isMain ? 0xf59e0b : 0x64748b, roughness: 0.4, metalness: 0.5 }));
      lever.position.set(-0.02, 1.58, 0.14);
      lever.rotation.x = -0.45;
      mount.add(lever);

      const ledBloom = createBloomSprite(isMain ? 0x34d399 : 0x38bdf8, 0.95, 0.34);
      ledBloom.position.set(-0.22, 1.90, 0.18);
      mount.add(ledBloom);

      const vPipe = new T.Mesh(vPipeGeo, conduitMat);
      vPipe.position.set(-0.22, 2.31, 0.03);
      mount.add(vPipe);

      const tank = new T.Mesh(extTankGeo, extinguisherMat);
      tank.position.set(0.28, 1.15, 0.11);
      tank.castShadow = true;
      mount.add(tank);

      const cap = new T.Mesh(extCapGeo, extinguisherMat);
      cap.position.set(0.28, 1.38, 0.11);
      mount.add(cap);

      const neck = new T.Mesh(extNeckGeo, housingMat);
      neck.position.set(0.28, 1.46, 0.11);
      mount.add(neck);

      group.add(mount);
      const sw = {
        id: isMain ? 'main-breaker' : `sub-breaker-${wi}`,
        label: isMain ? 'Main Switchboard // GRID-01' : `Sector Breaker B-${String(wi + 1).padStart(2, '0')}`,
        isMain,
        x: wp.x,
        z: wp.z,
        nx: wp.nx,
        nz: wp.nz,
        tripped: false,
        surgeCooldown: 0,
        lever,
        ledMat,
        ledBloom,
        setTripped(val) {
          this.tripped = !!val;
          this.lever.rotation.x = this.tripped ? 0.65 : -0.45;
          this.ledMat.color.setHex(this.tripped ? 0xff3b3b : (this.isMain ? 0x34d399 : 0x38bdf8));
          this.ledBloom.material.color.setHex(this.tripped ? 0xff4433 : (this.isMain ? 0x34d399 : 0x38bdf8));
          this.ledBloom.material.opacity = this.tripped ? 0.72 : 0.34;
          this.ledBloom.scale.setScalar(this.tripped ? 1.55 : 0.95);
        }
      };
      switchboards.push(sw);
    });

    // 4) Killhouse Dressing: Plywood Training Panels, Sandbag Stacks, Silhouette Targets & Lobby Tripod Work Light
    const plywoodMat = new T.MeshStandardMaterial({
      map: tex.plywoodTex,
      roughness: 0.86,
      metalness: 0.04
    });
    const sandbagMat = new T.MeshStandardMaterial({
      map: tex.sandbagTex,
      roughness: 0.94,
      metalness: 0.02
    });
    const targetMat = new T.MeshStandardMaterial({
      map: tex.targetTex,
      roughness: 0.88,
      metalness: 0.02
    });
    const workYellowMat = new T.MeshStandardMaterial({ color: 0xc89220, roughness: 0.48, metalness: 0.42 });
    const woodPostMat = new T.MeshStandardMaterial({ color: 0x6c553b, roughness: 0.9, metalness: 0.02 });

    // Framed plywood shoot-house baffles mounted selectively on exposed hallway concrete walls
    const plyGeo = new T.BoxGeometry(2.1, 2.25, 0.06);
    const plyPlaced = [];
    for (let i = 0; i < wallProps.length; i += 2) {
      const wp = wallProps[i];
      const ply = new T.Mesh(plyGeo, plywoodMat);
      ply.position.set(wp.x + wp.nx * 0.04, 1.15, wp.z + wp.nz * 0.04);
      ply.rotation.y = Math.atan2(wp.nx, wp.nz);
      ply.receiveShadow = true;
      group.add(ply);
      plyPlaced.push(wp);
    }

    // Multi-layered curved burlap sandbag cover stacks
    const bagGeo = new T.SphereGeometry(0.28, 10, 7);
    bagGeo.scale(1.25, 0.46, 0.72);
    const buildSandbagStack = (x, z, yaw = 0) => {
      const sg = new T.Group();
      sg.position.set(x, 0, z);
      sg.rotation.y = yaw;
      for (let row = 0; row < 3; row++) {
        const count = 3 - (row === 2 ? 1 : 0);
        for (let b = 0; b < count; b++) {
          const bag = new T.Mesh(bagGeo, sandbagMat);
          const ox = (b - (count - 1) * 0.5) * 0.58 + (row % 2 ? 0.06 : 0);
          bag.position.set(ox, 0.11 + row * 0.21, (b % 2) * 0.04 - 0.02);
          bag.rotation.y = (b - 1) * 0.09 + (row % 2 ? -0.06 : 0.05);
          bag.castShadow = true;
          bag.receiveShadow = true;
          sg.add(bag);
        }
      }
      sg.add(createContactShadow(2.1, 0.85, 0.62));
      group.add(sg);
    };

    // Plywood shooting target stands
    const tBoardGeo = new T.BoxGeometry(0.56, 0.88, 0.04);
    const tPostGeo = new T.BoxGeometry(0.06, 1.65, 0.06);
    const tFootGeo = new T.BoxGeometry(0.62, 0.05, 0.48);
    const targetHitboxes = [];
    const buildShootingTarget = (x, z, yaw = 0) => {
      const tg = new T.Group();
      tg.position.set(x, 0, z);
      tg.rotation.y = yaw;
      const foot = new T.Mesh(tFootGeo, woodPostMat);
      foot.position.y = 0.025;
      tg.add(foot);
      for (const sx of [-0.22, 0.22]) {
        const post = new T.Mesh(tPostGeo, woodPostMat);
        post.position.set(sx, 0.84, 0);
        post.castShadow = true;
        tg.add(post);
      }
      const board = new T.Mesh(tBoardGeo, targetMat);
      board.position.set(0, 1.24, 0.03);
      board.castShadow = true;
      tg.add(board);
      tg.add(createContactShadow(0.9, 0.72, 0.52));
      group.add(tg);
      targetHitboxes.push({ x, z, y0: 0.8, y1: 1.72, r: 0.34, mesh: tg });
    };

    // Harsh yellow tripod work light inside Spawn Lobby (dims & flickers cleanly with building grid!)
    const workLightLenses = [];
    const workLightBlooms = [];
    const buildWorkLight = (x, z, yaw = 0) => {
      const wg = new T.Group();
      wg.position.set(x, 0, z);
      wg.rotation.y = yaw;
      const pole = new T.Mesh(new T.CylinderGeometry(0.028, 0.032, 1.65, 8), workYellowMat);
      pole.position.y = 0.86;
      wg.add(pole);
      const collar = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 0.08, 8), housingMat);
      collar.position.y = 0.62;
      wg.add(collar);
      for (let k = 0; k < 3; k++) {
        const leg = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.72, 6), workYellowMat);
        const a = (k * Math.PI * 2) / 3;
        leg.position.set(Math.sin(a) * 0.19, 0.31, Math.cos(a) * 0.19);
        leg.rotation.set(-Math.cos(a) * 0.56, 0, Math.sin(a) * 0.56);
        wg.add(leg);
      }
      const bar = new T.Mesh(new T.BoxGeometry(0.62, 0.06, 0.06), workYellowMat);
      bar.position.y = 1.7;
      wg.add(bar);
      for (const lx of [-0.18, 0.18]) {
        const head = new T.Mesh(new T.BoxGeometry(0.20, 0.14, 0.10), housingMat);
        head.position.set(lx, 1.78, 0);
        wg.add(head);
        const lMat = new T.MeshBasicMaterial({ color: 0xfff5e0 });
        const lens = new T.Mesh(new T.PlaneGeometry(0.16, 0.10), lMat);
        lens.position.set(lx, 1.78, 0.055);
        wg.add(lens);
        workLightLenses.push(lMat);
      }
      const wBloom = createBloomSprite(0xffe6ba, 2.6, 0.32);
      wBloom.position.set(0, 1.78, 0.16);
      wg.add(wBloom);
      workLightBlooms.push(wBloom);
      wg.add(createContactShadow(0.95, 0.95, 0.55));
      group.add(wg);
    };

    const lobbyC = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
    buildSandbagStack(lobbyC.x - 3.6, lobbyC.z + 1.6, Math.PI * 0.2);
    buildSandbagStack(lobbyC.x + 3.6, lobbyC.z + 1.6, -Math.PI * 0.2);
    buildWorkLight(lobbyC.x - 2.6, lobbyC.z - 3.2, Math.PI * 0.22);
    buildShootingTarget(lobbyC.x + 2.8, lobbyC.z - 1.2, -Math.PI * 0.42);
    // Volumetric daylight/work-light shafts inside Spawn Lobby (soft gradient planes, zero extra render pass)
    const shaftGeo = new T.PlaneGeometry(2.8, 4.4);
    const shaftMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: { uCol: { value: new T.Color(0xcde2f7) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uCol; varying vec2 vUv; void main(){
        float xFade = sin(vUv.x * 3.14159);
        float yFade = smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        gl_FragColor = vec4(uCol, xFade * xFade * yFade * 0.045);
      }`
    });
    for (const ang of [-0.28, 0.48]) {
      const sh = new T.Mesh(shaftGeo, shaftMat);
      sh.position.set(lobbyC.x + (ang > 0 ? 1.6 : -1.8), 1.95, lobbyC.z - 2.2);
      sh.rotation.set(0.22, ang, ang > 0 ? -0.22 : 0.22);
      group.add(sh);
    }

    // Hanging overhead swaying cables for subtle secondary motion
    const swayCables = [];
    const cableGeo = new T.CylinderGeometry(0.012, 0.012, 1.4, 6);
    cableGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < Math.min(4, bld.corridorLights.length); i++) {
      const cl = bld.corridorLights[i];
      const cab = new T.Mesh(cableGeo, housingMat);
      cab.position.set(cl.x, bld.WALL_H - 0.14, cl.z + 0.55);
      group.add(cab);
      swayCables.push({ mesh: cab, baseZ: cl.z + 0.55, phase: i * 1.3 });
    }

    // Add flanking sandbag stacks + range targets in select non-lobby dark room corners
    bld.rooms.forEach((rm, ri) => {
      if (rm.type === bld.LOBBY) return;
      if (ri % 2 === 0) {
        const corner = bld.cellToWorld(rm.r1, rm.c0);
        buildShootingTarget(corner.x + 0.55, corner.z - 0.55, Math.PI * 0.25);
      }
    });

    // Corridor Wall Arrow Signs pointing toward nearby Project Rooms
    const signGeo = new T.PlaneGeometry(1.15, 0.58);
    for (const arr of bld.corridorArrows) {
      const cross = arr.wallNormalZ * (arr.targetX - arr.x) - arr.wallNormalX * (arr.targetZ - arr.z);
      const pointRight = cross >= 0;
      const signTex = makeArrowSignTexture(arr.accent, arr.projectName, pointRight);
      const signMesh = new T.Mesh(signGeo, new T.MeshBasicMaterial({ map: signTex }));
      signMesh.position.set(arr.x, 2.25, arr.z);
      signMesh.rotation.y = Math.atan2(arr.wallNormalX, arr.wallNormalZ);
      group.add(signMesh);
    }

    // Project Terminals inside pitch-black Project Rooms + emissive bloom halo
    const terminalActors = [];
    const baseMat = new T.MeshStandardMaterial({
      color: 0x1a2230,
      normalMap: tex.rackMaps.normalTex,
      roughness: 0.48,
      metalness: 0.65
    });
    const pedGeo = new T.BoxGeometry(1.05, 1.05, 0.7);
    const scrGeo = new T.PlaneGeometry(1.18, 0.74);
    const backGeo = new T.BoxGeometry(1.26, 0.82, 0.08);
    for (const term of bld.terminals) {
      const tGroup = new T.Group();
      tGroup.position.set(term.x, 0, term.z);
      tGroup.rotation.y = term.yaw;

      const pedestal = new T.Mesh(pedGeo, baseMat);
      pedestal.position.y = 0.525;
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      tGroup.add(pedestal);

      const screenTex = makeTerminalTexture(term.project, false);
      const screenMat = new T.MeshBasicMaterial({ map: screenTex });
      const screen = new T.Mesh(scrGeo, screenMat);
      screen.position.set(0, 1.44, 0.06);
      screen.rotation.x = -0.18;
      tGroup.add(screen);

      const backing = new T.Mesh(backGeo, baseMat);
      backing.position.set(0, 1.44, 0.01);
      backing.rotation.x = -0.18;
      backing.castShadow = true;
      tGroup.add(backing);

      const bloom = createBloomSprite(term.project.accent, 2.1, 0.34);
      bloom.position.set(0, 1.44, 0.32);
      tGroup.add(bloom);

      group.add(tGroup);
      tGroup.add(createContactShadow(1.55, 1.15, 0.55));
      terminalActors.push({
        ...term,
        group: tGroup,
        screenMat,
        bloom,
        refreshScreen(unlocked, gridOn = true) {
          this.unlocked = unlocked;
          this.screenMat.map.dispose();
          this.screenMat.map = makeTerminalTexture(this.project, unlocked, gridOn);
          this.screenMat.needsUpdate = true;
          this.bloom.material.opacity = (!gridOn && !unlocked) ? 0.18 : (unlocked ? 0.55 : 0.34);
          this.bloom.material.color.set(!gridOn && !unlocked ? '#ef4444' : this.project.accent);
        }
      });
    }

    // Interactive Scrollable Companion Displays next to EVERY Project Banner ("Learn more about Aditya" + Build Info)
    const sideDisplays = [];
    const sideScrGeo = new T.PlaneGeometry(0.92, 0.58);
    const sideBackGeo = new T.BoxGeometry(0.98, 0.64, 0.06);
    for (const term of bld.terminals) {
      const sideX = term.x + Math.cos(term.yaw) * 1.15;
      const sideZ = term.z - Math.sin(term.yaw) * 1.15;
      const sdGroup = new T.Group();
      sdGroup.position.set(sideX, 1.38, sideZ);
      sdGroup.rotation.y = term.yaw;

      const sBack = new T.Mesh(sideBackGeo, baseMat);
      sBack.rotation.x = -0.16;
      sBack.castShadow = true;
      sdGroup.add(sBack);

      const sTex = makeCompanionScreenTexture(term.project, 0, true);
      const sMat = new T.MeshBasicMaterial({ map: sTex });
      const sScr = new T.Mesh(sideScrGeo, sMat);
      sScr.position.set(0, 0, 0.036);
      sScr.rotation.x = -0.16;
      sdGroup.add(sScr);

      const sBloom = createBloomSprite(term.project.accent || '#6fe7dd', 1.25, 0.24);
      sBloom.position.set(0, 0, 0.22);
      sdGroup.add(sBloom);
      group.add(sdGroup);

      sideDisplays.push({
        id: `side-${term.id}`,
        project: term.project,
        x: sideX,
        z: sideZ,
        page: 0,
        gridOn: true,
        mat: sMat,
        bloom: sBloom,
        setPage(nextPage, gridOn = this.gridOn) {
          this.page = ((nextPage % 4) + 4) % 4;
          this.gridOn = !!gridOn;
          this.mat.map.dispose();
          this.mat.map = makeCompanionScreenTexture(this.project, this.page, this.gridOn);
          this.mat.needsUpdate = true;
          this.bloom.material.color.set(!this.gridOn ? '#ef4444' : (this.project.accent || '#6fe7dd'));
          this.bloom.material.opacity = !this.gridOn ? 0.14 : 0.26;
        }
      });
    }

    // 3 Glowing 60A Spare Fuse Cartridges in open lobby/hallway utility cradles for blackout repair
    const fuses = [];
    const fuseSpots = [];
    const lbC = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
    fuseSpots.push({ x: lbC.x - 2.6, z: lbC.z - 2.8, zone: 'Lobby Utility' });
    const pPts = bld.patrolPoints || [];
    if (pPts.length > 0) {
      const p1 = pPts[Math.floor(pPts.length * 0.35)];
      const p2 = pPts[Math.floor(pPts.length * 0.72)];
      if (p1) fuseSpots.push({ x: p1.x + 0.65, z: p1.z - 0.65, zone: 'West Corridor' });
      if (p2) fuseSpots.push({ x: p2.x - 0.65, z: p2.z + 0.65, zone: 'North Wing' });
    }
    const fuseTrayGeo = new T.BoxGeometry(0.46, 0.12, 0.28);
    const fuseCoreGeo = new T.CylinderGeometry(0.055, 0.055, 0.26, 10);
    fuseCoreGeo.rotateZ(Math.PI / 2);
    const fuseCapGeo = new T.CylinderGeometry(0.062, 0.062, 0.05, 10);
    fuseCapGeo.rotateZ(Math.PI / 2);
    const fuseCoreMat = new T.MeshBasicMaterial({ color: 0xf59e0b });
    const fuseCapMat = new T.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.85 });

    fuseSpots.forEach((fs, fi) => {
      const fg = new T.Group();
      fg.position.set(fs.x, 0, fs.z);
      const tray = new T.Mesh(fuseTrayGeo, baseMat);
      tray.position.y = 0.06;
      fg.add(tray);

      const spinner = new T.Group();
      spinner.position.y = 0.28;
      const core = new T.Mesh(fuseCoreGeo, fuseCoreMat);
      const capL = new T.Mesh(fuseCapGeo, fuseCapMat); capL.position.x = -0.13;
      const capR = new T.Mesh(fuseCapGeo, fuseCapMat); capR.position.x = 0.13;
      spinner.add(core, capL, capR);
      fg.add(spinner);

      const fBloom = createBloomSprite(0xf59e0b, 1.05, 0.42);
      fBloom.position.y = 0.30;
      fg.add(fBloom);
      fg.add(createContactShadow(0.65, 0.55, 0.52));
      group.add(fg);

      fuses.push({
        id: `fuse-${fi}`,
        zone: fs.zone,
        x: fs.x,
        z: fs.z,
        group: fg,
        spinner,
        bloom: fBloom,
        collected: false
      });
    });

    // Interactive Ops & Telemetry Displays (Lobby Command Desk UPS + Corridor Switchboard Monitors)
    const displays = [];
    const dispBackGeo = new T.BoxGeometry(1.18, 0.72, 0.07);
    const dispScrGeo = new T.PlaneGeometry(1.10, 0.65);
    const addDisplayUnit = (opts) => {
      const dg = new T.Group();
      dg.position.set(opts.x, opts.y, opts.z);
      dg.rotation.y = opts.yaw;
      const back = new T.Mesh(dispBackGeo, baseMat);
      back.rotation.x = opts.pitch || 0;
      dg.add(back);
      const dTex = makeOpsDisplayTexture({ title: opts.title, ups: opts.ups, gridOn: true, hostiles: bld.enemySpawns.length, fuses: 0 });
      const dMat = new T.MeshBasicMaterial({ map: dTex });
      const scr = new T.Mesh(dispScrGeo, dMat);
      scr.position.z = 0.04;
      scr.rotation.x = opts.pitch || 0;
      dg.add(scr);
      const dBloom = createBloomSprite(opts.ups ? '#34d399' : '#38bdf8', 1.45, 0.24);
      dBloom.position.set(0, 0, 0.22);
      dg.add(dBloom);
      group.add(dg);
      displays.push({
        id: opts.id,
        title: opts.title,
        ups: !!opts.ups,
        x: opts.x,
        z: opts.z,
        mat: dMat,
        bloom: dBloom,
        refresh(info) {
          this.mat.map.dispose();
          this.mat.map = makeOpsDisplayTexture({ ...info, title: this.title, ups: this.ups });
          this.mat.needsUpdate = true;
          const aliveColor = info.gridOn === false ? '#f59e0b' : (info.scanActive ? '#38bdf8' : '#34d399');
          this.bloom.material.color.set(aliveColor);
          this.bloom.material.opacity = (!info.gridOn && !this.ups) ? 0.14 : 0.28;
        }
      });
    };

    // Lobby Command Desk Display (always powered by UPS battery backup)
    addDisplayUnit({
      id: 'display-lobby',
      title: 'LOBBY OPS // CMD DISPLAY',
      ups: true,
      x: lbC.x - 4.15,
      y: 1.48,
      z: lbC.z - 3.92,
      yaw: Math.PI * 0.25,
      pitch: -0.14
    });

    // Corridor Telemetry Wall Displays near sub-switchboards
    for (let i = 0; i < Math.min(2, switchboards.length); i++) {
      const sw = switchboards[(i + 1) % switchboards.length];
      if (!sw) continue;
      const sideX = sw.x + sw.nz * 0.78 + sw.nx * 0.08;
      const sideZ = sw.z - sw.nx * 0.78 + sw.nz * 0.08;
      addDisplayUnit({
        id: `display-sector-${i}`,
        title: `SECTOR GRID MONITOR ${i + 1}`,
        ups: false,
        x: sideX,
        y: 1.62,
        z: sideZ,
        yaw: Math.atan2(sw.nx, sw.nz),
        pitch: 0
      });
    }

    // Spawn Enemies (with Fresnel rim + skin SSS + open-source CC0 3D figures)
    const enemies = bld.enemySpawns.map((sp, idx) => {
      const actor = createEnemyActor(sp, uniforms, idx);
      group.add(actor.root);
      return actor;
    });

    // Place open-source CC0 3D tactical props (Lobby command desk + radar, barriers, room consoles)
    let radarDish = null;
    if (window.GLB) {
      const placePropGLB = (url, x, z, targetHeight, yaw = 0, onReady) => {
        window.GLB.loadGLB(url).then((asset) => {
          const g = asset.group;
          g.traverse((o) => { o.userData.sharedAsset = true; });
          const h = Math.max(0.1, asset.bounds.maxY - asset.bounds.minY);
          const s = targetHeight / h;
          const cx = (asset.bounds.minX + asset.bounds.maxX) * 0.5;
          const cz = (asset.bounds.minZ + asset.bounds.maxZ) * 0.5;
          const wrap = new T.Group();
          g.scale.setScalar(s);
          g.position.set(-cx * s, -asset.bounds.minY * s, -cz * s);
          wrap.add(g);
          wrap.add(createContactShadow(Math.max(0.95, (asset.bounds.maxX - asset.bounds.minX) * s * 1.3), Math.max(0.95, (asset.bounds.maxZ - asset.bounds.minZ) * s * 1.3), 0.58));
          wrap.position.set(x, 0, z);
          wrap.rotation.y = yaw;
          group.add(wrap);
          if (onReady) onReady(wrap, asset);
        }).catch(() => {});
      };

      const lPos = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
      placePropGLB('assets/models/control-desk-with-screens.glb', lPos.x - 4.1, lPos.z - 3.9, 1.15, Math.PI * 0.25);
      placePropGLB('assets/models/radar-on-a-tripod.glb', lPos.x + 4.1, lPos.z - 3.9, 1.55, -Math.PI * 0.3, (wrap) => {
        radarDish = wrap;
      });

      for (const term of bld.terminals) {
        const sideX = term.x + Math.cos(term.yaw) * 1.15;
        const sideZ = term.z - Math.sin(term.yaw) * 1.15;
        placePropGLB('assets/models/control-computer.glb', sideX, sideZ, 1.35, term.yaw);
      }

      for (const [bx, bz, byaw] of [[-2.9, 3.0, 0.28], [2.9, 3.0, -0.28]]) {
        placePropGLB('assets/models/road-barrier.glb', lPos.x + bx, lPos.z + bz, 1.05, byaw);
      }

      // Automatically dress the lobby & ranges with downloaded Sketchfab CC0/CC-BY models (if present in manifest)
      fetch('src/assets/manifest.json?v=2', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((mf) => {
        if (!mf || !Array.isArray(mf.assets)) return;
        const sfById = new Map(mf.assets.filter((a) => a.downloaded && a.source === 'Sketchfab' && a.file).map((a) => [a.id, a.file]));
        if (sfById.has('sf-sandbag')) {
          // Real-world sandbag height (~0.20 m = ~0.37 m x 0.66 m bag), stacked cleanly as cover
          const bagUrl = sfById.get('sf-sandbag');
          const stacks = [
            [-2.05, 2.05, 0.0, 0.22], [-2.05, 2.05, 0.19, 0.28], [-1.52, 2.18, 0.0, 0.18],
            [2.05, 2.05, 0.0, -0.22], [2.05, 2.05, 0.19, -0.28], [1.52, 2.18, 0.0, -0.18]
          ];
          for (const [ox, oz, oy, byaw] of stacks) {
            placePropGLB(bagUrl, lPos.x + ox, lPos.z + oz, 0.20, byaw, (wrap) => {
              wrap.position.y = oy;
            });
          }
        }
        if (sfById.has('sf-shooting-target')) {
          // Scale by max dimension (~1.35 m) so wide panel stays compact along verified east lobby wall
          placePropGLB(sfById.get('sf-shooting-target'), lPos.x + 4.35, lPos.z - 1.15, 0.45, Math.PI * 0.5, (wrap, asset) => {
            const dx = Math.max(0.01, asset.bounds.maxX - asset.bounds.minX);
            const dy = Math.max(0.01, asset.bounds.maxY - asset.bounds.minY);
            const dz = Math.max(0.01, asset.bounds.maxZ - asset.bounds.minZ);
            const sFix = 1.35 / Math.max(dx, dy, dz);
            const g = wrap.children[0];
            if (g) {
              const cx = (asset.bounds.minX + asset.bounds.maxX) * 0.5;
              const cz = (asset.bounds.minZ + asset.bounds.maxZ) * 0.5;
              g.scale.setScalar(sFix);
              g.position.set(-cx * sFix, -asset.bounds.minY * sFix, -cz * sFix);
            }
          });
        }
        if (sfById.has('sf-military-crate')) {
          // Clear open-lid military crate on left range floor (unobstructed)
          placePropGLB(sfById.get('sf-military-crate'), lPos.x - 3.6, lPos.z - 0.55, 0.82, 0.28);
        }
        if (sfById.has('sf-electrical-panel')) {
          // Scan lobby perimeter walls to find a guaranteed SOLID wall cell (never float across carved doorways)
          const lr = bld.lobbyRoom;
          let panelPlaced = false;
          for (let r = lr.r + 1; r <= lr.r + lr.h - 2 && !panelPlaced; r++) {
            const wc = lr.c - 1;
            if (bld.grid[r] && bld.grid[r][wc] === bld.WALL && bld.grid[r][lr.c] !== bld.WALL) {
              const wp = bld.cellToWorld(r, lr.c);
              placePropGLB(sfById.get('sf-electrical-panel'), wp.x - bld.CELL * 0.44, wp.z, 1.22, Math.PI * 0.5, (wrap) => {
                wrap.position.y = 0.82;
              });
              panelPlaced = true;
            }
          }
        }
        if (sfById.has('sf-training-bot')) {
          // Grounded tactical range bot clear of central corridor doorway sightline
          placePropGLB(sfById.get('sf-training-bot'), lPos.x - 1.15, lPos.z - 3.25, 1.32, Math.PI * 0.2);
        }
        if (sfById.has('sf-rifle')) {
          // AR-181 rifle resting cleanly across the command desk tabletop
          placePropGLB(sfById.get('sf-rifle'), lPos.x - 3.9, lPos.z - 3.7, 0.36, Math.PI * 0.72, (wrap) => {
            wrap.position.y = 0.88;
          });
        }
      }).catch(() => {});
    }

    // Compute 5 distinct Zone Landmarks & spawn 5 collectible glowing Intel Datapads (POIs)
    const lobbyPt = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
    const midLight = bld.corridorLights[Math.min(bld.corridorLights.length - 1, Math.floor(bld.corridorLights.length / 2))] || lobbyPt;
    const projList = bld.rooms.filter((r) => r.type === bld.PROJECT_ROOM);
    const darkList = bld.rooms.filter((r) => r.type === bld.DARK_ROOM);
    const villageRm = projList[0] || bld.lobbyRoom;
    const nightRm = darkList[0] || bld.lobbyRoom;
    const vaultRm = projList[projList.length - 1] || bld.lobbyRoom;

    const vPt = bld.cellToWorld(villageRm.cr, villageRm.cc);
    const nPt = bld.cellToWorld(nightRm.cr, nightRm.cc);
    const fPt = bld.cellToWorld(vaultRm.cr, vaultRm.cc);

    const zoneLandmarks = [
      { id: 'shoot-house', name: 'Shoot House', desc: 'Spawn Lobby · Work Light', x: lobbyPt.x, z: lobbyPt.z, fog: 0x080b12, near: 8, far: 36, rain: 0.55 },
      { id: 'corridor-range', name: 'Corridor Range', desc: 'Wet Fluorescent Arteries', x: midLight.x, z: midLight.z, fog: 0x060a12, near: 7, far: 34, rain: 0.85 },
      { id: 'urban-village', name: 'Urban Mock Village', desc: 'Plywood CQC Sector', x: vPt.x, z: vPt.z, fog: 0x0a0f18, near: 6, far: 30, rain: 0.65 },
      { id: 'night-training', name: 'Night Training Area', desc: 'Pitch-Black Ambush Bays', x: nPt.x, z: nPt.z, fog: 0x020306, near: 4.5, far: 24, rain: 1.0 },
      { id: 'final-vault', name: 'Final Exam Vault', desc: 'Deep Project Terminals', x: fPt.x, z: fPt.z, fog: 0x040910, near: 6, far: 30, rain: 0.7 }
    ];

    const intelGeo = new T.BoxGeometry(0.28, 0.04, 0.36);
    const intelMat = new T.MeshStandardMaterial({ color: 0x24303e, emissive: 0x1b6d68, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.65 });
    const intelPads = zoneLandmarks.map((z, idx) => {
      const ig = new T.Group();
      const ox = idx === 0 ? 1.4 : idx === 4 ? -1.4 : 0.85;
      const oz = idx === 0 ? -1.4 : 0.85;
      ig.position.set(z.x + ox, 0.92, z.z + oz);
      const pad = new T.Mesh(intelGeo, intelMat);
      pad.rotation.x = 0.25;
      ig.add(pad);
      const glow = createBloomSprite(0x6fe7dd, 0.95, 0.32);
      ig.add(glow);
      group.add(ig);
      return { id: `intel-${z.id}`, zoneName: z.name, x: z.x + ox, z: z.z + oz, mesh: ig, collected: false };
    });

    // Elevator blast door inside Spawn Lobby linking Floor 1 <-> Floor 2
    const makeElevatorSignTex = (label, accent) => {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 128;
      const g = cv.getContext('2d');
      g.fillStyle = '#0d141d';
      g.fillRect(0, 0, 512, 128);
      g.strokeStyle = accent;
      g.lineWidth = 6;
      g.strokeRect(6, 6, 500, 116);
      g.fillStyle = accent;
      g.font = 'bold 26px "Space Grotesk", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, 256, 48);
      g.fillStyle = '#cbd5e1';
      g.font = '600 18px monospace';
      g.fillText('WALK IN OR PRESS [E] TO RIDE', 256, 90);
      const t = new T.CanvasTexture(cv);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    };

    // Dedicated 512x512 riveted military blast-door PBR texture set matching our poured concrete bunker walls
    const makeBunkerDoorPBR = () => {
      const sz = 512;
      const cCol = document.createElement('canvas'); cCol.width = cCol.height = sz;
      const g = cCol.getContext('2d');
      const cNrm = document.createElement('canvas'); cNrm.width = cNrm.height = sz;
      const gn = cNrm.getContext('2d');
      const cRgh = document.createElement('canvas'); cRgh.width = cRgh.height = sz;
      const gr = cRgh.getContext('2d');
      const cMet = document.createElement('canvas'); cMet.width = cMet.height = sz;
      const gm = cMet.getContext('2d');

      // Base dark weathered gunmetal matching wall kickplates
      g.fillStyle = '#2d333c'; g.fillRect(0, 0, sz, sz);
      gn.fillStyle = 'rgb(128,128,255)'; gn.fillRect(0, 0, sz, sz);
      gr.fillStyle = '#9a9a9a'; gr.fillRect(0, 0, sz, sz);
      gm.fillStyle = '#b0b0b0'; gm.fillRect(0, 0, sz, sz);

      // Subtle vertical concrete dust/grime drip streaks + brushed metal micro-grain
      for (let i = 0; i < 650; i++) {
        const x = Math.random() * sz;
        const y = Math.random() * sz;
        const h = 14 + Math.random() * 110;
        const dark = Math.random() < 0.65;
        g.fillStyle = dark ? 'rgba(14,17,22,0.12)' : 'rgba(140,152,168,0.08)';
        g.fillRect(x, y, 1 + Math.random() * 3, h);
        gr.fillStyle = dark ? 'rgba(205,205,205,0.14)' : 'rgba(85,85,85,0.12)';
        gr.fillRect(x, y, 2, h * 0.7);
      }

      // Recessed heavy armor plates & structural vertical ribs
      const drawPlate = (px, py, pw, ph) => {
        g.strokeStyle = 'rgba(10,12,16,0.75)'; g.lineWidth = 6; g.strokeRect(px, py, pw, ph);
        g.strokeStyle = 'rgba(155,168,184,0.22)'; g.lineWidth = 2; g.strokeRect(px + 4, py + 4, pw - 8, ph - 8);
        gn.strokeStyle = 'rgb(96,128,255)'; gn.lineWidth = 5; gn.strokeRect(px, py, pw, ph);
        gr.strokeStyle = '#d8d8d8'; gr.lineWidth = 6; gr.strokeRect(px, py, pw, ph);
        gm.strokeStyle = '#606060'; gm.lineWidth = 6; gm.strokeRect(px, py, pw, ph);
        // Perimeter steel bolts/rivets
        for (let bx = px + 22; bx < px + pw - 14; bx += 42) {
          for (const by of [py + 16, py + ph - 16]) {
            g.fillStyle = '#181c22'; g.beginPath(); g.arc(bx, by, 4, 0, Math.PI * 2); g.fill();
            g.fillStyle = 'rgba(190,202,216,0.32)'; g.beginPath(); g.arc(bx - 1, by - 1, 2, 0, Math.PI * 2); g.fill();
            gn.fillStyle = 'rgb(155,155,255)'; gn.beginPath(); gn.arc(bx, by, 4, 0, Math.PI * 2); gn.fill();
          }
        }
      };
      drawPlate(16, 16, sz - 32, 165);
      drawPlate(16, 198, sz / 2 - 22, 198);
      drawPlate(sz / 2 + 6, 198, sz / 2 - 22, 198);
      drawPlate(16, 412, sz - 32, 84);

      // Baked armored glass porthole + grab handle + chipped amber/black hazard kick-stripe
      g.fillStyle = '#0c1622'; g.fillRect(sz * 0.31, 90, sz * 0.38, 62);
      g.strokeStyle = '#151920'; g.lineWidth = 6; g.strokeRect(sz * 0.31, 90, sz * 0.38, 62);
      g.fillStyle = '#1b2028'; g.fillRect(54, 252, 16, 86);
      g.save();
      g.beginPath(); g.rect(16, 424, sz - 32, 46); g.clip();
      g.fillStyle = '#1a1d22'; g.fillRect(16, 424, sz - 32, 46);
      g.fillStyle = 'rgba(218,158,34,0.88)';
      for (let x = -48; x < sz + 64; x += 48) {
        g.beginPath(); g.moveTo(x, 470); g.lineTo(x + 22, 470); g.lineTo(x + 48, 424); g.lineTo(x + 26, 424); g.closePath(); g.fill();
      }
      g.restore();
      // Scuff chips across hazard band
      for (let i = 0; i < 65; i++) {
        g.fillStyle = 'rgba(42,46,52,0.55)';
        g.fillRect(16 + Math.random() * (sz - 32), 424 + Math.random() * 46, 3 + Math.random() * 14, 2 + Math.random() * 8);
      }

      // Stenciled bunker door markings matching concrete wall stencils
      g.fillStyle = 'rgba(215,222,232,0.34)';
      g.font = '700 24px monospace';
      g.fillText('SEC-02 // BLAST', 42, 62);
      g.fillStyle = 'rgba(245,166,35,0.55)';
      g.font = '700 18px monospace';
      g.fillText('KEEP CLEAR · SEALED', 42, 92);

      const mk = (cv, srgb) => {
        const t = new T.CanvasTexture(cv);
        t.wrapS = t.wrapT = T.RepeatWrapping;
        t.anisotropy = 4;
        if (srgb) t.colorSpace = T.SRGBColorSpace;
        return t;
      };
      return {
        map: mk(cCol, true),
        normalMap: mk(cNrm, false),
        roughnessMap: mk(cRgh, false),
        metalnessMap: mk(cMet, false)
      };
    };
    // Cache shared door PBR materials globally so floor switches never stall or prematurely dispose textures
    const bunkerDoorPBR = (window._sharedBunkerPBR || (window._sharedBunkerPBR = (() => {
      const m = makeBunkerDoorPBR();
      return {
        ...m,
        steelMat: new T.MeshStandardMaterial({
          map: m.map,
          roughness: 0.66, metalness: 0.45
        }),
        frameMat: new T.MeshStandardMaterial({ color: 0x262c34, roughness: 0.78, metalness: 0.35 }),
        ledClosedMat: new T.MeshBasicMaterial({ color: 0xff3b3b }),
        ledOpenMat: new T.MeshBasicMaterial({ color: 0x34d399 })
      };
    })()));
    const bunkerSteelMat = bunkerDoorPBR.steelMat;
    const bunkerFrameMat = bunkerDoorPBR.frameMat;

    const elInfo = bld.elevator;
    let elevatorGroup = null;
    let elevatorCab = null;
    if (elInfo) {
      const eg = new T.Group();
      elevatorGroup = eg;
      eg.position.set(elInfo.x, 0, elInfo.z);
      eg.rotation.y = elInfo.yaw;
      const accentHex = elInfo.targetFloor === 2 ? '#f5a623' : '#6fe7dd';
      const padColor = elInfo.targetFloor === 2 ? 0xf5a623 : 0x6fe7dd;

      // Full walkable 3D military elevator cab interior (riveted PBR walls, handrails, LED ceiling, floor grating, glass-slit doors)
      const cabW = 2.6;
      const cabD = 2.4;
      const cabH = 2.86;
      const railMat = new T.MeshStandardMaterial({ color: 0xbac4d0, roughness: 0.25, metalness: 0.88 });
      const innerWallMat = bunkerSteelMat;
      const cabFloor = new T.Mesh(new T.BoxGeometry(cabW, 0.12, cabD), bunkerSteelMat);
      cabFloor.position.set(0, 0.04, -cabD * 0.5 + 0.15);
      const cabCeil = new T.Mesh(new T.BoxGeometry(cabW + 0.1, 0.14, cabD + 0.1), bunkerFrameMat);
      cabCeil.position.set(0, cabH, -cabD * 0.5 + 0.15);
      const backWall = new T.Mesh(new T.BoxGeometry(cabW, cabH, 0.14), innerWallMat);
      backWall.position.set(0, cabH * 0.5, -cabD + 0.18);
      const leftWall = new T.Mesh(new T.BoxGeometry(0.14, cabH, cabD), innerWallMat);
      leftWall.position.set(-cabW * 0.5, cabH * 0.5, -cabD * 0.5 + 0.15);
      const rightWall = leftWall.clone();
      rightWall.position.x = cabW * 0.5;

      // Stainless steel handrails along all 3 interior walls
      const railB = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, cabW - 0.5, 8), railMat);
      railB.rotation.z = Math.PI * 0.5;
      railB.position.set(0, 0.96, -cabD + 0.34);
      const railL = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, cabD - 0.6, 8), railMat);
      railL.rotation.x = Math.PI * 0.5;
      railL.position.set(-cabW * 0.5 + 0.14, 0.96, -cabD * 0.5 + 0.15);
      const railR = railL.clone();
      railR.position.x = cabW * 0.5 - 0.14;

      // Overhead warm LED ceiling strip + glowing interior call panel
      const ceilLed = new T.Mesh(
        new T.PlaneGeometry(cabW - 0.55, cabD - 0.65),
        new T.MeshBasicMaterial({ color: elInfo.targetFloor === 2 ? 0xffe4b8 : 0xd0f5ff })
      );
      ceilLed.rotation.x = Math.PI * 0.5;
      ceilLed.position.set(0, cabH - 0.08, -cabD * 0.5 + 0.15);

      const frameL = new T.Mesh(new T.BoxGeometry(0.28, cabH + 0.1, 0.32), bunkerFrameMat);
      frameL.position.set(-cabW * 0.5 + 0.08, cabH * 0.5, 0.18);
      const frameR = frameL.clone();
      frameR.position.x = cabW * 0.5 - 0.08;
      const lintel = new T.Mesh(new T.BoxGeometry(cabW + 0.2, 0.34, 0.34), bunkerFrameMat);
      lintel.position.set(0, cabH - 0.12, 0.18);

      // Animated double sliding steel cab doors with vertical armored glass slits (zero blank black screen!)
      const slitMat = new T.MeshBasicMaterial({ color: 0x0b1119, transparent: true, opacity: 0.45 });
      const mkCabDoor = () => {
        const dg = new T.Group();
        const body = new T.Mesh(new T.BoxGeometry(1.16, cabH - 0.28, 0.10), bunkerSteelMat);
        body.position.set(0, (cabH - 0.28) * 0.5, 0);
        const glass = new T.Mesh(new T.BoxGeometry(0.16, 1.05, 0.12), slitMat);
        glass.position.set(0, 1.62, 0);
        dg.add(body, glass);
        return dg;
      };
      const cabDoorL = mkCabDoor();
      const cabDoorR = mkCabDoor();
      cabDoorL.position.set(-1.12, 0.04, 0.16);
      cabDoorR.position.set(1.12, 0.04, 0.16);

      // Live scrolling glowing shaft ribs visible through the glass slits during motion
      const shaftRibs = new T.Group();
      const ribMat = new T.MeshBasicMaterial({ color: padColor });
      for (let i = 0; i < 6; i++) {
        const rib = new T.Mesh(new T.BoxGeometry(2.3, 0.08, 0.05), ribMat);
        rib.position.set(0, i * 0.65, 0.48);
        shaftRibs.add(rib);
      }
      shaftRibs.visible = false;

      // Dynamic illuminated interior floor counter display (`FL 01` / `▲ 02` / `FL 02`)
      const floorDispCv = document.createElement('canvas');
      floorDispCv.width = 256; floorDispCv.height = 96;
      const floorDispCtx = floorDispCv.getContext('2d');
      const floorDispTex = new T.CanvasTexture(floorDispCv);
      floorDispTex.colorSpace = T.SRGBColorSpace;
      const updateFloorDisplay = (text, colorHex) => {
        floorDispCtx.fillStyle = '#090d12';
        floorDispCtx.fillRect(0, 0, 256, 96);
        floorDispCtx.strokeStyle = colorHex;
        floorDispCtx.lineWidth = 4;
        floorDispCtx.strokeRect(4, 4, 248, 88);
        floorDispCtx.fillStyle = colorHex;
        floorDispCtx.font = '800 44px monospace';
        floorDispCtx.textAlign = 'center';
        floorDispCtx.textBaseline = 'middle';
        floorDispCtx.fillText(text, 128, 49);
        floorDispTex.needsUpdate = true;
      };
      updateFloorDisplay(bld.floor === 2 ? 'FL 02' : 'FL 01', accentHex);
      const innerDisplay = new T.Mesh(new T.PlaneGeometry(0.95, 0.34), new T.MeshBasicMaterial({ map: floorDispTex }));
      innerDisplay.position.set(0, cabH - 0.32, 0.06);
      innerDisplay.rotation.y = Math.PI;

      // Glowing walkable floor entry pad inside the cab
      const floorPad = new T.Mesh(
        new T.PlaneGeometry(1.9, 1.9),
        new T.MeshBasicMaterial({ color: padColor, transparent: true, opacity: 0.14, depthWrite: false })
      );
      floorPad.rotation.x = -Math.PI * 0.5;
      floorPad.position.set(0, 0.105, -0.78);
      const padRim = new T.Mesh(
        new T.RingGeometry(0.76, 0.86, 24),
        new T.MeshBasicMaterial({ color: padColor, transparent: true, opacity: 0.65, depthWrite: false })
      );
      padRim.rotation.x = -Math.PI * 0.5;
      padRim.position.set(0, 0.11, -0.78);

      const sign = new T.Mesh(
        new T.PlaneGeometry(2.54, 0.58),
        new T.MeshBasicMaterial({ map: makeElevatorSignTex(elInfo.label, accentHex) })
      );
      sign.position.set(0, cabH + 0.36, 0.34);
      const beacon = createBloomSprite(padColor, 1.35, 0.32);
      beacon.position.set(0, cabH - 0.04, 0.44);
      const callPad = new T.Mesh(
        new T.BoxGeometry(0.16, 0.32, 0.08),
        new T.MeshStandardMaterial({ color: 0x111820, emissive: padColor, emissiveIntensity: 0.9 })
      );
      callPad.position.set(-1.32, 1.25, 0.36);

      const innerPanel = new T.Mesh(
        new T.BoxGeometry(0.24, 0.52, 0.06),
        new T.MeshStandardMaterial({ color: 0x141b24, emissive: padColor, emissiveIntensity: 0.55 })
      );
      innerPanel.position.set(-1.02, 1.28, -0.02);

      eg.add(
        cabFloor, cabCeil, backWall, leftWall, rightWall, railB, railL, railR, ceilLed,
        frameL, frameR, lintel, cabDoorL, cabDoorR, shaftRibs, innerDisplay,
        floorPad, padRim, sign, beacon, callPad, innerPanel,
        createContactShadow(3.1, 2.9, 0.58)
      );
      group.add(eg);
      elevatorCab = { group: eg, doorL: cabDoorL, doorR: cabDoorR, shaftRibs, updateFloorDisplay, accentHex };
    }

    // Ultra-light shared-geometry sliding riveted blast doors on Floor 2 (cuts draw calls ~85%!)
    const doors = [];
    if (bld.doorways && bld.doorways.length > 0) {
      const postGeo = new T.BoxGeometry(0.28, bld.WALL_H, 0.44);
      const headerGeo = new T.BoxGeometry(3.8, 0.68, 0.44);
      const leafGeo = new T.BoxGeometry(3.32, bld.WALL_H - 0.68, 0.18);
      const ledGeo = new T.BoxGeometry(0.14, 0.24, 0.08);
      for (const d of bld.doorways) {
        const dg = new T.Group();
        dg.position.set(d.x, 0, d.z);
        dg.rotation.y = d.axis === 'x' ? 0 : Math.PI * 0.5;
        const postL = new T.Mesh(postGeo, bunkerFrameMat);
        postL.position.set(-1.78, bld.WALL_H * 0.5, 0);
        postL.userData.sharedAsset = true;
        const postR = new T.Mesh(postGeo, bunkerFrameMat);
        postR.position.set(1.78, bld.WALL_H * 0.5, 0);
        postR.userData.sharedAsset = true;
        const header = new T.Mesh(headerGeo, bunkerFrameMat);
        header.position.set(0, bld.WALL_H - 0.34, 0);
        header.userData.sharedAsset = true;

        const leaf = new T.Mesh(leafGeo, bunkerSteelMat);
        leaf.position.set(0, (bld.WALL_H - 0.68) * 0.5, 0);
        leaf.userData.sharedAsset = true;

        const ledF = new T.Mesh(ledGeo, bunkerDoorPBR.ledClosedMat);
        ledF.position.set(-1.55, 1.32, 0.24);
        ledF.userData.sharedAsset = true;
        const ledB = new T.Mesh(ledGeo, bunkerDoorPBR.ledClosedMat);
        ledB.position.set(-1.55, 1.32, -0.24);
        ledB.userData.sharedAsset = true;

        dg.add(postL, postR, header, leaf, ledF, ledB);
        group.add(dg);
        doors.push({
          ...d, open: false, slide: 0, group: dg, leaf, ledF, ledB,
          ledClosedMat: bunkerDoorPBR.ledClosedMat,
          ledOpenMat: bunkerDoorPBR.ledOpenMat
        });
      }
    }

    // Track illuminated Floor 2 wall boards for distance culling
    const wallBoards = [];

    // Large illuminated briefing text wall plaques inside every Floor 2 LinkedIn/Dossier room
    if (bld.floor === 2) {
      const wrapText = (ctx, text, x, y, maxW, lineH, maxLines = 4) => {
        const words = String(text || '').split(/\s+/);
        let line = '';
        let n = 0;
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (ctx.measureText(test).width > maxW && line) {
            ctx.fillText(line, x, y + n * lineH);
            line = w;
            n++;
            if (n >= maxLines) return y + n * lineH;
          } else {
            line = test;
          }
        }
        if (line && n < maxLines) { ctx.fillText(line, x, y + n * lineH); n++; }
        return y + n * lineH;
      };

      for (const rm of bld.rooms) {
        if (rm.type !== bld.PROJECT_ROOM || !rm.project) continue;
        const proj = rm.project;
        const cv = document.createElement('canvas');
        cv.width = 512;
        cv.height = 320;
        const ctx = cv.getContext('2d');
        ctx.scale(0.5, 0.5);
        ctx.fillStyle = '#0c121b';
        ctx.fillRect(0, 0, 1024, 640);
        ctx.strokeStyle = proj.accent || '#6fe7dd';
        ctx.lineWidth = 10;
        ctx.strokeRect(18, 18, 988, 604);

        ctx.fillStyle = proj.accent || '#6fe7dd';
        ctx.font = '700 24px monospace';
        ctx.fillText(proj.status || 'LINKEDIN DOSSIER', 56, 76);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 58px "Space Grotesk", sans-serif';
        ctx.fillText(proj.name, 56, 142);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 28px "Space Grotesk", sans-serif';
        let yy = wrapText(ctx, proj.tagline, 56, 198, 912, 36, 2) + 18;

        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 23px "Space Grotesk", sans-serif';
        yy = wrapText(ctx, proj.desc, 56, yy, 912, 32, 4) + 26;

        ctx.fillStyle = proj.accent || '#6fe7dd';
        for (const feat of (proj.features || []).slice(0, 3)) {
          ctx.fillText(`• ${feat}`, 56, yy);
          yy += 38;
        }
        ctx.fillStyle = '#64748b';
        ctx.font = '600 20px monospace';
        ctx.fillText('PRESS [E] AT TERMINAL FOR FULL LINK & DETAILS', 56, 592);

        const texP = new T.CanvasTexture(cv);
        texP.colorSpace = T.SRGBColorSpace;
        texP.generateMipmaps = false;
        texP.minFilter = T.LinearFilter;
        const board = new T.Mesh(
          new T.PlaneGeometry(4.4, 2.75),
          new T.MeshBasicMaterial({ map: texP })
        );
        const rmC = bld.cellToWorld(rm.cr, rm.cc);
        // Mount on wall opposite primary doorway so player reads it immediately upon entering!
        let px = rmC.x;
        let pz = rmC.z - bld.CELL * 1.48 + 0.08;
        let pyaw = 0;
        if (rm.doors.length > 0) {
          const d = rm.doors[0];
          const dr = d.r - d.inR;
          const dc = d.c - d.inC;
          if (dr < 0) { pz = rmC.z + bld.CELL * 1.46; pyaw = Math.PI; }
          else if (dr > 0) { pz = rmC.z - bld.CELL * 1.46; pyaw = 0; }
          else if (dc < 0) { px = rmC.x + bld.CELL * 1.46; pz = rmC.z; pyaw = -Math.PI * 0.5; }
          else if (dc > 0) { px = rmC.x - bld.CELL * 1.46; pz = rmC.z; pyaw = Math.PI * 0.5; }
        }
        board.position.set(px, 1.92, pz);
        board.rotation.y = pyaw;
        group.add(board);
        wallBoards.push({ mesh: board, x: px, z: pz });
      }
    }

    // Falling 3D water drops & flashlight dust motes
    const waterDrops = createWaterDropsSystem(uniforms, 210);
    group.add(waterDrops.points);

    const dustMotes = createDustMotesSystem(uniforms, 110);
    group.add(dustMotes.points);

    function setGridPower(on, level = on ? 1 : 0) {
      const powerOn = !!on;
      const mul = Math.max(0, Math.min(1.4, level));
      uniforms.uGridPower.value = powerOn ? 1.0 : mul;
      warmTubeMat.color.setHex(powerOn ? 0xfff0d4 : (mul > 0.35 ? 0xb89660 : (mul > 0.1 ? 0x453a28 : 0x10131a)));
      fluorTubeMat.color.setHex(powerOn ? 0xe8f9ff : (mul > 0.35 ? 0x99b8cc : (mul > 0.1 ? 0x354452 : 0x10131a)));
      for (const cb of corridorBlooms) {
        cb.inner.material.opacity = powerOn ? cb.op1 : cb.op1 * mul;
        cb.outer.material.opacity = powerOn ? cb.op2 : cb.op2 * mul;
        cb.inner.visible = powerOn || mul > 0.06;
        cb.outer.visible = powerOn || mul > 0.06;
      }
      for (const lMat of workLightLenses) {
        lMat.color.setHex(powerOn ? 0xfff5e0 : (mul > 0.25 ? 0x9f8b64 : 0x141820));
      }
      for (const wb of workLightBlooms) {
        wb.material.opacity = powerOn ? 0.32 : 0.32 * mul;
        wb.visible = powerOn || mul > 0.06;
      }
      if (powerOn) {
        for (const eb of emergencyBeacons) {
          eb.lensMat.color.setHex(0x3b0d0d);
          eb.bloom.visible = false;
        }
        uniforms.uEmergencyInt.value = 0;
      }
      for (const tm of terminalActors) {
        if (!tm.unlocked) tm.refreshScreen(false, powerOn);
      }
      for (const sd of sideDisplays) {
        sd.setPage(sd.page, powerOn);
      }
    }

    function refreshDisplays(info) {
      for (const dp of displays) dp.refresh(info);
    }

    function setPlanarPass(isMirrorPass) {
      const vis = !isMirrorPass;
      floor.visible = vis;
      shadowCatcher.visible = vis;
      if (waterDrops && waterDrops.points) waterDrops.points.visible = vis;
      if (dustMotes && dustMotes.points) dustMotes.points.visible = vis;
    }

    return {
      group,
      terminals: terminalActors,
      sideDisplays,
      emergencyBeacons,
      switchboards,
      fuses,
      displays,
      setGridPower,
      setPlanarPass,
      refreshDisplays,
      enemies,
      doors,
      wallBoards,
      elevator: elInfo,
      elevatorGroup,
      elevatorCab,
      swayCables,
      nightBeacons,
      zoneLandmarks,
      intelPads,
      waterDrops,
      dustMotes,
      get radarDish() { return radarDish; }
    };
  }

  window.World = {
    WEAPONS,
    createEnvironmentMap,
    createWorldUniforms,
    createBloodWallShaderMaterial,
    buildWeaponViewModel,
    buildBuildingWorld,
    disposeBuildingWorld
  };
})();
