// Marina Bay Sands, built from photos and the published dimensions (1 unit = 5 m):
// three 200 m towers, each a straight west slab and an east slab that curves out to the ground;
// the SkyPark, 340 m long and 40 m wide, running north–south across them with its 66.5 m
// cantilever past the NORTH tower (−x); The Shoppes along the water with its arched roofs;
// and the two Crystal Pavilions on the bay. +z is west (towards the city), −z is east (Gardens).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { facadeMaterial } from './facade.js';

let S = 5150;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

export const TOWER_X = [-21, 0, 21];   // north, middle, south
const H = 40;                          // tower tops
export const TOP = 41.8;               // SkyPark deck surface
const W = 8;                           // tower width (north–south)
const X0 = -38.3, XN = -25, X1 = 29.7; // SkyPark: north tip, north tower edge, south end
const ZC = 0.4;                        // SkyPark centre line (slightly west of the towers)

const C = h => new THREE.Color(h);

// ── tower profile, seen from the north: west face straight, east leg sweeping out to the ground
function towerProfile() {
  const s = new THREE.Shape();
  s.moveTo(3.2, 0); s.lineTo(3.2, H); s.lineTo(-2.8, H);
  s.bezierCurveTo(-3.2, H * 0.55, -5.6, H * 0.18, -12, 0);
  s.lineTo(-8.2, 0);
  s.bezierCurveTo(-4.8, H * 0.1, -1.2, H * 0.24, 0.3, H * 0.36);   // atrium: the legs meet a third of the way up
  s.lineTo(0.3, 0); s.lineTo(3.2, 0);
  return s;
}
function outerEdge() {
  const c = new THREE.CubicBezierCurve(new THREE.Vector2(-2.8, H), new THREE.Vector2(-3.2, H * 0.55), new THREE.Vector2(-5.6, H * 0.18), new THREE.Vector2(-12, 0));
  return [new THREE.Vector2(3.2, 0), new THREE.Vector2(3.2, H), ...c.getPoints(24)];
}

// ── SkyPark plan and section
function halfW(x) {
  if (x >= XN && x <= 27) return 4;
  if (x > 27) { const t = (x - 27) / (X1 - 27); return 4 * Math.sqrt(Math.max(0, 1 - t * t)); }
  const r = 3.0, xc = X0 + r;
  if (x >= xc) return 4 - ((XN - x) / (XN - xc)) * (4 - r);
  const t = (xc - x) / r; return r * Math.sqrt(Math.max(0, 1 - t * t));
}
function thick(x) {
  if (x < XN) { const t = (XN - x) / (XN - X0); return 1.8 - 1.15 * Math.pow(t, 1.5); }   // the bow's hull sweeps up to a thin tip
  if (x > 25) { const t = (x - 25) / (X1 - 25); return 1.8 - 0.7 * t * t; }
  const near = Math.min(...TOWER_X.map(tx => Math.abs(x - tx)));
  return 1.55 + 0.25 * Math.max(0, 1 - near / 7);
}
function section(x) {
  const w = halfW(x), T = thick(x);
  return [[-w, TOP], [w, TOP], [w * 0.99, TOP - 0.5], [w * 0.74, TOP - T], [-w * 0.74, TOP - T], [-w * 0.99, TOP - 0.5]];
}
const EDGE_COL = [C('#262c33'), C('#d6d6d8'), C('#8a90a0'), C('#3c4252'), C('#8a90a0'), C('#d6d6d8')];   // top, fascia, hull, belly, hull, fascia
const EDGE_COL2 = [C('#262c33'), C('#a9adb8'), C('#5a6072'), C('#2c3140'), C('#5a6072'), C('#a9adb8')];

