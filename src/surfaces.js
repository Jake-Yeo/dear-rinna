import * as THREE from 'three';

// Packed linear data from Poly Haven surface scans. Ground RGB = asphalt, granite paving,
// turf luminance. Asphalt RG = tangent normal XY, B = roughness. The tiles are 1.8–3 m wide.
const cache = new Map();
export function surfaceTexture(name) {
  if (!cache.has(name)) {
    const tex = new THREE.TextureLoader().load('models/surfaces/' + name + '.webp');
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    cache.set(name, tex);
  }
  return cache.get(name);
}
