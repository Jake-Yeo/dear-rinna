// Boat Quay: the row of old shophouses along the Singapore River. Each is one narrow bay (about 4-5 m) of two
// or three storeys: pastel render, tall timber-shuttered windows upstairs (some open and lit), a signboard, and
// at the ground floor the five-foot way, open and glowing warm with the restaurants inside; terracotta tiled
// roofs. The city generator leaves their footprints to this module.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { terrainMetres } from './relief.js';
import MAP from './data/marina.json';

const Y0 = 0.75, M = 1 / 5.1888;

// the narrow, low footprints along the river's south bank at Boat Quay
export function isShophouse(kind, ring, top) {
  if (top > 3.3) return false;
  let cx = 0, cz = 0, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const [x, z] of ring) { cx += x; cz += z; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  cx /= ring.length; cz /= ring.length;
  return cx > 3 && cx < 46 && cz > 226 && cz < 262 && Math.min(maxX - minX, maxZ - minZ) < 6;
}

const COLOURS = ['#f0d878', '#e8a890', '#8fd0b0', '#f2b860', '#9fc4e8', '#f0a8b8', '#c8a8e8', '#f4ead0'];   // Boat Quay's paintwork is bright
const SHUTTERS = ['#3e5b43', '#5a3b28', '#2f4a5a', '#6b3a2e'];
const V = COLOURS.length, CW = 128, CH = 256;

