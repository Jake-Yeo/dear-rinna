// Trees and street furniture.
// Rain trees: the wide umbrella canopies that line every Singapore waterfront, lit warm from below.
// Palms along the promenades, and lamp posts with a bright head.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cityMaps } from './ground.js';

let S = 4242;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

function paint(geo, fn) {
  const p = geo.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(c, p.getX(i), p.getY(i), p.getZ(i)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  for (const k of ['normal', 'uv']) if (geo.attributes[k]) geo.deleteAttribute(k);   // flat-shaded: normals come from the faces
  return geo;
}

// ── Foliage, built the way games build trees: a real branching skeleton (tapered, curving trunk, limbs, twigs)
// carrying clumps of leaf cards at the twig ends, so the crown has depth, gaps and a ragged outline. Many
// variants of each species; every tree also gets its own size, lean, spread and leaf colour, so no two
// neighbours match. Near trees use the full card count, far ones a lighter version.

// Texture atlas (1024×512): left half a clump of broad leaves (rain tree, angsana), top right fine leaves
// (tembusu), middle right a palm frond's leaflets, bottom right plain white for bark (coloured by vertex).
let ATLAS = null;
function atlas() {
  if (ATLAS) return ATLAS;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const x = c.getContext('2d');
  let s = 77; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const leaf = (cx, cy, len, wid, ang, tone) => {
    x.save(); x.translate(cx, cy); x.rotate(ang);
    const g = x.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, `rgb(${tone * 0.45 | 0},${tone * 0.8 | 0},${tone * 0.35 | 0})`);
    g.addColorStop(1, `rgb(${tone * 0.62 | 0},${tone | 0},${tone * 0.45 | 0})`);
    x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, len, wid, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = `rgba(0,0,0,0.25)`; x.lineWidth = 0.8; x.beginPath(); x.moveTo(-len * 0.9, 0); x.lineTo(len * 0.9, 0); x.stroke();
    x.restore();
  };
  // broad-leaf clump: twigs radiating, leaflets along them, dense in the middle, ragged at the rim
  for (let k = 0; k < 26; k++) {
    const a = r() * Math.PI * 2, L = 140 + r() * 100;
    x.strokeStyle = 'rgba(60,45,30,0.9)'; x.lineWidth = 2; x.beginPath(); x.moveTo(256, 256); x.lineTo(256 + Math.cos(a) * L, 256 + Math.sin(a) * L); x.stroke();
    for (let j = 0; j < 22; j++) {
      const d = 20 + (j / 22) * L, sd = (j % 2 ? 1 : -1);
      const px = 256 + Math.cos(a) * d + Math.cos(a + sd * 1.2) * 9, py = 256 + Math.sin(a) * d + Math.sin(a + sd * 1.2) * 9;
      leaf(px, py, 10 + r() * 6, 4.5 + r() * 2.5, a + sd * (0.7 + r() * 0.5), 90 + r() * 90);
    }
  }
  // fine leaves (tembusu): many small dark needles in sprays
  for (let k = 0; k < 1400; k++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.55) * 120;
    leaf(768 + Math.cos(a) * d, 128 + Math.sin(a) * d, 5 + r() * 3, 1.6 + r(), r() * Math.PI, 70 + r() * 80);
  }
  // palm frond: a rib and long leaflets sweeping out both sides
  x.strokeStyle = '#7c8a4c'; x.lineWidth = 3; x.beginPath(); x.moveTo(768, 256); x.lineTo(768, 384); x.stroke();
  for (let j = 0; j < 46; j++) {
    const y = 258 + j * 2.7, L = 118 * Math.sin(Math.PI * Math.min(1, j / 46 + 0.1));
    for (const sd of [-1, 1]) {
      const g = 90 + r() * 70 | 0;
      x.strokeStyle = `rgb(${g * 0.6 | 0},${g},${g * 0.45 | 0})`; x.lineWidth = 2.4;
      x.beginPath(); x.moveTo(768, y); x.quadraticCurveTo(768 + sd * L * 0.6, y + 5, 768 + sd * L, y + 16); x.stroke();
    }
  }
  // bark: plain white (vertex colours give the bark its tone)
  x.fillStyle = '#ffffff'; x.fillRect(560, 410, 440, 90);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (ATLAS = t);
}
const UV = { broad: [0.001, 0.002, 0.499, 0.998], fine: [0.52, 0.52, 0.98, 0.98], frond: [0.52, 0.25, 0.98, 0.5], bark: [0.76, 0.1] };   // [u0, v0, u1, v1] (v up)