function skyParkGeo() {
  const xs = [];
  for (let x = X0; x < X1; ) { xs.push(x); x += (x < X0 + 3 || x > X1 - 3) ? 0.2 : 0.6; }
  xs.push(X1);
  const pos = [], col = [];
  const put = (x, p, c) => { pos.push(x, p[1], ZC + p[0]); col.push(c.r, c.g, c.b); };
  for (let i = 0; i < xs.length - 1; i++) {
    const a = section(xs[i]), b = section(xs[i + 1]);
    for (let e = 0; e < 6; e++) {
      const f = (e + 1) % 6;
      const c1 = EDGE_COL[e], c2 = EDGE_COL2[e];
      // gradient down each band: the fascia is brightest at its top, the hull fades towards the belly
      put(xs[i], a[e], c1); put(xs[i + 1], b[e], c1); put(xs[i + 1], b[f], c2);
      put(xs[i], a[e], c1); put(xs[i + 1], b[f], c2); put(xs[i], a[f], c2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return { geo: g, xs };
}

// ── The Shoppes roof: a run of shallow ribbed shells, high at the back, sloping to the water
function shell(x0, x1, z0, z1, y0, rise) {
  const nx = Math.max(12, Math.round((x1 - x0) * 1.4)), nz = 6, pos = [], col = [];
  const P = (i, k) => {
    const u = i / nx, v = k / nz;
    const arch = Math.pow(Math.sin(Math.PI * u), 0.6);
    return [x0 + (x1 - x0) * u, y0 + rise * arch * (0.55 + 0.45 * (1 - v)) + 0.4 * (1 - v), z0 + (z1 - z0) * v];
  };
  const ribA = C('#5d3a80'), ribB = C('#3f2a5c'), edge = C('#c45cd6');
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const c = k === nz - 1 ? edge : i % 2 ? ribA : ribB;
    const q = [P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1)];
    for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...q[j]); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// ── a Crystal Pavilion: faceted glass on the water, lit edges
function pavilion(w, h, d, skew) {
  const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) { p.setY(i, p.getY(i) + (p.getX(i) / w) * skew + (p.getZ(i) / d) * skew * 0.6); p.setX(i, p.getX(i) * 0.82); }
  }
  g.translate(0, h / 2, 0);
  g.computeVertexNormals();
  return g;
}

