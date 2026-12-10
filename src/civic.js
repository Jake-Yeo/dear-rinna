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
  { const g = shade[shade.length - 1], uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * n + 0.5); }   // one window bay between each pair of columns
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
  return (cx > -73 && cx < -30 && cz > 217 && cz < 235) || riverside(cx, cz);
}
// the colonial buildings on the river's north bank, also in stone: the Asian Civilisations Museum (the old
// Empress Place Building) and, behind it, the Victoria Theatre and Concert Hall
const RIVERSIDE = [[4.8, 203.5], [8.1, 195.4], [2.6, 212.4], [-14.4, 207.9], [-15.9, 220.4]];   // (the museum in three parts; the Arts House)
const riverside = (cx, cz) => RIVERSIDE.some(([x, z]) => Math.hypot(cx - x, cz - z) < 1);

// One sheet of four facade bays, the full height of the building: a rusticated base with small windows, a
// string course, tall windows on the main floor under hood mouldings, a second row above, small attic
// windows, and the cornice; a pilaster with its capital between every bay. A second sheet holds only the
// light from the rooms, so each window can glow (or stay dark) on its own.
let SHEETS = null;
function facadeSheets() {
  if (SHEETS) return SHEETS;
  const W = 512, H = 512, bw = W / 4, RES = 2;   // drawn at twice the size: crisp mouldings up close
  const stone = document.createElement('canvas'), glow = document.createElement('canvas');
  stone.width = glow.width = W * RES; stone.height = glow.height = H * RES;
  const s = stone.getContext('2d'), g = glow.getContext('2d');
  s.scale(RES, RES); g.scale(RES, RES);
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
      s.fillStyle = 'rgba(30,22,14,.45)'; s.fillRect(x - 6, y + h + 9, w + 12, 2);
      if (hood) {
        // a keystone over the opening and a console at each end of the hood
        s.fillStyle = '#ece2cb'; s.beginPath(); s.moveTo(x + w / 2 - 6, y - 8); s.lineTo(x + w / 2 + 6, y - 8); s.lineTo(x + w / 2 + 4, y + 6); s.lineTo(x + w / 2 - 4, y + 6); s.fill();
        s.fillStyle = '#d6c9ac'; s.fillRect(x - 9, y - 8, 5, 14); s.fillRect(x + w + 4, y - 8, 5, 14);
        s.fillStyle = 'rgba(30,22,14,.4)'; s.fillRect(x - 5, y - 8, 1.5, 14); s.fillRect(x + w + 8, y - 8, 1.5, 14);
      }
      if (h > 100) {
        // a stone balustrade under the tall windows of the main floor
        s.fillStyle = '#d2c5a8'; s.fillRect(x - 4, y + h + 11, w + 8, 4); s.fillRect(x - 4, y + h + 31, w + 8, 4);
        for (let b = 0; b < 6; b++) { const bxp = x + 2 + b * (w - 4) / 6; s.fillStyle = '#ddd1b5'; s.fillRect(bxp + 1, y + h + 15, 4, 16); s.fillStyle = 'rgba(40,30,18,.4)'; s.fillRect(bxp + 4, y + h + 15, 1.5, 16); }
      }
      // the glass: the room's warm glow, or (dark rooms) a faint reflection of the night sky
      if (!(lit > 0)) { const rg = s.createLinearGradient(0, y, 0, y + h); rg.addColorStop(0, '#3a4254'); rg.addColorStop(1, '#1c1a1c'); s.fillStyle = rg; s.fillRect(x, y, w, h); }
      if (lit > 0) {
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, `rgba(255,216,156,${lit})`); gr.addColorStop(1, `rgba(255,180,105,${lit * 0.65})`);
        g.fillStyle = gr; g.fillRect(x, y, w, h);
      }
      for (const t of [g, s]) { t.fillStyle = t === g ? '#000' : '#4a3a28'; t.fillRect(x + w / 2 - 1, y, 2, h); for (let r = 1; r < 4; r++) t.fillRect(x, y + (h * r) / 4 - 1, w, 2); }   // glazing bars
    };
    const L = () => (rnd() < 0.8 ? 0.6 + 0.4 * rnd() : 0);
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
  const walls = { p: [], n: [], uv: [] }, roofs = [], lamps = [], tops = [];
  const BAY = 0.85;   // a bay is about 4.4 m
  for (const [kind, , base, top, ext] of MAP.b) {
    const ring = []; for (let k = 0; k < ext.length; k += 2) ring.push([ext[k], ext[k + 1]]);
    if (!isCivic(kind, ring)) continue;
    { let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x; cz += z; } if (ring.length > 8 && !riverside(cx / ring.length, cz / ring.length)) continue; }   // (the round drum footprints are the dome's)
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
      tops.push([ax, az, bx, bz, y1, len, nx, nz]);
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
  const mat = floodlit(new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: light, emissiveIntensity: 1.05, roughness: 0.86, envMapIntensity: 0.3 }),
    lamps.map(p => [...p, ...warm, 1.9]));
  // The floodlighting as it really falls: a projector at the foot of every pilaster throws a tall pool of warm
  // light up the wall, widening and fading as it rises, the pilasters and mouldings brightest, the cornice
  // catching the last of it, and the stone between the pools left in soft shadow.
  {
    const fb = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    mat.onBeforeCompile = (sh, r) => {
      fb(sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float bx = fract(vMapUv.x * 4.0), v = vMapUv.y;
          float dx = min(bx, 1.0 - bx);
          float w = 0.07 + 0.3 * v;
          float pool = exp(-dx * dx / (w * w)) * (1.35 - 0.95 * v) * smoothstep(0.0, 0.05, v);
          float cornice = smoothstep(0.9, 0.95, v) * (1.0 - smoothstep(0.97, 1.0, v)) * 0.45;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.56) * (0.62 * pool + cornice + 0.06);
        }`);
    };
    mat.customProgramCacheKey = () => key() + 'pools';
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(wg, mat));
  // the roofline: a stone balustrade on every wall, balusters between a plinth and a coping, caught by the
  // floodlights from below (a cut-out strip, crisp at any distance)
  {
    const bc = document.createElement('canvas'); bc.width = 256; bc.height = 64;
    const b = bc.getContext('2d');
    b.fillStyle = '#e2d6bb'; b.fillRect(0, 0, 256, 12); b.fillRect(0, 54, 256, 10);
    b.fillStyle = 'rgba(30,22,14,.5)'; b.fillRect(0, 12, 256, 2);
    for (let i = 0; i < 8; i++) {
      const cx = 16 + i * 32;
      if (i === 0) { b.fillStyle = '#e2d6bb'; b.fillRect(0, 12, 8, 42); b.fillRect(248, 12, 8, 42); continue; }   // a pedestal at each end
      b.fillStyle = '#ddd0b3';
      b.beginPath(); b.moveTo(cx - 4, 16); b.lineTo(cx + 4, 16); b.quadraticCurveTo(cx + 3, 26, cx + 8, 38); b.quadraticCurveTo(cx + 9, 46, cx + 5, 54); b.lineTo(cx - 5, 54); b.quadraticCurveTo(cx - 9, 46, cx - 8, 38); b.quadraticCurveTo(cx - 3, 26, cx - 4, 16); b.fill();
      b.fillStyle = 'rgba(60,44,26,.35)'; b.fillRect(cx + 3, 30, 3, 20);
    }
    const tex = new THREE.CanvasTexture(bc); tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const P = [], N = [], U = [], H = 0.24, SEG = 1.3;
    for (const [ax, az, bx, bz, y, len, nx, nz] of tops) {
      const o = 0.02, u1 = len / SEG;
      const x0 = ax + nx * o, z0 = az + nz * o, x1 = bx + nx * o, z1 = bz + nz * o;
      P.push(x0, y, z0, x1, y, z1, x1, y + H, z1, x0, y, z0, x1, y + H, z1, x0, y + H, z0);
      for (let q = 0; q < 6; q++) N.push(nx, 0, nz);
      U.push(0, 0, u1, 0, u1, 1, 0, 0, u1, 1, 0, 1);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    bg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    bg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    group.add(new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.85, emissive: '#8a6a44', emissiveMap: tex, emissiveIntensity: 0.55 })));
  }
  group.add(new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshStandardMaterial({ color: '#3b332d', roughness: 0.9, emissive: '#0d0b09' })));
  return { group, lamps };
}

// ---------- Clifford Pier (1933) ----------
// The old landing pier on the bay: a long Art Deco hall, its walls opened up in a row of tall round-headed arches
// between flat pilasters, under a pitched roof; a gable at each end with a great arched opening. Today it is a
// restaurant, so every arch glows warm from the lamps hanging inside, and the walls are washed from the quay.
export function isPier(kind, ring) {
  if (kind !== 6) return false;
  let cx = 0, cz = 0, n = 0;
  for (const p of ring) { cx += p[0]; cz += p[1]; n++; }
  return Math.hypot(cx / n - 55.5, cz / n - 131.7) < 1.5;
}
function archSheet() {
  const W = 256, H = 256, SC = 3;   // drawn at three times the resolution: sharp close up
  const stone = document.createElement('canvas'), glow = document.createElement('canvas');
  stone.width = glow.width = W * SC; stone.height = glow.height = H * SC;
  const s = stone.getContext('2d'), g = glow.getContext('2d');
  s.scale(SC, SC); g.scale(SC, SC);
  s.fillStyle = '#d8ccb2'; s.fillRect(0, 0, W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 9) { s.fillStyle = 'rgba(90,70,45,.06)'; s.fillRect(0, y, W, 1); }   // render lines
  // one bay: pilasters at the edges, the arch between them
  s.fillStyle = '#e6dcc5'; s.fillRect(0, 0, 26, H); s.fillRect(W - 26, 0, 26, H);
  s.fillStyle = 'rgba(40,30,18,.3)'; s.fillRect(24, 0, 2, H); s.fillRect(W - 26, 0, 2, H);
  s.fillStyle = '#efe6d2'; s.fillRect(0, 0, W, 18); s.fillStyle = 'rgba(30,22,14,.4)'; s.fillRect(0, 18, W, 3);   // cornice
  s.fillStyle = '#bfb196'; s.fillRect(0, H - 22, W, 22);                                                          // plinth
  const x0 = 48, x1 = W - 48, top = 92, r = (x1 - x0) / 2, bot = H - 22;
  const arch = c => { c.beginPath(); c.moveTo(x0, bot); c.lineTo(x0, top); c.arc((x0 + x1) / 2, top, r, Math.PI, 0); c.lineTo(x1, bot); c.closePath(); };
  s.fillStyle = '#a99a7c'; s.save(); s.translate(0, 0); s.lineWidth = 14; s.strokeStyle = '#cbbd9f'; arch(s); s.stroke(); s.restore();   // the archivolt
  s.fillStyle = '#2a1d12'; arch(s); s.fill();
  // inside: warm light, brightest in the upper half where the pendants hang, glazing bars, a fanlight
  const gr = g.createLinearGradient(0, top - r, 0, bot);
  gr.addColorStop(0, 'rgba(255,214,150,.95)'); gr.addColorStop(.55, 'rgba(255,190,115,.8)'); gr.addColorStop(1, 'rgba(200,120,60,.55)');
  g.fillStyle = gr; arch(g); g.fill();
  for (const c of [s, g]) {
    c.fillStyle = c === g ? 'rgba(0,0,0,.85)' : '#3b2c1e';
    c.fillRect(x0, top + 6, x1 - x0, 4);                                  // transom under the fanlight
    for (const fx of [x0 + (x1 - x0) / 3, x0 + 2 * (x1 - x0) / 3]) c.fillRect(fx - 2, top + 6, 4, bot - top - 6);
    for (let k = 0; k < 5; k++) { const a = Math.PI + (k + 1) * Math.PI / 6; c.save(); c.translate((x0 + x1) / 2, top); c.rotate(a); c.fillRect(0, -1.5, r, 3); c.restore(); }   // fanlight spokes
  }
  // (the hall as seen through the glass, from photos: tiered chandeliers hanging in the warm light; drawn before the glazing bars so the bars cross in front)
  g.save(); arch(g); g.clip();
  for (const px of [x0 + 34, x1 - 34]) {
    const cy = top + 34;
    g.fillStyle = 'rgba(40,24,10,.9)'; g.fillRect(px - 0.8, top - r, 1.6, cy - (top - r) - 8);                     // drop rod
    for (const [dy, w, n] of [[-6, 9, 4], [2, 16, 7], [10, 22, 9], [18, 14, 6]]) {                                    // tiers of bulbs
      g.fillStyle = 'rgba(60,36,16,.9)'; g.fillRect(px - w, cy + dy + 1.5, w * 2, 1.4);
      for (let i = 0; i < n; i++) {
        const bx = px - w + (i + 0.5) * (2 * w / n), rg = g.createRadialGradient(bx, cy + dy, 0, bx, cy + dy, 3.4);
        rg.addColorStop(0, 'rgba(255,250,225,1)'); rg.addColorStop(.45, 'rgba(255,225,160,.85)'); rg.addColorStop(1, 'rgba(255,200,120,0)');
        g.fillStyle = rg; g.fillRect(bx - 3.4, cy + dy - 3.4, 6.8, 6.8);
      }
    }
    g.fillStyle = 'rgba(70,40,15,.9)'; g.beginPath(); g.moveTo(px - 5, cy + 22); g.lineTo(px + 5, cy + 22); g.lineTo(px, cy + 32); g.fill();   // the drop
  }
  g.restore();
  const map = new THREE.CanvasTexture(stone), light = new THREE.CanvasTexture(glow);
  for (const t of [map, light]) { t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
  return { map, light };
}
export function cliffordPier() {
  const rec = MAP.b.find(b => { const r = []; for (let k = 0; k < b[4].length; k += 2) r.push([b[4][k], b[4][k + 1]]); return isPier(b[0], r); });
  const group = new THREE.Group(); group.name = 'Clifford Pier';
  if (!rec) return group;
  const ring = []; for (let k = 0; k < rec[4].length; k += 2) ring.push(new THREE.Vector2(rec[4][k], rec[4][k + 1]));
  let a2 = 0; for (let k = 0; k < ring.length; k++) { const p = ring[k], q = ring[(k + 1) % ring.length]; a2 += p.x * q.y - q.x * p.y; }
  if (a2 < 0) ring.reverse();
  const ground = Y0 + terrainMetres(ring[0].x, ring[0].y) * M, wallH = 1.0, ridge = rec[3] + 0.05, eave = 0.16;
  // the long sides: arcades of bays about 5 m wide; the short sides: gables
  const walls = { p: [], n: [], uv: [] }, gables = [], lamps = [];
  const centre = ring.reduce((c, p) => c.add(p), new THREE.Vector2()).multiplyScalar(1 / ring.length);
  for (let k = 0; k < ring.length; k++) {
    const A = ring[k], B = ring[(k + 1) % ring.length], len = A.distanceTo(B);
    const nx = (B.y - A.y) / len, nz = -(B.x - A.x) / len;
    const bays = Math.max(1, Math.round(len / 0.95)), y0 = ground, y1 = ground + wallH;
    walls.p.push(A.x, y0, A.y, B.x, y1, B.y, B.x, y0, B.y, A.x, y0, A.y, A.x, y1, A.y, B.x, y1, B.y);
    for (let q = 0; q < 6; q++) walls.n.push(nx, 0, nz);
    walls.uv.push(0, 0, bays, 1, bays, 0, 0, 0, 0, 1, bays, 1);
    for (let j = 0; j < bays; j++) if (j % 2 === 0) { const t = (j + 0.5) / bays; lamps.push([A.x + (B.x - A.x) * t + nx * 0.9, Y0 + 0.05, A.y + (B.y - A.y) * t + nz * 0.9]); }
    if (len < 6) {   // a gable end: the triangle up to the ridge, rendered, with a round window
      const mid = A.clone().add(B).multiplyScalar(0.5);
      const tri = new THREE.BufferGeometry();
      tri.setAttribute('position', new THREE.Float32BufferAttribute([A.x, y1, A.y, B.x, y1, B.y, mid.x, ground + ridge, mid.y], 3));
      tri.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
      tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
      gables.push(tri);
      const rw = new THREE.CircleGeometry(0.13, 24); rw.rotateY(Math.atan2(nx, nz)); rw.translate(mid.x + nx * 0.01, y1 + 0.2, mid.y + nz * 0.01); group.userData.rose = (group.userData.rose || []).concat([rw]);
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(walls.p, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(walls.n, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(walls.uv, 2));
  const { map, light } = archSheet();
  const warm = [0.95, 0.8, 0.6];
  const lampList = lamps.map(p => [...p, ...warm, 1.6]);
  const wallMat = floodlit(new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: light, emissiveIntensity: 0.9, roughness: 0.85 }), lampList);
  group.add(new THREE.Mesh(wg, wallMat));
  const gableMat = floodlit(new THREE.MeshStandardMaterial({ color: '#d8ccb2', roughness: 0.85 }), lampList);
  group.add(new THREE.Mesh(mergeGeometries(gables), gableMat));
  if (group.userData.rose) group.add(new THREE.Mesh(mergeGeometries(group.userData.rose), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.78, 0.45) })));
  // the roof: two slopes along the hall's length, overhanging the walls a little, dark slate with the arcade's
  // light catching the underside of the eaves
  const lk = ring.map((p, k) => p.distanceTo(ring[(k + 1) % ring.length]));
  const k0 = lk[0] > lk[1] ? 0 : 1;   // a long side
  const L0 = ring[k0], L1 = ring[(k0 + 1) % 4], R0 = ring[(k0 + 3) % 4], R1 = ring[(k0 + 2) % 4];
  const across = R0.clone().sub(L0).normalize(), along = L1.clone().sub(L0).normalize();
  const ov = (p, sa, sl) => p.clone().addScaledVector(across, sa * eave).addScaledVector(along, sl * eave);
  const l0 = ov(L0, -1, -1), l1 = ov(L1, -1, 1), r0 = ov(R0, 1, -1), r1 = ov(R1, 1, 1);
  const m0 = L0.clone().add(R0).multiplyScalar(0.5).addScaledVector(along, -eave), m1 = L1.clone().add(R1).multiplyScalar(0.5).addScaledVector(along, eave);
  const ye = ground + wallH - 0.04, yr = ground + ridge;
  const rp = [];
  const quad = (a, ya, b, yb, c, yc, d, yd) => rp.push(a.x, ya, a.y, b.x, yb, b.y, c.x, yc, c.y, a.x, ya, a.y, c.x, yc, c.y, d.x, yd, d.y);
  quad(l0, ye, m0, yr, m1, yr, l1, ye); quad(r1, ye, m1, yr, m0, yr, r0, ye);
  const roof = new THREE.BufferGeometry(); roof.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); roof.computeVertexNormals();
  const roofMat = new THREE.MeshStandardMaterial({ color: '#3d4442', roughness: 0.7, metalness: 0.1, emissive: '#100c08', side: THREE.DoubleSide });
  roofMat.onBeforeCompile = sh => {   // standing seams down the slope
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;\nuniform vec2 alongDir;`).replace('#include <color_fragment>', `#include <color_fragment>
      float sx = dot(vWp.xz, alongDir) * 9.; float seam = smoothstep(.0, .08, abs(fract(sx) - .5) - .38);
      diffuseColor.rgb *= .75 + .35 * seam;`);
    sh.uniforms.alongDir = { value: along.clone() };
  };
  group.add(new THREE.Mesh(roof, roofMat));
  // the quay plinth the hall stands on
  const shape = new THREE.Shape(ring.map(p => new THREE.Vector2(p.x, -p.y)));
  // (stepping out 15 cm beyond the walls: flush with them, its sides fought the foot of the arcade)
  const step = new THREE.Shape(ring.map(p => { const d = p.clone().sub(centre); return new THREE.Vector2(p.x + d.x / d.length() * 0.03, -(p.y + d.y / d.length() * 0.03)); }));
  const plinth = new THREE.ExtrudeGeometry(step, { depth: 0.06, bevelEnabled: false }); plinth.rotateX(-Math.PI / 2); plinth.translate(0, ground - 0.02, 0);
  plinth.scale(1, 1, 1);
  group.add(new THREE.Mesh(plinth, new THREE.MeshStandardMaterial({ color: '#8d877d', roughness: 0.8 })));
  // ceiling seen through the arches: warm-lit underside
  const ceil = new THREE.ShapeGeometry(shape); ceil.rotateX(Math.PI / 2); ceil.translate(0, ground + wallH - 0.02, 0);
  group.add(new THREE.Mesh(ceil, new THREE.MeshBasicMaterial({ color: '#4a3020', side: THREE.DoubleSide })));
  group.userData.lamps = lamps;
  return group;
}