// a tapered tube along a curve: bark, with a few sides, its radius shrinking from r0 to r1
function taper(points, r0, r1, sides, bark) {
  const curve = new THREE.CatmullRomCurve3(points), N = Math.max(3, points.length * 2);
  const pos = [], nrm = [], uv = [], col = [], idx = [];
  const frames = curve.computeFrenetFrames(N, false);
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = curve.getPointAt(t), r = r0 + (r1 - r0) * t;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nrm.push(n.x, n.y, n.z); uv.push(...UV.bark);
      const sh = 0.8 + 0.2 * Math.cos(a * 3 + i);
      col.push(bark.r * sh, bark.g * sh, bark.b * sh);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < sides; k++) { const a = i * (sides + 1) + k, b2 = a + sides + 1; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g.toNonIndexed();
}

// species: crown shape and habit. Heights in scene units (1 = 5.4 m).
const SPECIES = {
  rain:    { trunkH: 1.5, crownR: 2.0, crownH: 0.9, limbs: [4, 6], lift: 0.55, droop: 0.15, leaf: 'broad', card: 0.75, tone: ['#4f7a4a', '#a8834e', '#22381f'] },
  angsana: { trunkH: 1.8, crownR: 1.5, crownH: 1.4, limbs: [3, 5], lift: 0.8, droop: 0.45, leaf: 'broad', card: 0.65, tone: ['#5d8a4e', '#b08a55', '#263f22'] },
  tembusu: { trunkH: 1.2, crownR: 0.95, crownH: 2.6, limbs: [5, 7], lift: 1.2, droop: 0.05, leaf: 'fine', card: 0.6, tone: ['#3f6640', '#8f7a50', '#1a2c1a'] },
};

