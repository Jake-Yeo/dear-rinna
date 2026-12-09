// The Civic District across the Padang, as it looks at night: City Hall's long colonnade of Corinthian
// columns raised on its podium above the grand steps, and the former Supreme Court beside it with its
// portico, pediment and green copper dome (together, today, the National Gallery Singapore). Both are
// floodlit warm white from the foot of the facade, so the columns stand out bright against the shadowed
// loggia behind them. Placed on the mapped footprints (marina.json buildings 807 and 187–196).
import * as THREE from 'three';
import { mergeGeometries as mergeAll } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeGeometries = list => mergeAll(list.map(g => (g.index ? g.toNonIndexed() : g)));
import { floodlit } from './models.js';
import { terrainMetres } from './relief.js';
import MAP from './data/marina.json';

const Y0 = 0.75;          // ground level
const M = 1 / 5.1888;     // one metre in scene units

// a portico on the wall from a to b (x, z), between fractions t0 and t1 of it, facing away from the building
function portico(a, b, t0, t1, { n, podium, colH, r, depth, entab, attic = 0, pediment = 0 }) {
  const A = new THREE.Vector2(...a), B = new THREE.Vector2(...b), d = B.clone().sub(A), len = d.length(); d.normalize();
  const nrm = new THREE.Vector2(d.y, -d.x);           // outward (the footprints are wound so this faces the Padang)
  const ang = -Math.atan2(d.y, d.x);
  const at = (t, out) => A.clone().addScaledVector(d, len * t).addScaledVector(nrm, out);
  const stone = [], shade = [];
  const box = (w, h, dp, t, out, y, list = stone) => { const g = new THREE.BoxGeometry(w, h, dp); g.rotateY(ang); const p = at(t, out); g.translate(p.x, y, p.y); list.push(g); };
  const span = (t1 - t0) * len, tm = (t0 + t1) / 2;
  // podium and the flight of steps up to it, as wide as the colonnade
  box(span + 0.3, podium, depth + 0.1, tm, depth / 2, Y0 + podium / 2);
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const h = podium * (i + 1) / steps;
    box(span * 0.82, h, 0.085, tm, depth + 0.05 + (steps - i) * 0.085, Y0 + h / 2);
  }
  // the loggia behind the columns: a recessed, darker wall (its windows glow faintly)
  box(span + 0.3, colH, 0.05, tm, 0.03, Y0 + podium + colH / 2, shade);
  { const g = shade[shade.length - 1], uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * n); }   // one window bay per column
  // the columns: base, fluted shaft (12 flutes read as soft vertical lines in the floodlight), Corinthian capital
  for (let i = 0; i < n; i++) {
    const t = t0 + (t1 - t0) * (i + 0.5) / n, p = at(t, depth - r * 1.6), yb = Y0 + podium;
    const base = new THREE.CylinderGeometry(r * 1.3, r * 1.4, 0.07, 16); base.translate(p.x, yb + 0.035, p.y); stone.push(base);
    const plinth = new THREE.BoxGeometry(r * 2.9, 0.05, r * 2.9); plinth.rotateY(ang); plinth.translate(p.x, yb + 0.025, p.y); stone.push(plinth);
    const shaft = new THREE.CylinderGeometry(r * 0.88, r, colH - 0.24, 24, 1);
    const sp = shaft.attributes.position;
    for (let k = 0; k < sp.count; k++) { const x = sp.getX(k), z = sp.getZ(k), a2 = Math.atan2(z, x), f = 1 - 0.06 * Math.max(0, Math.cos(a2 * 12)); sp.setX(k, x * f); sp.setZ(k, z * f); }
    shaft.translate(p.x, yb + 0.07 + (colH - 0.24) / 2, p.y); stone.push(shaft);
    const cap = new THREE.CylinderGeometry(r * 1.45, r * 0.9, 0.17, 16); cap.translate(p.x, yb + colH - 0.17 / 2 - 0.03, p.y); stone.push(cap);
    const abacus = new THREE.BoxGeometry(r * 3, 0.04, r * 3); abacus.rotateY(ang); abacus.translate(p.x, yb + colH - 0.02, p.y); stone.push(abacus);
  }
  // entablature (architrave, frieze, projecting cornice) and the attic storey above
  const ye = Y0 + podium + colH;
  box(span + 0.3, entab * 0.62, depth, tm, depth / 2, ye + entab * 0.31);
  box(span + 0.5, entab * 0.38, depth + 0.16, tm, depth / 2 + 0.04, ye + entab * 0.62 + entab * 0.19);
  if (attic) box(span + 0.2, attic, depth * 0.45, tm, depth * 0.22, ye + entab + attic / 2);
  // pediment: a low triangular gable over the middle
  if (pediment) {
    const w = span * 0.55, sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, pediment)]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: depth * 0.9, bevelEnabled: false });
    g.translate(0, 0, -depth * 0.9); g.rotateY(ang); const p = at(tm, depth); g.translate(p.x, ye + entab + attic, p.y); stone.push(g);
  }
  // where the floodlights stand: a row of projectors at the foot of the steps, aimed up the columns
  const lamps = [];
  const nl = Math.max(2, Math.round(span / 4));
  for (let i = 0; i < nl; i++) { const p = at(t0 + (t1 - t0) * (i + 0.5) / nl, depth + 1.4); lamps.push([p.x, Y0 + 0.05, p.y]); }
  return { stone, shade, lamps };
}