// The Victoria Theatre and Concert Hall's clock tower (1906), from photos: a tall square stone shaft rising from
// between the two halls, its corners in pilasters, the clock stage near the top with a lit face on every side,
// an arcaded belfry above it, a short pyramid roof and a slender spire, the whole floodlit warm at night.
function victoriaClock() {
  const rec = MAP.b[8021], ext = rec[4], ring = [];
  for (let k = 0; k < ext.length; k += 2) ring.push([ext[k], ext[k + 1]]);
  let cx = 0, cz = 0, best = 0, ang = 0;
  for (let k = 0; k < ring.length; k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], l = Math.hypot(bx - ax, bz - az);
    cx += ax; cz += az; if (l > best) { best = l; ang = Math.atan2(bz - az, bx - ax); }
  }
  cx /= ring.length; cz /= ring.length;
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = -ang;
  const stone = [], trim = [];
  const box = (w, h, d, x, y, z, list = stone) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); list.push(b); };
  const S = 1.45, top = Y0 + 7.4;
  box(S, top - Y0, S, 0, (Y0 + top) / 2, 0);                                                     // the shaft
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.24, top - Y0 - 0.2, 0.24, sx * (S / 2 - 0.06), (Y0 + top) / 2 - 0.1, sz * (S / 2 - 0.06), trim);   // corner pilasters
  for (const y of [Y0 + 3.0, Y0 + 5.2]) box(S + 0.1, 0.1, S + 0.1, 0, y, 0, trim);           // string courses
  box(S + 0.2, 0.16, S + 0.2, 0, top, 0, trim);                                                 // cornice under the clock stage
  box(1.55, 1.15, 1.55, 0, top + 0.08 + 0.575, 0);                                              // the clock stage
  box(1.7, 0.14, 1.7, 0, top + 1.3, 0, trim);
  // the belfry: a pier at each corner, open arches between (dark, a faint warm glow inside)
  const by = top + 1.37, bh = 0.85;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.3, bh, 0.3, sx * 0.55, by + bh / 2, sz * 0.55, trim);
  box(1.0, bh * 0.9, 1.0, 0, by + bh * 0.45, 0, []);
  const inner = new THREE.BoxGeometry(0.9, bh * 0.85, 0.9); inner.translate(0, by + bh * 0.43, 0);
  box(1.45, 0.12, 1.45, 0, by + bh + 0.06, 0, trim);
  const roof = new THREE.ConeGeometry(0.98, 0.75, 4, 1); roof.rotateY(Math.PI / 4); roof.translate(0, by + bh + 0.12 + 0.375, 0); trim.push(roof);
  const spire = new THREE.CylinderGeometry(0.02, 0.07, 0.75, 6); spire.translate(0, by + bh + 0.87 + 0.37, 0); trim.push(spire);
  const ball = new THREE.SphereGeometry(0.06, 8, 6); ball.translate(0, by + bh + 0.87 + 0.1, 0); trim.push(ball);
  const lit = (c, e, k) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, emissive: e, emissiveIntensity: k });
  g.add(new THREE.Mesh(mergeGeometries(stone), lit('#ece1c8', '#8a6c44', 0.95)));
  g.add(new THREE.Mesh(mergeGeometries(trim), lit('#f4ead4', '#a8875a', 1.05)));
  g.add(new THREE.Mesh(inner, new THREE.MeshBasicMaterial({ color: '#5a3a1c' })));
  // the clock faces: a white dial with its hour marks and hands, lit from behind
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#fff4dc'; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill();
  x.strokeStyle = '#3a2a18'; x.lineWidth = 4; x.beginPath(); x.arc(64, 64, 57, 0, 7); x.stroke();
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; x.lineWidth = i % 3 ? 3 : 6; x.beginPath(); x.moveTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44); x.lineTo(64 + Math.sin(a) * 54, 64 - Math.cos(a) * 54); x.stroke(); }
  x.lineWidth = 6; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + 26, 64 - 14); x.stroke();
  x.lineWidth = 4; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 - 6, 64 - 46); x.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const faceMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, color: new THREE.Color(1.25, 1.2, 1.1) });
  const faces = [];
  for (let k = 0; k < 4; k++) { const f = new THREE.PlaneGeometry(0.92, 0.92); f.translate(0, 0, 0.79); f.rotateY(k * Math.PI / 2); f.translate(0, top + 0.66, 0); faces.push(f); }
  g.add(new THREE.Mesh(mergeGeometries(faces), faceMat));
  return g;
}

