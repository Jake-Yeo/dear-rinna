// Merlion Park and the waterfront behind it: the Merlion on its wave plinth spouting into the bay,
// One Fullerton, The Fullerton Hotel lit gold, and Clifford Pier. The Merlion faces east, across
// the water to Marina Bay Sands.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { facadeMaterial } from './facade.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const MERLION = { x: -78, z: 121, rot: -0.55 };   // rot: turned a little south of due east, towards MBS
const LAND_Y = 0.75;

// floodlights from the front-left and below: baked into the colours, face by face, so every facet reads
const KEY = new THREE.Vector3(-0.55, 0.25, -0.8).normalize(), FILL = new THREE.Vector3(0.7, 0.4, 0.3).normalize();
function colored(geo, fn) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const p = geo.attributes.position, col = [], c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    if (i % 3 === 0) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
      n.subVectors(d, b).cross(a.clone().sub(b)).normalize();
    }
    fn(c, p.getX(i), p.getY(i), p.getZ(i), i);
    const k = 0.42 + 0.62 * Math.max(0, n.dot(KEY)) + 0.22 * Math.max(0, n.dot(FILL));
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
        else c.set('#9c7468').lerp(new THREE.Color('#e8c49a'), THREE.MathUtils.clamp((y - 0.4) / 3.2, 0, 1));   // floodlit stone, warm, not blown out
      }));
    });
    ok(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true })));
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
  const pg = new THREE.PlaneGeometry(14, 12, 42, 36).toNonIndexed(); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, 3.5);
  { const p = pg.attributes.position, col = [], c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const tile = (Math.floor(cx * 3) + Math.floor(cz * 3)) & 1, fade = Math.max(0, 1 - Math.hypot(cx, cz - 1) / 6);
      c.set(tile ? '#4a3a4e' : '#3f3558').lerp(new THREE.Color('#9c7468'), fade * 0.6);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    }
    pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); }
  const paving = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ vertexColors: true }));
  paving.position.set(MERLION.x, LAND_Y + 0.03, MERLION.z); paving.rotation.y = MERLION.rot; root.add(paving);
  const steps = [];
  for (let i = 0; i < 4; i++) { const s = new THREE.BoxGeometry(12 - i * 0.6, 0.2, 0.5); s.translate(0, LAND_Y - 0.2 * i - 0.1, -2.7 - i * 0.5); steps.push(s); }
  const st = new THREE.Mesh(mergeGeometries(steps), new THREE.MeshLambertMaterial({ color: '#9c7468', emissive: '#3f3558' }));
  st.position.set(MERLION.x, 0, MERLION.z); st.rotation.y = MERLION.rot; root.add(st);
  const bal = [];
  for (const sx of [-1, 1]) for (let k = 0; k <= 16; k++) { const z = -2.4 + k * 0.6, x = sx * 6.9; bal.push(x, LAND_Y, z, x, LAND_Y + 0.55, z); }
  for (const sx of [-1, 1]) bal.push(sx * 6.9, LAND_Y + 0.55, -2.4, sx * 6.9, LAND_Y + 0.55, 7.2);
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bal, 3));
  const balL = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: '#e8b07a' })); balL.position.set(MERLION.x, 0, MERLION.z); balL.rotation.y = MERLION.rot; root.add(balL);

  // One Fullerton: a long low pavilion on the water's edge, warm light under a pale roof
  const warm = facadeMaterial({ kind: 'mall', cell: [0.5 * WS * 0.6, 0.5 * WS * 0.6], lit: 0.95, warm: 1, color: '#1a1d24', hMax: 6 });
  anim.push(warm);
  const of = new THREE.BoxGeometry(22, 1.7, 6); of.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(of.attributes.position.count).fill(9), 1));
  const ofm = new THREE.Mesh(of, warm); ofm.position.set(-58, LAND_Y + 0.85, 141); ofm.rotation.y = -0.42; root.add(ofm);
  const ofr = new THREE.Mesh(new THREE.BoxGeometry(23, 0.25, 7), new THREE.MeshLambertMaterial({ color: '#7a5a5e', emissive: '#3f3558' })); ofr.position.set(-58, LAND_Y + 1.85, 141); ofr.rotation.y = -0.42; root.add(ofr);

  // The Fullerton Hotel: the old General Post Office, a big neoclassical block floodlit gold
  const gold = facadeMaterial({ kind: 'hotel', cell: [0.5 * WS * 0.7, 0.7 * WS * 0.7], lit: 0.7, warm: 1, color: '#6e4a2a', metal: 0.1, rough: 0.9, hMax: 8, glow: '#7a5222' });
  anim.push(gold);
  const fh = new THREE.BoxGeometry(24, 5.2, 20); fh.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(fh.attributes.position.count).fill(21), 1));
  const fhm = new THREE.Mesh(fh, gold); fhm.position.set(-70, LAND_Y + 2.6, 166); fhm.rotation.y = -0.3; root.add(fhm);
  const cg = [[24.6, 0.35, 0.4, 0, -10.1], [24.6, 0.35, 0.4, 0, 10.1], [0.4, 0.35, 20.6, -12.1, 0], [0.4, 0.35, 20.6, 12.1, 0]].map(([w, h, d, x, z]) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, 0, z); return b; });
  const cornice = new THREE.Mesh(mergeGeometries(cg), new THREE.MeshBasicMaterial({ color: '#ffd9a0' })); cornice.position.set(-70, LAND_Y + 5.25, 166); cornice.rotation.y = -0.3; root.add(cornice);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(23.8, 0.2, 19.8), new THREE.MeshLambertMaterial({ color: '#2e2a4f' })); roof.position.set(-70, LAND_Y + 5.3, 166); roof.rotation.y = -0.3; root.add(roof);
  const colonnade = [];
  for (let i = 0; i < 16; i++) { const c = new THREE.BoxGeometry(0.28, 3.4, 0.28); c.translate(-11 + i * 1.47, LAND_Y + 2.4, -10.15); colonnade.push(c); }
  const col = new THREE.Mesh(mergeGeometries(colonnade), new THREE.MeshBasicMaterial({ color: '#f6c46c' })); col.position.set(-70, 0, 166); col.rotation.y = -0.3;
  col.position.add(new THREE.Vector3(0, 0, 0)); root.add(col);
  // the lighthouse-like rooftop pavilion
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 1.4, 8), new THREE.MeshLambertMaterial({ color: '#9c7468', emissive: '#b8813f' })); top.position.set(-70, LAND_Y + 6.2, 166); root.add(top);

  // Clifford Pier and the Fullerton Bay Hotel, low and glowing on the west shore
  const cp = new THREE.BoxGeometry(18, 1.8, 6); cp.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(cp.attributes.position.count).fill(33), 1));
  const cpm = new THREE.Mesh(cp, warm); cpm.position.set(-14, LAND_Y + 0.9, 157); cpm.rotation.y = 0.12; root.add(cpm);
  const cpr = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 18.5, 12, 1, true, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#7a5a5e', side: THREE.DoubleSide }));
  cpr.rotation.z = Math.PI / 2; cpr.scale.set(1, 1, 0.35); cpr.position.set(-14, LAND_Y + 1.8, 157); cpr.rotation.y = 0.12; root.add(cpr);

  root.userData = { anim, update: t => j.userData.update(t) };
  return root;
}