// Which mapped footprints are the civic buildings (City Hall and the former Supreme Court's wings): the city
// generator leaves these out, and they are drawn here in stone instead of with office windows.
export function isCivic(kind, ring) {
  if (kind !== 6) return false;
  let cx = 0, cz = 0, n = 0;
  for (const p of ring) { cx += p[0]; cz += p[1]; n++; }
  cx /= n; cz /= n;
  return cx > -73 && cx < -30 && cz > 217 && cz < 235;
}

// One sheet of four facade bays, the full height of the building: a rusticated base with small windows, a
// string course, tall windows on the main floor under hood mouldings, a second row above, small attic
// windows, and the cornice; a pilaster with its capital between every bay. A second sheet holds only the
// light from the rooms, so each window can glow (or stay dark) on its own.
let SHEETS = null;
function facadeSheets() {
  if (SHEETS) return SHEETS;
  const W = 512, H = 512, bw = W / 4;
  const stone = document.createElement('canvas'), glow = document.createElement('canvas');
  stone.width = glow.width = W; stone.height = glow.height = H;
  const s = stone.getContext('2d'), g = glow.getContext('2d');
  let seed = 9; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  s.fillStyle = '#cdbfa2'; s.fillRect(0, 0, W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  for (let y = 44; y < 404; y += 17) { s.fillStyle = 'rgba(70,55,35,.10)'; s.fillRect(0, y, W, 1.2); }          // ashlar courses
  s.fillStyle = '#bfb193'; s.fillRect(0, 412, W, H - 412);                                                       // rusticated base
  for (let y = 420; y < H; y += 13) { s.fillStyle = 'rgba(40,30,20,.42)'; s.fillRect(0, y, W, 2.2); }
  s.fillStyle = '#ddd1b6'; s.fillRect(0, 400, W, 12); s.fillStyle = 'rgba(30,22,14,.45)'; s.fillRect(0, 411, W, 3);   // string course
  s.fillStyle = '#e4d9bf'; s.fillRect(0, 0, W, 30); s.fillStyle = '#d4c7aa'; s.fillRect(0, 30, W, 8);              // cornice
  s.fillStyle = 'rgba(25,18,10,.6)'; s.fillRect(0, 38, W, 5);
  for (let k = 0; k < 4; k++) {
    const x0 = k * bw;
    // pilaster: a flat, lighter strip with a shadowed edge, a capital under the cornice and a base on the string course
    for (const px of [x0, x0 + bw - 14]) {
      s.fillStyle = '#e0d4b9'; s.fillRect(px, 43, 14, 357);
      s.fillStyle = 'rgba(40,30,18,.35)'; s.fillRect(px + 12, 43, 2, 357);
      s.fillStyle = '#e8ddc4'; s.fillRect(px - 2, 43, 18, 12); s.fillRect(px - 2, 390, 18, 10);
    }
    const win = (x, y, w, h, hood, lit) => {
      s.fillStyle = '#9c8c6f'; s.fillRect(x - 5, y - 5, w + 10, h + 10);                    // architrave
      s.fillStyle = '#2b2118'; s.fillRect(x, y, w, h);
      if (hood) { s.fillStyle = '#e6dbc2'; s.fillRect(x - 9, y - 16, w + 18, 8); s.fillStyle = 'rgba(30,22,14,.5)'; s.fillRect(x - 9, y - 8, w + 18, 3); }
      s.fillStyle = '#d9ccb0'; s.fillRect(x - 6, y + h + 4, w + 12, 5);                      // sill
      if (lit > 0) {
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, `rgba(255,216,156,${lit})`); gr.addColorStop(1, `rgba(255,180,105,${lit * 0.65})`);
        g.fillStyle = gr; g.fillRect(x, y, w, h);
      }
      for (const t of [g, s]) { t.fillStyle = t === g ? '#000' : '#4a3a28'; t.fillRect(x + w / 2 - 1, y, 2, h); for (let r = 1; r < 4; r++) t.fillRect(x, y + (h * r) / 4 - 1, w, 2); }   // glazing bars
    };
    const L = () => (rnd() < 0.72 ? 0.45 + 0.5 * rnd() : 0);
    win(x0 + 40, 258, 48, 120, true, L());    // main floor
    win(x0 + 42, 142, 44, 84, true, L());     // upper floor
    win(x0 + 48, 66, 32, 34, false, L() * 0.8);   // attic
    win(x0 + 46, 444, 36, 40, false, L() * 0.7);  // base
  }
  const map = new THREE.CanvasTexture(stone), light = new THREE.CanvasTexture(glow);
  for (const t of [map, light]) { t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
  return (SHEETS = { map, light });
}

// stone walls and a flat roof on every civic footprint, floodlit from projectors at the foot of each wall
function stoneBuildings() {
  const walls = { p: [], n: [], uv: [] }, roofs = [], lamps = [];
  const BAY = 0.85;   // a bay is about 4.4 m
  for (const [kind, , base, top, ext] of MAP.b) {
    const ring = []; for (let k = 0; k < ext.length; k += 2) ring.push([ext[k], ext[k + 1]]);
    if (!isCivic(kind, ring) || ring.length > 8) continue;   // (the round drum footprints are the dome's)
    let a2 = 0; for (let k = 0; k < ring.length; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length]; a2 += x1 * z2 - x2 * z1; }
    if (a2 < 0) ring.reverse();
    const ground = Y0 + terrainMetres(ring[0][0], ring[0][1]) * M, y0 = ground + base - 0.05, y1 = ground + top;
    let run = 0;
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.02) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len, u0 = run / (BAY * 4), u1 = (run + len) / (BAY * 4);
      walls.p.push(ax, y0, az, bx, y1, bz, bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz);
      for (let q = 0; q < 6; q++) walls.n.push(nx, 0, nz);
      walls.uv.push(u0, 0, u1, 1, u1, 0, u0, 0, u0, 1, u1, 1);
      run += len;
      if (len > 2.5 && lamps.length < 22) lamps.push([(ax + bx) / 2 + nx * 1.1, Y0 + 0.05, (az + bz) / 2 + nz * 1.1]);
    }
    const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const roof = new THREE.ShapeGeometry(shape); roof.rotateX(-Math.PI / 2); roof.translate(0, y1 + 0.005, 0); roofs.push(roof);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(walls.p, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(walls.n, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(walls.uv, 2));
  const { map, light } = facadeSheets();
  const warm = [0.95, 0.82, 0.62];
  const mat = floodlit(new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: light, emissiveIntensity: 0.8, roughness: 0.86, envMapIntensity: 0.3 }),
    lamps.map(p => [...p, ...warm, 1.9]));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(wg, mat));
  group.add(new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshStandardMaterial({ color: '#3b332d', roughness: 0.9, emissive: '#0d0b09' })));
  return { group, lamps };
}

