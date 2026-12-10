// Spectra, Marina Bay Sands' nightly light show, tamed: lasers beam down from the top of the three towers over
// the bay, fanning slowly back and forth in a kaleidoscope of colour, and the ArtScience Museum's curved petals
// catch the colour across the water. In the scene it runs for half a minute every two and a half minutes.
import * as THREE from 'three';

const PERIOD = 150, SHOW = 30, START = 20;
const COLS = ['#3cff6a', '#5ae8ff', '#f4f4ff', '#ff4ad8', '#7a6aff'].map(c => new THREE.Color(c));

export function spectra(museum) {
  const root = new THREE.Group(); root.name = 'spectra';
  // a beam: two crossed thin strips from its origin (z = 0) to its end (z = 1), brightest at the source
  const strip = (rot) => {
    const g = new THREE.PlaneGeometry(1, 1, 1, 8); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2); g.rotateZ(rot);
    const fade = new Float32Array(g.attributes.position.count);
    for (let i = 0; i < fade.length; i++) fade[i] = 1 - 0.75 * g.attributes.position.getZ(i);
    g.setAttribute('fade', new THREE.BufferAttribute(fade, 1)); return g;
  };
  const geos = [strip(0), strip(Math.PI / 2)];
  const beams = [];
  const origins = [-21, 0, 21].map(x => new THREE.Vector3(x, 42.4, -8.5));
  origins.forEach((o, ti) => {
    for (let j = 0; j < 4; j++) {
      const u = { uCol: { value: new THREE.Color() }, uA: { value: 0 } };
      const mat = new THREE.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: 'attribute float fade; varying float vF; varying vec2 vU; void main(){ vF = fade; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vF; varying vec2 vU; void main(){ float core = 1. - abs(vU.x - .5) * 2.; gl_FragColor = vec4(uCol * uA * vF * core * core, 1.); }',
      });
      const b = new THREE.Group();
      for (const g of geos) b.add(new THREE.Mesh(g, mat));
      b.position.copy(o); b.visible = false; root.add(b);
      beams.push({ b, u, ti, j });
    }
  });
  const skin = museum?.userData?.skin, baseE = skin?.emissive.clone(), baseI = skin?.emissiveIntensity ?? 0;
  const tgt = new THREE.Vector3(), col = new THREE.Color();
  return {
    root,
    update(t) {
      const s = ((t - START) % PERIOD + PERIOD) % PERIOD;
      const env = s > SHOW ? 0 : Math.min(1, s / 3) * Math.min(1, (SHOW - s) / 3);
      const q = (t / 6) % COLS.length, i0 = Math.floor(q), f = q - i0;
      col.copy(COLS[i0]).lerp(COLS[(i0 + 1) % COLS.length], f * f * (3 - 2 * f));
      for (const { b, u, ti, j } of beams) {
        b.visible = env > 0.001;
        if (!b.visible) continue;
        // each tower's fan sweeps slowly across the bay, the beams spread out within it
        const a = (j - 1.5) * 0.16 + 0.35 * Math.sin(t * 0.25 + ti * 2.1);
        const reach = 95 + 25 * Math.sin(t * 0.17 + j);
        tgt.set(b.position.x + Math.sin(a) * reach, 1.2 + 4 * Math.sin(t * 0.3 + j + ti), b.position.z + Math.cos(a) * reach);
        const len = tgt.distanceTo(b.position);
        b.lookAt(tgt); b.scale.set(0.16, 0.16, len);
        u.uCol.value.copy(col); u.uA.value = env * 0.55;
      }
      if (skin) {   // the museum's petals catch the show's colours across the water
        skin.emissive.copy(baseE).lerp(col, env * 0.6);
        skin.emissiveIntensity = baseI * (1 + env * 1.2);
      }
    },
  };
}