export function civicDistrict() {
  const root = new THREE.Group(); root.name = 'Civic District: City Hall and the former Supreme Court';
  const stoneWalls = stoneBuildings(); root.add(stoneWalls.group);
  const pier = cliffordPier(); root.add(pier);
  root.add(victoriaClock());
  // City Hall: front along the Padang, 18 columns over the middle of the facade
  const ch = portico([-70.9, 217.7], [-46.0, 220.3], 0.2, 0.8, { n: 18, podium: 0.62, colH: 1.95, r: 0.115, depth: 0.95, entab: 0.32, attic: 0.3 });
  // the former Supreme Court: its portico on the Padang side, with a pediment
  const sc = portico([-46.0, 220.3], [-35.7, 221.3], 0.1, 0.9, { n: 8, podium: 0.55, colH: 2.1, r: 0.12, depth: 0.85, entab: 0.3, attic: 0.22, pediment: 0.55 });
  const stoneLamps = [...ch.lamps, ...sc.lamps];
  // floodlights: warm white, strong near the foot of the facade and falling off up it
  const warm = [1.0, 0.86, 0.66];
  const L = stoneLamps.map(p => [...p, warm[0], warm[1] * 0.98, warm[2] * 0.95, 2.1]);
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
  const loggia = new THREE.MeshStandardMaterial({ map: bayMap, roughness: 0.9, emissive: '#ffffff', emissiveMap: glowMap, emissiveIntensity: 0.95, color: '#c2b39a' });
  // the loggia is lit too, more softly, by the same projectors shining in between the columns
  root.add(new THREE.Mesh(mergeGeometries([...ch.shade, ...sc.shade]), floodlit(loggia, lampsUsed.map(l => [l[0], l[1], l[2], l[3] * 0.7, l[4] * 0.66, l[5] * 0.6, l[6]]))));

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
  for (const [x, , z] of [...stoneLamps, ...stoneWalls.lamps, ...(pier.userData.lamps || [])]) {
    const h = new THREE.BoxGeometry(0.12, 0.05, 0.08); h.translate(x, Y0 + 0.025, z); hs.push(h);
    const l = new THREE.PlaneGeometry(0.08, 0.05); l.rotateX(-Math.PI / 2); l.translate(x, Y0 + 0.052, z); ls.push(l);
  }
  root.add(new THREE.Mesh(mergeGeometries(hs), housing), new THREE.Mesh(mergeGeometries(ls), lens));
  return root;
}
export { M as CIVIC_METRE };
