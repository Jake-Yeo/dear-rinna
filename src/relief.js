import * as THREE from 'three';
import grid from './data/relief.json';

const count = 1 + 2 * grid.extent / grid.step;
export function terrainMetres(x, z) {
  const u = THREE.MathUtils.clamp((x + grid.extent) / grid.step, 0, count - 1.001);
  const v = THREE.MathUtils.clamp((z + grid.extent) / grid.step, 0, count - 1.001);
  const i = Math.floor(u) + Math.floor(v) * count;
  const h = k => Math.max(0, grid.metres[k]);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(h(i), h(i+1), u%1),
    THREE.MathUtils.lerp(h(i+count), h(i+count+1), u%1), v%1);
}

// Keep the exact coastal polygon underneath the sampled inland relief. Cells on
// the water or the flat reclaimed downtown waterfront never cover the coastline.
export function inlandRelief(scale, material) {
  const verts = [], indices = [];
  for (let i = 0; i < grid.metres.length; i++) {
    verts.push((i%count)*grid.step-grid.extent, .75+grid.metres[i]/scale, Math.floor(i/count)*grid.step-grid.extent);
    if (i%count===count-1 || i+count+1>=grid.metres.length) continue;
    for (const tri of [[i,i+count,i+1],[i+1,i+count,i+count+1]]) {
      if (tri.every(k => grid.metres[k]>=0) && tri.some(k => grid.metres[k]>0)) indices.push(...tri);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo,material);
  mesh.name = 'Surveyed inland terrain';
  return mesh;
}
