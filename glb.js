/* ==========================================================================
   Lightweight glTF 2.0 Binary (.glb) Loader for Self-Hosted Open-Source Assets
   Uses only core Three.js primitives (BufferGeometry, BufferAttribute, Mesh,
   MeshStandardMaterial, CanvasTexture) with zero external loader dependencies.
   ========================================================================== */
(() => {
  'use strict';

  const T = window.THREE;
  const cache = new Map();

  const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

  function readAccessor(json, binBuf, accIndex) {
    const acc = json.accessors[accIndex];
    const bv = json.bufferViews[acc.bufferView];
    const compCount = TYPE_COUNT[acc.type] || 1;
    const count = acc.count;
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const view = new DataView(binBuf);

    let compSize = 4;
    if (acc.componentType === 5123 || acc.componentType === 5122) compSize = 2;
    else if (acc.componentType === 5121 || acc.componentType === 5120) compSize = 1;

    const stride = bv.byteStride || compCount * compSize;

    // Index buffer
    if (compCount === 1 && (acc.componentType === 5123 || acc.componentType === 5125 || acc.componentType === 5121)) {
      const out = acc.componentType === 5125 ? new Uint32Array(count) : new Uint16Array(count);
      for (let i = 0; i < count; i++) {
        const off = byteOffset + i * stride;
        if (acc.componentType === 5125) out[i] = view.getUint32(off, true);
        else if (acc.componentType === 5123) out[i] = view.getUint16(off, true);
        else out[i] = view.getUint8(off);
      }
      return out;
    }

    // Float attributes (POSITION, NORMAL, TEXCOORD_0)
    const out = new Float32Array(count * compCount);
    for (let i = 0; i < count; i++) {
      const base = byteOffset + i * stride;
      for (let k = 0; k < compCount; k++) {
        const off = base + k * compSize;
        if (acc.componentType === 5126) {
          out[i * compCount + k] = view.getFloat32(off, true);
        } else if (acc.componentType === 5123) {
          const v = view.getUint16(off, true);
          out[i * compCount + k] = acc.normalized ? v / 65535 : v;
        } else if (acc.componentType === 5122) {
          // KHR_mesh_quantization: signed 16-bit normalized POSITION / NORMAL / TANGENT
          const v = view.getInt16(off, true);
          out[i * compCount + k] = acc.normalized ? Math.max(v / 32767, -1) : v;
        } else if (acc.componentType === 5121) {
          const v = view.getUint8(off);
          out[i * compCount + k] = acc.normalized ? v / 255 : v;
        } else if (acc.componentType === 5120) {
          // KHR_mesh_quantization: signed 8-bit normalized attributes
          const v = view.getInt8(off);
          out[i * compCount + k] = acc.normalized ? Math.max(v / 127, -1) : v;
        }
      }
    }
    return out;
  }

  function decodeImageTexture(json, binBuf, texIndex, isSRGB = true) {
    const texDef = json.textures && json.textures[texIndex];
    if (!texDef) return Promise.resolve(null);
    const srcIdx = texDef.source !== undefined
      ? texDef.source
      : (texDef.extensions && texDef.extensions.EXT_texture_webp && texDef.extensions.EXT_texture_webp.source);
    if (srcIdx === undefined) return Promise.resolve(null);
    const imgDef = json.images && json.images[srcIdx];
    if (!imgDef || imgDef.bufferView === undefined) return Promise.resolve(null);

    const bv = json.bufferViews[imgDef.bufferView];
    const slice = new Uint8Array(binBuf, bv.byteOffset || 0, bv.byteLength);
    const blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });
    const url = URL.createObjectURL(blob);

    const sampler = (texDef.sampler !== undefined && json.samplers) ? json.samplers[texDef.sampler] : null;
    const mapWrap = (w) => {
      if (w === 33071) return T.ClampToEdgeWrapping !== undefined ? T.ClampToEdgeWrapping : 1001;
      if (w === 33648) return T.MirroredRepeatWrapping !== undefined ? T.MirroredRepeatWrapping : 1002;
      return T.RepeatWrapping !== undefined ? T.RepeatWrapping : 1000;
    };

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const cv = document.createElement('canvas');
        // Clamp oversized embedded textures (e.g. 4K Sketchfab maps) to 1024px to stay within GPU budget
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        cv.width = Math.max(1, Math.round(img.width * scale));
        cv.height = Math.max(1, Math.round(img.height * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const tex = new T.CanvasTexture(cv);
        tex.colorSpace = isSRGB ? T.SRGBColorSpace : (T.NoColorSpace || '');
        tex.flipY = false;
        tex.anisotropy = 4;
        if (sampler) {
          if (sampler.wrapS) tex.wrapS = mapWrap(sampler.wrapS);
          if (sampler.wrapT) tex.wrapT = mapWrap(sampler.wrapT);
        } else {
          tex.wrapS = tex.wrapT = mapWrap(10497);
        }
        tex.needsUpdate = true;
        resolve(tex);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  async function parseGLB(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const buf = await res.arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`Invalid GLB: ${url}`);

    let offset = 12;
    let json = null;
    let binBuf = new ArrayBuffer(0);
    while (offset < buf.byteLength) {
      const chunkLen = dv.getUint32(offset, true);
      const chunkType = dv.getUint32(offset + 4, true);
      const chunkStart = offset + 8;
      if (chunkType === 0x4e4f534a) {
        const text = new TextDecoder().decode(new Uint8Array(buf, chunkStart, chunkLen));
        json = JSON.parse(text);
      } else if (chunkType === 0x004e4942) {
        binBuf = buf.slice(chunkStart, chunkStart + chunkLen);
      }
      offset = chunkStart + chunkLen;
    }
    if (!json) throw new Error(`Missing JSON chunk in ${url}`);

    // Build shared materials with full PBR maps (baseColor, normal, metallicRoughness, emissive)
    const materials = await Promise.all((json.materials || [{}]).map(async (mDef) => {
      const pbr = mDef.pbrMetallicRoughness || {};
      const cf = pbr.baseColorFactor || [1, 1, 1, 1];
      const ef = mDef.emissiveFactor || [0, 0, 0];
      const [map, normalMap, mrMap, emissiveMap] = await Promise.all([
        pbr.baseColorTexture ? decodeImageTexture(json, binBuf, pbr.baseColorTexture.index, true) : null,
        mDef.normalTexture ? decodeImageTexture(json, binBuf, mDef.normalTexture.index, false) : null,
        pbr.metallicRoughnessTexture ? decodeImageTexture(json, binBuf, pbr.metallicRoughnessTexture.index, false) : null,
        mDef.emissiveTexture ? decodeImageTexture(json, binBuf, mDef.emissiveTexture.index, true) : null
      ]);
      const matCfg = {
        color: new T.Color(cf[0], cf[1], cf[2]),
        roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72,
        metalness: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.15,
        map
      };
      if (normalMap) matCfg.normalMap = normalMap;
      if (mrMap) {
        matCfg.roughnessMap = mrMap;
        matCfg.metalnessMap = mrMap;
      }
      if (emissiveMap && (ef[0] > 0 || ef[1] > 0 || ef[2] > 0)) {
        matCfg.emissive = new T.Color(ef[0], ef[1], ef[2]);
        matCfg.emissiveMap = emissiveMap;
      }
      return new T.MeshStandardMaterial(matCfg);
    }));

    // Build shared geometries per mesh primitive
    const meshes = (json.meshes || []).map((mDef) => {
      return mDef.primitives.map((prim) => {
        const geo = new T.BufferGeometry();
        const pos = readAccessor(json, binBuf, prim.attributes.POSITION);
        geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        if (prim.attributes.NORMAL !== undefined) {
          geo.setAttribute('normal', new T.BufferAttribute(readAccessor(json, binBuf, prim.attributes.NORMAL), 3));
        } else {
          geo.computeVertexNormals();
        }
        if (prim.attributes.TEXCOORD_0 !== undefined) {
          geo.setAttribute('uv', new T.BufferAttribute(readAccessor(json, binBuf, prim.attributes.TEXCOORD_0), 2));
        }
        if (prim.indices !== undefined) {
          geo.setIndex(new T.BufferAttribute(readAccessor(json, binBuf, prim.indices), 1));
        }
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        return {
          geo,
          mat: materials[prim.material !== undefined ? prim.material : 0]
        };
      });
    });

    function instantiate() {
      const root = new T.Group();
      const nodesByName = {};

      function buildNode(nodeIdx) {
        const nDef = json.nodes[nodeIdx];
        const nodeObj = new T.Group();
        if (nDef.name) {
          nodeObj.name = nDef.name;
          nodesByName[nDef.name] = nodeObj;
        }
        if (nDef.matrix) {
          const m = new T.Matrix4().fromArray(nDef.matrix);
          m.decompose(nodeObj.position, nodeObj.quaternion, nodeObj.scale);
        } else {
          if (nDef.translation) nodeObj.position.fromArray(nDef.translation);
          if (nDef.rotation) nodeObj.quaternion.fromArray(nDef.rotation);
          if (nDef.scale) nodeObj.scale.fromArray(nDef.scale);
        }
        if (nDef.mesh !== undefined) {
          for (const part of meshes[nDef.mesh]) {
            const mesh = new T.Mesh(part.geo, part.mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            nodeObj.add(mesh);
          }
        }
        if (nDef.children) {
          for (const ch of nDef.children) nodeObj.add(buildNode(ch));
        }
        return nodeObj;
      }

      const sceneDef = (json.scenes && json.scenes[json.scene || 0]) || { nodes: json.nodes.map((_, i) => i) };
      for (const nIdx of (sceneDef.nodes || [])) root.add(buildNode(nIdx));

      // Compute combined untransformed/local bounds from accessors
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      root.updateMatrixWorld(true);
      const v = new T.Vector3();
      root.traverse((obj) => {
        if (!obj.geometry || !obj.geometry.boundingBox) return;
        const bb = obj.geometry.boundingBox;
        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
              v.set(ix ? bb.max.x : bb.min.x, iy ? bb.max.y : bb.min.y, iz ? bb.max.z : bb.min.z);
              v.applyMatrix4(obj.matrixWorld);
              if (v.x < minX) minX = v.x;
              if (v.y < minY) minY = v.y;
              if (v.z < minZ) minZ = v.z;
              if (v.x > maxX) maxX = v.x;
              if (v.y > maxY) maxY = v.y;
              if (v.z > maxZ) maxZ = v.z;
            }
          }
        }
      });

      return {
        group: root,
        nodesByName,
        bounds: { minX, minY, minZ, maxX, maxY, maxZ }
      };
    }

    return { instantiate };
  }

  function loadGLB(url) {
    if (!cache.has(url)) {
      cache.set(url, parseGLB(url).catch((err) => {
        cache.delete(url);
        throw err;
      }));
    }
    return cache.get(url).then((asset) => asset.instantiate());
  }

  window.GLB = { loadGLB };
})();
