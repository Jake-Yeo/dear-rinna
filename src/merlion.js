// Merlion Park and the waterfront behind it: the Merlion on its wave plinth spouting into the bay,
// One Fullerton, The Fullerton Hotel lit gold, and Clifford Pier. The Merlion faces east, across
// the water to Marina Bay Sands.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floodlit } from './models.js';
import { facadeMaterial } from './facade.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const MERLION = { x: -8.0, z: 138.9, rot: 0.547 };   // where it really stands, on the edge of its platform, facing out over the bay (east)
const LAND_Y = 0.75;

// floodlights from the front-left and below: baked into the colours, face by face, so every facet reads
const KEY = new THREE.Vector3(-0.55, 0.25, -0.8).normalize(), FILL = new THREE.Vector3(0.7, 0.4, 0.3).normalize();
function colored(geo, fn, bake = true) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const p = geo.attributes.position, col = [], c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    if (i % 3 === 0) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
      n.subVectors(d, b).cross(a.clone().sub(b)).normalize();
    }
    fn(c, p.getX(i), p.getY(i), p.getZ(i), i);
    const k = bake ? 0.42 + 0.62 * Math.max(0, n.dot(KEY)) + 0.22 * Math.max(0, n.dot(FILL)) : 1;
    col.push(c.r * k, c.g * k, c.b * k);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}

// the statue: lion's head with a heavy mane, a scaled fish body rising from curling waves.
// Built facing −z. About 8.6 m tall in life; drawn a touch larger so it reads at pixel size.
function statue() {
  const parts = [];
  const cream = new THREE.Color('#fff8ec'), shade = new THREE.Color('#f3dcb8'), deep = new THREE.Color('#d9b48a');
  const shadeBy = (c, x, y, z) => { const k = THREE.MathUtils.clamp(0.35 + y * 0.25, 0, 1); c.copy(deep).lerp(shade, k).lerp(cream, k * k); };

  // wave plinth: stacked, scalloped rings in blue
  for (let i = 0; i < 3; i++) {
    const g = new THREE.CylinderGeometry(1.15 - i * 0.22, 1.25 - i * 0.22, 0.22, 12, 1);
    g.translate(0, 0.11 + i * 0.2, 0.05 * i);
    parts.push(colored(g, (c, x, y) => c.set(i % 2 ? '#2c5a9c' : '#4f6a8f').multiplyScalar(0.8 + 0.4 * (y > 0.11 + i * 0.2 ? 1 : 0))));
  }
  // fish body: an S of tapering segments, belly towards the bay
  const spine = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.55, 0.15), new THREE.Vector3(0, 1.0, 0.1), new THREE.Vector3(0, 1.45, 0.02), new THREE.Vector3(0, 1.8, 0.05)]);
  for (let k = 0; k < 7; k++) {
    const t = k / 6, p = spine.getPoint(t), r = 0.42 - 0.08 * Math.sin(t * Math.PI) + (t > 0.85 ? 0.05 : 0);
    const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, 1.1, 0.9); g.translate(p.x, p.y, p.z);
    parts.push(colored(g, (c, x, y, z) => { shadeBy(c, x, y, z); if (Math.sin(y * 40) > 0.4 && z > p.z - 0.1) c.multiplyScalar(0.86); }));   // scale rows
  }
  // the tail curling up behind
  const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.55, 0.3), new THREE.Vector3(0, 0.5, 0.75), new THREE.Vector3(0, 0.85, 1.0), new THREE.Vector3(0, 1.15, 0.85)]);
  for (let k = 0; k < 6; k++) {
    const t = k / 5, p = tail.getPoint(t), r = 0.28 - t * 0.18;
    const g = new THREE.IcosahedronGeometry(r, 1); g.translate(p.x, p.y, p.z);
    parts.push(colored(g, shadeBy));
  }
  const fin = new THREE.ConeGeometry(0.3, 0.45, 4); fin.rotateX(-0.6); fin.translate(0, 1.32, 0.95);
  parts.push(colored(fin, shadeBy));

  // head: blocky lion face, snout forward, mane falling in panels down the back and sides
  const head = new THREE.BoxGeometry(0.62, 0.62, 0.62); head.translate(0, 2.2, -0.05);
  parts.push(colored(head, shadeBy));
  const snout = new THREE.BoxGeometry(0.4, 0.3, 0.3); snout.translate(0, 2.08, -0.45);
  parts.push(colored(snout, shadeBy));
  const jaw = new THREE.BoxGeometry(0.36, 0.1, 0.26); jaw.translate(0, 1.9, -0.42);
  parts.push(colored(jaw, shadeBy));
  for (const sx of [-1, 1]) {
    const eye = new THREE.BoxGeometry(0.08, 0.06, 0.04); eye.translate(sx * 0.15, 2.32, -0.37);
    parts.push(colored(eye, c => c.set('#6e4a2a')));
    const ear = new THREE.ConeGeometry(0.1, 0.18, 4); ear.translate(sx * 0.24, 2.58, 0.0);
    parts.push(colored(ear, shadeBy));
  }
  for (let i = 0; i < 9; i++) {
    const a = -1.4 + (i / 8) * 2.8;
    const panel = new THREE.BoxGeometry(0.22, 0.95 - Math.abs(a) * 0.12, 0.12);
    panel.translate(0, -0.35, 0); panel.rotateX(0.35); panel.rotateY(a); panel.translate(Math.sin(a) * 0.34, 2.35, 0.1 + Math.cos(a) * 0.3);
    parts.push(colored(panel, (c, x, y, z) => { shadeBy(c, x, y, z); c.multiplyScalar(i % 2 ? 0.92 : 1); }));
  }
  const g = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));
  g.scale.setScalar(1.5);
  return g;
}

