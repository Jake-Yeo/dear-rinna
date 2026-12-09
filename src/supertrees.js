// The Supertree Grove, at the trees' real spots and heights (from OpenStreetMap): steel-latticed trunks
// planted as vertical gardens and uplit purple at night, flared canopies of ribs and rings strung with lights
// that slowly change colour, and the OCBC Skyway hung from the trunks 22 m up.
import * as THREE from 'three';
import { MAP } from './osmcity.js';

const LAND_Y = 0.75;

// The trunk, drawn in the shader so it stays crisp at any distance: the rusty steel frame in a diamond lattice,
// planted panels between its members (dark leaves, patches of bromeliads and orchids), and the magenta uplights
// at its foot washing up it at night.
function trunkMaterial(y0) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { y0: { value: y0 }, tint: { value: new THREE.Color('#d24bd6') } }]),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      varying vec3 vL; varying vec3 vN; varying vec3 vW;
      void main() {
        vL = position; vN = normalize(mat3(modelMatrix) * normal);
        vW = (modelMatrix * vec4(position, 1.)).xyz;
        vec4 mvPosition = viewMatrix * vec4(vW, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float y0; uniform vec3 tint;
      varying vec3 vL; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main() {
        float a = atan(vL.z, vL.x) / 6.2831853 + 0.5;
        float y = vL.y / y0;
        // the frame: members spiralling both ways, and a ring at every node
        vec2 g = vec2(a * 10., y * 9.);
        float m1 = abs(fract(g.x + g.y) - 0.5), m2 = abs(fract(g.x - g.y) - 0.5);
        float steel = step(0.42, max(m1, m2));
        // panels: leaves in clumps, flowers here and there
        vec2 cell = floor(vec2(a * 64., y * 70.));
        float r = h(cell), r2 = h(cell + 17.);
        vec3 leaf = mix(vec3(0.02, 0.05, 0.03), vec3(0.04, 0.09, 0.05), r);
        vec3 flower = r2 < 0.5 ? vec3(0.55, 0.12, 0.35) : r2 < 0.8 ? vec3(0.6, 0.38, 0.08) : vec3(0.3, 0.2, 0.55);
        vec3 panel = mix(leaf, flower, step(0.9, r) * 0.8);
        // uplight from the foot, strongest low down and on the side its spotlights face
        float up = exp(-y * 2.6) * (0.75 + 0.25 * cos(a * 6.2831853 * 3.));
        vec3 light = tint * up;
        vec3 col = panel * (0.5 + 1.8 * up) + light * 0.35;
        vec3 frameC = vec3(0.32, 0.17, 0.1) * (0.45 + 1.4 * up) + light * 0.5;
        col = mix(col, frameC, steel);
        col *= 0.8 + 0.2 * clamp(dot(vN, normalize(vec3(0.3, 0.2, 1.))), 0., 1.);
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

function supertree(H, R, mats) {
  const g = new THREE.Group();
  const y0 = 0.86 * H, ri = 0.62;                 // where the canopy starts, and its inner ring
  // trunk: narrow in the middle, flaring into the canopy
  const prof = [[0.5, 0], [0.4, 0.12 * H], [0.3, 0.42 * H], [0.34, 0.62 * H], [0.48, 0.76 * H], [ri, y0]].map(([a, b]) => new THREE.Vector2(a, b));
  const trunk = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), trunkMaterial(y0));
  g.add(trunk);
  // canopy: ribs curving up and out from the inner ring, three rings, a glowing membrane, lights along the ribs
  const ribs = [], lights = [], NR = 26;
  const rib = (a, u) => { const r = ri + (R - ri) * Math.pow(u, 0.8), y = y0 + (H - y0) * Math.sqrt(u); return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let i = 0; i < NR; i++) {
    const a = (i / NR) * Math.PI * 2;
    for (let k = 0; k < 4; k++) ribs.push(...rib(a, k / 4), ...rib(a, (k + 1) / 4));
    for (let k = 1; k <= 4; k++) lights.push(...rib(a, k / 4.2));
  }
  for (const u of [0, 0.5, 1]) for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, b = ((i + 1) / 48) * Math.PI * 2;
    ribs.push(...rib(a, u), ...rib(b, u));
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(ribs, 3));
  g.add(new THREE.LineSegments(rg, mats.rib));
  const mem = new THREE.CylinderGeometry(R, ri, H - y0, 32, 1, true); mem.translate(0, (H + y0) / 2, 0);
  g.add(new THREE.Mesh(mem, mats.membrane));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  g.add(new THREE.Points(lg, mats.lights));
  return g;
}