function atlas() {
  const stone = document.createElement('canvas'), glow = document.createElement('canvas');
  stone.width = glow.width = CW * V; stone.height = glow.height = CH;
  const s = stone.getContext('2d'), g = glow.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, CW * V, CH);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let v = 0; v < V; v++) {
    const x0 = v * CW, sh = SHUTTERS[v % SHUTTERS.length];
    s.fillStyle = COLOURS[v]; s.fillRect(x0, 0, CW, CH);
    // pilasters at the party walls, a cornice under the eaves, mouldings between floors
    s.fillStyle = 'rgba(255,255,255,.22)'; s.fillRect(x0, 0, 9, CH); s.fillRect(x0 + CW - 9, 0, 9, CH);
    s.fillStyle = 'rgba(0,0,0,.18)'; s.fillRect(x0 + 9, 0, 2, CH); s.fillRect(x0 + CW - 11, 0, 2, CH);
    s.fillStyle = 'rgba(255,255,255,.35)'; s.fillRect(x0, 0, CW, 10); s.fillStyle = 'rgba(0,0,0,.3)'; s.fillRect(x0, 10, CW, 3);
    for (const y of [92, 166]) { s.fillStyle = 'rgba(255,255,255,.3)'; s.fillRect(x0, y, CW, 5); s.fillStyle = 'rgba(0,0,0,.22)'; s.fillRect(x0, y + 5, CW, 2); }
    // two upper floors: a pair of tall windows each, shutters open or closed, the room lit or not
    for (const [top, h] of [[24, 58], [104, 54]]) for (const wx of [24, 72]) {
      const lit = rnd() < 0.6, open = rnd() < 0.7, w = 32;
      s.fillStyle = 'rgba(255,255,255,.5)'; s.fillRect(x0 + wx - 3, top - 3, w + 6, h + 6);   // architrave
      s.fillStyle = '#20160f'; s.fillRect(x0 + wx, top, w, h);
      if (lit && open) {
        const gr = g.createLinearGradient(0, top, 0, top + h);
        gr.addColorStop(0, 'rgba(255,205,140,.9)'); gr.addColorStop(1, 'rgba(255,170,95,.7)');
        g.fillStyle = gr; g.fillRect(x0 + wx + 4, top + 3, w - 8, h - 4);
      }
      s.fillStyle = sh;
      if (open) { s.fillRect(x0 + wx - 9, top, 7, h); s.fillRect(x0 + wx + w + 2, top, 7, h); }   // shutters folded back
      else { s.fillRect(x0 + wx, top, w, h); g.fillStyle = lit ? 'rgba(255,190,110,.25)' : '#000'; for (let k = 4; k < h; k += 6) g.fillRect(x0 + wx + 2, top + k, w - 4, 2); }
      s.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 4; k < h; k += 6) s.fillRect(x0 + wx + (open ? -9 : 0), top + k, open ? 7 : w, 1);   // louvres
      s.fillStyle = 'rgba(255,255,255,.45)'; s.fillRect(x0 + wx - 5, top + h + 3, w + 10, 4);   // sill
    }
    // the signboard over the five-foot way, lit
    s.fillStyle = '#2a1c14'; s.fillRect(x0 + 16, 174, CW - 32, 14);
    // (photos: the restaurants' signs glow in strong colours, red, blue, green, magenta and amber)
    const NEON = ['rgba(255,60,50,1)', 'rgba(60,140,255,1)', 'rgba(60,230,120,1)', 'rgba(255,70,200,1)', 'rgba(255,190,60,1)', 'rgba(255,240,200,1)'];
    g.fillStyle = NEON[v % NEON.length]; for (let k = 0; k < 6; k++) g.fillRect(x0 + 22 + k * 14 + rnd() * 4, 177, 9, 8);
    g.fillRect(x0 + 16, 174, CW - 32, 1.5); g.fillRect(x0 + 16, 186.5, CW - 32, 1.5);   // its neon outline
    // the five-foot way: an arch-headed opening, the restaurant inside glowing warm, people and tables in silhouette
    const top = 194, bot = CH - 4;
    s.fillStyle = '#2b1d12'; s.beginPath(); s.moveTo(x0 + 18, bot); s.lineTo(x0 + 18, top + 10); s.quadraticCurveTo(x0 + CW / 2, top - 6, x0 + CW - 18, top + 10); s.lineTo(x0 + CW - 18, bot); s.fill();
    const gr = g.createLinearGradient(0, top, 0, bot);
    gr.addColorStop(0, 'rgba(255,214,150,1)'); gr.addColorStop(1, 'rgba(230,150,80,.9)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0 + 20, bot); g.lineTo(x0 + 20, top + 11); g.quadraticCurveTo(x0 + CW / 2, top - 4, x0 + CW - 20, top + 11); g.lineTo(x0 + CW - 20, bot); g.fill();
    g.fillStyle = 'rgba(40,20,10,.75)';
    for (let k = 0; k < 4; k++) { const px = x0 + 26 + rnd() * (CW - 52); g.fillRect(px, bot - 22 - rnd() * 8, 6, 22); g.beginPath(); g.arc(px + 3, bot - 30 - rnd() * 6, 4, 0, 7); g.fill(); }
    // a red lantern or two hanging at the front
    if (rnd() < 0.7) for (const lx of [x0 + 30, x0 + CW - 30]) { g.fillStyle = 'rgba(255,60,40,1)'; g.beginPath(); g.ellipse(lx, top + 16, 5, 7, 0, 0, 7); g.fill(); s.fillStyle = '#9a1c14'; s.beginPath(); s.ellipse(lx, top + 16, 5, 7, 0, 0, 7); s.fill(); }
  }
  const map = new THREE.CanvasTexture(stone), light = new THREE.CanvasTexture(glow);
  for (const t of [map, light]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
  return { map, light };
}

