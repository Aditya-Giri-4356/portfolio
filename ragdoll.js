/* ==========================================================================
   Articulated Enemy Ragdoll Physics Module (self-contained, zero downloads)
   - No external physics engine/wasm: a compact 11-particle Verlet solver with
     distance constraints approximates the capsule rig locally, so killing an
     enemy never triggers a multi-megabyte download or WASM compile mid-fight.
   - Leaves alive enemy movement, AI, and AnimationMixer untouched.
   - On lethal hit: stops mixer/controller, spawns an 11-segment capsule rig
     connected by distance constraints, applies directional knockback,
     collides with the floor and building wall grid, and manages a FIFO pool
     capped at 8 active ragdolls with 12-second TTL cleanup.
   ========================================================================== */
const FIXED_DT = 1 / 60;
const MAX_RAGDOLLS = 8;
const LIFETIME_SEC = 12.0;
const FADE_SEC = 1.1;
const GRAVITY = -9.81;
const SOLVER_ITERS = 5;
const AIR_DAMP = 0.992;

// Legacy group ids kept on the public API for backwards compatibility
const packGroups = (membership, filter) => ((membership & 0xffff) << 16) | (filter & 0xffff);
const ENV_GROUP = packGroups(0x0001, 0xffff);
const RAGDOLL_GROUP = packGroups(0x0002, 0x0001);

// 11-segment anatomical capsule definitions relative to enemy root (y = 0 at boots)
const SEGMENTS = [
  { key: 'pelvis',    localPos: [0, 0.92, 0],     halfH: 0.06, radius: 0.145, color: 0x262d36, mass: 11 },
  { key: 'torso',     localPos: [0, 1.24, 0],     halfH: 0.16, radius: 0.165, color: 0x2f3a36, mass: 24 },
  { key: 'head',      localPos: [0, 1.62, 0.02],  halfH: 0.05, radius: 0.125, color: 0x22262c, mass: 5.5 },
  { key: 'lUpperArm', localPos: [-0.25, 1.29, 0], halfH: 0.12, radius: 0.065, color: 0x35403b, mass: 2.8 },
  { key: 'lLowerArm', localPos: [-0.27, 1.00, 0.04], halfH: 0.11, radius: 0.055, color: 0x2b3330, mass: 2.1 },
  { key: 'rUpperArm', localPos: [0.25, 1.29, 0],  halfH: 0.12, radius: 0.065, color: 0x35403b, mass: 2.8 },
  { key: 'rLowerArm', localPos: [0.27, 1.00, 0.04], halfH: 0.11, radius: 0.055, color: 0x2b3330, mass: 2.1 },
  { key: 'lUpperLeg', localPos: [-0.11, 0.65, 0], halfH: 0.16, radius: 0.082, color: 0x2d3538, mass: 8.5 },
  { key: 'lLowerLeg', localPos: [-0.11, 0.27, 0], halfH: 0.16, radius: 0.070, color: 0x1d2126, mass: 5.2 },
  { key: 'rUpperLeg', localPos: [0.11, 0.65, 0],  halfH: 0.16, radius: 0.082, color: 0x2d3538, mass: 8.5 },
  { key: 'rLowerLeg', localPos: [0.11, 0.27, 0],  halfH: 0.16, radius: 0.070, color: 0x1d2126, mass: 5.2 }
];

// Articulated joint topology (same skeleton as before, expressed as center-distance links)
const JOINTS = [
  { type: 'spherical', a: 'pelvis', b: 'torso' },
  { type: 'spherical', a: 'torso',  b: 'head' },
  { type: 'spherical', a: 'torso', b: 'lUpperArm' },
  { type: 'spherical', a: 'torso', b: 'rUpperArm' },
  { type: 'revolute', a: 'lUpperArm', b: 'lLowerArm' },
  { type: 'revolute', a: 'rUpperArm', b: 'rLowerArm' },
  { type: 'spherical', a: 'pelvis', b: 'lUpperLeg' },
  { type: 'spherical', a: 'pelvis', b: 'rUpperLeg' },
  { type: 'revolute', a: 'lUpperLeg', b: 'lLowerLeg' },
  { type: 'revolute', a: 'rUpperLeg', b: 'rLowerLeg' }
];

