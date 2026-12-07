// The skylines around the bay, laid out after the real map (1 unit = 5 m; −x north, +z west):
// Raffles Place behind the Merlion and The Fullerton, Marina Bay Financial Centre and Marina One
// to the south-west, Marina Centre and Suntec to the north. Nothing tall behind MBS (that's the Gardens).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { facadeMaterial } from './facade.js';

let S = 9001;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);
const pick = a => a[Math.floor(rnd() * a.length)];

function seed(g, s) { g.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(s), 1)); return g; }

// geometry for one tower; returns { body: [geos], top: y, w, d }
function shape(t) {
  const out = [];
  const s = R(0, 100);
  let y = 0;
  const tiers = t.tiers || [[t.w, t.d ?? t.w, t.h]];
  tiers.forEach(([w, d, h], i) => {
    let g;
    if (t.kind === 'oct') { g = new THREE.CylinderGeometry(w / 2, w / 2, h, 8, 1); g.rotateY(Math.PI / 8); }
    else if (t.kind === 'round') g = new THREE.CylinderGeometry(w / 2, w / 2, h, 16, 1);
    else if (t.kind === 'chamfer') {
      const c = Math.min(w, d) * 0.18, sh = new THREE.Shape();
      sh.moveTo(-w / 2 + c, -d / 2); sh.lineTo(w / 2 - c, -d / 2); sh.lineTo(w / 2, -d / 2 + c); sh.lineTo(w / 2, d / 2 - c); sh.lineTo(w / 2 - c, d / 2); sh.lineTo(-w / 2 + c, d / 2); sh.lineTo(-w / 2, d / 2 - c); sh.lineTo(-w / 2, -d / 2 + c);
      g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, -h / 2, 0);
    } else g = new THREE.BoxGeometry(w, h, d);
    if (t.slant && i === tiers.length - 1) {   // a sloping roof, like OUE Bayfront or the Ocean Financial Centre crown
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) if (p.getY(k) > h / 2 - 0.01) p.setY(k, p.getY(k) - (0.5 - p.getZ(k) / d) * t.slant);
      g.computeVertexNormals();
    }
    if (t.rot) g.rotateY(t.rot);
    g.translate(t.x, y + h / 2, t.z);
    out.push(seed(g, s));
    y += h;
  });
  const [tw, td] = tiers[tiers.length - 1];
  return { body: out, top: y, w: tw, d: td };
}

const SIGN = ['#d9343a', '#d9343a', '#3fb7a8', '#f6c46c', '#cfe0f2', '#8aa6c8'];

