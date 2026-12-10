// Elgin Bridge, from photos at night: a shallow concrete arch over the Singapore River at Boat Quay, its arch ribs
// rising over the deck on both sides, posts between rib and deck, a pair of lamps on each corner pier, and the
// whole lit in a rainbow that slowly runs along it (as in the festive lighting on the river), colour falling on
// the water beneath. Placed on the surveyed line (the two footways in marina.json); the road deck itself is
// drawn with the other bridges.
import * as THREE from 'three';

const VERT = `attribute float along; attribute float glow; varying float vA; varying float vG;
  void main() { vA = along; vG = glow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `uniform float uTime; varying float vA; varying float vG;
  vec3 hsv(float h, float s, float v) { vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
  void main() { gl_FragColor = vec4(hsv(fract(vA * 0.9 - uTime * 0.035), 0.9, 1.0) * vG * 0.42, 1.0); }`;

export function elginBridge() {
  const root = new THREE.Group(); root.name = 'elgin';
  const uTime = { value: 0 };
  // the bridge's line: from the south-west abutment to the north-east one, midway between the two footways
  const A = new THREE.Vector2(-14.7, 257.4), B = new THREE.Vector2(-1.9, 259.3);
  const span = A.distanceTo(B), u = B.clone().sub(A).normalize(), n = new THREE.Vector2(-u.y, u.x);
  const HALF = 2.05, DECK = 1.05, RISE = 1.9;
  const at = (t, s, y) => new THREE.Vector3(A.x + u.x * span * t + n.x * s, y, A.y + u.y * span * t + n.y * s);
  const deckY = t => 0.92 + 0.28 * Math.sin(Math.PI * t);
  const archY = t => deckY(0) + 0.1 + RISE * 4 * t * (1 - t);

  const pos = [], al = [], gl = [], idx = [];
  const quadStrip = (fn, N, g) => {   // fn(t) -> [lowerPoint, upperPoint]
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) { const t = i / N, [a, b] = fn(t); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); al.push(t, t); gl.push(g[0], g[1]); if (i < N) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  };
  const N = 64;
  for (const side of [1, -1]) {
    const so = side * HALF, si = side * (HALF - 0.22);
    // the arch rib: outer face, inner face, its top and underside
    quadStrip(t => [at(t, so, archY(t) - 0.28), at(t, so, archY(t))], N, [1.5, 1.9]);
    quadStrip(t => [at(t, si, archY(t) - 0.28), at(t, si, archY(t))], N, [1.1, 1.4]);
    quadStrip(t => [at(t, so, archY(t)), at(t, si, archY(t))], N, [1.6, 1.6]);
    quadStrip(t => [at(t, so, archY(t) - 0.28), at(t, si, archY(t) - 0.28)], N, [0.9, 0.9]);
    // the deck fascia: a band of light along the deck edge, brightest along its top
    quadStrip(t => [at(t, so + side * 0.02, deckY(t) - 0.5), at(t, so + side * 0.02, deckY(t) + 0.05)], N, [0.55, 1.5]);
    // posts from the deck up to the rib, every so often along the span
    for (let k = 1; k < 14; k++) {
      const t = k / 14, top = archY(t) - 0.28, bot = deckY(t) + 0.05;
      if (top - bot < 0.12) continue;
      for (const s of [so, si]) {
        const d = side * 0.0;
        const p0 = at(t - 0.006, s + d, bot), p1 = at(t + 0.006, s + d, bot), p2 = at(t + 0.006, s + d, top), p3 = at(t - 0.006, s + d, top);
        const b0 = pos.length / 3; pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
        al.push(t, t, t, t); gl.push(0.8, 0.8, 1.3, 1.3); idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('along', new THREE.Float32BufferAttribute(al, 1));
  geo.setAttribute('glow', new THREE.Float32BufferAttribute(gl, 1));
  geo.setIndex(idx);
  root.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uTime }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })));
  // the corner piers with their pairs of lamps, and coloured lights low on the abutments
  const pier = new THREE.BoxGeometry(0.45, 1, 0.45), pm = new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.7, emissive: '#5a5040', emissiveIntensity: 0.9 });
  const lamps = [], low = [];
  for (const t of [0, 1]) for (const side of [1, -1]) {
    const p = at(t, side * HALF, 0); const m = new THREE.Mesh(pier, pm); m.scale.set(1, 1.1, 1); m.position.set(p.x, deckY(t) + 0.5, p.z); root.add(m);
    for (const o of [-0.16, 0.16]) { const q = at(t, side * HALF + o, deckY(t) + 1.45); lamps.push(q.x, q.y, q.z); }
    const w = at(t + (t ? -0.06 : 0.06), side * (HALF + 0.05), 0.3); low.push(w.x, w.y, w.z);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  root.add(new THREE.Points(lg, new THREE.PointsMaterial({ color: '#fff0c8', size: 0.2 })));
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(low, 3));
  root.add(new THREE.Points(wg, new THREE.PointsMaterial({ color: '#d84cff', size: 0.45 })));
  return { root, update: t => { uTime.value = t; } };
}