// Extra distance braces that keep the corpse from folding into a ball
const EXTRA_CONSTRAINTS = [
  { a: 'lUpperArm', b: 'rUpperArm', stiff: 0.95 }, // shoulder width
  { a: 'lUpperLeg', b: 'rUpperLeg', stiff: 0.95 }, // hip width
  { a: 'pelvis', b: 'head', stiff: 0.5 },          // spine stiffness
  { a: 'torso', b: 'lUpperLeg', stiff: 0.32 },     // waist
  { a: 'torso', b: 'rUpperLeg', stiff: 0.32 }
];

// Which two particles define each capsule's long axis (also keeps head band facing enemy yaw)
const ORIENT_PAIRS = {
  pelvis: ['pelvis', 'torso'],
  torso: ['pelvis', 'head'],
  head: ['torso', 'head'],
  lUpperArm: ['lUpperArm', 'lLowerArm'],
  lLowerArm: ['lUpperArm', 'lLowerArm'],
  rUpperArm: ['rUpperArm', 'rLowerArm'],
  rLowerArm: ['rUpperArm', 'rLowerArm'],
  lUpperLeg: ['lUpperLeg', 'lLowerLeg'],
  lLowerLeg: ['lUpperLeg', 'lLowerLeg'],
  rUpperLeg: ['rUpperLeg', 'rLowerLeg'],
  rLowerLeg: ['rUpperLeg', 'rLowerLeg']
};

const SEG_LOCAL = Object.create(null);
for (const seg of SEGMENTS) SEG_LOCAL[seg.key] = seg.localPos;

// Scratch vectors shared across all ragdolls (avoid per-frame allocations)
let _vx = null;
let _vy = null;
let _vz = null;
let _basis = null;

function ensureTemps(T) {
  if (_vx) return;
  _vx = new T.Vector3();
  _vy = new T.Vector3();
  _vz = new T.Vector3();
  _basis = new T.Matrix4();
}

function orientPart(rag, part) {
  const pair = ORIENT_PAIRS[part.key];
  if (!pair) return;
  const a = rag.byKey[pair[0]];
  const b = rag.byKey[pair[1]];
  if (!a || !b) return;
  let dx = b.pos.x - a.pos.x;
  let dy = b.pos.y - a.pos.y;
  let dz = b.pos.z - a.pos.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const inv = 1 / len;
  dx *= inv; dy *= inv; dz *= inv;

  // Forward hint from the enemy's facing keeps capsule twist / head band stable
  const hx = rag.sinY;
  const hz = rag.cosY;
  // X = normalize(Y × hint) where hint = (hx, 0, hz)
  let xx = dy * hz;
  let xy = dz * hx - dx * hz;
  let xz = -dy * hx;
  const xlen = Math.hypot(xx, xy, xz);
  if (xlen < 1e-3) {
    xx = 1; xy = 0; xz = 0;
  } else {
    const xi = 1 / xlen;
    xx *= xi; xy *= xi; xz *= xi;
  }
  // Z = X × Y
  const zx = xy * dz - xz * dy;
  const zy = xz * dx - xx * dz;
  const zz = xx * dy - xy * dx;
  _vx.set(xx, xy, xz);
  _vy.set(dx, dy, dz);
  _vz.set(zx, zy, zz);
  _basis.makeBasis(_vx, _vy, _vz);
  part.mesh.quaternion.setFromRotationMatrix(_basis);
}