export function civicDistrict() {
  const root = new THREE.Group(); root.name = 'Civic District: City Hall and the former Supreme Court';
  const stoneWalls = stoneBuildings(); root.add(stoneWalls.group);
  // City Hall: front along the Padang, 18 columns over the middle of the facade
  const ch = portico([-70.9, 217.7], [-46.0, 220.3], 0.2, 0.8, { n: 18, podium: 0.62, colH: 1.95, r: 0.115, depth: 0.95, entab: 0.32, attic: 0.3 });
  // the former Supreme Court: its portico on the Padang side, with a pediment
  const sc = portico([-46.0, 220.3], [-35.7, 221.3], 0.1, 0.9, { n: 8, podium: 0.55, colH: 2.1, r: 0.12, depth: 0.85, entab: 0.3, attic: 0.22, pediment: 0.55 });
  const stoneLamps = [...ch.lamps, ...sc.lamps];
  // floodlights: warm white, strong near the foot of the facade and falling off up it
  const warm = [1.0, 0.86, 0.66];
  const L = stoneLamps.map(p => [...p, warm[0] * 0.8, warm[1] * 0.8, warm[2] * 0.8, 1.7]);
  // the lamp list must stay short for the shader: keep every other one beyond 8
  const lampsUsed = L.filter((_, i) => L.length <= 10 || i % 2 === 0).slice(0, 10);
  const stoneMat = floodlit(new THREE.MeshStandardMaterial({ color: '#e9e1cf', roughness: 0.82, emissive: '#211c14', envMapIntensity: 0.4 }), lampsUsed);
  root.add(new THREE.Mesh(mergeGeometries([...ch.stone, ...sc.stone]), stoneMat));
  // the wall behind the columns, bay by bay: a tall window over a door, warm light inside, stone between
  const bay = document.createElement('canvas'); bay.width = 128; bay.height = 256;
  const bx = bay.getContext('2d'), glow = document.createElement('canvas'); glow.width = 128; glow.height = 256;
  const gx = glow.getContext('2d');
  bx.fillStyle = '#8d8472'; bx.fillRect(0, 0, 128, 256);
  for (let y = 12; y < 256; y += 22) { bx.fillStyle = 'rgba(0,0,0,.08)'; bx.fillRect(0, y, 128, 1.5); }   // ashlar courses
  gx.fillStyle = '#000'; gx.fillRect(0, 0, 128, 256);
  const win = (x, y, w, h, a) => {
    bx.fillStyle = '#3a2c1c'; bx.fillRect(x - 3, y - 3, w + 6, h + 6);
    const gr = gx.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(255,214,150,${a})`); gr.addColorStop(1, `rgba(255,186,110,${a * 0.7})`);
    gx.fillStyle = gr; gx.fillRect(x, y, w, h); bx.fillStyle = '#c9a874'; bx.fillRect(x, y, w, h);
    gx.fillStyle = '#000'; for (let k = 1; k < 3; k++) gx.fillRect(x + (w * k) / 3 - 1, y, 2, h); for (let k = 1; k < 4; k++) gx.fillRect(x, y + (h * k) / 4 - 1, w, 2);   // glazing bars
  };
  win(40, 26, 48, 92, 0.85);    // upper hall window
  win(36, 150, 56, 100, 0.95);  // tall doorway
  const bayMap = new THREE.CanvasTexture(bay), glowMap = new THREE.CanvasTexture(glow);
  for (const t of [bayMap, glowMap]) { t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
  const loggia = new THREE.MeshStandardMaterial({ map: bayMap, roughness: 0.9, emissive: '#ffffff', emissiveMap: glowMap, emissiveIntensity: 0.55, color: '#9a8e7a' });
  root.add(new THREE.Mesh(mergeGeometries([...ch.shade, ...sc.shade]), loggia));

  // the Supreme Court dome: a drum ringed with columns, the copper dome gone green, a small lantern on top
  const c = new THREE.Vector2(-38.45, 223.1), drumR = 1.62, drumY = Y0 + 4.0, drumH = 1.01;
  const parts = [];
  const drum = new THREE.CylinderGeometry(drumR, drumR * 1.02, drumH, 40); drum.translate(c.x, drumY + drumH / 2, c.y); parts.push(drum);
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, col = new THREE.CylinderGeometry(0.06, 0.065, drumH * 0.9, 10);
    col.translate(c.x + Math.cos(a) * (drumR + 0.08), drumY + drumH * 0.47, c.y + Math.sin(a) * (drumR + 0.08)); parts.push(col);
  }
  const ring = new THREE.CylinderGeometry(drumR + 0.2, drumR + 0.2, 0.08, 40); ring.translate(c.x, drumY + drumH + 0.04, c.y); parts.push(ring);
  root.add(new THREE.Mesh(mergeGeometries(parts), floodlit(new THREE.MeshStandardMaterial({ color: '#e6ddca', roughness: 0.8, emissive: '#1d1912' }),
    [[c.x, drumY - 0.2, c.y - 2.6, ...warm, 2.6], [c.x - 2.4, drumY - 0.2, c.y - 1, ...warm, 2.4], [c.x + 2.4, drumY - 0.2, c.y - 1, ...warm, 2.4]])));
  const domeH = Y0 + 6.94 - (drumY + drumH + 0.08) - 0.35;
  const dome = new THREE.SphereGeometry(drumR * 1.02, 48, 18, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, domeH / (drumR * 1.02), 1);
  // copper ribs: the patina darkens in the seams between the dome's panels
  const dp = dome.attributes.position, cols = [], cc = new THREE.Color();
  for (let k = 0; k < dp.count; k++) { const a = Math.atan2(dp.getZ(k), dp.getX(k)); const rib = Math.pow(Math.abs(Math.cos(a * 8)), 18); cc.set('#6f9e88').multiplyScalar(1 - 0.35 * rib); cols.push(cc.r, cc.g, cc.b); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  dome.translate(c.x, drumY + drumH + 0.08, c.y);
  const patina = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, emissive: '#0b1410' }),
    [[c.x, drumY + drumH, c.y - 3.2, 0.85, 0.95, 0.88, 2.6], [c.x - 3, drumY + drumH, c.y, 0.7, 0.8, 0.75, 2.2], [c.x + 3, drumY + drumH, c.y, 0.7, 0.8, 0.75, 2.2]]);
  root.add(new THREE.Mesh(dome, patina));
  const lantern = new THREE.CylinderGeometry(0.16, 0.2, 0.3, 12); lantern.translate(c.x, drumY + drumH + 0.08 + domeH + 0.15, c.y);
  const cap = new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(c.x, drumY + drumH + 0.08 + domeH + 0.3, c.y);
  root.add(new THREE.Mesh(mergeGeometries([lantern, cap]), patina));

  // the projectors themselves: small dark housings with a bright lens, in a line at the foot of each portico
  const housing = new THREE.MeshStandardMaterial({ color: '#2d2e30', roughness: 0.6, metalness: 0.3 });
  const lens = new THREE.MeshBasicMaterial({ color: '#fff1d6' });
  const hs = [], ls = [];
  for (const [x, , z] of [...stoneLamps, ...stoneWalls.lamps]) {
    const h = new THREE.BoxGeometry(0.12, 0.05, 0.08); h.translate(x, Y0 + 0.025, z); hs.push(h);
    const l = new THREE.PlaneGeometry(0.08, 0.05); l.rotateX(-Math.PI / 2); l.translate(x, Y0 + 0.052, z); ls.push(l);
  }
  root.add(new THREE.Mesh(mergeGeometries(hs), housing), new THREE.Mesh(mergeGeometries(ls), lens));
  return root;
}
export { M as CIVIC_METRE };