export function createGrove(scene) {
  const trees = MAP.marks.supertrees || [];
  const root = new THREE.Group(); scene.add(root);
  const all = [];
  trees.forEach(([x, z, H, r], i) => {
    const R = Math.max(r * 1.05, H * 0.21);
    const mats = {
      frame: new THREE.LineBasicMaterial({ color: '#6f5a86', transparent: true, opacity: 0.8 }),
      rib: new THREE.LineBasicMaterial({ color: '#d77ad6' }),
      membrane: new THREE.MeshBasicMaterial({ color: '#5a2066', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
      lights: new THREE.PointsMaterial({ color: '#e070d0', size: 0.07 }),
    };
    const t = supertree(H, R, mats);
    t.position.set(x, LAND_Y, z); root.add(t);
    all.push({ mats, phase: i * 0.83, H, x, z });
  });
  // the 50 m tree has a restaurant in its canopy: a warm lit drum at the top
  const tallest = all.reduce((a, b) => (b.H > a.H ? b : a), all[0]);
  if (tallest) {
    // glass all round, lit warm from inside, between a dark roof and floor
    const wc = document.createElement('canvas'); wc.width = 64; wc.height = 8;
    const wx = wc.getContext('2d'); wx.fillStyle = '#120c08'; wx.fillRect(0, 0, 64, 8);
    for (let i = 0; i < 16; i++) { wx.fillStyle = i % 5 ? '#c98a4e' : '#7a5230'; wx.fillRect(i * 4 + 1, 2, 3, 5); }
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.magFilter = THREE.NearestFilter; wt.wrapS = THREE.RepeatWrapping; wt.repeat.set(2, 1);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.75, 0.55, 24, 1, true), new THREE.MeshBasicMaterial({ map: wt }));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.9, 0.08, 24), new THREE.MeshBasicMaterial({ color: '#1c1a22' }));
    lid.position.y = 0.3; drum.add(lid);
    drum.position.set(tallest.x, LAND_Y + tallest.H - 0.15, tallest.z); root.add(drum);
  }
  // the OCBC Skyway: 22 m up, a curving walkway fixed to the trunks of the trees it passes, with brackets
  const pick = (x, z) => trees.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
  const via = [pick(12.7, -88.9), pick(4, -89.8), pick(-0.5, -96.9), pick(-5.6, -98.3)];
  const Y = LAND_Y + 22 / MAP.S;
  // the walkway runs past each trunk, just beside it, curving between them
  const side = via.map(([x, z], i) => {
    const n = via[Math.min(i + 1, via.length - 1)], p = via[Math.max(i - 1, 0)];
    let dx = n[0] - p[0], dz = n[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return new THREE.Vector3(x - dz * 0.75, Y, z + dx * 0.75);
  });
  const arc = new THREE.CatmullRomCurve3(side, false, 'centripetal');
  const pts = arc.getSpacedPoints(120), deck = [], rail = [], led = [];
  for (let i = 0; i < pts.length; i++) {
    const tng = arc.getTangentAt(i / (pts.length - 1)), n = new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(0.3);
    const a = pts[i].clone().add(n), b = pts[i].clone().sub(n);
    deck.push(a, b);
    if (i % 2 === 0) rail.push(a.x, a.y, a.z, a.x, a.y + 0.22, a.z, b.x, b.y, b.z, b.x, b.y + 0.22, b.z);
    led.push(pts[i].x, Y - 0.06, pts[i].z);
  }
  const idx = []; for (let i = 0; i < pts.length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const dg = new THREE.BufferGeometry().setFromPoints(deck); dg.setIndex(idx); dg.computeVertexNormals();
  root.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#3b3428', roughness: 0.7, emissive: '#5c4020', emissiveIntensity: 0.6, side: THREE.DoubleSide })));
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.Float32BufferAttribute(rail, 3));
  root.add(new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: '#cfc2a8' })));
  // top rails and the warm LED strip under the deck
  for (const off of [0.3, -0.3]) root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p, i) => { const tng = arc.getTangentAt(i / (pts.length - 1)); return p.clone().add(new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(off)).setY(Y + 0.22); })), new THREE.LineBasicMaterial({ color: '#e8dcc0' })));
  const ledG = new THREE.BufferGeometry(); ledG.setAttribute('position', new THREE.Float32BufferAttribute(led, 3));
  root.add(new THREE.Points(ledG, new THREE.PointsMaterial({ color: '#d99a4a', size: 0.09 })));
  // brackets from each trunk out to the walkway
  const br = [];
  via.forEach(([x, z], i) => {
    const s = side[i], dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz);
    const b = new THREE.BoxGeometry(l, 0.14, 0.22); b.rotateY(-Math.atan2(dz, dx)); b.translate(x + dx / 2, Y - 0.1, z + dz / 2); br.push(b);
    const strut = new THREE.BoxGeometry(0.08, 0.9, 0.08); strut.translate(0, -0.45, 0); strut.rotateZ(0.6); strut.rotateY(-Math.atan2(dz, dx)); strut.translate(x + dx * 0.55, Y - 0.1, z + dz * 0.55); br.push(strut);
  });
  root.add(new THREE.Mesh(mergeBoxes(br), new THREE.MeshStandardMaterial({ color: '#4d4a52', roughness: 0.6, emissive: '#2a2630' })));

  return {
    root,
    update(t) {
      // a slow light show: each canopy drifting between magenta, violet and blue, out of step with its neighbours
      for (const { mats, phase } of all) {
        const h = (0.83 + 0.09 * Math.sin(t * 0.11 + phase) + 1) % 1, l = 0.6 + 0.08 * Math.sin(t * 0.5 + phase * 2);
        mats.rib.color.setHSL(h, 0.75, l * 0.72);
        mats.lights.color.setHSL(h, 0.9, 0.62);
        mats.membrane.color.setHSL(h, 0.8, 0.2);
      }
    },
  };
}

function mergeBoxes(list) {
  const pos = [], nrm = [];
  for (const g of list) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); nrm.push(...n.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}