function treeGeo(species, seed, detail) {
  S = seed;
  const sp = SPECIES[species];
  const parts = [], bark = new THREE.Color('#3a2c22').multiplyScalar(R(0.7, 1.1));
  const trunkH = sp.trunkH * R(0.85, 1.2), lean = new THREE.Vector3(R(-0.25, 0.25), 0, R(-0.25, 0.25));
  const top = new THREE.Vector3(lean.x, trunkH, lean.z);
  parts.push(taper([new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean.x * 0.3, trunkH * 0.5, lean.z * 0.3), top], 0.17 * (sp.crownR / 1.6), 0.09, 7, bark));
  // limbs out from the top of the trunk, each forking into twigs; leaf clumps hang at the twig ends
  const clumps = [];
  const nL = Math.round(R(sp.limbs[0], sp.limbs[1] + 0.99) - 0.5);
  for (let i = 0; i < nL; i++) {
    const a = (i / nL) * Math.PI * 2 + R(-0.4, 0.4), out = sp.crownR * R(0.55, 0.95);
    const end = new THREE.Vector3(top.x + Math.cos(a) * out, top.y + sp.lift * R(0.6, 1.2) + (species === 'tembusu' ? R(0, sp.crownH * 0.6) : 0), top.z + Math.sin(a) * out);
    const mid = top.clone().lerp(end, 0.5).add(new THREE.Vector3(0, R(0.1, 0.35), 0));
    parts.push(taper([top, mid, end], 0.07, 0.03, 5, bark));
    const nT = detail ? 3 : 2;
    for (let k = 0; k < nT; k++) {
      const b = a + R(-0.9, 0.9), len = R(0.35, 0.8) * sp.crownR * 0.6;
      const tip = end.clone().add(new THREE.Vector3(Math.cos(b) * len, R(-0.1, 0.35) - sp.droop * 0.3, Math.sin(b) * len));
      if (detail) parts.push(taper([end, end.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.08, 0)), tip], 0.028, 0.012, 4, bark));
      clumps.push(tip);
    }
    clumps.push(end.clone().add(new THREE.Vector3(0, 0.15, 0)));
  }
  // tembusu: a tall, layered crown, clumps up the leader too
  if (species === 'tembusu') for (let k = 0; k < 6; k++) clumps.push(new THREE.Vector3(top.x + R(-0.3, 0.3), top.y + k * sp.crownH / 6 + 0.3, top.z + R(-0.3, 0.3)));
  // the crown's middle, for soft rounded shading
  const C = clumps.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / clumps.length);
  const [u0, v0, u1, v1] = UV[sp.leaf];
  const pos = [], nrm = [], uv = [], col = [];
  const cTop = new THREE.Color(sp.tone[0]), cUnder = new THREE.Color(sp.tone[1]), cDeep = new THREE.Color(sp.tone[2]);
  const per = detail ? 13 : 5;
  for (const cp of clumps) {
    const cr = R(0.45, 0.7) * (sp.crownR / 1.6 + 0.3);
    const tone = R(0.85, 1.15);
    for (let i = 0; i < per; i++) {
      const p = cp.clone().add(new THREE.Vector3(R(-1, 1), R(-0.5, 0.7), R(-1, 1)).normalize().multiplyScalar(cr * Math.pow(rnd(), 0.5)));
      const sz = sp.card * R(0.7, 1.15) * (detail ? 1 : 1.5);
      const n0 = new THREE.Vector3(R(-1, 1), R(0.2, 1.4), R(-1, 1)).normalize();
      const t1 = new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).cross(n0).normalize(), t2 = n0.clone().cross(t1).normalize();
      const sh = p.clone().sub(C).multiply(new THREE.Vector3(1, 1.4, 1)).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.25).normalize();
      const up = THREE.MathUtils.clamp((p.y - C.y + 0.6) / 1.4, 0, 1), inner = THREE.MathUtils.clamp(1 - p.distanceTo(C) / (sp.crownR * 1.1), 0, 1);
      const cc = cUnder.clone().lerp(cTop, up).lerp(cDeep, inner * 0.6).multiplyScalar(tone);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        const q = p.clone().addScaledVector(t1, u * sz / 2).addScaledVector(t2, v * sz / 2);
        pos.push(q.x, q.y, q.z); nrm.push(sh.x, sh.y, sh.z);
        uv.push(u0 + (u1 - u0) * (u + 1) / 2, v0 + (v1 - v0) * (v + 1) / 2); col.push(cc.r, cc.g, cc.b);
      }
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  parts.push(leaves);
  return mergeGeometries(parts);
}

