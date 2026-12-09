// The ground at night, painted once at load from the real map: asphalt roads with their lane lines, pavements
// round every building, lawns and parks, promenades, and a warm pool of light under every street lamp.
// Beyond the painted area (the far city) the shader makes up the same kind of ground, with lamps scattered on it.
import * as THREE from 'three';
import { MAP } from './osmcity.js';

const X0 = -360, Z0 = -260, SPAN = 720, N = 2048;   // the painted area, in scene units, and its size in pixels
const px = u => (u / SPAN) * N;
const P = (x, z) => [px(x - X0), px(z - Z0)];

function paint() {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const pairs = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
  const poly = (pts, close = true) => { g.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = P(x, z); i ? g.lineTo(u, v) : g.moveTo(u, v); }); if (close) g.closePath(); };

  // paving everywhere to start with: grey granite, a little warm
  g.fillStyle = '#26262c'; g.fillRect(0, 0, N, N);
  // parks and lawns (from the map, when it has them), else grass round the trees
  const lawn = '#1b2a1f';
  for (const [kind, ...rings] of MAP.parks || []) {
    g.fillStyle = kind === 1 ? '#203325' : kind === 2 ? '#1e2b2e' : kind === 3 ? '#232c22' : lawn;
    g.beginPath();
    for (const r of rings) pairs(r).forEach(([x, z], i) => { const [u, v] = P(x, z); i ? g.lineTo(u, v) : g.moveTo(u, v); });
    g.fill('evenodd');
  }
  g.fillStyle = lawn;
  for (let i = 0; i < MAP.trees.length; i += 2) { const [u, v] = P(MAP.trees[i], MAP.trees[i + 1]); g.beginPath(); g.arc(u, v, px(2.6), 0, Math.PI * 2); g.fill(); }
  // pavements round the buildings: a lighter band along every wall
  g.lineJoin = 'round';
  g.strokeStyle = '#34333a'; g.lineWidth = px(2.2);
  for (const b of MAP.b) { poly(pairs(b[4])); g.stroke(); }
  g.fillStyle = '#1c1c21';
  for (const b of MAP.b) { poly(pairs(b[4])); g.fill(); }
  // footpaths, promenades and plazas (from the map, when it has them)
  for (const [kind, w, flat] of MAP.paths || []) {
    g.strokeStyle = kind === 1 ? '#3a3636' : '#302f35'; g.lineWidth = px(w); g.lineCap = 'round';
    poly(pairs(flat), false); g.stroke();
  }
  // the roads: kerb, asphalt, then the lane lines
  const roads = (MAP.traffic || []).map(([cls, lanes, one, flat]) => {
    const pts = []; for (let i = 0; i < flat.length; i += 3) pts.push([flat[i], flat[i + 2]]);
    return { cls, w: Math.max(1.1, lanes * 0.62) * (one ? 1 : 1) + (cls === 0 ? 0.4 : 0), pts, one, lanes, high: flat[1] > 1.2 };
  }).filter(r => !r.high);
  g.lineCap = 'round';
  g.strokeStyle = '#3a3a40'; for (const r of roads) { g.lineWidth = px(r.w + 0.5); poly(r.pts, false); g.stroke(); }
  g.strokeStyle = '#141519'; for (const r of roads) { g.lineWidth = px(r.w); poly(r.pts, false); g.stroke(); }
  g.lineCap = 'butt';
  g.strokeStyle = 'rgba(205,200,190,0.55)'; g.lineWidth = Math.max(1, px(0.12)); g.setLineDash([px(1.1), px(1.6)]);
  for (const r of roads) if (r.lanes > 1 && r.cls < 3) { poly(r.pts, false); g.stroke(); }
  g.setLineDash([]);
  g.strokeStyle = 'rgba(214,170,60,0.5)';   // the yellow edge lines
  for (const r of roads) if (r.one && r.cls < 2) for (const s of [1, -1]) {
    g.beginPath();
    r.pts.forEach(([x, z], i) => {
      const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(r.pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, o = (r.w / 2 - 0.2) * s;
      const [u, v] = P(x + (dz / l) * o, z - (dx / l) * o); i ? g.lineTo(u, v) : g.moveTo(u, v);
    });
    g.stroke();
  }
  // light: warm sodium pools along the roads, whiter under the street and promenade lamps
  g.globalCompositeOperation = 'lighter';
  const glow = (x, z, r, rgb, a) => {
    const [u, v] = P(x, z), R = px(r), gr = g.createRadialGradient(u, v, 0, u, v, R);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.45, `rgba(${rgb},${a * 0.45})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(u - R, v - R, R * 2, R * 2);
  };
  for (const r of roads) {
    if (r.cls > 2) continue;
    let run = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      for (; run < L; run += 5.5) {
        const t = run / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t, side = ((run * 7) | 0) % 2 ? 1 : -1;
        const nx = (bz - az) / L, nz = -(bx - ax) / L;
        glow(x + nx * side * r.w * 0.5, z + nz * side * r.w * 0.5, 4.2, '255,160,80', 0.22);
      }
      run -= L;
    }
  }
  for (let i = 0; i < MAP.streets.length; i += 2) glow(MAP.streets[i], MAP.streets[i + 1], 3.2, '255,196,130', 0.2);
  for (let i = 0; i < MAP.lamps.length; i += 2) glow(MAP.lamps[i], MAP.lamps[i + 1], 2.4, '255,214,160', 0.26);
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

export function groundMaterial() {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, region: { value: new THREE.Vector3(X0, Z0, SPAN) } }]),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      varying vec3 vW;
      void main() {
        vW = (modelMatrix * vec4(position, 1.)).xyz;
        vec4 mvPosition = viewMatrix * vec4(vW, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform vec3 region;
      varying vec3 vW;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main() {
        vec2 uv = (vW.xz - region.xy) / region.z;
        vec3 painted = texture2D(map, uv).rgb;
        // beyond the painted map: city ground with a lamp now and then
        vec2 cell = floor(vW.xz / 7.), f = fract(vW.xz / 7.) - 0.5;
        float lamp = step(0.55, h(cell)) * smoothstep(0.5, 0.0, length(f));
        vec3 far = vec3(0.016, 0.016, 0.02) + vec3(0.22, 0.12, 0.05) * lamp * lamp;
        float inside = smoothstep(0., 0.03, min(min(uv.x, uv.y), min(1. - uv.x, 1. - uv.y)));
        vec3 col = mix(far, painted, inside);
        // paving slabs, close up
        vec2 q = fract(vW.xz / 0.6);
        float joint = 1. - 0.12 * (step(q.x, 0.06) + step(q.y, 0.06));
        float d = length(cameraPosition - vW);
        col *= mix(joint, 1., smoothstep(10., 40., d));
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

let painted = null;
export function groundTexture() { return painted || (painted = paint()); }