function collidePart(bld, part) {
  const p = part.pos;
  const pv = part.prev;
  const r = part.radius;

  // Floor slab (top face flush at y = 0)
  const minY = part.minY;
  if (p.y < minY) {
    const oldVy = p.y - pv.y; // negative while falling
    p.y = minY;
    pv.x = p.x - (p.x - pv.x) * 0.7;
    pv.z = p.z - (p.z - pv.z) * 0.7;
    pv.y = minY + oldVy * 0.12; // tiny bounce
  }

  // Building walls from the active floorplan grid (zero extra colliders to build)
  if (!bld || !bld.grid || !bld.CELL) return;
  const cols = bld.COLS || 27;
  const rows = bld.ROWS || 27;
  const cell = bld.CELL;
  const half = cell * 0.5;
  const ox = (cols - 1) * 0.5;
  const oz = (rows - 1) * 0.5;

  // Outer bounds
  const minX = (-ox - 0.5) * cell + r;
  const maxX = (ox + 0.5) * cell - r;
  const minZ = (-oz - 0.5) * cell + r;
  const maxZ = (oz + 0.5) * cell - r;
  if (p.x < minX) { p.x = minX; pv.x = p.x; }
  else if (p.x > maxX) { p.x = maxX; pv.x = p.x; }
  if (p.z < minZ) { p.z = minZ; pv.z = p.z; }
  else if (p.z > maxZ) { p.z = maxZ; pv.z = p.z; }

  const cc = Math.floor(p.x / cell + ox + 0.5);
  const rr = Math.floor(p.z / cell + oz + 0.5);
  if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) return;
  const row = bld.grid[rr];
  if (!row || row[cc] !== bld.WALL) return;

  // Inside a wall cell: push out through the nearest face
  const cx = (cc - ox) * cell;
  const cz = (rr - oz) * cell;
  const dx = p.x - cx;
  const dz = p.z - cz;
  const penX = half - Math.abs(dx);
  const penZ = half - Math.abs(dz);
  if (penX < penZ) {
    const sx = dx >= 0 ? 1 : -1;
    p.x = cx + sx * (half + r);
    pv.x = p.x;
  } else {
    const sz = dz >= 0 ? 1 : -1;
    p.z = cz + sz * (half + r);
    pv.z = p.z;
  }
}

function stepRagdoll(rag, bld, dt) {
  const dt2 = dt * dt;
  const parts = rag.parts;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].pos;
    const pv = parts[i].prev;
    const vx = (p.x - pv.x) * AIR_DAMP;
    const vy = (p.y - pv.y) * AIR_DAMP;
    const vz = (p.z - pv.z) * AIR_DAMP;
    pv.x = p.x; pv.y = p.y; pv.z = p.z;
    p.x += vx;
    p.y += vy + GRAVITY * dt2;
    p.z += vz;
  }

  const cons = rag.constraints;
  for (let it = 0; it < SOLVER_ITERS; it++) {
    for (let i = 0; i < cons.length; i++) {
      const c = cons[i];
      const a = c.a.pos;
      const b = c.b.pos;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      const diff = ((d - c.rest) / d) * c.stiff;
      const wa = c.a.invMass / (c.a.invMass + c.b.invMass);
      const wb = 1 - wa;
      a.x += dx * diff * wa; a.y += dy * diff * wa; a.z += dz * diff * wa;
      b.x -= dx * diff * wb; b.y -= dy * diff * wb; b.z -= dz * diff * wb;
    }
  }

  for (let i = 0; i < parts.length; i++) collidePart(bld, parts[i]);
}