function palmGeo(seed, detail) {
  S = seed;
  const parts = [];
  const h = R(2.1, 2.8), lean = R(-0.35, 0.35), leanZ = R(-0.2, 0.2);
  const pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(new THREE.Vector3(lean * t * t, h * t, leanZ * t * t)); }
  parts.push(taper(pts, 0.1, 0.065, 8, new THREE.Color('#5a4a3a')));
  const top = pts[6];
  const nF = detail ? 13 : 9;
  const [u0, v0, u1, v1] = UV.frond;
  for (let i = 0; i < nF; i++) {
    const a = (i / nF) * Math.PI * 2 + R(-0.25, 0.25), L = R(1.0, 1.45), droop = R(0.4, 0.95), rise = R(0.15, 0.4);
    const pos = [], uv = [], nrm = [], col = [];
    const pt = s => new THREE.Vector3(top.x + Math.cos(a) * L * s, top.y + Math.sin(s * Math.PI * 0.55) * rise - s * s * droop, top.z + Math.sin(a) * L * s);
    const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const c = new THREE.Color('#3f6a3c').multiplyScalar(R(0.8, 1.15));
    const SEG = detail ? 8 : 4;
    for (let k = 0; k < SEG; k++) {
      const s0 = k / SEG, s1 = (k + 1) / SEG, w = 0.5;
      const p0 = pt(s0), p1 = pt(s1);
      for (const [pp, sd, sv] of [[p0, -1, s0], [p0, 1, s0], [p1, 1, s1], [p0, -1, s0], [p1, 1, s1], [p1, -1, s1]]) {
        const q = pp.clone().addScaledVector(side, sd * w).add(new THREE.Vector3(0, -Math.abs(sd) * w * 0.3, 0));
        pos.push(q.x, q.y, q.z); uv.push(u0 + (u1 - u0) * (sd + 1) / 2, v1 - (v1 - v0) * sv); nrm.push(0, 1, 0);
        const sh = 0.65 + 0.5 * sv; col.push(c.r * sh, c.g * sh, c.b * sh);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    fg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(fg);
  }
  return mergeGeometries(parts);
}

const MAT = () => {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas(), alphaTest: 0.5, side: THREE.DoubleSide });
  const maps = cityMaps();
  // at night a tree is lit by the city's glow and by the street lamps below it: read the light on the ground under
  // each leaf (the same light map the ground and the building walls use) and let it fall off with height, so the
  // undersides of the canopy glow warm green over the lamp pools and the crowns stay dark against the sky
  m.onBeforeCompile = sh => {
    sh.uniforms.uStreet = { value: maps.light }; sh.uniforms.uRegion = { value: maps.region };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUnder; varying vec3 vLW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUnder = clamp(-normal.y * 0.7 + 0.35, 0.0, 1.0);
        vec4 lw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
        #endif
        vLW = (modelMatrix * lw).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUnder; varying vec3 vLW; uniform sampler2D uStreet; uniform vec3 uRegion;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 suv = (vLW.xz - uRegion.xy) / uRegion.z;
        float inMap = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
        vec3 street = texture2D(uStreet, suv).rgb * inMap;
        float above = max(vLW.y - 0.75, 0.0);
        vec3 lampLit = street * (2.2 * exp(-above / 2.2) + 0.4);
        totalEmissiveRadiance += diffuseColor.rgb * (vec3(0.16 + 0.22 * vUnder) * vec3(0.8, 0.95, 1.0) + lampLit * (0.6 + 0.8 * vUnder));`);
  };
  m.customProgramCacheKey = () => 'foliage-night2';
  return m;
};

// Instancing with variety and two detail levels: each tree picks its variant from its position (so neighbours
// differ), and gets its own spread, height, lean and leaf tint. Trees are grouped in cells; each cell draws
// its full-detail meshes when the camera is near and its light ones when far.
const NEAR = 110;
function instances(variants, list, mat) {
  const g = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color();
  const cellSize = 48;
  const cells = new Map();
  list.forEach((t, i) => {
    const [x, , z] = t;
    const vi = Math.abs(Math.floor(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453)) % variants.length;
    const key = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}:${vi}`;
    if (!cells.has(key)) cells.set(key, { vi, items: [] });
    cells.get(key).items.push(t);
  });
  for (const { vi, items } of cells.values()) {
    const centre = items.reduce((a, t) => a.add(v.set(t[0], t[1], t[2])), new THREE.Vector3()).multiplyScalar(1 / items.length);
    const transforms = items.map(([x, y, z, s = 1, rot = 0]) => {
      const h = Math.sin(x * 3.1 + z * 7.7) * 0.5 + 0.5;
      e.set(R(-0.04, 0.04), rot, R(-0.04, 0.04));
      m.compose(v.set(x, y, z), q.setFromEuler(e), sc.set(s * (0.88 + 0.22 * h), s * (0.92 + 0.22 * (1 - h)), s * R(0.88, 1.1)));
      col.setHSL(R(0.24, 0.31), R(0.12, 0.24), R(0.48, 0.60)).multiplyScalar(2.15);
      return { matrix: m.clone(), tint: col.clone() };
    });
    const pair = [true, false].map(detail => {
      const mesh = new THREE.InstancedMesh(variants[vi][detail ? 0 : 1], mat, items.length);
      transforms.forEach(({ matrix, tint }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint);
      });
      mesh.computeBoundingSphere();
      mesh.instanceColor.needsUpdate = true;
      mesh.userData.noEnvCapture = !detail;
      return mesh;
    });
    const n = items.length;
    pair[0].onBeforeRender = (r, s2, cam) => { pair[0].count = cam.position.distanceTo(centre) < NEAR ? n : 0; };
    pair[1].onBeforeRender = (r, s2, cam) => { pair[1].count = cam.position.distanceTo(centre) < NEAR ? 0 : n; };
    pair[1].count = 0;
    g.add(pair[0], pair[1]);
  }
  return g;
}