const MERLION_H = 4.1;   // drawn a little larger than life (8.6 m) so it holds the opening shot
function loadModel() {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((ok, fail) => loader.load('models/merlion.glb', gltf => {
    gltf.scene.updateMatrixWorld(true);
    const parts = [];
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      // unpack the compressed positions into plain statue-space coordinates, one flat face at a time
      const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = src.attributes.position, v = new THREE.Vector3();
      const pos = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).multiplyScalar(MERLION_H); pos.set([v.x, v.y, v.z], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const waves = o.name.includes('waves') || o.parent?.name?.includes('waves');
      parts.push(colored(g, (c, x, y) => {
        if (waves) c.set('#4f6a8f').lerp(new THREE.Color('#8aa6c8'), THREE.MathUtils.clamp(y / 0.3, 0, 1));
        else c.set('#b9ae9f').lerp(new THREE.Color('#e4ddd0'), THREE.MathUtils.clamp((y - 0.4) / 3.2, 0, 1));   // pale cement-fondue stone; the floodlights do the shading
      }, false));
    });
    // one smooth statue: shared vertices, normals creased only at real edges, lit per pixel by its floodlights
    let geo = mergeGeometries(parts);
    try { geo = toCreasedNormals(mergeVertices(geo, 1e-3), Math.PI * 0.42); } catch (e) { geo.computeVertexNormals(); }
    const mat = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, emissive: '#0c0a0a', envMapIntensity: 0.5 }),
      // in statue space: lamps on the plinth in front and to the sides, and the bay's glow behind
      [[0, 0.3, -2.6, 1.15, 0.95, 0.75, 3.2], [-2.2, 0.3, -0.6, 0.9, 0.8, 0.65, 2.8], [2.2, 0.3, -0.6, 0.9, 0.8, 0.65, 2.8], [0, 4, 3, 0.18, 0.22, 0.35, 6]]);
    mat.userData.statueSpace = true;
    ok(new THREE.Mesh(geo, mat));
  }, undefined, fail));
}

