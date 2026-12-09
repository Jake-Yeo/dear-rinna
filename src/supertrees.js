// The Supertree Grove, at the trees' real spots and heights (from OpenStreetMap): steel-latticed trunks
// planted as vertical gardens and uplit purple at night, flared canopies of ribs and rings strung with lights
// that slowly change colour, and the OCBC Skyway hung from the trunks 22 m up.
import * as THREE from 'three';
import { MAP } from './osmcity.js';

const LAND_Y = 0.75;

function gardenTexture() {
  // a vertical garden at night: dark foliage, patches of bromeliads and orchids, washed with purple from below
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0, '#3a1f4d'); g.addColorStop(0.45, '#1d2a24'); g.addColorStop(1, '#162019');
  x.fillStyle = g; x.fillRect(0, 0, 128, 256);
  let S = 11; const r = () => ((S = (S * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const px = r() * 128, py = r() * 256, k = r();
    x.fillStyle = k < 0.55 ? `rgba(${40 + r() * 40 | 0},${90 + r() * 70 | 0},${50 + r() * 40 | 0},0.8)` : k < 0.75 ? `rgba(${200 + r() * 55 | 0},${60 + r() * 60 | 0},${140 + r() * 80 | 0},0.85)` : k < 0.88 ? `rgba(255,${190 + r() * 50 | 0},${60 + r() * 50 | 0},0.8)` : `rgba(${150 + r() * 60 | 0},${90 + r() * 60 | 0},255,0.75)`;
    x.fillRect(px, py, 1 + r() * 3, 1 + r() * 3);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function supertree(H, R, garden, mats) {
  const g = new THREE.Group();
  const y0 = 0.86 * H, ri = 0.62;                 // where the canopy starts, and its inner ring
  // trunk: narrow in the middle, flaring into the canopy
  const prof = [[0.5, 0], [0.4, 0.12 * H], [0.3, 0.42 * H], [0.34, 0.62 * H], [0.48, 0.76 * H], [ri, y0]].map(([a, b]) => new THREE.Vector2(a, b));
  const trunk = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), new THREE.MeshStandardMaterial({ color: '#1b2320', roughness: 0.9, emissive: '#ffffff', emissiveMap: garden, emissiveIntensity: 0.55 }));
  g.add(trunk);
  // the steel frame over the trunk: criss-crossing members
  const ls = [], N = 10, K = 9;
  const rAt = y => { for (let i = 1; i < prof.length; i++) if (y <= prof[i].y) { const a = prof[i - 1], b = prof[i]; return a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y) + 0.04; } return ri; };
  for (const dir of [1, -1]) for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) {
    const ya = (k / K) * y0, yb = ((k + 1) / K) * y0, a = (i / N) * Math.PI * 2 + dir * k * 0.32, b = a + dir * 0.32;
    ls.push(Math.cos(a) * rAt(ya), ya, Math.sin(a) * rAt(ya), Math.cos(b) * rAt(yb), yb, Math.sin(b) * rAt(yb));
  }
  const frame = new THREE.BufferGeometry(); frame.setAttribute('position', new THREE.Float32BufferAttribute(ls, 3));
  g.add(new THREE.LineSegments(frame, mats.frame));
  // canopy: ribs curving up and out from the inner ring, three rings, a glowing membrane, lights along the ribs
  const ribs = [], lights = [], NR = 26;
  const rib = (a, u) => { const r = ri + (R - ri) * Math.pow(u, 0.8), y = y0 + (H - y0) * Math.sqrt(u); return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let i = 0; i < NR; i++) {
    const a = (i / NR) * Math.PI * 2;
    for (let k = 0; k < 4; k++) ribs.push(...rib(a, k / 4), ...rib(a, (k + 1) / 4));
    for (let k = 1; k <= 4; k++) lights.push(...rib(a, k / 4.2));
  }
  for (const u of [0, 0.5, 1]) for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, b = ((i + 1) / 48) * Math.PI * 2;
    ribs.push(...rib(a, u), ...rib(b, u));
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(ribs, 3));
  g.add(new THREE.LineSegments(rg, mats.rib));
  const mem = new THREE.CylinderGeometry(R, ri, H - y0, 32, 1, true); mem.translate(0, (H + y0) / 2, 0);
  g.add(new THREE.Mesh(mem, mats.membrane));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  g.add(new THREE.Points(lg, mats.lights));
  return g;
}