export function boatQuay() {
  const group = new THREE.Group(); group.name = 'Boat Quay shophouses';
  const P = [], N = [], U = [], roof = [], along = [], fronts = [], rings = [];
  const H = 2.15;   // two to three storeys
  for (const [kind, seed, base, top, ext] of MAP.b) {
    const ring = []; for (let k = 0; k < ext.length; k += 2) ring.push([ext[k], ext[k + 1]]);
    if (!isShophouse(kind, ring, top) || base > 0.1) continue;
    let a2 = 0; for (let k = 0; k < ring.length; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length]; a2 += x1 * z2 - x2 * z1; }
    if (a2 < 0) ring.reverse();
    rings.push(ring);
    const ground = Y0 + terrainMetres(ring[0][0], ring[0][1]) * M, h = H * (0.88 + 0.24 * ((seed * 7) % 10) / 10), y1 = ground + h;
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len, bays = Math.max(1, Math.round(len / 0.9));
      for (let j = 0; j < bays; j++) {
        const t0 = j / bays, t1 = (j + 1) / bays, v = (seed + k * 3 + j * 5) % V;
        const p0 = [ax + (bx - ax) * t0, az + (bz - az) * t0], p1 = [ax + (bx - ax) * t1, az + (bz - az) * t1];
        P.push(p0[0], ground, p0[1], p1[0], y1, p1[1], p1[0], ground, p1[1], p0[0], ground, p0[1], p0[0], y1, p0[1], p1[0], y1, p1[1]);
        fronts.push([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, nx, nz, ground, v]);
        for (let q = 0; q < 6; q++) N.push(nx, 0, nz);
        const u0 = v / V + 0.002, u1 = (v + 1) / V - 0.002;
        U.push(u0, 0, u1, 1, u1, 0, u0, 0, u0, 1, u1, 1);
      }
    }
    // the roof: a pitched tile roof, its ridge running along the longer side, over a slight eave
    const c = ring.reduce((a, [x, z]) => [a[0] + x / ring.length, a[1] + z / ring.length], [0, 0]);
    const rise = 0.45;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      const ea = [a[0] + (a[0] - c[0]) * 0.08, a[1] + (a[1] - c[1]) * 0.08], eb = [b[0] + (b[0] - c[0]) * 0.08, b[1] + (b[1] - c[1]) * 0.08];
      roof.push(ea[0], y1 - 0.03, ea[1], c[0], y1 + rise, c[1], eb[0], y1 - 0.03, eb[1]);
      const dx = eb[0] - ea[0], dz = eb[1] - ea[1], dl = Math.hypot(dx, dz) || 1;
      for (let v = 0; v < 3; v++) along.push(dx / dl, dz / dl);   // the eave's direction: tiles run in courses along it
    }
  }
  if (!P.length) return group;
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const { map, light } = atlas();
  group.add(new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: light, emissiveIntensity: 1.1, roughness: 0.85 })));
  // the fronts catch the restaurants' light and the street's: a warm wash over the render, so their colours show
  group.children[0].material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(.3, .23, .15);'); };
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(roof, 3));
  rg.setAttribute('along', new THREE.Float32BufferAttribute(along, 2)); rg.computeVertexNormals();
  // Terracotta: half-round clay tiles in rows down the slope, each course overlapping the one below (a shadow
  // line at every lap), each tile its own weathered shade; drawn at their real size (about 20 cm by 30 cm).
  const tiles = new THREE.MeshStandardMaterial({ color: '#8a4a2e', roughness: 0.78, emissive: '#4a2412', side: THREE.DoubleSide });
  tiles.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 along; varying vec2 vTile;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 wp = (modelMatrix * vec4(position, 1.)).xyz; vTile = vec2(dot(wp.xz, along) * 26., wp.y * 24.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTile;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 fw = max(fwidth(vTile), vec2(1e-4));
        float far = smoothstep(.25, .6, max(fw.x, fw.y));
        vec2 cell = floor(vTile);
        float barrel = .62 + .38 * sin(fract(vTile.x) * 3.14159);              // the round of each tile
        float lap = mix(.55, 1., smoothstep(0., .22, fract(vTile.y)));         // shadow where a course laps the one below
        float tone = .8 + .35 * fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        float tilePat = mix(barrel * lap * tone, .82, far);
        diffuseColor.rgb *= tilePat;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance *= tilePat;   // the city\'s orange glow on the tiles');
  };
  group.add(new THREE.Mesh(rg, tiles));
  riverside(group, fronts, rings);
  return group;
}