function district(list, mats) {
  const g = new THREE.Group();
  const byMat = mats.map(() => []), edges = [], tops = [], crowns = [], mech = [], masts = [], red = [], signs = [];
  for (const t of list) {
    const r = shape(t);
    byMat[t.m ?? Math.floor(rnd() * mats.length)].push(...r.body);
    for (const b of r.body) edges.push(new THREE.EdgesGeometry(b, 25));
    // rooftop: plant boxes, a lit crown band on some, masts with red lights on the tall ones, the odd sign
    if (!t.slant && t.kind !== 'round') {
      const mw = r.w * R(0.35, 0.6), md = r.d * R(0.35, 0.6), mh = R(0.6, 1.6);
      const m = new THREE.BoxGeometry(mw, mh, md); if (t.rot) m.rotateY(t.rot); m.translate(t.x + R(-0.15, 0.15) * r.w, r.top + mh / 2, t.z + R(-0.15, 0.15) * r.d); mech.push(m);
    }
    if (t.crown ?? rnd() < 0.3) {
      const k = t.kind === 'oct' || t.kind === 'round' ? new THREE.CylinderGeometry(r.w / 2 + 0.06, r.w / 2 + 0.06, 0.35, t.kind === 'oct' ? 8 : 16, 1, true) : new THREE.BoxGeometry(r.w + 0.1, 0.35, r.d + 0.1);
      if (t.kind === 'oct') k.rotateY(Math.PI / 8);
      if (t.rot) k.rotateY(t.rot);
      k.translate(t.x, r.top - (t.slant ? t.slant + 0.4 : 0.4), t.z); crowns.push(k);
    }
    if (r.top > 34 || t.mast) { const mh = R(2, 5); masts.push(t.x, r.top, t.z, t.x, r.top + mh, t.z); red.push(t.x, r.top + mh, t.z); }
    else if (r.top > 22) red.push(t.x + r.w * 0.4, r.top + 0.2, t.z + r.d * 0.4);
    if (t.sign ?? (r.top > 26 && rnd() < 0.25)) {
      const sw = Math.min(r.w * 0.55, 3.2), sh = sw * R(0.25, 0.4);
      const p = new THREE.PlaneGeometry(sw, sh); const face = t.signFace ?? (rnd() < 0.5 ? 1 : -1);
      p.rotateY(face > 0 ? 0 : Math.PI); p.translate(t.x, r.top - (t.slant || 0) - sh - 0.8, t.z + face * (r.d / 2 + 0.03));
      const c = new THREE.Color(t.signColor || pick(SIGN));
      const col = []; for (let i = 0; i < p.attributes.position.count; i++) col.push(c.r, c.g, c.b);
      p.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      signs.push(p);
    }
    tops.push(r.top);
  }
  byMat.forEach((geos, i) => { if (geos.length) g.add(new THREE.Mesh(mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x)), mats[i])); });
  g.add(new THREE.LineSegments(mergeGeometries(edges), new THREE.LineBasicMaterial({ color: '#3f4a66', transparent: true, opacity: 0.75 })));
  if (mech.length) g.add(new THREE.Mesh(mergeGeometries(mech), new THREE.MeshLambertMaterial({ color: '#2a3040', emissive: '#10131c' })));
  if (crowns.length) g.add(new THREE.Mesh(mergeGeometries(crowns.map(x => x.index ? x.toNonIndexed() : x)), new THREE.MeshBasicMaterial({ color: '#e8eef8', side: THREE.DoubleSide })));
  if (signs.length) g.add(new THREE.Mesh(mergeGeometries(signs), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  if (masts.length) { const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(masts, 3)); g.add(new THREE.LineSegments(mg, new THREE.LineBasicMaterial({ color: '#4f6a8f' }))); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(red, 3));
  const redPts = new THREE.Points(rg, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true }));
  g.add(redPts);
  g.userData.red = redPts;
  return g;
}