function createRagdollSystem() {
  let accumulator = 0;
  let currentBld = null;
  let currentSceneGroup = null;
  const pool = []; // Active ragdolls ordered oldest -> newest (FIFO cap = 8)

  function getTHREE() {
    return window.THREE || null;
  }

  // No external engine to load: the local solver is always available.
  function init() {
    return Promise.resolve(true);
  }

  function rebuildEnvironment(bld) {
    currentBld = bld;
  }

  function disposeRagdoll(rag) {
    if (!rag) return;
    if (rag.group) {
      rag.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      if (rag.group.parent) rag.group.parent.remove(rag.group);
    }
    rag.parts.length = 0;
    rag.constraints.length = 0;
  }

  function clearAll() {
    while (pool.length) disposeRagdoll(pool.shift());
  }

  function selectTargetSegment(rag, hitPoint, isHead) {
    if (isHead && rag.byKey.head) return rag.byKey.head;
    if (!hitPoint) return rag.byKey.torso || rag.parts[0];
    let best = rag.byKey.torso || rag.parts[0];
    let bestD2 = Infinity;
    for (const part of rag.parts) {
      const p = part.pos;
      const dx = p.x - hitPoint.x;
      const dy = p.y - hitPoint.y;
      const dz = p.z - hitPoint.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = part;
      }
    }
    return best;
  }

  function spawnFromEnemy(enemy, opts = {}) {
    const T = getTHREE();
    if (!T || !enemy) return null;
    ensureTemps(T);
    const parentGroup = opts.parentGroup || currentSceneGroup || (enemy.root && enemy.root.parent);
    if (!parentGroup) return null;
    currentSceneGroup = parentGroup;

    // 1. Transition & Cleanup: stop AnimationMixer & disable kinematic controller/capsule
    if (enemy.mixer && typeof enemy.mixer.stopAllAction === 'function') {
      enemy.mixer.stopAllAction();
      enemy.mixer = null;
    }
    if (enemy.kinematicController) enemy.kinematicController = null;
    if (enemy.capsuleCollider && enemy.capsuleCollider.setEnabled) enemy.capsuleCollider.setEnabled(false);

    const baseX = Number.isFinite(enemy.x) ? enemy.x : 0;
    const baseY = Number.isFinite(enemy.y) ? enemy.y : 0;
    const baseZ = Number.isFinite(enemy.z) ? enemy.z : 0;
    const vx0 = Number.isFinite(enemy.vx) ? enemy.vx : 0;
    const vy0 = Number.isFinite(enemy.vy) ? enemy.vy : 0;
    const vz0 = Number.isFinite(enemy.vz) ? enemy.vz : 0;
    const yaw = enemy.yaw || 0;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Enforce FIFO pool cap (MAX_RAGDOLLS = 8)
    while (pool.length >= MAX_RAGDOLLS) {
      disposeRagdoll(pool.shift());
    }

    const ragGroup = new T.Group();
    ragGroup.name = `ragdoll-${performance.now().toFixed(0)}`;
    parentGroup.add(ragGroup);

    const parts = [];
    const byKey = Object.create(null);
    for (const seg of SEGMENTS) {
      const lx = seg.localPos[0];
      const ly = seg.localPos[1];
      const lz = seg.localPos[2];
      const wx = baseX + lx * cosY + lz * sinY;
      const wy = baseY + ly;
      const wz = baseZ - lx * sinY + lz * cosY;

      // Visual capsule mesh matching tactical operator gear (reuses CapsuleGeometry when available)
      const geo = T.CapsuleGeometry
        ? new T.CapsuleGeometry(seg.radius, seg.halfH * 2, 4, 8)
        : new T.CylinderGeometry(seg.radius, seg.radius, seg.halfH * 2 + seg.radius * 1.4, 8);
      const mat = new T.MeshStandardMaterial({
        color: seg.color,
        roughness: seg.key === 'head' ? 0.52 : 0.82,
        metalness: seg.key === 'head' ? 0.25 : 0.08,
        transparent: true,
        opacity: 1.0
      });
      const mesh = new T.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(wx, wy, wz);

      // Add subtle visor/NVG stripe on head so downed operator reads cleanly
      if (seg.key === 'head') {
        const band = new T.Mesh(
          new T.BoxGeometry(0.18, 0.045, 0.14),
          new T.MeshStandardMaterial({ color: 0x15181c, roughness: 0.45, metalness: 0.35 })
        );
        band.position.set(0, 0.02, 0.08);
        mesh.add(band);
      }
      ragGroup.add(mesh);

      const entry = {
        key: seg.key,
        mesh,
        mat,
        radius: seg.radius,
        invMass: 1 / seg.mass,
        minY: Math.max(0.06, seg.radius * 0.92),
        pos: { x: wx, y: wy, z: wz },
        prev: { x: wx - vx0 * FIXED_DT, y: wy - vy0 * FIXED_DT, z: wz - vz0 * FIXED_DT }
      };
      parts.push(entry);
      byKey[seg.key] = entry;
    }

    // Distance constraints: one per skeleton joint + torso/limb braces
    const constraints = [];
    const addConstraint = (a, b, stiff) => {
      const pa = byKey[a];
      const pb = byKey[b];
      if (!pa || !pb) return;
      const la = SEG_LOCAL[a];
      const lb = SEG_LOCAL[b];
      const rest = Math.hypot(lb[0] - la[0], lb[1] - la[1], lb[2] - la[2]);
      constraints.push({ a: pa, b: pb, rest, stiff });
    };
    for (const j of JOINTS) addConstraint(j.a, j.b, 1.0);
    for (const b of EXTRA_CONSTRAINTS) addConstraint(b.a, b.b, b.stiff);

    const rag = {
      group: ragGroup,
      parts,
      byKey,
      constraints,
      onGroundImpact: typeof opts.onGroundImpact === 'function' ? opts.onGroundImpact : null,
      groundSplashed: false,
      age: 0,
      sinY,
      cosY
    };
    for (const part of parts) orientPart(rag, part);
    pool.push(rag);
    enemy.ragdollActive = true;
    if (enemy.root) enemy.root.visible = false;

    // 2. Apply directional bullet knockback to the struck limb (Verlet velocity = pos - prev)
    if (opts.hitDir) {
      const hd = opts.hitDir;
      const targetPart = selectTargetSegment(rag, opts.hitPoint, opts.isHead);
      const force = Number.isFinite(opts.knockback) ? opts.knockback : 11.5;
      const k = force * 2.2 * targetPart.invMass * FIXED_DT;
      targetPart.prev.x -= hd.x * k;
      targetPart.prev.y -= Math.max(hd.y, 0.085) * k * 1.25;
      targetPart.prev.z -= hd.z * k;
      if (targetPart.mat) {
        targetPart.mat.color.setHex(0x165e24);
        targetPart.mat.emissive.setHex(0x06290d);
      }
    }

    return rag;
  }

  function update(dt) {
    if (pool.length === 0) return;
    accumulator = Math.min(0.1, accumulator + Math.max(0, dt));
    let steps = 0;
    while (accumulator >= FIXED_DT) {
      for (let i = 0; i < pool.length; i++) stepRagdoll(pool[i], currentBld, FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }

    for (let i = pool.length - 1; i >= 0; i--) {
      const rag = pool[i];
      rag.age += dt;
      if (rag.age >= LIFETIME_SEC) {
        disposeRagdoll(rag);
        pool.splice(i, 1);
        continue;
      }

      if (steps > 0) {
        for (const part of rag.parts) {
          part.mesh.position.set(part.pos.x, part.pos.y, part.pos.z);
          orientPart(rag, part);
        }
        if (rag.onGroundImpact && !rag.groundSplashed) {
          const torso = rag.byKey.torso || rag.byKey.pelvis;
          if (torso && torso.pos.y <= 0.48) {
            rag.groundSplashed = true;
            rag.onGroundImpact(torso.pos.x, torso.pos.z);
          }
        }
      }

      // Smooth fade-out during the final 1.1s before pool disposal
      if (rag.age > LIFETIME_SEC - FADE_SEC) {
        const alpha = Math.max(0, (LIFETIME_SEC - rag.age) / FADE_SEC);
        for (const part of rag.parts) part.mat.opacity = alpha;
      }
    }
  }

  function setSceneGroup(group) {
    currentSceneGroup = group;
  }

  function syncSkinnedBones() {
    // Capsule rig replaces the skinned body at spawn; kept as a no-op for API compatibility
  }

  return {
    init,
    isReady: () => true,
    rebuildEnvironment,
    setSceneGroup,
    spawnFromEnemy,
    syncSkinnedBones,
    update,
    clearAll,
    get activeCount() { return pool.length; },
    MAX_RAGDOLLS,
    LIFETIME_SEC,
    ENV_GROUP,
    RAGDOLL_GROUP
  };
}

const ragdollSystem = createRagdollSystem();
window.RagdollSystem = ragdollSystem;
export default ragdollSystem;