// The riverside at night, from photos of Boat Quay: the restaurants spill out onto the quay under umbrellas lit from
// beneath, with tables, strings of fairy lights and red lanterns, each throwing a warm pool on the paving; bumboats
// moor along the wall with their cabins lit and coloured lights along their roofs.
function riverside(group, fronts, rings) {
  const segs = [];
  for (const line of MAP.shore) for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = line[i], az = line[i + 1], bx = line[i + 2], bz = line[i + 3];
    if (Math.max(ax, bx) > -2 && Math.min(ax, bx) < 52 && Math.max(az, bz) > 222 && Math.min(az, bz) < 268) segs.push([ax, az, bx, bz]);
  }
  const near = (x, z) => { let best = 1e9, q = null; for (const [ax, az, bx, bz] of segs) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < best) { best = d; q = [px, pz, dx, dz]; } } return [best, q]; };
  const inside = (x, z) => rings.some(r => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; });
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // ---- outdoor dining in front of the bays that face the river across the quay
  const spots = [];
  for (const [x, z, nx, nz, ground] of fronts) {
    const [d] = near(x, z);
    if (d > 3.2) continue;
    const ux = x + nx * 0.62, uz = z + nz * 0.62;
    const [d2] = near(ux, uz);
    if (d2 < 0.45 || d2 > d || inside(ux, uz) || spots.some(s => Math.hypot(s[0] - ux, s[1] - uz) < 0.55)) continue;
    spots.push([ux, uz, ground, nx, nz]);
  }
  if (spots.length) {
    const COL = ['#f4ecd8', '#f4ecd8', '#c8322a', '#e8d4a0', '#2f6a4a', '#f4ecd8'];
    const canopy = new THREE.ConeGeometry(0.27, 0.1, 12, 1, true).translate(0, 0.46, 0);
    const pole = new THREE.CylinderGeometry(0.008, 0.008, 0.46, 5).translate(0, 0.23, 0);
    const table = new THREE.CylinderGeometry(0.09, 0.09, 0.012, 10).translate(0, 0.15, 0);
    const umb = new THREE.InstancedMesh(canopy, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffb060', emissiveIntensity: 0.35 }), spots.length);
    const poles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: '#2a2420' }), spots.length);
    const tables = new THREE.InstancedMesh(table, new THREE.MeshStandardMaterial({ color: '#6a4a30', emissive: '#3a2010' }), spots.length * 2);
    const m = new THREE.Matrix4(), c = new THREE.Color(), bulbs = [], fairy = [], lanterns = [];
    spots.forEach(([x, z, y, nx, nz], i) => {
      m.makeTranslation(x, y, z); umb.setMatrixAt(i, m); poles.setMatrixAt(i, m);
      umb.setColorAt(i, c.set(COL[Math.floor(rnd() * COL.length)]));
      m.makeTranslation(x + nz * 0.12, y, z - nx * 0.12); tables.setMatrixAt(i * 2, m);
      m.makeTranslation(x - nz * 0.12, y, z + nx * 0.12); tables.setMatrixAt(i * 2 + 1, m);
      bulbs.push(x, y + 0.42, z);
      if (rnd() < 0.6) lanterns.push(x + nx * 0.22, y + 0.36, z + nz * 0.22);
    });
    // fairy lights strung from umbrella to umbrella along the quay
    for (let i = 0; i + 1 < spots.length; i++) {
      const [ax, az, ay] = spots[i], [bx, bz] = spots[i + 1];
      if (Math.hypot(bx - ax, bz - az) > 1.6) continue;
      for (let k = 1; k < 10; k++) { const t = k / 10; fairy.push(ax + (bx - ax) * t, ay + 0.47 - Math.sin(t * Math.PI) * 0.07, az + (bz - az) * t); }
    }
    group.add(umb, poles, tables);
    const pts = (arr, color, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ color, size, depthWrite: false })); };
    group.add(pts(bulbs, new THREE.Color(2.2, 1.6, 0.9), 0.12), pts(fairy, new THREE.Color(1.8, 1.4, 0.8), 0.035), pts(lanterns, new THREE.Color(2.0, 0.3, 0.15), 0.08));
    // the warm pool each umbrella's lamps throw on the paving
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vU; void main(){ float r = length(vU); gl_FragColor = vec4(vec3(.32, .2, .09) * exp(-r * r * 4.) * (1. - smoothstep(.85, 1., r)), 1.); }',
    }), spots.length);
    spots.forEach(([x, z, y], i) => { m.makeTranslation(x, y + 0.012, z); pool.setMatrixAt(i, m); });
    pool.renderOrder = 1; group.add(pool);
  }
  // ---- bumboats moored along the quay wall, on the river side
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.15, 0); hullShape.quadraticCurveTo(-1.05, 0.34, -0.7, 0.34); hullShape.lineTo(0.75, 0.34); hullShape.quadraticCurveTo(1.15, 0.3, 1.2, 0); hullShape.quadraticCurveTo(1.15, -0.3, 0.75, -0.34); hullShape.lineTo(-0.7, -0.34); hullShape.quadraticCurveTo(-1.05, -0.34, -1.15, 0);
  const hull = new THREE.ExtrudeGeometry(hullShape, { depth: 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.06, 0);   // the river is at y 0: the hull sits in it, below the quay
  // open-sided cabin: a lit deck with benches seen between posts, under a canopy roof
  const cabin = new THREE.BoxGeometry(1.4, 0.05, 0.5).translate(0, 0.17, 0);
  const posts = []; for (let k = 0; k < 6; k++) for (const sz of [-0.29, 0.29]) posts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 5).translate(-0.7 + k * 0.28, 0.27, sz));
  const postG = mergeGeometries(posts);
  const roofG = new THREE.BoxGeometry(1.75, 0.03, 0.66).translate(0, 0.41, 0);
  const boats = [], boatLights = [], lanternsB = [];
  const placed = [];
  for (const [ax, az, bx, bz] of segs) {
    const len = Math.hypot(bx - ax, bz - az); if (len < 2.6) continue;
    for (let t = 1.4; t < len - 1.3; t += 3.4) {
      if (rnd() < 0.35) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, px = ax + ux * t, pz = az + uz * t;
      // only Boat Quay's own wall (the shophouses just behind it), and the water is the side away from them
      const fd = (x, z) => fronts.reduce((d, f) => Math.min(d, Math.hypot(f[0] - x, f[1] - z)), 1e9);
      if (fd(px, pz) > 3.5) continue;
      let wx = -uz, wz = ux; if (fd(px + wx, pz + wz) < fd(px - wx, pz - wz)) { wx = -wx; wz = -wz; }
      const sx = px + wx * 0.55, sz = pz + wz * 0.55;
      if (placed.some(p => Math.hypot(p[0] - sx, p[1] - sz) < 2.6) || inside(sx, sz)) continue;
      placed.push([sx, sz]);
      const rot = new THREE.Matrix4().makeRotationY(-Math.atan2(uz, ux)), at = new THREE.Matrix4().makeTranslation(sx, 0, sz).multiply(rot);
      boats.push(at.clone());
      for (let k = 0; k <= 12; k++) for (const sz of [0.33, -0.33]) { const v = new THREE.Vector3(-0.85 + k * 1.7 / 12, 0.39, sz).applyMatrix4(at); boatLights.push(v.x, v.y, v.z); }
      for (const lx of [-0.5, 0, 0.5]) { const v = new THREE.Vector3(lx, 0.32, 0).applyMatrix4(at); lanternsB.push(v.x, v.y, v.z); }
    }
  }
  if (boats.length) {
    const add = (geo, mat) => { const im = new THREE.InstancedMesh(geo, mat, boats.length); boats.forEach((b, i) => im.setMatrixAt(i, b)); group.add(im); };
    add(hull, new THREE.MeshStandardMaterial({ color: '#7a1e18', roughness: 0.6, emissive: '#2a0806' }));
    add(cabin, new THREE.MeshStandardMaterial({ color: '#5a3a20', emissive: '#ffb060', emissiveIntensity: 0.6 }));   // the lit deck
    add(postG, new THREE.MeshStandardMaterial({ color: '#c9a56a', emissive: '#4a2a10' }));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lanternsB, 3));
    group.add(new THREE.Points(lg, new THREE.PointsMaterial({ color: new THREE.Color(2.2, 1.5, 0.8), size: 0.09, depthWrite: false })));   // lamps hung under the canopy
    add(roofG, new THREE.MeshStandardMaterial({ color: '#1c2c5a', roughness: 0.7, emissive: '#0a1024' }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(boatLights, 3));
    const cols = []; const pal = [[2, .4, .3], [.4, .8, 2], [.4, 2, .7], [2, 1.5, .6]];
    for (let i = 0; i < boatLights.length / 3; i++) cols.push(...pal[i % 4]);
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    group.add(new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, size: 0.05, depthWrite: false })));
  }
}
