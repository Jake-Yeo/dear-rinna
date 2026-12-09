// Lau Pa Sat, the 1894 Victorian cast-iron market: an octagon of slender cream iron columns carrying round arches
// and lacy spandrels, open all round so the warm light of the hawker stalls spills out; a dark metal hip roof with
// white hip rolls and a scalloped valance, a lit louvred clerestory, a second roof, and in the middle the white
// octagonal clock tower with four lit clock faces, an open lantern stage and a slender spire. Floodlit at night,
// with the satay street's festoon lights along the eaves.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floodlit } from './models.js';

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};

export function lauPaSat(x, z, r, Y) {
  const g = new THREE.Group(); g.position.set(x, Y, z);
  const R = r * 0.93;                                   // the arcade's corners
  const EAVE = 1.5, RTOP = 2.45, CL = 2.95, UTOP = 3.6, T0 = 3.45, T1 = 4.95;
  const ang = i => i * Math.PI / 4 + Math.PI / 8;       // flat sides face the streets
  const V = (i, rad) => new THREE.Vector2(Math.cos(ang(i)) * rad, Math.sin(ang(i)) * rad);

  // floodlights: round the base looking up at the arcade, and on the lower roof looking up at the tower
  const lamps = [];
  for (let i = 0; i < 8; i++) { const p = V(i + 0.5, R * 1.25); lamps.push([x + p.x, Y + 0.2, z + p.y, 0.36, 0.3, 0.22, 4.2]); }
  for (let i = 0; i < 4; i++) { const p = V(i * 2 + 0.5, 1.9); lamps.push([x + p.x, Y + RTOP + 0.4, z + p.y, 0.42, 0.38, 0.32, 3.0]); }
  const iron = floodlit(new THREE.MeshStandardMaterial({ color: '#e7e0cf', roughness: 0.45, metalness: 0.25, emissive: '#16120c', envMapIntensity: 0.8 }), lamps);
  const tower = floodlit(new THREE.MeshStandardMaterial({ color: '#ece6d8', roughness: 0.55, metalness: 0.0, emissive: '#100d09',
    map: towerTex(), envMapIntensity: 0.6 }), lamps);

  // ---- the arcade: columns, arches, spandrel lace, a beam along the top
  const cols = [], arches = [], beams = [];
  const lace = [];   // spandrel cards
  for (let i = 0; i < 8; i++) {
    const a = V(i, R), b = V(i + 1, R), L = a.distanceTo(b), nb = Math.max(3, Math.round(L / 1.15)), bay = L / nb;
    const dir = b.clone().sub(a).normalize(), rotY = -Math.atan2(dir.y, dir.x);
    for (let k = 0; k <= nb; k++) {
      if (k === nb) continue;                           // the next side's first column
      const p = a.clone().addScaledVector(dir, k * bay);
      const c = new THREE.CylinderGeometry(0.055, 0.07, EAVE - 0.3, 12); c.translate(p.x, (EAVE - 0.3) / 2, p.y); cols.push(c);
      const cap = new THREE.CylinderGeometry(0.1, 0.06, 0.08, 12); cap.translate(p.x, EAVE - 0.28, p.y); cols.push(cap);
      const base = new THREE.CylinderGeometry(0.09, 0.1, 0.1, 12); base.translate(p.x, 0.05, p.y); cols.push(base);
    }
    for (let k = 0; k < nb; k++) {
      const m = a.clone().addScaledVector(dir, (k + 0.5) * bay), rad = bay / 2 - 0.04;
      const t = new THREE.TorusGeometry(rad, 0.03, 8, 24, Math.PI);
      t.scale(1, 0.55, 1); t.rotateY(rotY); t.translate(m.x, EAVE - 0.3, m.y); arches.push(t);
      const card = new THREE.PlaneGeometry(bay, 0.32); card.rotateY(rotY); card.translate(m.x, EAVE - 0.14, m.y); lace.push(card);
    }
    const beam = new THREE.BoxGeometry(L + 0.12, 0.1, 0.1); beam.rotateY(rotY);
    const mid = a.clone().add(b).multiplyScalar(0.5); beam.translate(mid.x, EAVE + 0.02, mid.y); beams.push(beam);
  }
  g.add(new THREE.Mesh(mergeGeometries([...cols, ...arches, ...beams]), iron));
  const laceMat = floodlit(new THREE.MeshStandardMaterial({ color: '#e7e0cf', map: laceTex(), alphaTest: 0.5, side: THREE.DoubleSide,
    roughness: 0.5, metalness: 0.2, emissive: '#16120c' }), lamps);
  g.add(new THREE.Mesh(mergeGeometries(lace), laceMat));

  // ---- inside: a warm hawker hall seen through the arches
  // (photos at night: the hall is bright, white-warm light on a tiled floor, not a dim brown room)
  const floorGeo = new THREE.CircleGeometry(R * 0.98, 8, Math.PI / 8);
  floorGeo.attributes.uv.array.forEach((v, i, a) => { a[i] = (v - 0.5) * R * 2 * 1.6; });
  const floor = new THREE.Mesh(floorGeo.rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshBasicMaterial({ map: floorTex(), color: '#d9c4a6' }));
  g.add(floor);
  const stalls = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.62, R * 0.62, 1.0, 8, 1, true).rotateY(Math.PI / 8).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ map: stallTex(), color: '#f2e6d4', side: THREE.DoubleSide }));
  g.add(stalls);
  // tables and stools, scattered between the stall ring and the arcade
  const tg = mergeGeometries([new THREE.CylinderGeometry(0.16, 0.16, 0.03, 14).translate(0, 0.2, 0), new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6).translate(0, 0.1, 0)]);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tables = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: '#8c7660', roughness: 0.6, emissive: '#2a1a0c' }), 120);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 120; i++) {
    const a = rnd() * Math.PI * 2, d = R * (0.68 + 0.24 * rnd()); m4.makeTranslation(Math.cos(a) * d, 0, Math.sin(a) * d); tables.setMatrixAt(i, m4);
  }
  g.add(tables);
  // the warm underside of the roof
  const ceil = new THREE.Mesh(hip(R * 1.0, EAVE + 0.05, R * 0.58, RTOP - 0.05, 8),
    new THREE.MeshBasicMaterial({ color: '#9a7a58', side: THREE.BackSide }));
  g.add(ceil);
  // pendant lamps hung under the roof in rings, the hall's light
  const pend = [];
  for (const [rr, n] of [[R * 0.8, 40], [R * 0.5, 24]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pend.push(Math.cos(a) * rr, EAVE - 0.35 + (rr < R * 0.6 ? 0.5 : 0), Math.sin(a) * rr); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pend, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: new THREE.Color(1.6, 1.35, 1.0), size: 0.13, depthWrite: false })));
  // the hall's light spilling out across the pavement all round, strongest at the arcade
  const spill = new THREE.Mesh(new THREE.RingGeometry(R * 0.9, R * 2.4, 64, 1).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { R: { value: R } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float R; varying vec2 vP; void main(){ float d = max(length(vP) / R - 1.0, 0.); gl_FragColor = vec4(vec3(.17, .12, .07) * exp(-d * 5.5), 1.); }',
  }));
  spill.renderOrder = 1; g.add(spill);

  // ---- the roofs: dark standing-seam metal that catches the city's reflections, white hip rolls, scalloped valance
  const roofSheet = seamTex();
  const roofMat = floodlit(new THREE.MeshStandardMaterial({ color: '#ffffff', map: roofSheet, roughness: 0.45, metalness: 0.32, emissiveMap: roofSheet, emissive: '#85909b', emissiveIntensity: 0.65, envMapIntensity: 1.0 }), lamps);
  // (photos: the great outer roof is terracotta tile, red-brown under the floodlights; the upper roofs dark grey)
  const clay = clayTex();
  const tileMat = floodlit(new THREE.MeshStandardMaterial({ color: '#ffffff', map: clay, roughness: 0.75, metalness: 0.02, emissiveMap: clay, emissive: '#f0a070', emissiveIntensity: 0.42 }), lamps);
  const slate = clayTex(true);
  const slateMat = floodlit(new THREE.MeshStandardMaterial({ color: '#ffffff', map: slate, roughness: 0.6, metalness: 0.1, emissiveMap: slate, emissive: '#b8c0cc', emissiveIntensity: 0.3 }), lamps);
  g.add(new THREE.Mesh(hip(R * 1.1, EAVE + 0.08, R * 0.6, RTOP), tileMat));
  g.add(new THREE.Mesh(hip(R * 0.66, CL, 0.85, UTOP), slateMat));
  const rolls = [];
  for (const [r0, y0, r1, y1] of [[R * 1.1, EAVE + 0.08, R * 0.6, RTOP], [R * 0.66, CL, 0.85, UTOP]]) {
    for (let i = 0; i < 8; i++) {
      const p0 = V(i, r0), p1 = V(i, r1);
      rolls.push(tube(new THREE.Vector3(p0.x, y0 + 0.03, p0.y), new THREE.Vector3(p1.x, y1 + 0.03, p1.y), 0.045));
    }
  }
  // valance: a thin white band all round each eave, with its scallops cut in the texture
  const val = new THREE.MeshStandardMaterial({ color: '#efe8d8', map: valanceTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, emissive: '#1a1510' });
  g.add(new THREE.Mesh(band(R * 1.1, EAVE - 0.14, EAVE + 0.1, 8, 14), floodlit(val, lamps)));
  g.add(new THREE.Mesh(band(R * 0.66, CL - 0.1, CL + 0.04, 8, 6), val));
  g.add(new THREE.Mesh(mergeGeometries(rolls), iron));

  // ---- clerestory: louvred windows glowing from the hall below
  const clere = new THREE.Mesh(band(R * 0.6, RTOP - 0.02, CL, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#2a2622', map: louvreTex(), emissive: '#ffffff', emissiveMap: louvreTex(true), emissiveIntensity: 1.0, roughness: 0.6, side: THREE.DoubleSide }));
  g.add(clere);

  // ---- the clock tower
  const TR = 0.78;
  g.add(new THREE.Mesh(band(TR, T0, T1, 8, 1, true), tower));
  const tparts = [];
  for (let i = 0; i < 8; i++) {   // corner pilasters and little pinnacles
    const p = V(i, TR + 0.03);
    tparts.push(new THREE.BoxGeometry(0.1, T1 - T0, 0.1).rotateY(-ang(i)).translate(p.x, (T0 + T1) / 2, p.y));
    tparts.push(new THREE.ConeGeometry(0.07, 0.4, 8).translate(p.x, T1 + 0.32, p.y));
    tparts.push(new THREE.SphereGeometry(0.06, 10, 8).translate(p.x, T1 + 0.1, p.y));
  }
  tparts.push(new THREE.CylinderGeometry(TR + 0.16, TR + 0.08, 0.12, 8).rotateY(Math.PI / 8).translate(0, T1 + 0.04, 0));   // cornice
  tparts.push(new THREE.CylinderGeometry(TR + 0.1, TR + 0.14, 0.1, 8).rotateY(Math.PI / 8).translate(0, T0 + 0.05, 0));
  tparts.push(new THREE.CylinderGeometry(TR + 0.06, TR + 0.1, 0.08, 8).rotateY(Math.PI / 8).translate(0, T0 + 0.8, 0));   // string course
  // lantern stage: eight columns and arches under a little drum
  const LR = 0.5, L0 = T1 + 0.1, L1 = L0 + 0.62;
  for (let i = 0; i < 8; i++) {
    const p = V(i, LR); tparts.push(new THREE.CylinderGeometry(0.035, 0.04, L1 - L0, 8).translate(p.x, (L0 + L1) / 2, p.y));
  }
  tparts.push(new THREE.CylinderGeometry(LR + 0.08, LR + 0.08, 0.1, 8).rotateY(Math.PI / 8).translate(0, L1 + 0.05, 0));
  // spire, finial and rod
  tparts.push(new THREE.ConeGeometry(LR + 0.04, 2.0, 8, 1).rotateY(Math.PI / 8).translate(0, L1 + 1.1, 0));
  tparts.push(new THREE.SphereGeometry(0.08, 12, 10).translate(0, L1 + 2.12, 0));
  tparts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6).translate(0, L1 + 2.4, 0));
  g.add(new THREE.Mesh(mergeGeometries(tparts.map(q => q.index ? q.toNonIndexed() : q).map(q => { q.deleteAttribute('uv'); return q; })), iron));
  // a warm light inside the lantern
  const lan = new THREE.Mesh(new THREE.CylinderGeometry(LR - 0.08, LR - 0.08, L1 - L0, 8, 1).translate(0, (L0 + L1) / 2, 0), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
  g.add(lan);
  // four lit clock faces
  const face = clockTex();
  for (let i = 0; i < 4; i++) {   // on alternate flat faces, which face the four streets
    const fa = i * Math.PI / 2, ap = TR * Math.cos(Math.PI / 8) + 0.02, cy = T0 + 1.08;
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.27, 40), new THREE.MeshBasicMaterial({ map: face }));
    c.position.set(Math.cos(fa) * ap, cy, Math.sin(fa) * ap);
    c.lookAt(Math.cos(fa) * ap * 2, cy, Math.sin(fa) * ap * 2);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 8, 40), iron);
    rim.position.copy(c.position); rim.quaternion.copy(c.quaternion);
    g.add(c, rim);
  }

  // ---- the four gabled entrances on the street sides, each with its great cast-iron fanlight lit from the hall
  {
    const apo = R * Math.cos(Math.PI / 8), W = 2 * R * Math.sin(Math.PI / 8) * 0.62, F = R * 1.1 + 0.35, B = apo * 0.9;
    const y0 = EAVE - 0.02, y1 = EAVE + 1.05, fan = fanTex();
    const fanMat = floodlit(new THREE.MeshStandardMaterial({ color: '#ffffff', map: fan.map, emissive: '#ffffff', emissiveMap: fan.glow, emissiveIntensity: 1.25,
      roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide }), lamps);
    const ped = [], roofs = [], posts = [], trim = [];
    const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c];   // both faces
    for (let k = 0; k < 4; k++) {
      const th = k * Math.PI / 2, ct = Math.cos(th), st = Math.sin(th);
      const P = (x, y, zz) => [x * ct - zz * st, y, x * st + zz * ct];
      ped.push({ v: [...P(F, y0, -W / 2), ...P(F, y0, W / 2), ...P(F, y1, 0)] });
      roofs.push(...quad(P(F + 0.12, y0 - 0.06, -W / 2 - 0.14), P(F + 0.12, y1 + 0.07, 0), P(B, y1 + 0.07, 0), P(B, y0 - 0.06, -W / 2 - 0.14)));
      roofs.push(...quad(P(F + 0.12, y0 - 0.06, W / 2 + 0.14), P(B, y0 - 0.06, W / 2 + 0.14), P(B, y1 + 0.07, 0), P(F + 0.12, y1 + 0.07, 0)));
      for (const zz of [-W / 2, -W / 2 + 0.16, W / 2 - 0.16, W / 2]) { const q = P(F, 0, zz); posts.push(new THREE.CylinderGeometry(0.06, 0.075, y0, 12).translate(q[0], y0 / 2, q[2])); }
      const e0 = P(F + 0.02, y0, -W / 2 - 0.1), e1 = P(F + 0.02, y1 + 0.02, 0), e2 = P(F + 0.02, y0, W / 2 + 0.1);
      trim.push(tube(new THREE.Vector3(...e0), new THREE.Vector3(...e1), 0.05), tube(new THREE.Vector3(...e1), new THREE.Vector3(...e2), 0.05),
        tube(new THREE.Vector3(...e0), new THREE.Vector3(...e2), 0.05));
      const fin = P(F + 0.02, y1 + 0.25, 0); trim.push(new THREE.ConeGeometry(0.06, 0.35, 8).translate(fin[0], fin[1], fin[2]));
    }
    const pg2 = new THREE.BufferGeometry();
    pg2.setAttribute('position', new THREE.Float32BufferAttribute(ped.flatMap(t => t.v), 3));
    pg2.setAttribute('uv', new THREE.Float32BufferAttribute(ped.flatMap(() => [0, 0, 1, 0, 0.5, 1]), 2));
    pg2.computeVertexNormals();
    g.add(new THREE.Mesh(pg2, fanMat));
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(roofs, 3));
    const ruv = []; for (let i = 0; i < roofs.length / 3; i++) { const x = roofs[i * 3], y = roofs[i * 3 + 1], zz = roofs[i * 3 + 2]; ruv.push((x + zz) * 1.6, y * 1.6); }
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2)); rg.computeVertexNormals();
    g.add(new THREE.Mesh(rg, tileMat));
    g.add(new THREE.Mesh(mergeGeometries([...posts, ...trim].map(q => { q = q.index ? q.toNonIndexed() : q; q.deleteAttribute('uv'); return q; })), iron));
  }

  // ---- festoon lights along the eaves (Boon Tat Street's satay stalls) and floodlight glows at the base
  const fp = [];
  for (let i = 0; i < 8; i++) {
    const a = V(i, R * 1.12), b = V(i + 1, R * 1.12);
    for (let k = 0; k < 14; k++) { const t = k / 14, sag = Math.sin(t * Math.PI) * 0.08; fp.push(a.x + (b.x - a.x) * t, EAVE - 0.18 - sag, a.y + (b.y - a.y) * t); }
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  g.add(new THREE.Points(fg, new THREE.PointsMaterial({ color: '#ffd08a', size: 0.22, transparent: true, opacity: 0.9, depthWrite: false })));

  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// an octagonal hip roof from a ring at (r0, y0) up to a ring at (r1, y1), with uv: u along the eave, v up the slope
function hip(r0, y0, r1, y1, n = 8) {
  const p = [], uv = [];
  for (let i = 0; i < n; i++) {
    const a0 = i * Math.PI * 2 / n + Math.PI / 8, a1 = (i + 1) * Math.PI * 2 / n + Math.PI / 8;
    const A = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0], B = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
    const C = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], D = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
    const w0 = 2 * r0 * Math.sin(Math.PI / n), w1 = 2 * r1 * Math.sin(Math.PI / n), s = Math.hypot(r0 - r1, y1 - y0), o = (w0 - w1) / 2;
    p.push(...A, ...C, ...B, ...A, ...D, ...C);
    uv.push(0, 0, o + w1, s, w0, 0, 0, 0, o, s, o + w1, s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map(v => v * 1.6), 2));
  g.computeVertexNormals(); return g;
}
// a vertical octagonal band; u runs round it in `rep` repeats per side
function band(r, y0, y1, n, rep, outward = false) {
  const p = [], uv = [];
  for (let i = 0; i < n; i++) {
    const a0 = i * Math.PI * 2 / n + Math.PI / 8, a1 = (i + 1) * Math.PI * 2 / n + Math.PI / 8;
    const A = [Math.cos(a0) * r, y0, Math.sin(a0) * r], B = [Math.cos(a1) * r, y0, Math.sin(a1) * r];
    const C = [Math.cos(a1) * r, y1, Math.sin(a1) * r], D = [Math.cos(a0) * r, y1, Math.sin(a0) * r];
    p.push(...A, ...C, ...B, ...A, ...D, ...C); uv.push(0, 0, rep, 1, rep, 0, 0, 0, 0, 1, rep, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
function tube(a, b, rad) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(rad, rad, d.length(), 8, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}

// ---- textures
function clayTex(slate = false) {
  // half-round clay tiles in courses, each a little different in colour, a shadow where each course laps the next;
  // 16 tiles across and 16 courses up the sheet, repeated to their real size (about 25 cm by 30 cm)
  const t = canvas(512, 512, (c, w, h) => {
    const cw = w / 16, ch = h / 16;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const k = Math.random(), r = slate ? 70 + k * 22 | 0 : 128 + k * 34 | 0, gg = slate ? 72 + k * 22 | 0 : 66 + k * 18 | 0, b = slate ? 78 + k * 22 | 0 : 46 + k * 12 | 0;
      const gr = c.createLinearGradient(x * cw, 0, (x + 1) * cw, 0);
      gr.addColorStop(0, `rgb(${r * .55 | 0},${gg * .55 | 0},${b * .55 | 0})`); gr.addColorStop(.45, `rgb(${r},${gg},${b})`); gr.addColorStop(1, `rgb(${r * .6 | 0},${gg * .6 | 0},${b * .6 | 0})`);
      c.fillStyle = gr; c.fillRect(x * cw, y * ch, cw, ch);
      c.fillStyle = 'rgba(20,8,4,.45)'; c.fillRect(x * cw, y * ch, cw, ch * .14);           // the lap's shadow
      if (Math.random() < .2) { c.fillStyle = 'rgba(40,40,30,.18)'; c.fillRect(x * cw, y * ch + ch * .3, cw, ch * .5); }   // weathering
    }
  });
  t.repeat.set(13 / 16 * 3.24 / 3.24, 11 / 16); return t;
}
function floorTex() {
  // the hall's floor: worn cement tiles, each a slightly different tone, with grout lines
  return canvas(256, 256, (c, w, h) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const v = 150 + Math.random() * 30 | 0; c.fillStyle = `rgb(${v},${v - 8},${v - 20})`; c.fillRect(x * 32, y * 32, 32, 32);
    }
    c.fillStyle = 'rgba(60,45,30,0.55)'; for (let i = 0; i <= 8; i++) { c.fillRect(i * 32 - 1, 0, 2, h); c.fillRect(0, i * 32 - 1, w, 2); }
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '40,30,20' : '255,240,220'},0.06)`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  });
}
function fanTex() {
  // a gable's face: cream iron, and filling it the semicircular fanlight of radiating bars and rings, glowing from the hall
  const draw = glow => (c, w, h) => {
    c.fillStyle = glow ? '#000' : '#e9e2d0'; c.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h - 6, r = h * 0.78;
    c.fillStyle = glow ? '#e8a858' : '#3a2a1a'; c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.fill();
    c.strokeStyle = glow ? '#000' : '#e9e2d0';
    c.lineWidth = 5; for (let i = 0; i <= 16; i++) { const a = Math.PI + i * Math.PI / 16; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); c.stroke(); }
    c.lineWidth = 6; for (const f of [0.28, 0.58, 1]) { c.beginPath(); c.arc(cx, cy, r * f, Math.PI, 0); c.stroke(); }
    c.fillStyle = glow ? '#000' : '#e9e2d0'; c.beginPath(); c.arc(cx, cy, r * 0.16, Math.PI, 0); c.fill();
    if (!glow) { c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(0, h - 10, w, 10); }
  };
  const map = canvas(256, 128, draw(false)), glow = canvas(256, 128, draw(true));
  for (const t of [map, glow]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return { map, glow };
}
function seamTex() {
  return canvas(256, 256, (c, w, h) => {
    c.fillStyle = '#4a5156'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      const gr = c.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, '#3a4044'); gr.addColorStop(0.15, '#727b84'); gr.addColorStop(0.25, '#454c52'); gr.addColorStop(1, '#4c5358');
      c.fillStyle = gr; c.fillRect(x, 0, 16, h);
    }
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '20,24,26' : '90,96,100'},0.08)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 6 + Math.random() * 20); }
  });
}
function laceTex() {
  // cast-iron spandrel lace: a frame, scrolls and roundels, on transparent
  const t = canvas(256, 80, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.strokeStyle = '#fff'; c.fillStyle = '#fff';
    c.lineWidth = 5; c.beginPath(); c.moveTo(0, 4); c.lineTo(w, 4); c.stroke();
    c.lineWidth = 3;
    for (let k = 0; k < 2; k++) {   // two corners of each spandrel
      const cx = k ? w : 0;
      for (let j = 0; j < 3; j++) { c.beginPath(); c.arc(cx + (k ? -1 : 1) * (22 + j * 22), 26 + (j % 2) * 10, 10 - j * 2, 0, Math.PI * 2); c.stroke(); }
      c.beginPath(); c.moveTo(cx, 8); c.quadraticCurveTo(cx + (k ? -1 : 1) * 60, 14, cx + (k ? -1 : 1) * 90, 70); c.stroke();
    }
    c.beginPath(); c.arc(w / 2, 22, 9, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(w / 2, 22, 3, 0, Math.PI * 2); c.fill();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
function valanceTex() {
  return canvas(64, 32, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.fillStyle = '#fff'; c.fillRect(0, 0, w, 18);
    for (let x = 0; x < w; x += 16) { c.beginPath(); c.arc(x + 8, 18, 8, 0, Math.PI); c.fill(); }
    c.clearRect(0, 8, w, 2);
  });
}
function louvreTex(glow = false) {
  return canvas(128, 64, (c, w, h) => {
    c.fillStyle = glow ? '#000' : '#d9d2c2'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 2; k++) {
      const x0 = k * 64 + 10, x1 = x0 + 44;
      c.fillStyle = glow ? '#c9883e' : '#2a2018';
      c.beginPath(); c.moveTo(x0, h - 6); c.lineTo(x0, 22); c.arc((x0 + x1) / 2, 22, 22, Math.PI, 0); c.lineTo(x1, h - 6); c.fill();
      c.fillStyle = glow ? '#3a240f' : '#4a4038';
      for (let y = 14; y < h - 8; y += 6) c.fillRect(x0, y, 44, 2);
    }
  });
}
function towerTex() {
  return canvas(128, 256, (c, w, h) => {
    c.fillStyle = '#efe9dc'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(0,0,0,0.05)'; for (let y = 0; y < h; y += 12) c.fillRect(0, y, w, 1);
    // a tall lancet window below and a round-arched one above, with sills
    c.fillStyle = '#3c3026';
    const lancet = (y0, y1, hw) => { c.beginPath(); c.moveTo(w / 2 - hw, y1); c.lineTo(w / 2 - hw, y0 + hw); c.quadraticCurveTo(w / 2 - hw, y0, w / 2, y0 - hw * 0.6); c.quadraticCurveTo(w / 2 + hw, y0, w / 2 + hw, y0 + hw); c.lineTo(w / 2 + hw, y1); c.fill(); };
    lancet(170, 238, 16); lancet(40, 100, 12);
    c.fillStyle = '#c9b89a'; c.fillRect(w / 2 - 22, 238, 44, 5); c.fillRect(w / 2 - 18, 100, 36, 4);
    c.fillStyle = 'rgba(255,200,120,0.35)'; c.fillRect(w / 2 - 14, 200, 28, 36);
  });
}
function stallTex() {
  return canvas(1024, 128, (c, w, h) => {
    c.fillStyle = '#6a4826'; c.fillRect(0, 0, w, h);
    const signs = ['#c8402c', '#e3a32a', '#2f7d5a', '#d8d0b0', '#a83c6a', '#e86c2a', '#3a6fb0', '#e8d24a'];
    for (let x = 0; x < w; x += 64) {
      c.fillStyle = '#ffdca0'; c.fillRect(x + 4, 52, 56, 60);             // the bright stall front
      c.fillStyle = signs[(x / 64 * 5) % 8]; c.fillRect(x + 4, 18, 56, 26); // its signboard
      c.fillStyle = 'rgba(255,255,255,0.8)'; for (let k = 0; k < 4; k++) c.fillRect(x + 10 + k * 12, 26, 8, 10);
      c.fillStyle = 'rgba(60,30,10,0.5)'; c.fillRect(x + 4, 90, 56, 22);   // counters
    }
  });
}
function clockTex() {
  const t = canvas(128, 128, (c, w, h) => {
    c.fillStyle = '#fff6e0'; c.beginPath(); c.arc(64, 64, 62, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#2a2018'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 56, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.lineWidth = i % 3 ? 2 : 4; c.beginPath(); c.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); c.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); c.stroke(); }
    c.lineWidth = 4; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + 22, 64 - 18); c.stroke();
    c.lineWidth = 3; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 - 6, 64 - 42); c.stroke();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
