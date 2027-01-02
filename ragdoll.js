/* ==========================================================================
   Articulated Enemy Ragdoll Physics Module (@dimforge/rapier3d-compat)
   - Self-hosted zero-bundler ES module (`./vendor/rapier.mjs`).
   - Leaves alive enemy movement, AI, and AnimationMixer untouched.
   - On lethal hit: stops mixer/controller, spawns an 11-segment capsule rig
     connected by spherical (neck/shoulders/hips/spine) and limited revolute
     (elbows/knees) joints, prevents self-collision via bitmasks, applies
     directional knockback via applyImpulseAtPoint, syncs visual meshes (and
     optional THREE.SkinnedMesh bones into parent local space), and manages a
     FIFO pool capped at 8 active ragdolls with 6-second TTL cleanup.
   ========================================================================== */
// Rapier (~4.3 MB wasm+js) is loaded lazily the first time ragdolls are needed,
// so it never competes with the game's boot payload.
let RAPIER = null;
let rapierPromise = null;
function loadRapier() {
  if (rapierPromise) return rapierPromise;
  rapierPromise = import('./vendor/rapier.mjs')
    .then((mod) => {
      RAPIER = mod.default || mod;
      return RAPIER;
    })
    .catch((err) => {
      rapierPromise = null;
      throw err;
    });
  return rapierPromise;
}

const FIXED_DT = 1 / 60;
const MAX_RAGDOLLS = 8;
const LIFETIME_SEC = 12.0;
const FADE_SEC = 1.1;

// Collision group bitmasks: (membership << 16) | filter
// Static environment (0x0001) collides with all groups (0xFFFF).
// Ragdoll limbs (0x0002) collide ONLY with static environment (0x0001) — zero self/inter-limb collision.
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

// Articulated joint topology: spherical for spine/neck/shoulders/hips, limited revolute for elbows/knees
const JOINTS = [
  // Spine & Neck (spherical)
  { type: 'spherical', a: 'pelvis', b: 'torso', anchorA: [0, 0.12, 0], anchorB: [0, -0.20, 0] },
  { type: 'spherical', a: 'torso',  b: 'head',  anchorA: [0, 0.24, 0], anchorB: [0, -0.14, -0.02] },
  // Shoulders (spherical)
  { type: 'spherical', a: 'torso', b: 'lUpperArm', anchorA: [-0.21, 0.17, 0], anchorB: [0.04, 0.12, 0] },
  { type: 'spherical', a: 'torso', b: 'rUpperArm', anchorA: [0.21, 0.17, 0],  anchorB: [-0.04, 0.12, 0] },
  // Elbows (revolute with angular limits preventing hyper-extension)
  { type: 'revolute', a: 'lUpperArm', b: 'lLowerArm', anchorA: [0, -0.15, 0], anchorB: [0, 0.14, 0], axis: [1, 0, 0], limits: [-2.35, -0.05] },
  { type: 'revolute', a: 'rUpperArm', b: 'rLowerArm', anchorA: [0, -0.15, 0], anchorB: [0, 0.14, 0], axis: [1, 0, 0], limits: [-2.35, -0.05] },
  // Hips (spherical)
  { type: 'spherical', a: 'pelvis', b: 'lUpperLeg', anchorA: [-0.11, -0.08, 0], anchorB: [0, 0.19, 0] },
  { type: 'spherical', a: 'pelvis', b: 'rUpperLeg', anchorA: [0.11, -0.08, 0],  anchorB: [0, 0.19, 0] },
  // Knees (revolute with angular limits preventing backward hyper-extension)
  { type: 'revolute', a: 'lUpperLeg', b: 'lLowerLeg', anchorA: [0, -0.20, 0], anchorB: [0, 0.18, 0], axis: [1, 0, 0], limits: [0.05, 2.35] },
  { type: 'revolute', a: 'rUpperLeg', b: 'rLowerLeg', anchorA: [0, -0.20, 0], anchorB: [0, 0.18, 0], axis: [1, 0, 0], limits: [0.05, 2.35] }
];

// Optional bone name matchers when syncing a THREE.SkinnedMesh skeleton directly
const BONE_NAME_MAP = {
  pelvis:    /hips|pelvis/i,
  torso:     /spine|chest|torso/i,
  head:      /head/i,
  lUpperArm: /left.*upperarm|left.*arm$|shoulder.*l/i,
  lLowerArm: /left.*forearm|left.*lowerarm|elbow.*l/i,
  rUpperArm: /right.*upperarm|right.*arm$|shoulder.*r/i,
  rLowerArm: /right.*forearm|right.*lowerarm|elbow.*r/i,
  lUpperLeg: /left.*upleg|left.*thigh|hip.*l/i,
  lLowerLeg: /left.*leg$|left.*shin|calf.*l/i,
  rUpperLeg: /right.*upleg|right.*thigh|hip.*r/i,
  rLowerLeg: /right.*leg$|right.*shin|calf.*r/i
};