export function makeCity({ WS = 2.6 } = {}) {
  const root = new THREE.Group();
  const anim = [];
  const M = (o) => { const m = facadeMaterial({ hMax: 60, ...o }); anim.push(m); return m; };
  const cellO = [0.62 * WS, 0.8 * WS], cellH = [0.42 * WS, 0.62 * WS];
  const office = [
    M({ kind: 'office', cell: cellO, lit: 0.5, warm: 0.25, color: '#0f1726' }),
    M({ kind: 'office', cell: cellO, lit: 0.3, warm: 0.6, color: '#121a2a', intensity: 0.95 }),
    M({ kind: 'office', cell: [0.5 * WS, 0.8 * WS], lit: 0.7, warm: 0.15, color: '#14223a', intensity: 1.05 }),
    M({ kind: 'office', cell: cellO, lit: 0.18, warm: 0.3, color: '#0b111c', intensity: 0.9 }),
  ];
  const homes = [M({ kind: 'hotel', cell: cellH, lit: 0.45, warm: 0.88, color: '#141822', metal: 0.4, rough: 0.5 }), M({ kind: 'hotel', cell: cellH, lit: 0.3, warm: 0.75, color: '#161a24', metal: 0.4, rough: 0.5, intensity: 0.9 })];

  // ── Raffles Place, behind The Fullerton: the dense, tall core
  const cbd = [
    { x: -24, z: 168, w: 12, d: 8, h: 26, slant: 6, m: 2, sign: true, signFace: -1, signColor: '#f6c46c' },   // OUE Bayfront
    { x: 6, z: 186, kind: 'oct', tiers: [[11, 11, 34], [8.6, 8.6, 12], [6, 6, 6]], m: 1, crown: true },         // UOB Plaza
    { x: -14, z: 205, kind: 'chamfer', tiers: [[10, 10, 44], [8, 8, 12]], m: 0, mast: true, crown: true },     // Republic Plaza
    { x: 28, z: 174, w: 9, d: 8, h: 49, slant: 4, m: 2, crown: true },                                      // Ocean Financial Centre
    { x: 48, z: 170, w: 7, d: 8, h: 50, m: 0, sign: true, signFace: -1, signColor: '#d9343a' },             // One Raffles Quay
    { x: 58, z: 184, w: 7, d: 7, h: 38, m: 3 },
    { x: -42, z: 186, w: 10, d: 7, h: 34, m: 1, crown: true },
    { x: -34, z: 214, w: 8, d: 8, h: 47, m: 3, sign: true, signFace: -1 },
    { x: 18, z: 214, w: 9, d: 7, tiers: [[9, 7, 30], [7, 6, 12]], m: 0 },                                      // OCBC Centre
    { x: 70, z: 238, w: 9, d: 9, h: 58, m: 2, mast: true },                                                 // Guoco Tower
    { x: -6, z: 236, kind: 'round', w: 8, h: 42, m: 1 },
  ];
  for (let i = 0; i < 34; i++) {
    const x = R(-80, 95), z = R(195, 320), h = R(14, 46) * (z > 260 ? 0.8 : 1);
    if (cbd.some(t => Math.abs(t.x - x) < 9 && Math.abs(t.z - z) < 9)) continue;
    const w = R(6, 11), d = R(6, 10);
    cbd.push(rnd() < 0.3 ? { x, z, tiers: [[w, d, h * 0.7], [w * 0.75, d * 0.75, h * 0.3]] } : { x, z, w, d, h, kind: rnd() < 0.12 ? 'oct' : rnd() < 0.15 ? 'chamfer' : undefined, rot: rnd() < 0.3 ? R(-0.4, 0.4) : 0 });
  }
  const cbdG = district(cbd, office); root.add(cbdG);

  // ── Marina Bay Financial Centre, The Sail, Marina One: south-west across the water from MBS
  const mbfc = [
    { x: 104, z: 160, w: 9, d: 9, h: 49, m: 2, crown: true, sign: true, signFace: -1, signColor: '#cfe0f2' },
    { x: 122, z: 152, w: 9, d: 9, h: 41, m: 0, crown: true },
    { x: 92, z: 176, w: 8, d: 8, h: 38, m: 1, crown: true },
    { x: 74, z: 168, w: 6, d: 6, h: 47, m: 2, rot: 0.3, mast: true },     // The Sail
    { x: 82, z: 180, w: 6, d: 6, h: 42, m: 2, rot: 0.3 },
    { x: 140, z: 168, w: 13, d: 7, h: 28, m: 1, rot: -0.4 },            // Marina One
    { x: 152, z: 150, w: 13, d: 7, h: 28, m: 1, rot: -0.4 },
    { x: 136, z: 188, kind: 'round', w: 7, h: 38, m: 3 },
  ];
  for (let i = 0; i < 10; i++) mbfc.push({ x: R(150, 230), z: R(70, 200), w: R(7, 11), d: R(7, 11), h: R(10, 26), m: 3 });
  const mbfcG = district(mbfc, office); root.add(mbfcG);

  // ── Marina Centre, Suntec, Beach Road: hotels and apartments to the north
  const north = [
    { x: -150, z: 30, w: 10, d: 8, h: 30, m: 0, crown: true },        // Pan Pacific
    { x: -142, z: 54, w: 9, d: 7, h: 22, m: 0 },                      // Mandarin Oriental
    { x: -172, z: 18, w: 7, d: 10, h: 32, m: 1 },                     // Ritz-Carlton
    { x: -178, z: 46, w: 8, d: 8, h: 30, m: 1, crown: true },         // Conrad
  ];
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; north.push({ x: -210 + Math.cos(a) * 10, z: 86 + Math.sin(a) * 10, kind: 'oct', w: 7, h: i === 0 ? 30 : 36, m: 0 }); }   // Suntec's five towers
  for (let i = 0; i < 40; i++) {
    const x = R(-300, -160), z = R(-170, 170);
    if (north.some(t => Math.abs(t.x - x) < 10 && Math.abs(t.z - z) < 10)) continue;
    north.push({ x, z, w: R(6, 12), d: R(6, 12), h: R(8, 34), m: rnd() < 0.6 ? 0 : 1 });
  }
  const northG = district(north, homes); root.add(northG);

  root.userData = { anim, red: [cbdG.userData.red, mbfcG.userData.red, northG.userData.red] };
  return root;
}