export function makeMBS({ WS = 2.6 } = {}) {
  const g = new THREE.Group();
  const anim = [];

  // ── towers
  const hotel = facadeMaterial({ kind: 'hotel', cell: [0.36 * WS, 0.66 * WS], lit: 0.62, warm: 0.93, color: '#121925', intensity: 1.15, hMax: 42, metal: 0.65, rough: 0.3 });
  anim.push(hotel);
  const tgeos = [], fins = [], edgePts = [];
  const prof = towerProfile(), outer = outerEdge();
  TOWER_X.forEach((tx, i) => {
    const geo = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: false, curveSegments: 20 });
    geo.rotateY(-Math.PI / 2);
    geo.translate(tx + W / 2, 0, 0);
    geo.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(17 + i * 31), 1));
    tgeos.push(geo);
    // white frames down both edges of the west face, as in every photo
    for (const sx of [-1, 1]) {
      const f = new THREE.BoxGeometry(0.35, H, 0.35); f.translate(tx + sx * (W / 2 - 0.1), H / 2, 3.3); fins.push(f);
      // and the sweep of the east leg, outlined
      for (let k = 0; k < outer.length - 1; k++) edgePts.push(tx + sx * (W / 2 + 0.02), outer[k].y, outer[k].x, tx + sx * (W / 2 + 0.02), outer[k + 1].y, outer[k + 1].x);
    }
    const crown = new THREE.BoxGeometry(W, 0.3, 6.2); crown.translate(tx, H - 0.1, 0.2); fins.push(crown);
  });
  g.add(new THREE.Mesh(mergeGeometries(tgeos), hotel));
  g.add(new THREE.Mesh(mergeGeometries(fins), new THREE.MeshBasicMaterial({ color: '#cfccc4' })));
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
  g.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#b7bccb' })));

  // ── SkyPark
  const { geo: spGeo, xs } = skyParkGeo();
  g.add(new THREE.Mesh(spGeo, new THREE.MeshBasicMaterial({ vertexColors: true })));
  // LED line under the fascia, and downlights along the belly
  const led = [], down = [];
  for (const x of xs) { const s = section(x); led.push(new THREE.Vector3(x, s[2][1] - 0.02, ZC + s[2][0] + 0.03)); }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(led), new THREE.LineBasicMaterial({ color: '#fff3dc' })));
  for (let x = X0 + 2; x < X1 - 1; x += 1.1) { const s = section(x); down.push(x, s[3][1] - 0.05, ZC + s[3][0] * 0.7, x, s[3][1] - 0.05, ZC - s[3][0] * 0.7); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(down, 3));
  g.add(new THREE.Points(dg, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.22 })));
  // glass balustrade around the deck
  const rail = [];
  for (let i = 0; i < xs.length; i++) rail.push(new THREE.Vector3(xs[i], TOP + 0.25, ZC + halfW(xs[i]) - 0.05));
  for (let i = xs.length - 1; i >= 0; i--) rail.push(new THREE.Vector3(xs[i], TOP + 0.25, ZC - halfW(xs[i]) + 0.05));
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rail), new THREE.LineBasicMaterial({ color: '#8aa6c8' })));

  // the infinity pool along the west edge, over the north and middle towers
  const pool = new THREE.BoxGeometry(30, 0.08, 1.3); pool.translate(-9, TOP + 0.05, ZC + 4 - 0.85);
  g.add(new THREE.Mesh(pool, new THREE.MeshBasicMaterial({ color: '#4fc3d6' })));
  const poolDeck = new THREE.BoxGeometry(30, 0.06, 1.0); poolDeck.translate(-9, TOP + 0.03, ZC + 4 - 2.1);
  g.add(new THREE.Mesh(poolDeck, new THREE.MeshBasicMaterial({ color: '#6e4a2a' })));

  // gardens on the deck: tree crowns, a few palms, warm uplights
  const tree = new THREE.IcosahedronGeometry(0.5, 0);
  const trees = new THREE.InstancedMesh(tree, new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#0c1a12', flatShading: true }), 150);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3(), cc = new THREE.Color();
  const up = [];
  let n = 0;
  while (n < 150) {
    const x = R(X0 + 3.5, X1 - 1.5), w = halfW(x);
    const z = ZC + R(-w + 0.7, (x > -24 && x < 6) ? w - 2.8 : w - 0.8);
    if (x < -27 && x > -34 && Math.abs(z - ZC) < 2.3) continue;   // keep the observation deck clear
    const s = R(0.7, 1.35);
    m4.compose(p3.set(x, TOP + 0.35 * s, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R(0, 6)), sc.set(s, s * R(0.7, 1), s));
    trees.setMatrixAt(n, m4);
    trees.setColorAt(n, cc.setHSL(R(0.27, 0.36), R(0.35, 0.55), R(0.13, 0.22)));
    if (rnd() < 0.45) up.push(x, TOP + 0.15, z + 0.4);
    n++;
  }
  g.add(trees);
  const ug = new THREE.BufferGeometry(); ug.setAttribute('position', new THREE.Float32BufferAttribute(up, 3));
  g.add(new THREE.Points(ug, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.18 })));

  // rooftop pavilions (restaurants and lift cores) over the towers
  const pav = facadeMaterial({ kind: 'mall', cell: [0.5 * WS * 0.6, 0.45 * WS * 0.6], lit: 0.85, warm: 0.95, color: '#1c2430', intensity: 0.9, hMax: 46 });
  anim.push(pav);
  const boxes = [[-21.5, -1.2, 4.2, 2.1, 3.4], [0.5, -1.4, 3.2, 1.2, 2.6], [21.5, -1.0, 3.4, 1.7, 3.0], [12, -1.6, 2.4, 0.9, 2.2], [-10, -1.8, 2.6, 0.9, 2.0]];
  g.add(new THREE.Mesh(mergeGeometries(boxes.map(([x, z, w, h, d], i) => {
    const b = new THREE.BoxGeometry(w, h, d); b.translate(x, TOP + h / 2, ZC + z);
    b.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(b.attributes.position.count).fill(i * 7 + 3), 1));
    return b;
  })), pav));
  const roofs = mergeGeometries(boxes.map(([x, z, w, h, d]) => { const b = new THREE.BoxGeometry(w + 0.3, 0.12, d + 0.3); b.translate(x, TOP + h + 0.06, ZC + z); return b; }));
  g.add(new THREE.Mesh(roofs, new THREE.MeshBasicMaterial({ color: '#9aa0ae' })));

  // the observation deck on the bow: a bar under layered disc roofs, red umbrellas, people-light
  const disc1 = new THREE.CylinderGeometry(2.1, 2.1, 0.14, 28); disc1.translate(-30.2, TOP + 1.05, ZC);
  const disc2 = new THREE.CylinderGeometry(1.45, 1.45, 0.14, 24); disc2.translate(-29.8, TOP + 1.45, ZC - 0.3);
  g.add(new THREE.Mesh(mergeGeometries([disc1, disc2]), new THREE.MeshBasicMaterial({ color: '#b7bcc8' })));
  const bar = new THREE.CylinderGeometry(1.7, 1.7, 0.95, 24); bar.translate(-30.2, TOP + 0.48, ZC);
  g.add(new THREE.Mesh(bar, new THREE.MeshBasicMaterial({ color: '#e8b07a' })));
  const umb = [];
  for (let i = 0; i < 26; i++) { const a = R(0, Math.PI * 2), r = R(2.2, 3.4), x = -30.2 + Math.cos(a) * r * 1.3; if (halfW(x) < Math.abs(Math.sin(a) * r) + 0.4) continue; umb.push(x, TOP + 0.4, ZC + Math.sin(a) * r * 0.75); }
  const umg = new THREE.BufferGeometry(); umg.setAttribute('position', new THREE.Float32BufferAttribute(umb, 3));
  g.add(new THREE.Points(umg, new THREE.PointsMaterial({ color: '#d9343a', size: 0.42 })));

  // aviation lights
  const av = new THREE.BufferGeometry();
  av.setAttribute('position', new THREE.Float32BufferAttribute([X0 + 0.3, TOP + 0.4, ZC, X1 - 0.3, TOP + 0.4, ZC, -21.5, TOP + 2.4, ZC - 1.2, 21.5, TOP + 2.0, ZC - 1], 3));
  const avPts = new THREE.Points(av, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true }));
  g.add(avPts);

  // ── The Shoppes, along the water in front of the towers
  const mall = facadeMaterial({ kind: 'mall', cell: [0.55 * WS * 0.7, 0.5 * WS * 0.7], lit: 0.9, warm: 1, color: '#1a1d24', intensity: 1.0, hMax: 8 });
  anim.push(mall);
  const SH = [[-33, -9], [-9, 13], [13, 34], [34, 60]];   // roof bays, north → south
  // (the real Shoppes run from the towers right out to the promenade, about 34 units)
  const SZ0 = 12, SZ1 = 46;
  const body = new THREE.BoxGeometry(93, 2.4, SZ1 - SZ0); body.translate(13.5, 0.75 + 1.2, (SZ0 + SZ1) / 2);
  body.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(body.attributes.position.count).fill(55), 1));
  g.add(new THREE.Mesh(body, mall));
  g.add(new THREE.Mesh(mergeGeometries(SH.map(([a, b], i) => shell(a + 0.3, b - 0.3, SZ0, SZ1 + 0.2, 3.1, i === 3 ? 3.2 : 2.5))), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  // tensile masts along the roof edge
  const masts = [];
  for (let x = -32; x < 60; x += 2.3) masts.push(x, 2.9, SZ1 + 0.6, x, 5.6 + (rnd() < 0.5 ? 0.8 : 0), SZ1 + 0.6);
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(masts, 3));
  g.add(new THREE.LineSegments(mg, new THREE.LineBasicMaterial({ color: '#cfe0f2' })));

  // ── Crystal Pavilions on the water
  const glass = new THREE.MeshStandardMaterial({ color: '#0b0f1e', metalness: 0.9, roughness: 0.15, emissive: '#26303f', emissiveIntensity: 1, envMapIntensity: 1.4 });
  const pavLines = new THREE.LineBasicMaterial({ color: '#cfe0f2' });
  // where they really float, just off the promenade (Crystal Pavilion North, and the Apple store's dome to the south)
  [[-11.5, 55.2, 6, 2.6, 4, 1.3, 0.25], [32.1, 59, 5, 2.2, 3.6, -1.1, -0.2]].forEach(([x, z, w, h, d, sk, rot]) => {
    const geo = pavilion(w, h, d, sk);
    const m = new THREE.Mesh(geo, glass); m.position.set(x, 0, z); m.rotation.y = rot; g.add(m);
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), pavLines); l.position.copy(m.position); l.rotation.y = rot; g.add(l);
  });

  g.position.set(0, 0, -12);
  g.userData = { av: avPts, anim };
  return g;
}
