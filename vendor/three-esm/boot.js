/* ==========================================================================
   Lightweight Full Three.js ESM Bootstrap (Zero Build Step)
   Loaded on demand by landing.js when a visitor launches the 3D building.
   Exposes window.THREE (with AnimationMixer, Skeleton, Bone, SkinnedMesh),
   window.GLTFLoader, and window.SkeletonUtils, then loads app scripts in order.
   ========================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as cloneSkinned } from './SkeletonUtils.js';

window.THREE = THREE;
window.GLTFLoader = GLTFLoader;
window.SkeletonUtils = { clone: cloneSkinned };

const emit = (pct, label) => {
  try {
    window.dispatchEvent(new CustomEvent('blacksite:boot', { detail: { pct, label } }));
  } catch (_) {}
};

const loadScript = (src, isModule = false) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  if (isModule) s.type = 'module';
  s.onload = () => resolve();
  s.onerror = () => reject(new Error(`Failed to load ${src}`));
  document.body.appendChild(s);
});

window.BlacksiteBoot = (async () => {
  emit(40, 'Engine ready · loading game modules');
  await loadScript('glb.js?v=4');
  emit(46, 'Loading materials');
  await loadScript('audio.js?v=10');
  if (!window.Dungeon) await loadScript('dungeon.js?v=9');
  emit(56, 'Pouring concrete floors');
  await loadScript('world.js?v=34');
  emit(74, 'Furnishing rooms');
  await loadScript('ragdoll.js?v=5', true);
  emit(80, 'Building the floorplan');
  await loadScript('app.js?v=44');
  emit(100, 'Opening the doors');
  return window.BlacksiteGame || null;
})();
