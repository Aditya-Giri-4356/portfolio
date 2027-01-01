/* ==========================================================================
   Lightweight Full Three.js ESM Bootstrap (Zero Build Step)
   Exposes window.THREE (with AnimationMixer, Skeleton, Bone, SkinnedMesh),
   window.GLTFLoader, and window.SkeletonUtils, then loads app scripts in order.
   ========================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as cloneSkinned } from './SkeletonUtils.js';

window.THREE = THREE;
window.GLTFLoader = GLTFLoader;
window.SkeletonUtils = { clone: cloneSkinned };

const loadScript = (src, isModule = false) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  if (isModule) s.type = 'module';
  s.onload = () => resolve();
  s.onerror = (e) => reject(e);
  document.body.appendChild(s);
});

(async () => {
  await loadScript('glb.js?v=2');
  await loadScript('audio.js?v=8');
  await loadScript('dungeon.js?v=8');
  await loadScript('world.js?v=30');
  await loadScript('ragdoll.js?v=3', true);
  await loadScript('app.js?v=41');
})();
