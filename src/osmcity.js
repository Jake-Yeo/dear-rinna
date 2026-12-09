// The real city around Marina Bay, from OpenStreetMap: every building at its real footprint and height,
// drawn with the same night-time window shader as Marina Bay Sands. (Map data © OpenStreetMap contributors, ODbL.)
// The data is made by scripts/osm.py: scene units, laid out around MBS's middle tower, 1 unit ≈ 5.4 m.
import * as THREE from 'three';
import { facadeMaterial } from './facade.js';
import MAP from './data/marina.json';

export { MAP };
const LAND_Y = 0.75;

// a flat ring of numbers [x0, z0, x1, z1, …] → points
const ring = r => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; };
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; a += x0 * z1 - x1 * z0; } return a / 2; };

export function makeOsmCity({ WS = 2.6 } = {}) {
  const root = new THREE.Group();
  const anim = [];
  const M = o => { const m = facadeMaterial({ hMax: 60, city: true, ...o }); anim.push(m); return m; };
  const cellO = [0.62 * WS, 0.8 * WS], cellH = [0.42 * WS, 0.62 * WS];
  const mats = [
    M({ kind: 'office', cell: cellO, lit: 0.5, warm: 0.25, color: '#0f1726' }),
    M({ kind: 'office', cell: cellO, lit: 0.3, warm: 0.6, color: '#121a2a', intensity: 0.95 }),
    M({ kind: 'office', cell: [0.5 * WS, 0.8 * WS], lit: 0.7, warm: 0.15, color: '#14223a', intensity: 1.05 }),
    M({ kind: 'office', cell: cellO, lit: 0.18, warm: 0.3, color: '#0b111c', intensity: 0.9 }),
    M({ kind: 'hotel', cell: cellH, lit: 0.45, warm: 0.88, color: '#141822', metal: 0.4, rough: 0.5 }),
    M({ kind: 'hotel', cell: cellH, lit: 0.3, warm: 0.75, color: '#161a24', metal: 0.4, rough: 0.5, intensity: 0.9 }),
    // the old colonial buildings along the river and the bay (The Fullerton, Clifford Pier…) are floodlit gold at night
    M({ kind: 'hotel', cell: [0.5 * WS * 0.7, 0.7 * WS * 0.7], lit: 0.7, warm: 1, color: '#6e4a2a', metal: 0.1, rough: 0.9, hMax: 8, glow: '#7a5222' }),
    M({ kind: 'mall', cell: [0.55 * WS * 0.8, 0.5 * WS * 0.8], lit: 0.6, warm: 0.8, color: '#151922', intensity: 0.85, hMax: 10 }),
  ];
  // roofs: the heritage buildings' catch the floodlights; the rest are concrete, dark membrane, or rooftop gardens
  const R = (c, e, i) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0.05, emissive: e, emissiveIntensity: i });
  mats.push(R('#4a2f22', '#6b4426', 0.55), R('#3a3f48', '#2a2f39', 0.9), R('#2c3038', '#1f232b', 0.85), R('#454a52', '#30353f', 0.95), R('#26392b', '#1d3323', 0.9));
  const HERITAGE = 6, HERITAGE_ROOF = 8, ROOFS = [9, 10, 11], GARDEN = 12;
  const buf = mats.map(() => ({ p: [], n: [], s: [], t: [], b: [] }));
  const roofOf = (kind, seed) => kind === HERITAGE ? HERITAGE_ROOF : (kind === 4 || kind === 5) && seed % 5 === 0 ? GARDEN : ROOFS[seed % 3];
  const mech = [], tanks = [], pads = [], roofLights = [];
  const edges = [], crowns = { p: [], n: [], s: [] }, red = [];

  const quad = (B, a, b, y0, y1, seed, top = y1, base = y0) => {
    const [ax, az] = a, [bx, bz] = b;
    let nx = bz - az, nz = -(bx - ax); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    B.p.push(ax, y0, az, bx, y1, bz, bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz);   // wound to face out
    for (let k = 0; k < 6; k++) { B.n.push(nx, 0, nz); B.s.push(seed); if (B.t) { B.t.push(top); B.b.push(base); } }
  };
  for (const [kind, seed, base, top, ext, holes] of MAP.b) {
    const B = buf[kind];
    let out = ring(ext); if (area(out) < 0) out.reverse();          // walls face out
    const hs = (holes || []).map(h => { const p = ring(h); if (area(p) > 0) p.reverse(); return p; });
    const y0 = LAND_Y + base - 0.05, y1 = LAND_Y + top;
    for (const r of [out, ...hs]) for (let i = 0; i < r.length; i++) quad(B, r[i], r[(i + 1) % r.length], y0, y1, seed);
    // the roof
    const tris = THREE.ShapeUtils.triangulateShape(out.map(([x, z]) => new THREE.Vector2(x, z)), hs.map(h => h.map(([x, z]) => new THREE.Vector2(x, z))));
    const all = [out, ...hs].flat();
    const RB = buf[roofOf(kind, seed)];
    for (let [a, b, c] of tris) {
      const A = all[a], Bv = all[b], C = all[c];
      if ((Bv[1] - A[1]) * (C[0] - A[0]) - (Bv[0] - A[0]) * (C[1] - A[1]) < 0) [b, c] = [c, b];   // wound to face up
      for (const k of [a, b, c]) { RB.p.push(all[k][0], y1, all[k][1]); RB.n.push(0, 1, 0); RB.s.push(seed); RB.t.push(y1); RB.b.push(y0); }
    }
    // lit edges on the taller buildings, a glowing crown band on some, and red aviation lights up high
    if (top > 9) {
      for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; edges.push(a[0], y1, a[1], b[0], y1, b[1]); }
      if (top > 22) for (const [x, z] of out) edges.push(x, y0 + 0.05, z, x, y1, z);
    }
    if (top > 20 && seed % 4 === 0) for (let i = 0; i < out.length; i++) quad(crowns, out[i], out[(i + 1) % out.length], y1 - 0.45, y1 - 0.1, 0);
    // up top: plant rooms and water tanks, helipads on the big towers, a ring of lights round the tallest
    let cx = 0, cz = 0, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const [x, z] of out) { cx += x; cz += z; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    cx /= out.length; cz /= out.length;
    const w = maxX - minX, d = maxZ - minZ;
    if (top > 30) red.push(cx, y1 + 0.5, cz);
    if (top > 6 && kind !== HERITAGE && w > 3 && d > 3) {
      const mw = w * (0.25 + (seed % 7) * 0.04), md = d * (0.25 + (seed % 5) * 0.05), mh = 0.35 + (seed % 4) * 0.2;
      mech.push([cx + ((seed % 3) - 1) * w * 0.12, y1 + mh / 2, cz + ((seed % 5) - 2) * d * 0.06, mw, mh, md]);
      if (seed % 3 === 0) tanks.push([cx - w * 0.22, y1, cz + d * 0.22]);
    }
    if (top > 32 && w > 6 && d > 6 && seed % 3 === 1) pads.push([cx, y1 + 0.03, cz, Math.min(w, d) * 0.28]);
    if (top > 26) for (const [x, z] of out) roofLights.push(x, y1 + 0.15, z);
  }
  // the wider city out to the horizon (every building of 8 storeys or more, up to ~13 km away), as plain lit boxes
  // with the same windows: from this far the shape that matters is the skyline
  (MAP.far || []).forEach(([cx, cz, L, Wd, ang, top, kind], i) => {
    const seed = (i * 7919) % 997;
    const k = kind === 4 ? 4 + (seed % 2) : seed % 4;
    const c = Math.cos(ang), sn = Math.sin(ang), hl = L / 2, hw = Wd / 2;
    let out = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([u, v]) => [cx + u * c - v * sn, cz + u * sn + v * c]);
    if (area(out) < 0) out.reverse();
    const y0 = LAND_Y - 0.05, y1 = LAND_Y + top;
    for (let j = 0; j < 4; j++) quad(buf[k], out[j], out[(j + 1) % 4], y0, y1, seed);
    const RB = buf[ROOFS[seed % 3]];
    const [a, b, cc, d] = out;
    for (const t of [[a, cc, b], [a, d, cc]]) {
      let [p0, p1, p2] = t;
      if ((p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]) < 0) [p1, p2] = [p2, p1];
      for (const q of [p0, p1, p2]) { RB.p.push(q[0], y1, q[1]); RB.n.push(0, 1, 0); RB.s.push(seed); RB.t.push(y1); RB.b.push(y0); }
    }
    if (top > 30) red.push(cx, y1 + 0.5, cz);
  });
  buf.forEach((B, i) => {
    if (!B.p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('bseed', new THREE.Float32BufferAttribute(B.s, 1));
    g.setAttribute('btop', new THREE.Float32BufferAttribute(B.t, 1));
    g.setAttribute('bbase', new THREE.Float32BufferAttribute(B.b, 1));
    root.add(new THREE.Mesh(g, mats[i]));
  });
  // rooftop plant, tanks and helipads, merged into a few meshes
  const box = new THREE.BoxGeometry(1, 1, 1), boxes = new THREE.InstancedMesh(box, R('#4a505b', '#2c313b', 1.0), mech.length), mtx = new THREE.Matrix4();
  mech.forEach(([x, y, z, w, h, d], i) => boxes.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d))));
  root.add(boxes);
  const tank = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.9, 10), R('#6b6f78', '#3b3f48', 1.0), tanks.length);
  tanks.forEach(([x, y, z], i) => tank.setMatrixAt(i, mtx.makeTranslation(x, y + 0.45, z)));
  root.add(tank);
  if (pads.length) {
    const ring = new THREE.RingGeometry(0.82, 1, 24); ring.rotateX(-Math.PI / 2);
    const padMesh = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({ color: '#f2e8c8' }), pads.length);
    pads.forEach(([x, y, z, r], i) => padMesh.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(r, 1, r))));
    root.add(padMesh);
  }
  const rl = new THREE.BufferGeometry(); rl.setAttribute('position', new THREE.Float32BufferAttribute(roofLights, 3));
  root.add(new THREE.Points(rl, new THREE.PointsMaterial({ color: '#fff1d6', size: 0.32 })));
  // street lights between the buildings, so the city stands on lit streets
  if (MAP.streets) {
    const sl = []; for (let i = 0; i < MAP.streets.length; i += 2) sl.push(MAP.streets[i], LAND_Y + 0.9, MAP.streets[i + 1]);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sl, 3));
    root.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffc879', size: 0.42 })));
    const glow = []; for (let i = 0; i < sl.length; i += 6) glow.push(sl[i], LAND_Y + 0.06, sl[i + 2]);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glow, 3));
    root.add(new THREE.Points(gg, new THREE.PointsMaterial({ color: '#7a5426', size: 2.6, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edges, 3));
  root.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#3f4a66', transparent: true, opacity: 0.75 })));
  if (crowns.p.length) {
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(crowns.p, 3));
    root.add(new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: '#e8eef8', side: THREE.DoubleSide })));
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(red, 3));
  const redPts = new THREE.Points(rg, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true }));
  root.add(redPts);
  // Lau Pa Sat: the Victorian cast-iron market. An octagon under a two-tier pitched roof, a band of lit clerestory
  // windows between the tiers, and the white clock tower with its spire in the middle, floodlit at night.
  if (MAP.marks.lauPaSat) {
    const [x, z, r] = MAP.marks.lauPaSat, top = LAND_Y + 9 / MAP.S;
    const roofM = new THREE.MeshStandardMaterial({ color: '#6b5a4c', roughness: 0.7, metalness: 0.2, emissive: '#3a2a1e', emissiveIntensity: 0.9, flatShading: true });
    const white = new THREE.MeshStandardMaterial({ color: '#e8e2d4', roughness: 0.6, emissive: '#c9b48e', emissiveIntensity: 0.75 });
    const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.rotation.y = Math.PI / 8; o.position.set(x, y, z); root.add(o); return o; };
    add(new THREE.CylinderGeometry(r * 0.62, r * 1.02, 1.0, 8, 1), roofM, top + 0.5);                       // lower roof, sloping out
    const cl = document.createElement('canvas'); cl.width = 64; cl.height = 8;
    const cx2 = cl.getContext('2d'); cx2.fillStyle = '#2a2018'; cx2.fillRect(0, 0, 64, 8);
    for (let i = 0; i < 16; i++) { cx2.fillStyle = '#e6b06a'; cx2.fillRect(i * 4 + 1, 2, 2, 5); }
    const clt = new THREE.CanvasTexture(cl); clt.colorSpace = THREE.SRGBColorSpace; clt.magFilter = THREE.NearestFilter; clt.wrapS = THREE.RepeatWrapping; clt.repeat.set(3, 1);
    add(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.55, 8, 1, true), new THREE.MeshBasicMaterial({ map: clt, side: THREE.DoubleSide }), top + 1.27);   // clerestory
    add(new THREE.CylinderGeometry(r * 0.2, r * 0.66, 0.9, 8, 1), roofM, top + 1.98);                       // upper roof
    add(new THREE.CylinderGeometry(0.7, 0.8, 3.0, 8), white, top + 3.4);                                   // clock tower
    add(new THREE.CylinderGeometry(0.74, 0.74, 0.55, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#f3ead6' }), top + 4.1);   // clock faces, lit
    add(new THREE.ConeGeometry(0.85, 2.0, 8), white, top + 5.9);                                           // spire
    const fl = new THREE.BufferGeometry(); const fp = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; fp.push(x + Math.cos(a) * r * 1.05, LAND_Y + 0.3, z + Math.sin(a) * r * 1.05); }
    fl.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    root.add(new THREE.Points(fl, new THREE.PointsMaterial({ color: '#ffd59a', size: 0.5 })));             // floodlights round it
  }
  root.userData = { anim, red: [redPts] };
  return root;
}