// the jet of water from the Merlion's mouth: a stream of droplets on a parabola into the bay
function jet(mouth = new THREE.Vector3(0, 2.95, -0.78)) {
  const N = 220, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#cfe0f2', size: 0.16, transparent: true, opacity: 0.85 }));
  pts.frustumCulled = false;
  pts.userData.update = t => {
    for (let i = 0; i < N; i++) {
      const s = (seed[i] + t * 0.55) % 1;          // position along the arc
      const sp = (Math.sin(i * 12.9) * 0.5) * 0.12; // a little spread
      pos[i * 3] = sp * s * 3;
      pos[i * 3 + 2] = mouth.z - s * 7.5;
      pos[i * 3 + 1] = mouth.y + s * 1.1 - s * s * 4.5 + sp * s;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return pts;
}

export function makeMerlionPark({ WS = 2.6 } = {}) {
  const root = new THREE.Group(), anim = [];

  const m = new THREE.Group();
  const simple = statue();
  m.add(simple);
  let j = jet(); m.add(j);
  // the detailed sculpted Merlion (simplified from a 260k-triangle model to about 15k), swapped in once loaded
  loadModel().then(model => {
    m.remove(simple); m.add(model);
    // its floodlights were set in statue space: carry them to where the statue stands
    m.updateMatrixWorld(true);
    if (model.material.userData.statueSpace) { model.material.userData.lampP.forEach(v => v.applyMatrix4(model.matrixWorld)); model.material.userData.statueSpace = false; }
    m.remove(j); j = jet(new THREE.Vector3(0, 0.878 * MERLION_H + 0.02, -0.238 * MERLION_H - 0.05)); m.add(j);
  }).catch(e => console.warn('merlion model', e));
  const splash = new THREE.Mesh(new THREE.CircleGeometry(0.7, 10), new THREE.MeshBasicMaterial({ color: '#8aa6c8', transparent: true, opacity: 0.5 }));
  splash.rotation.x = -Math.PI / 2; splash.position.set(0, 0.02 - LAND_Y, -8.2); m.add(splash);
  m.position.set(MERLION.x, LAND_Y, MERLION.z);
  m.rotation.y = MERLION.rot;
  root.add(m);
  // a floodlit glow on the plinth
  const lights = new THREE.BufferGeometry();
  lights.setAttribute('position', new THREE.Float32BufferAttribute([-1.2, 0.1, -1, 1.2, 0.1, -1, 0, 0.1, -1.4], 3));
  const fl = new THREE.Points(lights, new THREE.PointsMaterial({ color: '#fff3dc', size: 0.25 })); m.add(fl);

  // the park: pale granite paving in a tile pattern, steps down to the water, a balustrade along the edge
  // the park: pale granite slabs, warm under the floodlights round the statue, darker towards the edges
  const pc = document.createElement('canvas'); pc.width = pc.height = 1024;
  { const x = pc.getContext('2d');
    // pale granite: one surface with a fine speckle, not tiles
    x.fillStyle = 'rgb(78,74,76)'; x.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 60000; i++) { const v = 60 + Math.random() * 40 | 0; x.fillStyle = `rgba(${v},${v - 3},${v},0.5)`; x.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
    const gr = x.createRadialGradient(512, 290, 20, 512, 290, 640);
    gr.addColorStop(0, 'rgba(255,190,120,0.55)'); gr.addColorStop(0.35, 'rgba(255,170,110,0.18)'); gr.addColorStop(1, 'rgba(0,0,10,0.55)');
    x.fillStyle = gr; x.fillRect(0, 0, 1024, 1024); }
  const ptex = new THREE.CanvasTexture(pc); ptex.colorSpace = THREE.SRGBColorSpace; ptex.anisotropy = 4;
  const pg = new THREE.PlaneGeometry(14, 12); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, 3.5);
  const paving = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: ptex, color: '#c9c0c4' }));
  paving.position.set(MERLION.x, LAND_Y + 0.03, MERLION.z); paving.rotation.y = MERLION.rot; root.add(paving);
  const steps = [];
  for (let i = 0; i < 4; i++) { const s = new THREE.BoxGeometry(12 - i * 0.6, 0.2, 0.5); s.translate(0, LAND_Y - 0.2 * i - 0.1, -2.7 - i * 0.5); steps.push(s); }
  const st = new THREE.Mesh(mergeGeometries(steps), new THREE.MeshLambertMaterial({ color: '#9c7468', emissive: '#3f3558' }));
  st.position.set(MERLION.x, 0, MERLION.z); st.rotation.y = MERLION.rot; root.add(st);
  // the balustrade along the park's sides: granite posts with a rounded handrail, as at the real park
  const posts = [], rails = [];
  for (const sx of [-1, 1]) {
    for (let k = 0; k <= 16; k++) { const z = -2.4 + k * 0.6, b = new THREE.BoxGeometry(0.09, 0.5, 0.09); b.translate(sx * 6.9, LAND_Y + 0.25, z); posts.push(b); }
    const r = new THREE.CylinderGeometry(0.045, 0.045, 9.7, 10); r.rotateX(Math.PI / 2); r.translate(sx * 6.9, LAND_Y + 0.53, 2.4); rails.push(r);
  }
  const balM = new THREE.Mesh(mergeGeometries([...posts, ...rails].map(q => q.toNonIndexed())), new THREE.MeshStandardMaterial({ color: '#c9c1b4', roughness: 0.7, metalness: 0.05 }));
  balM.position.set(MERLION.x, 0, MERLION.z); balM.rotation.y = MERLION.rot; root.add(balM);

  // (The Fullerton, One Fullerton and Clifford Pier now come from the real map, floodlit gold: see osmcity.js)

  root.userData = { anim, update: t => j.userData.update(t) };
  return root;
}