// [full, light] geometry for each variant of each species; built once and shared by every planting
let TREES = null, PALMS = null;
const treeVariants = () => TREES || (TREES = [
  ...[11, 27, 53, 71, 97, 113].map(sd => ['rain', sd]), ...[131, 157, 173].map(sd => ['angsana', sd]), ...[191, 211, 233].map(sd => ['tembusu', sd]),
].map(([sp, sd]) => [treeGeo(sp, sd, true), treeGeo(sp, sd, false)]));
const palmVariants = () => PALMS || (PALMS = [7, 19, 31, 43].map(sd => [palmGeo(sd, true), palmGeo(sd, false)]));

// list: [x, y, z, scale?, rotation?]
export function rainTrees(list) { return instances(treeVariants(), list.map(t => [t[0], t[1], t[2], t[3] ?? R(0.8, 1.15), t[4] ?? R(0, 6.3)]), MAT()); }
export function palms(list) { return instances(palmVariants(), list.map(t => [t[0], t[1], t[2], t[3] ?? R(0.85, 1.2), t[4] ?? R(0, 6.3)]), MAT()); }

// lamp posts: dark pole, warm head; plus a soft pool of light on the paving below
export function lamps(list, { h = 1.4, color = '#ffd9a0' } = {}) {
  // promenade lamps: a slim tapered post on a base, a lantern head with a glass globe, and its glow
  const g = new THREE.Group();
  const post = new THREE.CylinderGeometry(0.022, 0.036, h, 10); post.translate(0, h / 2, 0);
  const base = new THREE.CylinderGeometry(0.06, 0.075, 0.12, 10); base.translate(0, 0.06, 0);
  const cap = new THREE.ConeGeometry(0.1, 0.07, 10); cap.translate(0, h + 0.2, 0);
  const frame = mergeGeometries([post, base, cap]);
  const globe = new THREE.SphereGeometry(0.075, 12, 8);   // (a few pixels across even up close: 12×8 is just as round) globe.scale(1, 1.25, 1); globe.translate(0, h + 0.09, 0);
  const posts = new THREE.InstancedMesh(frame, new THREE.MeshStandardMaterial({ color: '#25272c', metalness: 0.7, roughness: 0.45 }), list.length);
  const globes = new THREE.InstancedMesh(globe, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6) }), list.length);
  const m = new THREE.Matrix4();
  list.forEach(([x, y, z], i) => { m.makeTranslation(x, y, z); posts.setMatrixAt(i, m); globes.setMatrixAt(i, m); });
  g.add(posts, globes);
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, y, z]) => [x, y + h + 0.09, z]), 3));
  g.add(new THREE.Points(hg, new THREE.PointsMaterial({ color, size: 0.55, transparent: true, opacity: 0.55, depthWrite: false })));   // the glow round the globe
  return g;
}

// points spaced along a polyline of [x, z], offset sideways (positive = left of travel direction)
export function along(pts, step, offset = 0, jitter = 0) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (let d = 0; d < L; d += step) {
      const t = d / L;
      out.push([ax + (bx - ax) * t + nx * offset + R(-jitter, jitter), az + (bz - az) * t + nz * offset + R(-jitter, jitter)]);
    }
  }
  return out;
}