function createRagdollSystem() {
  let ready = false;
  let initPromise = null;
  let world = null;
  let staticBodies = [];
  let accumulator = 0;
  let currentBld = null;
  let currentSceneGroup = null;
  const pool = []; // Active ragdolls ordered oldest -> newest (FIFO cap = 8)

  function getTHREE() {
    return window.THREE || null;
  }

  function init() {
    if (initPromise) return initPromise;
    initPromise = loadRapier()
      .then((R) => R.init())
      .then(() => {
        world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
        ready = true;
        if (currentBld) rebuildEnvironment(currentBld);
        return true;
      })
      .catch((err) => {
        console.warn('Rapier ragdoll initialization failed:', err);
        initPromise = null;
        return false;
      });
    return initPromise;
  }

  function clearStaticBodies() {
    if (!world) return;
    for (const b of staticBodies) {
      try { world.removeRigidBody(b); } catch (_) {}
    }
    staticBodies = [];
  }

  function rebuildEnvironment(bld) {
    currentBld = bld;
    if (!ready || !world || !bld) return;
    clearStaticBodies();

    // Static floor slab (top face flush at y = 0; 1.0m thick so fast falling limbs never tunnel)
    const cols = bld.COLS || bld.cols || 27;
    const rows = bld.ROWS || bld.rows || 27;
    const spanX = cols * bld.CELL;
    const spanZ = rows * bld.CELL;
    const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    const floorCol = RAPIER.ColliderDesc.cuboid(spanX * 0.7, 0.5, spanZ * 0.7)
      .setCollisionGroups(ENV_GROUP)
      .setFriction(0.88)
      .setRestitution(0.04);
    world.createCollider(floorCol, floorBody);
    staticBodies.push(floorBody);

    // Static wall colliders merged along rows for lightweight broadphase performance
    const halfH = bld.WALL_H * 0.5;
    const halfCell = bld.CELL * 0.5;
    for (let r = 0; r < rows; r++) {
      let c = 0;
      while (c < cols) {
        if (bld.grid[r][c] !== bld.WALL) { c++; continue; }
        let end = c;
        while (end + 1 < cols && bld.grid[r][end + 1] === bld.WALL) end++;
        const len = end - c + 1;
        const p0 = bld.cellToWorld(r, c);
        const p1 = bld.cellToWorld(r, end);
        const cx = (p0.x + p1.x) * 0.5;
        const cz = (p0.z + p1.z) * 0.5;
        const wb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, halfH, cz));
        const wc = RAPIER.ColliderDesc.cuboid(len * halfCell, halfH, halfCell)
          .setCollisionGroups(ENV_GROUP)
          .setFriction(0.75)
          .setRestitution(0.1);
        world.createCollider(wc, wb);
        staticBodies.push(wb);
        c = end + 1;
      }
    }
  }

  function disposeRagdoll(rag) {
    if (!rag) return;
    if (world) {
      for (const j of rag.joints) {
        try { world.removeImpulseJoint(j, true); } catch (_) {}
      }
      for (const entry of rag.parts) {
        try { world.removeRigidBody(entry.body); } catch (_) {}
      }
    }
    if (rag.group && rag.group.parent) rag.group.parent.remove(rag.group);
    for (const entry of rag.parts) {
      if (entry.mesh) {
        if (entry.mesh.geometry) entry.mesh.geometry.dispose();
        if (entry.mesh.material) entry.mesh.material.dispose();
      }
    }
    rag.joints.length = 0;
    rag.parts.length = 0;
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
      const tr = part.body.translation();
      const dx = tr.x - hitPoint.x;
      const dy = tr.y - hitPoint.y;
      const dz = tr.z - hitPoint.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = part;
      }
    }
    return best;
  }

  /**
   * Convert Rapier body world transforms into each THREE.Bone's parent local space
   * and update the SkinnedMesh skeleton.
   */
  function syncSkinnedBones(rag, skinnedMesh) {
    const T = getTHREE();
    if (!T || !skinnedMesh || !skinnedMesh.skeleton) return;
    const worldPos = new T.Vector3();
    const worldQuat = new T.Quaternion();
    const parentWorldQuat = new T.Quaternion();
    const bones = skinnedMesh.skeleton.bones || [];

    for (const bone of bones) {
      const binding = rag.boneBindings.get(bone);
      if (!binding) continue;
      const tr = binding.body.translation();
      const rot = binding.body.rotation();
      worldPos.set(tr.x, tr.y, tr.z);
      worldQuat.set(rot.x, rot.y, rot.z, rot.w);

      if (bone.parent) {
        bone.parent.updateWorldMatrix(true, false);
        bone.parent.worldToLocal(worldPos);
        bone.parent.getWorldQuaternion(parentWorldQuat);
        worldQuat.premultiply(parentWorldQuat.invert());
      }
      bone.position.copy(worldPos);
      bone.quaternion.copy(worldQuat);
    }
    skinnedMesh.skeleton.update();
  }

  function spawnFromEnemy(enemy, opts = {}) {
    const T = getTHREE();
    if (!T || !enemy) return null;
    if (!ready || !world) {
      init();
      return null;
    }

    const parentGroup = opts.parentGroup || currentSceneGroup || (enemy.root && enemy.root.parent);
    if (!parentGroup) return null;
    currentSceneGroup = parentGroup;

    // 1. Transition & Cleanup: stop AnimationMixer & disable kinematic controller/capsule
    if (enemy.mixer && typeof enemy.mixer.stopAllAction === 'function') {
      enemy.mixer.stopAllAction();
      enemy.mixer = null;
    }
    if (enemy.kinematicController) enemy.kinematicController = null;
    if (enemy.capsuleCollider) enemy.capsuleCollider.setEnabled(false);

    const linVel = {
      x: Number.isFinite(enemy.vx) ? enemy.vx : 0,
      y: Number.isFinite(enemy.vy) ? enemy.vy : 0,
      z: Number.isFinite(enemy.vz) ? enemy.vz : 0
    };

    // Enforce FIFO pool cap (MAX_RAGDOLLS = 8)
    while (pool.length >= MAX_RAGDOLLS) {
      disposeRagdoll(pool.shift());
    }

    const cosY = Math.cos(enemy.yaw || 0);
    const sinY = Math.sin(enemy.yaw || 0);
    const ragGroup = new T.Group();
    ragGroup.name = `ragdoll-${performance.now().toFixed(0)}`;
    parentGroup.add(ragGroup);

    const parts = [];
    const byKey = Object.create(null);
    const bodyRot = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), enemy.yaw || 0);

    // 2. Spawn 11 dynamic rigid bodies + capsule colliders with self-collision disabled via bitmask
    for (const seg of SEGMENTS) {
      const lx = seg.localPos[0];
      const ly = seg.localPos[1];
      const lz = seg.localPos[2];
      const wx = enemy.x + lx * cosY + lz * sinY;
      const wy = ly;
      const wz = enemy.z - lx * sinY + lz * cosY;

      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(wx, wy, wz)
        .setRotation({ x: bodyRot.x, y: bodyRot.y, z: bodyRot.z, w: bodyRot.w })
        .setLinvel(linVel.x, linVel.y, linVel.z)
        .setLinearDamping(0.45)
        .setAngularDamping(0.75);

      const body = world.createRigidBody(rbDesc);
      const colDesc = RAPIER.ColliderDesc.capsule(seg.halfH, seg.radius)
        .setCollisionGroups(RAGDOLL_GROUP)
        .setFriction(0.78)
        .setRestitution(0.08)
        .setMass(seg.mass);
      world.createCollider(colDesc, body);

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
      mesh.quaternion.copy(bodyRot);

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

      const entry = { key: seg.key, body, mesh, mat, minY: Math.max(0.06, seg.radius * 0.92) };
      parts.push(entry);
      byKey[seg.key] = entry;
    }

    // 3. Connect limbs via spherical (hips/shoulders/neck/spine) and limited revolute (elbows/knees) joints
    const joints = [];
    for (const jDef of JOINTS) {
      const partA = byKey[jDef.a];
      const partB = byKey[jDef.b];
      if (!partA || !partB) continue;
      const aA = { x: jDef.anchorA[0], y: jDef.anchorA[1], z: jDef.anchorA[2] };
      const aB = { x: jDef.anchorB[0], y: jDef.anchorB[1], z: jDef.anchorB[2] };
      let jd;
      if (jDef.type === 'revolute') {
        jd = RAPIER.JointData.revolute(aA, aB, { x: jDef.axis[0], y: jDef.axis[1], z: jDef.axis[2] });
        jd.limitsEnabled = true;
        jd.limits = jDef.limits.slice();
      } else {
        jd = RAPIER.JointData.spherical(aA, aB);
      }
      joints.push(world.createImpulseJoint(jd, partA.body, partB.body, true));
    }

    // Prepare optional SkinnedMesh bone binding map if enemy owns a skinned mesh
    let skinnedMesh = null;
    const boneBindings = new Map();
    if (enemy.root) {
      enemy.root.traverse((obj) => {
        if (!skinnedMesh && obj.isSkinnedMesh && obj.skeleton && obj.skeleton.bones) {
          skinnedMesh = obj;
        }
      });
      if (skinnedMesh) {
        for (const bone of skinnedMesh.skeleton.bones) {
          for (const [segKey, rx] of Object.entries(BONE_NAME_MAP)) {
            if (rx.test(bone.name || '') && byKey[segKey]) {
              boneBindings.set(bone, byKey[segKey]);
              break;
            }
          }
        }
      }
      // Always hand visual ownership cleanly to the 11-capsule Rapier corpse so killed soldiers collapse cleanly onto the floor
      enemy.root.visible = false;
      boneBindings.clear();
    }

    const rag = {
      group: ragGroup,
      parts,
      byKey,
      joints,
      skinnedMesh: boneBindings.size > 0 ? skinnedMesh : null,
      boneBindings,
      onGroundImpact: typeof opts.onGroundImpact === 'function' ? opts.onGroundImpact : null,
      groundSplashed: false,
      age: 0
    };
    pool.push(rag);
    enemy.ragdollActive = true;

    // 4. Apply directional bullet knockback impulse at exact raycast hit point on the struck limb collider
    if (opts.hitDir) {
      const targetPart = selectTargetSegment(rag, opts.hitPoint, opts.isHead);
      const force = Number.isFinite(opts.knockback) ? opts.knockback : 11.5;
      const imp = {
        x: opts.hitDir.x * force,
        y: Math.max(opts.hitDir.y * force, 0.35 * force * 0.25),
        z: opts.hitDir.z * force
      };
      const pt = opts.hitPoint || targetPart.body.translation();
      targetPart.body.applyImpulseAtPoint(imp, { x: pt.x, y: pt.y, z: pt.z }, true);
      if (targetPart.mat) {
        targetPart.mat.color.setHex(0x165e24);
        targetPart.mat.emissive.setHex(0x06290d);
      }
    }

    return rag;
  }

  function update(dt) {
    if (!ready || !world || pool.length === 0) return;
    accumulator = Math.min(0.1, accumulator + Math.max(0, dt));
    let stepped = false;
    while (accumulator >= FIXED_DT) {
      world.step();
      accumulator -= FIXED_DT;
      stepped = true;
    }

    for (let i = pool.length - 1; i >= 0; i--) {
      const rag = pool[i];
      rag.age += dt;
      if (rag.age >= LIFETIME_SEC) {
        disposeRagdoll(rag);
        pool.splice(i, 1);
        continue;
      }

      if (stepped) {
        for (const part of rag.parts) {
          let tr = part.body.translation();
          const rot = part.body.rotation();
          if (tr.y < part.minY) {
            const v = part.body.linvel();
            part.body.setTranslation({ x: tr.x, y: part.minY, z: tr.z }, true);
            part.body.setLinvel({ x: v.x * 0.72, y: Math.max(0, v.y * 0.05), z: v.z * 0.72 }, true);
            tr = { x: tr.x, y: part.minY, z: tr.z };
          }
          if (rag.onGroundImpact && !rag.groundSplashed && (part.key === 'torso' || part.key === 'pelvis') && tr.y <= 0.48) {
            rag.groundSplashed = true;
            rag.onGroundImpact(tr.x, tr.z);
          }
          part.mesh.position.set(tr.x, tr.y, tr.z);
          part.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
        }
        if (rag.skinnedMesh) syncSkinnedBones(rag, rag.skinnedMesh);
      }

      // Smooth fade-out during the final 0.8s before pool disposal
      if (rag.age > LIFETIME_SEC - FADE_SEC) {
        const alpha = Math.max(0, (LIFETIME_SEC - rag.age) / FADE_SEC);
        for (const part of rag.parts) part.mat.opacity = alpha;
      }
    }
  }

  function setSceneGroup(group) {
    currentSceneGroup = group;
  }

  return {
    init,
    isReady: () => ready,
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
// app.js calls window.RagdollSystem.init() once the visitor is inside the building
// (idle preload) or on the first ragdoll request.
window.RagdollSystem = ragdollSystem;
export default ragdollSystem;
