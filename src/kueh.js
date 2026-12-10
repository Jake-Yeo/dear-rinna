// A real kueh lapis: the nine-layer steamed rainbow kueh, glossy and chewy, on a piece of banana leaf.
// Scrolling peels it the way everyone eats it, one layer at a time from the top.
//
// The peel is a real soft-body simulation (XPBD): the layer being peeled is a soft sheet of particles
// and springs, the layer under it a chewy surface, and the two are glued together where they touch.
// Scrolling drags the free end of the top layer up and back. It bends and sags under its own weight,
// the glue tugs the layer below up with it until it lets go, and the layer below springs back.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// top to bottom: the rainbow, ending in the plain coconut-white base
export const RAINBOW = ['#c8183a', '#ef6a24', '#f4bf2a', '#4fae45', '#1d98d2', '#3e57c0', '#8e4cc2', '#ee6fa4', '#f3ecdc'];
const L = 2.5, D = 1.35, H = 0.205, GAP = 0.008;
const NX = 24, NZ = 12;                     // particle grid per layer: along the length, across the depth
const SUB = 6;                              // physics substeps per frame

export function createKueh(canvas, { peelable = 5, top = [] } = {}) {
  // the top layers take the colours of whoever wrote them; the rest of the rainbow fills in below
  const COLORS = [...top, ...RAINBOW.filter(c => !top.includes(c))].slice(0, 9);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;   // keeps the colours as bright as the real thing
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: 64 }).texture;   // small: it's only for the gloss
  pm.dispose();
  scene.environmentIntensity = 0.4;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight('#9fb4ff', '#3a2030', 0.45));
  const key = new THREE.DirectionalLight('#ffe6c8', 2.1); key.position.set(-3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight('#8fb0ff', 1.6); rim.position.set(3, 2, -4); scene.add(rim);

  const root = new THREE.Group();
  root.rotation.y = -0.55;
  scene.add(root);

  // banana leaf, the way kueh are sold at the stall
  {
    const leaf = new THREE.Shape();
    leaf.moveTo(-2.6, -1.6); leaf.quadraticCurveTo(0, -1.95, 2.6, -1.6); leaf.lineTo(2.5, 1.55); leaf.quadraticCurveTo(0, 1.85, -2.5, 1.6); leaf.lineTo(-2.6, -1.6);
    const g = new THREE.ShapeGeometry(leaf, 16); g.rotateX(-Math.PI / 2);
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const x = c.getContext('2d');
    const grd = x.createLinearGradient(0, 0, 0, 128); grd.addColorStop(0, '#2f6b2a'); grd.addColorStop(0.5, '#3f8a34'); grd.addColorStop(1, '#2a5f26');
    x.fillStyle = grd; x.fillRect(0, 0, 256, 128);
    x.strokeStyle = 'rgba(200,240,170,.18)'; x.lineWidth = 1;
    for (let i = 0; i < 40; i++) { x.beginPath(); x.moveTo(i * 7, 0); x.lineTo(i * 7 + 18, 128); x.stroke(); }
    x.strokeStyle = 'rgba(220,250,190,.35)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 60); x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0, envMapIntensity: 0.6, color: '#8aa882' }));
    m.position.y = -0.005; m.scale.set(0.72, 1, 0.72); root.add(m);
  }

  // jelly: wet, sharp highlights, and light glowing through the thin edges the way it does in sago kueh
  function jelly(col) {
    const m = new THREE.MeshPhysicalMaterial({
      color: col, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 1,
      emissive: col, emissiveIntensity: 0.1, transparent: true,
    });
    const glow = col.clone().lerp(new THREE.Color('#ffffff'), 0.25);
    m.onBeforeCompile = sh => {
      sh.uniforms.uGlow = { value: glow };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uGlow;')
        .replace('#include <opaque_fragment>', `
          float fres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
          outgoingLight += uGlow * fres * 0.55;                 // light coming through the edges
          outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.06), 0.5);
          #include <opaque_fragment>`);
    };
    return m;
  }

  // a soft contact shadow on the leaf
  {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), r = x.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.5, D * 1.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002; root.add(sh);
  }

  // ── the layers, bottom (white) up to the red top
  const hs = COLORS.map((_, i) => H * (0.9 + ((i * 7919) % 13) / 13 * 0.2));   // steamed by hand: no two layers quite the same
  let stackY = 0;
  const ys = hs.slice().reverse().map(h => { const y = stackY; stackY += h + GAP; return y; }).reverse();
  const layers = COLORS.map((hex, i) => {
    const h = hs[i];
    const geo = new THREE.BoxGeometry(L, h, D, NX * 2, 2, NZ * 2);
    geo.translate(0, h / 2, 0);
    const base = Float32Array.from(geo.attributes.position.array);
    // where each vertex sits in the particle lattice, for skinning the mesh to the simulation
    const n = geo.attributes.position.count, cell = new Int32Array(n * 2), wt = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const u = Math.min(NX - 1 - 1e-4, Math.max(0, (base[v * 3] + L / 2) / L * (NX - 1)));
      const k = Math.min(NZ - 1 - 1e-4, Math.max(0, (base[v * 3 + 2] + D / 2) / D * (NZ - 1)));
      cell[v * 2] = Math.floor(u); cell[v * 2 + 1] = Math.floor(k);
      wt[v * 3] = u - Math.floor(u); wt[v * 3 + 1] = k - Math.floor(k); wt[v * 3 + 2] = Math.min(1, Math.max(0, base[v * 3 + 1] / h));
    }
    const col = new THREE.Color(hex);
    const mat = jelly(col);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = ys[i];
    root.add(mesh);
    return { mesh, geo, base, cell, wt, y0: ys[i], h, color: col, dirty: false };
  });

  // ── the simulation. A (the layer being peeled) is a soft sheet: a grid of particles on its middle
  // surface with stretch, shear and gentle bending springs, drawn with its thickness around it.
  // B (the layer underneath) is its top surface, each point tied by a chewy spring to where it rests.
  // Glue ties A's underside to B's top wherever they touch, and lets go when pulled too far.
  const NA = NX * NZ;
  const pos = new Float32Array(NA * 2 * 3), prev = new Float32Array(NA * 2 * 3), home = new Float32Array(NA * 2 * 3), inv = new Float32Array(NA * 2);
  const ia = (i, k) => i * NZ + k, ib = (i, k) => NA + i * NZ + k;
  const xs = i => -L / 2 + (i / (NX - 1)) * L, zs = k => -D / 2 + (k / (NZ - 1)) * D;
  let cons = new Float32Array(0), nc = 0;     // flat: a, b, rest length, compliance
  const tmp = [];
  const dist = (a, b) => Math.hypot(home[b * 3] - home[a * 3], home[b * 3 + 1] - home[a * 3 + 1], home[b * 3 + 2] - home[a * 3 + 2]);
  const link = (a, b, c) => tmp.push(a, b, dist(a, b), c);
  const glue = new Uint8Array(NA);
  let A = -1, B = -1, glueRest = 0, bendA = 1.4e-4;

  function setup(active) {
    A = active; B = active + 1 < layers.length ? active + 1 : -1;
    const la = layers[A], lb = layers[B < 0 ? A : B];
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      let p = ia(i, k); home[p * 3] = xs(i); home[p * 3 + 1] = la.y0 + la.h / 2; home[p * 3 + 2] = zs(k); inv[p] = 1;
      p = ib(i, k); home[p * 3] = xs(i); home[p * 3 + 1] = B < 0 ? la.y0 : lb.y0 + lb.h; home[p * 3 + 2] = zs(k); inv[p] = 1;   // the bottom layer sticks to the leaf instead
    }
    pos.set(home); prev.set(home);
    glueRest = la.h / 2 + GAP;
    tmp.length = 0;
    for (const [I, cs, cb] of [[ia, 1e-8, bendA], [ib, 1e-7, 2e-6]]) {
      for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
        if (i + 1 < NX) link(I(i, k), I(i + 1, k), cs);
        if (k + 1 < NZ) link(I(i, k), I(i, k + 1), cs);
        if (i + 1 < NX && k + 1 < NZ) { link(I(i, k), I(i + 1, k + 1), cs * 10); link(I(i + 1, k), I(i, k + 1), cs * 10); }
        if (i + 2 < NX) link(I(i, k), I(i + 2, k), cb);          // bending: soft, so it flops and curls
        if (k + 2 < NZ) link(I(i, k), I(i, k + 2), cb);
        if (i + 2 < NX && k + 2 < NZ) { link(I(i, k), I(i + 2, k + 2), cb * 1.5); link(I(i + 2, k), I(i, k + 2), cb * 1.5); }
      }
    }
    cons = Float32Array.from(tmp); nc = cons.length;
    glue.fill(1);
  }

  // the "fingers": pinch the front corner and pull it up and diagonally across towards the far corner
  const hd = { x: 0, y: 0, z: 0 };
  const DIAG = Math.hypot(L, D), dX = -L / DIAG, dZ = -D / DIAG;
  const GRIP = [];
  for (let i = NX - 3; i < NX; i++) for (let k = NZ - 3; k < NZ; k++) if ((NX - 1 - i) + (NZ - 1 - k) <= 2) GRIP.push([i, k]);   // a fingertip-sized pinch
  function handle(peel, lift) {
    const la = layers[A], e = 1 - (1 - Math.min(1, peel)) ** 2;
    const s = peel * DIAG * 1.25 + lift * 1.2;
    hd.x = L / 2 + dX * s; hd.z = D / 2 + dZ * s;
    hd.y = la.y0 + la.h / 2 + 1.25 * e + 0.25 * Math.sin(peel * Math.PI) + lift * lift * 3.4;
  }
  let sway = 0, swayV = 0, broke = 0;

  const smoothstep01 = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  let homeY = 0;
  function step(dt, peel, lift) {
    const h = dt / SUB, h2 = h * h, g = 9.8 * 0.4 * h2;
    homeY = B >= 0 ? (layers[B].y0 + layers[B].h) / 2 : 0;
    handle(peel, lift);
    for (const [i, k] of GRIP) inv[ia(i, k)] = 0;             // the pinched corner is moved by hand
    for (let s = 0; s < SUB; s++) {
      for (let p = 0; p < NA * 2; p++) {
        if (inv[p] === 0) continue;
        const i3 = p * 3;
        const vx = (pos[i3] - prev[i3]) * 0.9985, vy = (pos[i3 + 1] - prev[i3 + 1]) * 0.9985, vz = (pos[i3 + 2] - prev[i3 + 2]) * 0.9985;   // barely damped: jelly keeps wobbling
        prev[i3] = pos[i3]; prev[i3 + 1] = pos[i3 + 1]; prev[i3 + 2] = pos[i3 + 2];
        pos[i3] += vx; pos[i3 + 1] += vy - (p < NA ? g : 0); pos[i3 + 2] += vz;
      }
      const f = 1 / (SUB - s);
      for (const [i, k] of GRIP) {
        const q = ia(i, k) * 3, ox = xs(i) - L / 2, oz = zs(k) - D / 2;
        pos[q] += (hd.x + ox - pos[q]) * f; pos[q + 1] += (hd.y - pos[q + 1]) * f; pos[q + 2] += (hd.z + oz - pos[q + 2]) * f;
      }
      for (let it = 0; it < 2; it++) {
        for (let n = 0; n < nc; n += 4) {
          const a = cons[n], b = cons[n + 1], wa = inv[a], wb = inv[b], w = wa + wb;
          if (w === 0) continue;
          const a3 = a * 3, b3 = b * 3;
          const dx = pos[b3] - pos[a3], dy = pos[b3 + 1] - pos[a3 + 1], dz = pos[b3 + 2] - pos[a3 + 2];
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
          const lam = -(len - cons[n + 2]) / (w + cons[n + 3] / h2) / len;
          pos[a3] -= dx * lam * wa; pos[a3 + 1] -= dy * lam * wa; pos[a3 + 2] -= dz * lam * wa;
          pos[b3] += dx * lam * wb; pos[b3 + 1] += dy * lam * wb; pos[b3 + 2] += dz * lam * wb;
        }
        // B's surface is held to where it rests by chewy springs (its underside is stuck to the rest of the kueh)
        const kb = 1 / (1 + 2.5e-5 / h2);
        for (let p = NA; p < NA * 2; p++) { const q = p * 3; pos[q] += (home[q] + sway * homeY - pos[q]) * kb * 0.5; pos[q + 1] += (home[q + 1] - pos[q + 1]) * kb; pos[q + 2] += (home[q + 2] - pos[q + 2]) * kb * 0.5; }
        // glue: A's middle sits half a layer above B's top; holds, stretches a little, then lets go
        for (let p = 0; p < NA; p++) {   // (for the bottom layer, "B" is an invisible surface on the leaf)
          const a3 = p * 3, b3 = (p + NA) * 3;
          // each bit of A is glued to the spot right above its partner on B: it can't slide sideways at all
          const tx = pos[a3] - pos[b3], tn = pos[a3 + 1] - pos[b3 + 1] - glueRest, tz = pos[a3 + 2] - pos[b3 + 2];
          if (glue[p]) {
            if (tn > 0.19 || tx * tx + tz * tz > 0.1 || lift > 0.6) { glue[p] = 0; broke++; continue; }
            // cohesive glue: firm while touching, giving way gradually as it's lifted, so it peels
            // smoothly like soft kueh rather than popping like velcro
            const hold = 1 - smoothstep01((tn - 0.04) / 0.15);
            const k = 1 / ((inv[p] + 1) * (1 + 2e-7 / h2));
            pos[a3] -= tx * k * inv[p]; pos[a3 + 1] -= tn * hold * k * inv[p]; pos[a3 + 2] -= tz * k * inv[p];
            pos[b3] += tx * k * 0.4; pos[b3 + 1] += tn * hold * k * 0.45; pos[b3 + 2] += tz * k * 0.4;
          } else {
            if (tn < 0.01 && tx * tx + tz * tz < 0.0004 && lift === 0 && peel < 0.97) glue[p] = 1;   // pressed back down: sticks again
            if (tn < 0 && inv[p]) {
              pos[a3 + 1] -= tn;                                           // can't sink into the layer below
              prev[a3] = pos[a3] - (pos[a3] - prev[a3]) * 0.3; prev[a3 + 2] = pos[a3 + 2] - (pos[a3 + 2] - prev[a3 + 2]) * 0.3;   // and it doesn't skate on it
            }
          }
        }
      }
    }
  }

  // draw the sheets: A with its thickness around its middle surface, B from its fixed underside up to its moving top
  const nrm = new Float32Array(NA * 3);
  function normals() {
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      const x0 = ia(Math.max(0, i - 1), k) * 3, x1 = ia(Math.min(NX - 1, i + 1), k) * 3, z0 = ia(i, Math.max(0, k - 1)) * 3, z1 = ia(i, Math.min(NZ - 1, k + 1)) * 3;
      const tx = pos[x1] - pos[x0], ty = pos[x1 + 1] - pos[x0 + 1], tz = pos[x1 + 2] - pos[x0 + 2];
      const ux = pos[z1] - pos[z0], uy = pos[z1 + 1] - pos[z0 + 1], uz = pos[z1 + 2] - pos[z0 + 2];
      let nx = uy * tz - uz * ty, ny = uz * tx - ux * tz, nz = ux * ty - uy * tx;
      const l = Math.hypot(nx, ny, nz) || 1; const q = ia(i, k) * 3;
      nrm[q] = nx / l; nrm[q + 1] = ny / l; nrm[q + 2] = nz / l;
    }
  }
  function skin(ly, which) {
    const p = ly.geo.attributes.position.array, { cell, wt } = ly, n = ly.geo.attributes.position.count;
    for (let v = 0; v < n; v++) {
      const i = cell[v * 2], k = cell[v * 2 + 1], fu = wt[v * 3], fk = wt[v * 3 + 1], fw = wt[v * 3 + 2];
      let x = 0, y = 0, z = 0, ox = 0, oy = 0, oz = 0;
      for (let di = 0; di < 2; di++) for (let dk = 0; dk < 2; dk++) {
        const w = (di ? fu : 1 - fu) * (dk ? fk : 1 - fk);
        if (w === 0) continue;
        const a = ia(i + di, k + dk), q = (which === 0 ? a : a + NA) * 3;
        x += pos[q] * w; y += pos[q + 1] * w; z += pos[q + 2] * w;
        if (which === 0) { ox += nrm[a * 3] * w; oy += nrm[a * 3 + 1] * w; oz += nrm[a * 3 + 2] * w; }
        else { ox += home[q] * w; oy += home[q + 1] * w; oz += home[q + 2] * w; }
      }
      if (which === 0) { const o = (fw - 0.5) * ly.h; p[v * 3] = x + ox * o; p[v * 3 + 1] = y + oy * o - ly.y0; p[v * 3 + 2] = z + oz * o; }
      else { p[v * 3] = ox + (x - ox) * fw; p[v * 3 + 1] = (oy - ly.h) + (y - oy + ly.h) * fw - ly.y0; p[v * 3 + 2] = oz + (z - oz) * fw; }
    }
    ly.geo.attributes.position.needsUpdate = true;
    ly.geo.computeVertexNormals();
    ly.dirty = true;
  }
  function reset(ly) {
    if (!ly.dirty) return;
    ly.geo.attributes.position.array.set(ly.base);
    ly.geo.attributes.position.needsUpdate = true;
    ly.geo.computeVertexNormals();
    ly.mesh.material.opacity = 1;
    ly.dirty = false;
  }

  let target = 0, t = 0, acc = 0, wasBack = false;
  // Scrolling back up plays each layer's peel in reverse, from a recording made while it peeled, so it lies back
  // down along exactly the path it came off (running the jelly physics backwards just flaps and snaps).
  const REC = 48, recs = [];
  function record(i, local) {
    const r = recs[i] || (recs[i] = { poses: new Float32Array(REC * pos.length), have: new Uint8Array(REC) });
    const k = Math.round(local * (REC - 1));
    r.poses.set(pos, k * pos.length); r.have[k] = 1;
  }
  function rewind(i, local, dt) {
    const r = recs[i], x = local * (REC - 1);
    let a = -1, b = -1;
    if (r) {
      for (let k = Math.floor(x); k >= 0 && a < 0; k--) if (r.have[k]) a = k;
      for (let k = Math.ceil(x); k < REC && b < 0; k++) if (r.have[k]) b = k;
    }
    if (a < 0 && b < 0) {
      // never seen it peel (she jumped straight here): lay it down like a sheet of paper, far end touching first,
      // the rest rolling down onto the kueh in a wave towards the corner it was lifted by
      const peel = Math.min(1, local / 0.75), lift = Math.max(0, (local - 0.75) / 0.25);
      pos.set(home);
      for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
        const d = ((NX - 1 - i) / (NX - 1) + (NZ - 1 - k) / (NZ - 1)) / 2;   // 0 at the pinched corner, 1 at the far one
        const u = Math.max(0, peel * 1.1 - d);                               // how far into the lifted part this bit is
        const q = ia(i, k) * 3;
        pos[q] += dX * u * 0.5; pos[q + 2] += dZ * u * 0.5;                  // the lifted part folds back over the kueh
        pos[q + 1] += 1.5 * u * u + 0.35 * Math.sin(Math.min(1, u * 2) * Math.PI) * peel + lift * lift * 3.4;
      }
    } else {
      if (a < 0) a = b; if (b < 0) b = a;
      const w = b === a ? 0 : (x - a) / (b - a), A0 = a * pos.length, B0 = b * pos.length;
      for (let q = 0; q < pos.length; q++) pos[q] = r.poses[A0 + q] + (r.poses[B0 + q] - r.poses[A0 + q]) * w;
    }
    prev.set(pos);
  }
  function regrip() {   // going forward again from a rewound pose: whatever is lying on the layer below sticks again
    for (let p = 0; p < NA; p++) {
      const a3 = p * 3, b3 = (p + NA) * 3;
      const tn = pos[a3 + 1] - pos[b3 + 1] - glueRest, tx = pos[a3] - pos[b3], tz = pos[a3 + 2] - pos[b3 + 2];
      glue[p] = tn < 0.03 && tx * tx + tz * tz < 0.004 ? 1 : 0;
    }
  }
  setup(0);
  // compile the shaders in the background so the first frame on screen doesn't stall
  if (renderer.compileAsync) renderer.compileAsync(scene, camera).catch(() => {}); else renderer.compile(scene, camera);
  return {
    // value: how many layers are peeled, continuously (k → k+1 peels layer k off and floats it away)
    set(value) { target = value; },
    // let its renderer go entirely (its GPU memory and its WebGL context) once she has moved on past it
    dispose() {
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }
      });
      if (scene.environment) scene.environment.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    },
    resize(w, h) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * 0.55);   // a touch chunky, to sit with the pixel-art bay
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.set(0, 3.3, w / h < 1 ? 10.2 : 8.4);
      camera.lookAt(0, 1.25, 0);
      camera.updateProjectionMatrix();
    },
    update(dt, time) {
      dt = Math.min(dt, 1 / 30);
      // arriving from further down the page (all the notes already read): skip straight to where she is, rather
      // than whipping every layer off one after another in a blur
      if (target - t > 2.5) t = Math.floor(target);
      // and back from far below (a jump up the page, or a kueh rebuilt after she'd read it all): every layer back
      // in place, exactly as made, rather than rewinding them all at once
      else if (t - target > 2.5) {
        t = Math.floor(target);
        for (const ly of layers) { ly.dirty = true; reset(ly); ly.mesh.position.x = 0; ly.mesh.scale.y = 1; }
        setup(Math.max(0, Math.min(peelable - 1, Math.floor(t)))); wasBack = false; acc = 0;
      }
      t += (target - t) * (1 - Math.exp(-dt * 5));
      const active = Math.max(0, Math.min(peelable - 1, Math.floor(t)));
      if (active !== A) setup(active);
      const local = Math.min(1, t - active);
      const peel = Math.min(1, Math.max(0, local / 0.75)), lift = Math.max(0, (local - 0.75) / 0.25);
      broke = 0;
      const back = target < t - 0.002;
      if (back && (peel > 0.0005 || lift > 0)) {
        rewind(A, local, dt);
        wasBack = true;
      } else if (peel <= 0.0005 && lift === 0) {
        // not being peeled: the kueh just sits there, exactly as made
        if (layers[A].dirty || (B >= 0 && layers[B].dirty)) { setup(A); reset(layers[A]); if (B >= 0) reset(layers[B]); }
        acc = 0;
      } else {
        if (wasBack) { regrip(); wasBack = false; acc = 0; }
        // fixed-size physics steps, so it behaves the same on a slow phone as on a fast laptop
        acc = Math.min(acc + dt, 3 / 60);
        while (acc >= 1 / 60) { step(1 / 60, peel, lift); acc -= 1 / 60; }
        record(A, local);
      }
      // the whole kueh wobbles like jelly when bits come unstuck, and settles slowly
      swayV += (-80 * sway - 1.6 * swayV) * dt + Math.min(40, broke) * 0.0009 * (Math.random() < 0.5 ? -1 : 1);
      sway += swayV * dt;
      sway = Math.max(-0.08, Math.min(0.08, sway));
      normals();
      layers.forEach((ly, i) => {
        ly.mesh.visible = i >= active && !(i === A && lift >= 0.999);
        if ((i === A || i === B) && peel <= 0.0005 && lift === 0) reset(ly);
        else if (i === A) { skin(ly, 0); ly.mesh.material.opacity = 1 - Math.max(0, (lift - 0.5) / 0.5); }
        else if (i === B) skin(ly, 1);
        else { reset(ly); ly.mesh.position.x = sway * ly.y0 / 2; ly.mesh.scale.y = 1 + sway * 0.4 * Math.sin(time * 9); }
      });
      root.rotation.y = -0.55 + Math.sin(time * 0.35) * 0.08;
      renderer.render(scene, camera);
    },
  };
}
