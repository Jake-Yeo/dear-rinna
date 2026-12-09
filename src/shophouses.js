// Boat Quay: the row of old shophouses along the Singapore River. Each is one narrow bay (about 4-5 m) of two
// or three storeys: pastel render, tall timber-shuttered windows upstairs (some open and lit), a signboard, and
// at the ground floor the five-foot way, open and glowing warm with the restaurants inside; terracotta tiled
// roofs. The city generator leaves their footprints to this module.
import * as THREE from 'three';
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

const COLOURS = ['#e8d9a8', '#d9b8a0', '#b9d3c2', '#e2c08a', '#c9d6df', '#e6c7c4', '#d7c9e0', '#efe4cf'];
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
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,225,160,.9)' : 'rgba(255,120,90,.85)'; for (let k = 0; k < 6; k++) g.fillRect(x0 + 22 + k * 14 + rnd() * 4, 178, 9, 6);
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
  const P = [], N = [], U = [], roof = [];
  const H = 2.15;   // two to three storeys
  for (const [kind, seed, base, top, ext] of MAP.b) {
    const ring = []; for (let k = 0; k < ext.length; k += 2) ring.push([ext[k], ext[k + 1]]);
    if (!isShophouse(kind, ring, top) || base > 0.1) continue;
    let a2 = 0; for (let k = 0; k < ring.length; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length]; a2 += x1 * z2 - x2 * z1; }
    if (a2 < 0) ring.reverse();
    const ground = Y0 + terrainMetres(ring[0][0], ring[0][1]) * M, h = H * (0.88 + 0.24 * ((seed * 7) % 10) / 10), y1 = ground + h;
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len, bays = Math.max(1, Math.round(len / 0.9));
      for (let j = 0; j < bays; j++) {
        const t0 = j / bays, t1 = (j + 1) / bays, v = (seed + k * 3 + j * 5) % V;
        const p0 = [ax + (bx - ax) * t0, az + (bz - az) * t0], p1 = [ax + (bx - ax) * t1, az + (bz - az) * t1];
        P.push(p0[0], ground, p0[1], p1[0], y1, p1[1], p1[0], ground, p1[1], p0[0], ground, p0[1], p0[0], y1, p0[1], p1[0], y1, p1[1]);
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
  group.children[0].material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(.16, .12, .08);'); };
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(roof, 3)); rg.computeVertexNormals();
  group.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: '#7a4630', roughness: 0.8, emissive: '#1a0c06', side: THREE.DoubleSide })));
  return group;
}