export function createGrove(scene) {
  const trees = MAP.marks.supertrees || [];
  const garden = gardenTexture();
  const root = new THREE.Group(); scene.add(root);
  const all = [];
  trees.forEach(([x, z, H, r], i) => {
    const R = Math.max(r * 1.05, H * 0.21);
    const mats = {
      frame: new THREE.LineBasicMaterial({ color: '#6f5a86', transparent: true, opacity: 0.8 }),
      rib: new THREE.LineBasicMaterial({ color: '#d77ad6' }),
      membrane: new THREE.MeshBasicMaterial({ color: '#5a2066', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
      lights: new THREE.PointsMaterial({ color: '#e070d0', size: 0.13 }),
    };
    const t = supertree(H, R, garden, mats);
    t.position.set(x, LAND_Y, z); root.add(t);
    all.push({ mats, phase: i * 0.83, H, x, z });
  });
  // the 50 m tree has a restaurant in its canopy: a warm lit drum at the top
  const tallest = all.reduce((a, b) => (b.H > a.H ? b : a), all[0]);
  if (tallest) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.75, 0.55, 16), new THREE.MeshStandardMaterial({ color: '#2a2018', emissive: '#ffb066', emissiveIntensity: 0.9 }));
    drum.position.set(tallest.x, LAND_Y + tallest.H - 0.15, tallest.z); root.add(drum);
  }
  // the OCBC Skyway: 22 m up, a curving walkway fixed to the trunks of the trees it passes, with brackets
  const pick = (x, z) => trees.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
  const via = [pick(12.7, -88.9), pick(4, -89.8), pick(-0.5, -96.9), pick(-5.6, -98.3)];
  const Y = LAND_Y + 22 / MAP.S;
  // the walkway runs past each trunk, just beside it, curving between them
  const side = via.map(([x, z], i) => {
    const n = via[Math.min(i + 1, via.length - 1)], p = via[Math.max(i - 1, 0)];
    let dx = n[0] - p[0], dz = n[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return new THREE.Vector3(x - dz * 0.75, Y, z + dx * 0.75);
  });
  const arc = new THREE.CatmullRomCurve3(side, false, 'centripetal');
  const pts = arc.getSpacedPoints(120), deck = [], rail = [], led = [];
  for (let i = 0; i < pts.length; i++) {
    const tng = arc.getTangentAt(i / (pts.length - 1)), n = new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(0.3);
    const a = pts[i].clone().add(n), b = pts[i].clone().sub(n);
    deck.push(a, b);
    if (i % 2 === 0) rail.push(a.x, a.y, a.z, a.x, a.y + 0.22, a.z, b.x, b.y, b.z, b.x, b.y + 0.22, b.z);
    led.push(pts[i].x, Y - 0.06, pts[i].z);
  }
  const idx = []; for (let i = 0; i < pts.length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const dg = new THREE.BufferGeometry().setFromPoints(deck); dg.setIndex(idx); dg.computeVertexNormals();
  root.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#3b3428', roughness: 0.7, emissive: '#5c4020', emissiveIntensity: 0.6, side: THREE.DoubleSide })));
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.Float32BufferAttribute(rail, 3));
  root.add(new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: '#cfc2a8' })));
  // top rails and the warm LED strip under the deck
  for (const off of [0.3, -0.3]) root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p, i) => { const tng = arc.getTangentAt(i / (pts.length - 1)); return p.clone().add(new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(off)).setY(Y + 0.22); })), new THREE.LineBasicMaterial({ color: '#e8dcc0' })));
  const ledG = new THREE.BufferGeometry(); ledG.setAttribute('position', new THREE.Float32BufferAttribute(led, 3));
  root.add(new THREE.Points(ledG, new THREE.PointsMaterial({ color: '#d99a4a', size: 0.09 })));
  // brackets from each trunk out to the walkway
  const br = [];
  via.forEach(([x, z], i) => {
    const s = side[i], dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz);
    const b = new THREE.BoxGeometry(l, 0.14, 0.22); b.rotateY(-Math.atan2(dz, dx)); b.translate(x + dx / 2, Y - 0.1, z + dz / 2); br.push(b);
    const strut = new THREE.BoxGeometry(0.08, 0.9, 0.08); strut.translate(0, -0.45, 0); strut.rotateZ(0.6); strut.rotateY(-Math.atan2(dz, dx)); strut.translate(x + dx * 0.55, Y - 0.1, z + dz * 0.55); br.push(strut);
  });
  root.add(new THREE.Mesh(mergeBoxes(br), new THREE.MeshStandardMaterial({ color: '#4d4a52', roughness: 0.6, emissive: '#2a2630' })));

  return {
    root,
    update(t) {
      // a slow light show: each canopy drifting between magenta, violet and blue, out of step with its neighbours
      for (const { mats, phase } of all) {
        const h = (0.83 + 0.09 * Math.sin(t * 0.11 + phase) + 1) % 1, l = 0.6 + 0.08 * Math.sin(t * 0.5 + phase * 2);
        mats.rib.color.setHSL(h, 0.75, l * 0.72);
        mats.lights.color.setHSL(h, 0.9, 0.62);
        mats.membrane.color.setHSL(h, 0.8, 0.2);
      }
    },
  };
}

function mergeBoxes(list) {
  const pos = [], nrm = [];
  for (const g of list) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); nrm.push(...n.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}
