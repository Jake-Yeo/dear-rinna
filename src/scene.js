// Marina Bay at night, seen from the Esplanade side of the bay.
// Scale: 1 unit = 5 metres. The camera looks south-east across the water at Marina Bay Sands.
import { gardenLakes } from './lakes.js';
import { jubileeBridge } from './jubilee.js';
import { elginBridge } from './elgin.js';
import { spectra } from './spectra.js';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { artScienceMuseum } from './museum.js';
import { civicDistrict } from './civic.js';
import { bayfront } from './bayfront.js';
import landscape from './data/landscape.json';
import { createShore, createForeground } from './shore.js';
import { makeMBS as buildMBS } from './mbs.js';
import { makeOsmCity, MAP } from './osmcity.js';
import { boatQuay } from './shophouses.js';
import { createGrove } from './supertrees.js';
import { createTraffic } from './traffic.js';
import { localLights } from './local-lights.js';
import { singaporeFlyer } from './flyer.js';
import { makeMerlionPark } from './merlion.js';

// deterministic randomness, so the skyline is the same on every visit
let S = 20261207;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);
const V3 = (x, z) => new THREE.Vector3(x, 0, z);

// ─────────────────────────────── textures ───────────────────────────────
// Window lights for an emissive map: black = dark glass, colour = lit room.
function facade({ cols = 24, rows = 64, lit = 0.45, warm = 0.6, full = 0.12, dark = 0.12, fx = 0.86, fy = 0.58, w = 512, h = 1024, ambient = 0.035, bands = 0 }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.fillStyle = `rgba(255,190,140,${ambient})`; g.fillRect(4, 4, w - 4, h - 4);   // faint interior glow everywhere
  const cw = w / cols, ch = h / rows;
  for (let y = 0; y < rows; y++) {
    const r = rnd();
    const p = r < full ? 0.93 : r < full + dark ? 0.04 : lit * R(0.55, 1.3);
    const rowWarm = rnd() < warm;
    for (let x = 0; x < cols; x++) {
      if (rnd() > p) continue;
      const b = R(0.45, 1);
      const isWarm = rnd() < (rowWarm ? 0.85 : 0.2);
      const tv = rnd() < 0.015;
      g.fillStyle = tv ? `hsla(205,70%,70%,${b})` : isWarm ? `hsla(${R(30, 42)},${R(75, 95)}%,${R(66, 80)}%,${b})` : `hsla(${R(205, 220)},${R(25, 45)}%,${R(84, 94)}%,${b})`;
      g.fillRect(x * cw + cw * (1 - fx) / 2, y * ch + ch * (1 - fy) / 2, cw * fx, ch * fy);
    }
    if (bands && y % bands === 0) { g.fillStyle = 'rgba(255,240,220,.35)'; g.fillRect(0, y * ch, w, 1.5); }
  }
  g.fillStyle = '#000'; g.fillRect(0, 0, 4, 4);   // reserved dark texel for roofs
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let glowTexture;
const GLOW = () => glowTexture ??= radialTexture([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);

// ─────────────────────────────── sky ───────────────────────────────
// Humid tropical night: low clouds lit orange-grey from below by the city, a hazy moon.
const MOON_DIR = new THREE.Vector3(-0.45, 0.42, -0.79).normalize();
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, moonDir: { value: MOON_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `
      varying vec3 vDir; uniform float time; uniform vec3 moonDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);   // quintic: no grid creases
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        // base sky: deep slate overhead, warm sodium haze near the horizon
        vec3 zen = vec3(0.0006,0.0012,0.0045), mid = vec3(0.0018,0.0035,0.012), low = vec3(0.006,0.010,0.028), hor = vec3(0.008,0.011,0.019);   // a real night: near-black above, a dull sodium glow low down
        vec3 c = mix(hor, low, smoothstep(-0.015, 0.15, y));
        c = mix(c, mid, smoothstep(0.04, 0.22, y));
        c = mix(c, zen, smoothstep(0.2, 0.75, y));
        // clouds on a plane above the city
        float cov = 0.;
        if (y > 0.) {
          vec2 uv = d.xz / (max(y, 0.02) + 0.08) * 0.9;
          float cl = fbm(uv * 0.9 + vec2(time*0.006, time*0.0035));
          cov = smoothstep(0.42, 0.78, cl) * smoothstep(0.0, 0.09, y);
          if (cov > 0.) {
            float under = 1. - smoothstep(0.3, 0.55, y);            // lower clouds catch more city light
            vec3 cloud = mix(vec3(0.004,0.006,0.012), vec3(0.067,0.056,0.046), under * 0.9);   // lit from below by the city: a dull orange-grey, as in photos
            cloud *= 0.75 + 0.5*fbm(uv*2.3 - time*0.01);
            c = mix(c, cloud, cov * 0.28);
          }
        }
        // moon behind thin cloud: soft halo, disc dimmed by cover
        float m = max(dot(d, moonDir), 0.);
        float disc = smoothstep(0.999978, 0.999994, m);
        c += vec3(0.55,0.54,0.5) * disc * (1. - cov*0.75);
        c += vec3(0.04,0.04,0.036) * pow(m, 400.) * (1. - cov*0.4) + vec3(0.008,0.008,0.007) * pow(m, 30.) * (0.5 + cov);
        // a few stars in the clear patches high up
        // Each star is a round point a pixel or two across, at a random spot in its cell (not the cell itself, which
        // the sky's projection stretches into dashes), with its own brightness and a slight warm or cool tint.
        if (y > 0.2) {
          vec2 q = d.xz / (y + 0.35) * 140.;
          vec2 cell = floor(q), f = fract(q);
          vec2 o = vec2(h(cell + 1.7), h(cell + 9.1)) * 0.7 + 0.15;
          vec2 px = max(fwidth(q), vec2(1e-5));
          float r = length((f - o) / px);
          float mag = h(cell + 4.4);
          float on = step(0.986, h(cell));
          float st = on * (1. - smoothstep(0.35, 1.3 + 0.6 * mag, r)) * smoothstep(0.2, 0.55, y) * (1. - cov * 0.9);
          vec3 tint = mix(vec3(1., .86, .72), vec3(.78, .86, 1.), h(cell + 6.6));
          c += tint * st * (0.08 + 0.32 * mag * mag) * (0.8 + 0.2 * sin(time * 1.7 + h(cell + 3.) * 40.));   // (a city sky shows few stars)
        }
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

// ─────────────────────────────── water ───────────────────────────────
function makeWater(renderer) {
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  const shader = {
    name: 'MarinaBayWater',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
      void main(){ vUv = textureMatrix*vec4(position,1.); vWorld = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec4 vUv; varying vec3 vWorld;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);   // quintic: no grid creases
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      // the surface: overlapping wave trains (each a different length, direction and speed) and a fine chop on top;
      // returns the slope, from which the normal comes
      vec2 waves(vec2 p, float detail, float fp){
        vec2 sl = vec2(0.);
        // direction, wavenumber (per unit), amplitude, speed
        const int NW = 9;
        vec4 W[NW];
        W[0] = vec4(normalize(vec2( 1.0, 0.35)), 1.15, 0.050); W[1] = vec4(normalize(vec2( 0.7, 1.0)), 1.6, 0.034);
        W[2] = vec4(normalize(vec2(-0.4, 1.0)), 2.3, 0.024);   W[3] = vec4(normalize(vec2( 1.0,-0.6)), 3.1, 0.017);
        W[4] = vec4(normalize(vec2( 0.2, 1.0)), 4.4, 0.012);   W[5] = vec4(normalize(vec2(-1.0, 0.3)), 6.0, 0.008);
        W[6] = vec4(normalize(vec2( 0.9, 0.9)), 8.3, 0.0056);  W[7] = vec4(normalize(vec2(-0.6,-1.0)), 11.5, 0.004);
        W[8] = vec4(normalize(vec2( 1.0, 0.1)), 15.0, 0.003);
        for (int i = 0; i < NW; i++){
          float k = W[i].z, a = W[i].w;
          // a wave shorter than a few pixels can't be drawn without moiré: fade it by the pixel's footprint
          float fade = 1. - smoothstep(0.25, 0.7, k * fp);
          float ph = dot(W[i].xy, p) * k + time * sqrt(9.8 * k) * 0.55 + float(i) * 1.7;
          sl += W[i].xy * (a * k * cos(ph) * fade);
        }
        // chop: fine wind ripples in three rotated, drifting octaves; each fades before it is smaller than a pixel
        float e = 0.08; mat2 R = mat2(0.8, -0.6, 0.6, 0.8); vec2 q = p * 3.2; float amp = 0.2;
        for (int o = 0; o < 3; o++){
          q = R * q * 1.87 + vec2(time * (0.45 + 0.2 * float(o)), time * 0.3);
          float fo = 1. - smoothstep(0.12, 0.4, fp * 3.2 * pow(1.87, float(o + 1)));
          sl += vec2(n(q + vec2(e,0.)) - n(q - vec2(e,0.)), n(q + vec2(0.,e)) - n(q - vec2(0.,e))) / (2. * e) * amp * fo * 0.12;
          amp *= 0.62;
        }
        return sl;
      }
      void main(){
        vec2 p = vWorld.xz;
        float dist = length(vWorld.xz - cameraPosition.xz);
        float detail = 1. - smoothstep(25., 180., dist);
        float fp = length(fwidth(p));   // world units covered by this pixel
        vec2 sl = waves(p, detail, fp) * (0.55 + 0.45 * (1. - smoothstep(120., 700., dist)));
        vec3 N = normalize(vec3(-sl.x, 1., -sl.y));
        vec3 V = normalize(cameraPosition - vWorld);
        // the mirror image, bent by the waves; tall lights smear into long vertical streaks as on real water
        vec4 uv = vUv;
        vec3 delta = reflect(-V,N)-reflect(-V,vec3(0.,1.,0.));
        vec2 bend = (mat3(viewMatrix)*delta).xy;
        uv.xy += clamp(bend,vec2(-.27),vec2(.27)) * vec2(.075,.13) * uv.w;
        vec3 refl = vec3(0.); float wsum = 0.;
        for (int i=0;i<9;i++){ float o = float(i-4); float w = exp(-o*o/10.); vec4 u = uv; u.y += o*.0038*uv.w*(.55+detail*.65); u.x += o*.0006*bend.x*uv.w; refl += texture2DProj(tDiffuse, u).rgb * w; wsum += w; }
        refl /= wsum;
        float fres = 0.02 + 0.98*pow(1. - clamp(dot(N, V), 0., 1.), 5.);
        vec3 deep = vec3(0.003, 0.009, 0.014);
        // the night sky's faint glow on the water where the mirror shows only darkness, brighter at grazing angles
        deep += vec3(0.004, 0.0065, 0.011) * (0.25 + 0.75 * smoothstep(0., .25, fres));
        vec3 c = mix(deep, refl, clamp(fres * 1.15 + 0.08, 0., 1.));
        c = mix(c, vec3(0.0022,0.0026,0.0045), smoothstep(500., 2600., dist));
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const water = new Reflector(new THREE.PlaneGeometry(6000, 6000), {
    textureWidth: Math.max(512, size.x * 0.6), textureHeight: Math.max(512, size.y * 0.6),
    clipBias: 0.002, shader, multisample: 0,
  });
  // The water shader samples only the resolved color. Keep depth testing in the mirror.
  water.getRenderTarget().resolveDepthBuffer = false;
  water.rotation.x = -Math.PI / 2;
  return water;
}

// ─────────────────────────────── buildings ───────────────────────────────
// A box whose window texture keeps the same scale on every face (texW × texH world units per tile).
function boxGeo(x, z, w, d, h, texW, texH, y0 = 0) {
  const b = new THREE.BoxGeometry(w, h, d);
  const uv = b.attributes.uv, nrm = b.attributes.normal;
  const uo = R(0, 1), vo = R(0, 1);
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nrm.getY(i)) > 0.5) { uv.setXY(i, 0.002, 0.998); continue; }
    const side = Math.abs(nrm.getX(i)) > 0.5 ? d : w;
    uv.setXY(i, uv.getX(i) * side / texW + uo, uv.getY(i) * h / texH + vo);
  }
  b.translate(x, y0 + h / 2, z);
  return b;
}

function glassMat(map, { color = '#0d1320', intensity = 0.9, rough = 0.18, metal = 0.85 } = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: intensity, envMapIntensity: 1.1 });
}

function makeDistrict(list, mat, texW, texH) {
  const geos = [], tops = [], crowns = [];
  for (const t of list) {
    let y = 0;
    t.tiers.forEach(([w, d, h], i) => {
      geos.push(boxGeo(t.x, t.z, w, d, h, texW, texH, y));
      y += h;
      if (i === t.tiers.length - 1) {
        if (t.crown) crowns.push({ x: t.x, z: t.z, w, d, y });
        if (y > 28) tops.push(t.x - w / 2 + 0.3, y + 0.3, t.z + d / 2, t.x + w / 2 - 0.3, y + 0.3, t.z + d / 2);
      }
    });
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeGeometries(geos), mat));
  // lit crowns: thin bright frames on the tops of signature towers
  if (crowns.length) {
    const pts = [];
    for (const c of crowns) {
      const hw = c.w / 2, hd = c.d / 2, y = c.y - 0.15;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4];
        pts.push(new THREE.Vector3(c.x + a[0], y, c.z + a[1]), new THREE.Vector3(c.x + b[0], y, c.z + b[1]));
        pts.push(new THREE.Vector3(c.x + a[0], y - 1.2, c.z + a[1]), new THREE.Vector3(c.x + b[0], y - 1.2, c.z + b[1]));
      }
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#e8eef8' })));
  }
  const red = new THREE.BufferGeometry(); red.setAttribute('position', new THREE.Float32BufferAttribute(tops, 3));
  const redPts = new THREE.Points(red, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.5, transparent: true }));
  g.add(redPts);
  g.userData.red = redPts;
  return g;
}

// ── Marina Bay Sands: three towers, two legs each, and the SkyPark across the top
function makeMBS() {
  const g = new THREE.Group();
  const H = 39;
  const tex = facade({ cols: 30, rows: 110, lit: 0.62, warm: 0.97, full: 0.08, dark: 0.06, fx: 0.94, fy: 0.42, ambient: 0.05 });
  const texW = 30 * 0.34, texH = 110 * 0.64;   // ~1.7 m rooms, ~3.2 m floors
  const towers = new THREE.Group(); g.add(towers);
  [-22, 0, 22].forEach((x, i) => {
    // front profile: straight east leg, curving west leg, inverted-V gap at the base
    const s = new THREE.Shape();
    s.moveTo(-3.7, 0); s.lineTo(-0.5, 0); s.lineTo(0.55, 15.5); s.lineTo(1.9, 0); s.lineTo(6.2, 0);
    s.bezierCurveTo(5.0, 10, 4.0, 24, 3.7, H); s.lineTo(-3.7, H); s.lineTo(-3.7, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false, curveSegments: 16 });
    geo.translate(-1.2, 0, -2.3);
    const t = tex.clone(); t.needsUpdate = true;
    t.repeat.set(1 / texW, 1 / texH); t.offset.set(i * 0.31, i * 0.17);
    const mat = new THREE.MeshStandardMaterial({ color: '#141a26', metalness: 0.7, roughness: 0.28, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 1.15, envMapIntensity: 1 });
    const m = new THREE.Mesh(geo, mat); m.position.x = x;
    towers.add(m);
    // lit vertical edges of each tower
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.12, H - 1, 0.12), new THREE.MeshBasicMaterial({ color: '#f3e2c0' }));
    edge.position.set(x - 4.9, H / 2, 2.35); towers.add(edge);
  });

  // SkyPark: long ship-shaped deck with a cantilever past the north tower
  const b = new THREE.Shape();
  b.moveTo(-29, 41.7); b.lineTo(41, 41.7); b.lineTo(41, 41.25);
  b.bezierCurveTo(30, 40.5, 14, 39.7, 0, 39.65); b.bezierCurveTo(-14, 39.7, -24, 40.2, -29, 40.9); b.lineTo(-29, 41.7);
  const deckGeo = new THREE.ExtrudeGeometry(b, { depth: 7.4, bevelEnabled: false, curveSegments: 40 });
  deckGeo.translate(0, 0, -3.7);
  g.add(new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({ color: '#1f2633', metalness: 0.5, roughness: 0.45, emissive: '#1c2232', envMapIntensity: 0.8 })));
  // underside LED line and a soft wash of light beneath the hull
  const hull = new THREE.Path();
  hull.moveTo(41, 41.25); hull.bezierCurveTo(30, 40.5, 14, 39.7, 0, 39.65); hull.bezierCurveTo(-14, 39.7, -24, 40.2, -29, 40.9);
  const hp = hull.getPoints(120);
  const hullLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(hp.map(p => new THREE.Vector3(p.x, p.y - 0.05, 3.72))), new THREE.LineBasicMaterial({ color: '#dfeaff' }));
  g.add(hullLine);
  const topLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-29, 41.72, 3.72), new THREE.Vector3(41, 41.72, 3.72)]), new THREE.LineBasicMaterial({ color: '#7f8aa0' }));
  g.add(topLine);
  // rooftop: palm silhouettes, pool glow, observation deck lights
  const palms = [];
  for (let x = -27; x < 39; x += R(1.6, 2.6)) { const c = new THREE.ConeGeometry(R(0.35, 0.6), R(0.9, 1.5), 5); c.translate(x, 41.7 + 0.6, R(-2.8, 2.8)); palms.push(c); }
  g.add(new THREE.Mesh(mergeGeometries(palms), new THREE.MeshBasicMaterial({ color: '#0b0f14' })));
  const pool = new THREE.Mesh(new THREE.BoxGeometry(30, 0.12, 0.35), new THREE.MeshBasicMaterial({ color: '#2d6c7c' }));
  pool.position.set(-8, 41.78, 3.4); g.add(pool);
  const deckPts = [];
  for (let x = -28.5; x <= 40.5; x += 0.75) deckPts.push(x, 41.85, 3.6);
  const dp = new THREE.BufferGeometry(); dp.setAttribute('position', new THREE.Float32BufferAttribute(deckPts, 3));
  g.add(new THREE.Points(dp, new THREE.PointsMaterial({ color: '#ffd9a3', size: 0.22 })));
  // aviation lights on the deck corners
  const av = new THREE.BufferGeometry(); av.setAttribute('position', new THREE.Float32BufferAttribute([-28.8, 42.1, 3.5, 40.8, 42.1, 3.5, 6, 42.1, 3.5], 3));
  const avPts = new THREE.Points(av, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true }));
  g.add(avPts);

  // The Shoppes podium along the water: low, wide, warmly lit
  const podTex = facade({ cols: 64, rows: 6, lit: 0.85, warm: 1, full: 0.4, dark: 0, fx: 0.96, fy: 0.75, w: 1024, h: 128, ambient: 0.12 });
  
  const pod = new THREE.Mesh(new THREE.BoxGeometry(70, 2.6, 12), new THREE.MeshStandardMaterial({ color: '#1a1d24', roughness: 0.4, metalness: 0.5, emissive: '#ffffff', emissiveMap: podTex, emissiveIntensity: 0.55 }));
  const pu = pod.geometry.attributes.uv, pn = pod.geometry.attributes.normal;
  for (let i = 0; i < pu.count; i++) if (Math.abs(pn.getY(i)) > 0.5) pu.setXY(i, 0.002, 0.998);
  pod.position.set(6, 1.3 + 0.75, 10); g.add(pod);
  // waterfront promenade lamps in front of the podium

  g.position.set(0, 0, -12);
  g.userData.av = avPts;
  g.userData.towers = towers;
  g.userData.facade = tex;
  return g;
}

// ── Supertree: funnel canopy of steel lattice
function makeSupertree(h, hue) {
  const g = new THREE.Group();
  const prof = [[0.55, 0], [0.42, 1.5], [0.34, h * 0.5], [0.5, h * 0.8], [1.1, h * 0.93], [1.5, h * 0.97]].map(([r, y]) => new THREE.Vector2(r, y));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 12), new THREE.MeshStandardMaterial({ color: '#202a26', roughness: 0.8, emissive: '#0a0e0c' })));
  const R0 = h * 0.3, pts = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * 1.1, h * 0.92, Math.sin(a) * 1.1), new THREE.Vector3(Math.cos(a) * R0, h * 1.03, Math.sin(a) * R0));
  }
  for (const [rr, yy] of [[R0, h * 1.03], [R0 * 0.68, h * 0.99]]) {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, b2 = ((i + 1) / 40) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr), new THREE.Vector3(Math.cos(b2) * rr, yy, Math.sin(b2) * rr));
    }
  }
  for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) {
    const a = (i / 8) * Math.PI * 2 + k * 0.25, y1 = (k / 8) * h * 0.9, y2 = ((k + 1) / 8) * h * 0.9;
    const r1 = 0.6 + (y1 > h * 0.75 ? (y1 - h * 0.75) * 0.25 : 0), r2 = 0.6 + (y2 > h * 0.75 ? (y2 - h * 0.75) * 0.25 : 0);
    pts.push(new THREE.Vector3(Math.cos(a) * r1, y1, Math.sin(a) * r1), new THREE.Vector3(Math.cos(a + 0.25) * r2, y2, Math.sin(a + 0.25) * r2));
  }
  const mat = new THREE.LineBasicMaterial({ color: new THREE.Color().setHSL(hue, 0.55, 0.55) });
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat));
  g.userData = { mat, hue };
  return g;
}

// ── Gardens by the Bay conservatories: two low glass shells
// The Gardens' conservatories, from photos: not domes but two leaning glass shells, like seashells lying on the
// ground: low at one end, swelling to a high crown near the other, with white steel arches thrown across them at
// intervals and a fine glass grid between. At night the arches glow white and the planting shows warm inside.
// L: half-length, W: half-width, H: crown height, peak: where along the length the crown is (-1…1)
function makeDome(L, W, H, peak = 0.35, cloud = false) {
  const g = new THREE.Group();
  const halfW = u => W * Math.pow(Math.max(0, 1 - u * u), 0.42) * (1 + 0.12 * u);       // footprint: broader at the high end
  const crown = u => H * Math.pow(Math.max(0, 1 - Math.pow((u - peak) / (1 + Math.sign(u - peak) * peak), 2)), 0.55);
  const P = (u, v) => {   // u along (-1…1), v across (-1…1)
    const w = halfW(u), h = crown(u);
    return new THREE.Vector3(u * L, h * Math.pow(Math.max(0, 1 - v * v), 0.62), v * w);
  };
  // the glass skin
  const NU = 64, NV = 32, pos = [], idx = [];
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const q = P(-1 + 2 * i / NU, -1 + 2 * j / NV); pos.push(q.x, q.y, q.z); }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a0 = i * (NV + 1) + j; idx.push(a0, a0 + 1, a0 + NV + 1, a0 + 1, a0 + NV + 2, a0 + NV + 1); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
  const glass = new THREE.MeshStandardMaterial({ color: '#1a2630', metalness: 0.6, roughness: 0.12, emissive: cloud ? '#3a6a58' : '#5a5a40', emissiveIntensity: 0.35, transparent: true, opacity: 0.62, depthWrite: false, envMapIntensity: 1.4, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(sg, glass));
  // the arches: white steel, lit, thrown across the shell at intervals; and the lighter glazing grid between
  const arches = [], grid = [];
  const NA = cloud ? 9 : 13;
  for (let k = 1; k < NA; k++) {
    const u = -1 + 2 * k / NA;
    const pts = []; for (let j = 0; j <= 40; j++) pts.push(P(u, -1 + 2 * j / 40));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, cloud ? 0.11 : 0.13, 5, false);
    arches.push(tube);
  }
  for (let j = 1; j < 12; j++) { const v = -1 + 2 * j / 12; for (let i = 0; i < NU; i++) { const a0 = P(-1 + 2 * i / NU, v), b0 = P(-1 + 2 * (i + 1) / NU, v); grid.push(a0.x * 1.003, a0.y * 1.006 + 0.03, a0.z * 1.006, b0.x * 1.003, b0.y * 1.006 + 0.03, b0.z * 1.006); } }
  for (let i = 0; i <= 40; i++) { const u = -1 + 2 * i / 40; for (let j = 0; j < NV; j++) { const a0 = P(u, -1 + 2 * j / NV), b0 = P(u, -1 + 2 * (j + 1) / NV); grid.push(a0.x * 1.003, a0.y * 1.006 + 0.03, a0.z * 1.006, b0.x * 1.003, b0.y * 1.006 + 0.03, b0.z * 1.006); } }
  g.add(new THREE.Mesh(mergeGeometries(arches), new THREE.MeshStandardMaterial({ color: '#e8eef2', emissive: '#cfe0ea', emissiveIntensity: 0.75, roughness: 0.4, metalness: 0.3 })));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#8fa7b8', transparent: true, opacity: 0.35 })));
  // inside: planting and its lights glowing through
  const pts = [], col = [], c = new THREE.Color();
  for (let i = 0; i < 900; i++) {
    const u = rnd() * 2 - 1, v = (rnd() * 2 - 1) * 0.85, q = P(u, v);
    const y = cloud ? q.y * (0.2 + 0.7 * rnd()) : 0.25 + rnd() * Math.min(1.4, q.y * 0.5);
    c.set(cloud ? (rnd() < 0.75 ? '#5fc07a' : '#d4f0e0') : (rnd() < 0.4 ? '#ff9a6a' : rnd() < 0.5 ? '#ffd36a' : rnd() < 0.5 ? '#ff7ab0' : '#9ad07a'));
    pts.push(q.x * 0.92, y, q.z * 0.92); col.push(c.r, c.g, c.b);
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.28, vertexColors: true })));
  if (cloud) {   // the Cloud Mountain, planted, with its waterfall
    const m = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.18, W * 0.3, H * 0.82, 12), new THREE.MeshStandardMaterial({ color: '#244a30', emissive: '#2c5a3c', emissiveIntensity: 0.5, roughness: 0.9 }));
    m.position.set(peak * L, H * 0.41, 0); g.add(m);
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(0.7, H * 0.75), new THREE.MeshBasicMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.8 }));
    wf.position.set(peak * L + W * 0.2, H * 0.4, W * 0.2); wf.rotation.y = 0.6; g.add(wf);
  }
  return g;
}

// ── Esplanade: the two "durian" domes
function makeDurians() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#5b5a58'; x.fillRect(0, 0, 512, 256);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 48; i++) {
    const px = i * 10.67 + (j % 2) * 5.3, py = j * 16;
    x.fillStyle = `rgb(${120 + rnd() * 40 | 0},${118 + rnd() * 40 | 0},${112 + rnd() * 30 | 0})`;
    x.beginPath(); x.moveTo(px, py + 15); x.lineTo(px + 5.3, py + 1); x.lineTo(px + 10.6, py + 15); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  // at night the light inside shows between the sunshades, warm amber through a silver shell
  const ec = document.createElement('canvas'); ec.width = 512; ec.height = 256;
  const ex = ec.getContext('2d'); ex.fillStyle = '#ffb060'; ex.fillRect(0, 0, 512, 256); ex.fillStyle = '#000000';
  for (let j = 0; j < 16; j++) for (let i = 0; i < 48; i++) { const px = i * 10.67 + (j % 2) * 5.3, py = j * 16; ex.beginPath(); ex.moveTo(px + 1, py + 14.6); ex.lineTo(px + 5.3, py + 1.4); ex.lineTo(px + 9.6, py + 14.6); ex.fill(); ex.beginPath(); ex.moveTo(px + 6.3, py + 1.4); ex.lineTo(px + 15, py + 1.4); ex.lineTo(px + 10.65, py + 14.6); ex.fill(); }
  const et = new THREE.CanvasTexture(ec); et.colorSpace = THREE.SRGBColorSpace; et.wrapS = et.wrapT = THREE.RepeatWrapping; et.repeat.set(2, 2);
  t.wrapT = THREE.RepeatWrapping;
  // From photos: a smooth shell of diagonal steel lattice, diamond panels; in each diamond a flat triangular
  // aluminium sunshade covers the upper half and glass the lower, so at night the warm light inside shows in
  // rows of triangles between silvery shades, crossed by the lattice. Drawn per pixel on the shell (sharp at any
  // distance, averaged where a panel is smaller than a pixel).
  const mat = new THREE.MeshStandardMaterial({ map: t, color: '#ffffff', roughness: 0.42, metalness: 0.55, emissive: '#ffffff', envMapIntensity: 1.2 });
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 gq = vec2(vMapUv.x * 150., vMapUv.y * 40.);
        vec2 dq = vec2(gq.x + gq.y, gq.x - gq.y);
        vec2 fq = max(fwidth(dq), vec2(1e-4));
        vec2 lq = abs(fract(dq + .5) - .5) / fq;
        float member = 1. - smoothstep(.6, 1.6, min(lq.x, lq.y));
        float upper = smoothstep(-.06, .06, fract(dq.x) - fract(dq.y));          // the half under the sunshade
        float far = smoothstep(.25, .6, max(fq.x, fq.y));
        vec2 cellq = floor(dq);
        float vary = fract(sin(dot(cellq, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 shade = vec3(.42, .42, .42) * (.85 + .3 * vary), glassC = vec3(.12, .11, .1), steel = vec3(.78, .76, .7);
        vec3 base = mix(mix(glassC, shade, upper), steel, member);
        diffuseColor.rgb = mix(base, vec3(.5, .48, .45), far);
        float glowK = mix((1. - upper) * (1. - member) * (.75 + .5 * vary) + upper * (1. - member) * .07, .3, far);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // the foyers' warm light through the glass: brightest round the foot, fading up into the crown, as in photos
        totalEmissiveRadiance = vec3(1., .68, .34) * 1.05 * glowK * mix(1.0, .12, smoothstep(.1, .7, vMapUv.y));`);
  };
  const g = new THREE.Group();
  // the sunshades: thousands of triangular aluminium spikes standing out from the glass, which is what makes
  // them look like durians. Each one is a little three-sided pyramid, tipped slightly downwards like the real fins.
  const shadeGeo = new THREE.ConeGeometry(0.5, 1, 3, 1); shadeGeo.translate(0, 0.5, 0);
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#a8a49c', roughness: 0.38, metalness: 0.75, emissive: '#4a3620', emissiveIntensity: 0.35, envMapIntensity: 1.3, flatShading: true });
  const shell = (rx, ry, rz) => {
    // not a ball: a dome with steep sides and a broad, slightly flattened crown
    const P = (u, v) => { const c = Math.pow(Math.cos(v), 0.78), sn = Math.pow(Math.sin(v), 1.12); return new THREE.Vector3(Math.cos(u) * c * rx, sn * ry, Math.sin(u) * c * rz); };
    const geo = new THREE.SphereGeometry(1, 64, 22, 0, Math.PI * 2, 0, Math.PI / 2);
    const a = geo.attributes.position, v3 = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) {
      v3.fromBufferAttribute(a, i);
      const v = Math.asin(Math.min(1, Math.max(0, v3.y))), u = Math.atan2(v3.z, v3.x);
      const q = P(u, v); a.setXYZ(i, q.x, q.y, q.z);
    }
    geo.computeVertexNormals();
    return { geo, P };
  };
  [[0, 0, 12, 7.8, 9], [21, -6, 10, 7, 8]].forEach(([dx, dz, rx, ry, rz]) => {
    const { geo, P } = shell(rx, ry, rz);
    const m = new THREE.Mesh(geo, mat); m.position.set(dx, 0.5, dz); g.add(m);
    // the sunshades themselves: thousands of triangular aluminium fins standing out from the lattice, which is
    // what gives the domes their spiky durian shape and texture from any distance. Rings offset half a step,
    // fewer towards the crown, each fin leaning down over the glass.
    {
      const list = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), M = new THREE.Matrix4();
      const rings = 34;
      for (let k = 0; k < rings; k++) {
        const v = ((k + 0.5) / rings) * Math.PI / 2 * 0.96;
        const circ = 2 * Math.PI * Math.pow(Math.cos(v), 0.78) * (rx + rz) / 2;
        const n = Math.max(6, Math.round(circ / 0.5));
        for (let i = 0; i < n; i++) {
          const u = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
          const p = P(u, v), du = P(u + 0.01, v).sub(p), dv = P(u, v + 0.01).sub(p);
          const nrm = du.clone().cross(dv).normalize(); if (nrm.dot(p) < 0) nrm.negate();
          q.setFromUnitVectors(up, nrm);
          tilt.setFromAxisAngle(du.normalize(), -0.4);
          q.premultiply(tilt);
          const sz = 0.3 + Math.cos(v) * 0.08;
          M.compose(p.multiplyScalar(0.995).add(new THREE.Vector3(dx, 0.5, dz)), q, new THREE.Vector3(sz * 1.2, sz * 0.7, sz * 1.2));
          list.push(M.clone());
        }
      }
      // LEDs on the fin tips over the crown: red at night in photos, sparse on the shoulders, gone lower down
      {
        const pts = [], cols = [], cc = new THREE.Color(), tip = new THREE.Vector3();
        for (let k = 0; k < rings; k++) {
          const v = ((k + 0.5) / rings) * Math.PI / 2 * 0.96, h = v / (Math.PI / 2);
          if (h < 0.28) continue;
          const circ = 2 * Math.PI * Math.pow(Math.cos(v), 0.78) * (rx + rz) / 2, n = Math.max(6, Math.round(circ / 0.5));
          for (let i = 0; i < n; i++) {
            if (Math.random() > Math.min(1, (h - 0.28) * 4)) continue;
            const u = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
            const p = P(u, v), nrm = p.clone().normalize();
            tip.copy(p).addScaledVector(nrm, 0.28).add(new THREE.Vector3(dx, 0.5, dz));
            pts.push(tip.x, tip.y, tip.z);
            cc.set(h > 0.45 ? '#ff2a3c' : '#ff5a40').multiplyScalar(0.8 + Math.random() * 0.5); cols.push(cc.r, cc.g, cc.b);
          }
        }
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        g.add(new THREE.Points(lg, new THREE.PointsMaterial({ size: 0.2, vertexColors: true })));
      }
      const im = new THREE.InstancedMesh(shadeGeo, shadeMat, list.length);
      list.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.computeBoundingSphere();
      g.add(im);
    }
    // the white steel truss ring the shell stands on, with V struts down to the foyer
    const ringMat = new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.5, metalness: 0.3, emissive: '#7a6a58', emissiveIntensity: 0.6 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 96), ringMat); ring.rotation.x = Math.PI / 2; ring.scale.set(rx * 1.01, rz * 1.01, 8); ring.position.set(dx, 1.2, dz); g.add(ring);
    const struts = [];
    for (let i = 0; i < 40; i++) {
      const u0 = i / 40 * Math.PI * 2, u1 = (i + 0.5) / 40 * Math.PI * 2;
      const top = new THREE.Vector3(Math.cos(u0) * rx * 1.01 + dx, 1.2, Math.sin(u0) * rz * 1.01 + dz), bot = new THREE.Vector3(Math.cos(u1) * rx * 0.99 + dx, 0.5, Math.sin(u1) * rz * 0.99 + dz);
      for (const [a, b] of [[top, bot], [new THREE.Vector3(Math.cos(u0 + Math.PI / 20) * rx * 1.01 + dx, 1.2, Math.sin(u0 + Math.PI / 20) * rz * 1.01 + dz), bot]]) {
        const d = b.clone().sub(a), c = new THREE.CylinderGeometry(0.06, 0.06, d.length(), 5);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); struts.push(c);
      }
    }
    g.add(new THREE.Mesh(mergeGeometries(struts), ringMat));
    // the glass foot all round, where the foyers are, glowing
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true), new THREE.MeshBasicMaterial({ color: '#d79a55', side: THREE.DoubleSide }));
    foot.scale.set(rx * 0.995, 0.7, rz * 0.995); foot.position.set(dx, 0.85, dz); g.add(foot);
  });
  return g;
}

// ── bumboats crossing the bay
// The river cruise bumboats, after photos of the boats on the Singapore River: a long, low hull rising to a high
// bow with the traditional painted eye, tyre fenders along its sides, an open saloon of benches and passengers
// under a flat roof, lit by tube lights, with red lanterns along the eaves of the old-style ones, in a few
// liveries, and a warm patch of their light on the water.
const LIVERIES = {
  // dark green hull, red sheer strake, cream roof, red lanterns: the commonest look on the river
  classic: { hull: '#1f3a2c', rail: '#9a2a22', roof: '#e6dfcc', roofE: '#2a2620', wood: '#7a2a22', strip: null, lanterns: true },
  // the water taxis: navy hull, gold strake, teal roof, an LED strip
  taxi:    { hull: '#1c2a44', rail: '#c9a54a', roof: '#3a8a8c', roofE: '#102a2a', wood: '#e0dccf', strip: '#a8d8ff', lanterns: false },
  // ochre strake on green, as in the photo by Elgin Bridge
  green:   { hull: '#24452f', rail: '#c8902f', roof: '#efe8d6', roofE: '#2a2620', wood: '#b8862f', strip: null, lanterns: true },
  // deep red hull, cream strake, red roof, a pink-white LED strip
  cream:   { hull: '#4a1a16', rail: '#e8dcc0', roof: '#b83a2c', roofE: '#3a1210', wood: '#e8dcc0', strip: '#ffd0e0', lanterns: false },
};
const boatTemplates = {};
function makeBoat(livery = 'classic') {
  if (!boatTemplates[livery]) boatTemplates[livery] = buildBoat(LIVERIES[livery]);
  return boatTemplates[livery].clone();
}
function buildBoat(L) {
  // Proportions from photos of the Singapore River boats: about 18 m long and 4 m wide; a long, low hull whose
  // sheer sweeps up into a high, pointed bow; an open cabin (a painted waist-high wall, wooden posts, rows of
  // benches) under a flat roof with a painted fascia. Units here: the boat is about 4.4 long (scaled down after).
  const g = new THREE.Group();
  const col = new THREE.Color();
  const parts = {};   // material key -> [geometries]
  const add = (key, geo, color) => {
    geo = geo.index ? geo.toNonIndexed() : geo;
    if (color) { col.set(color); const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    (parts[key] ||= []).push(geo);
  };
  // ── hull: lofted from stations [x, half-beam at the gunwale, gunwale height, half-beam at the chine]
  const st = [[-2.2, .78, .62, .62], [-1.9, .9, .58, .74], [-1.2, .95, .55, .78], [0, .95, .55, .78], [1.0, .9, .58, .7], [1.6, .72, .68, .48], [2.0, .42, .84, .22], [2.28, .06, 1.0, .02]];
  const P = [], C = [];
  const tri = (a, b, c, tone) => { P.push(...a, ...b, ...c); col.set(tone); for (let i = 0; i < 3; i++) C.push(col.r, col.g, col.b); };
  const quad = (a, b, c, d, tone) => { tri(a, b, c, tone); tri(a, c, d, tone); };
  for (let i = 1; i < st.length; i++) {
    const [xa, wa, ha, ba] = st[i - 1], [xb, wb, hb, bb] = st[i];
    for (const s of [-1, 1]) {
      const A = y => [xa, y, s * (ba + (wa - ba) * Math.min(1, y / ha))], B = y => [xb, y, s * (bb + (wb - bb) * Math.min(1, y / hb))];
      quad([xa, 0, s * ba * .8], [xb, 0, s * bb * .8], B(.04), A(.04), '#141414');                   // bottom
      quad(A(.04), B(.04), B(hb - .17), A(ha - .17), L.hull);                                     // topsides
      quad(A(ha - .17), B(hb - .17), B(hb - .13), A(ha - .13), '#e9e4d6');                         // the thin white line
      quad(A(ha - .13), B(hb - .13), B(hb), A(ha), L.rail);                                       // the coloured sheer strake
      quad(A(ha), B(hb), [xb, hb + .05, s * wb * 1.02], [xa, ha + .05, s * wa * 1.02], '#2a1d14');   // capping rail
    }
    quad([xa, .45, -wa * .97], [xa, .45, wa * .97], [xb, .45, wb * .97], [xb, .45, -wb * .97], '#5a4632');   // deck
  }
  quad([-2.2, 0, -.62 * .8], [-2.2, 0, .62 * .8], [-2.2, .62, .78], [-2.2, .62, -.78], L.hull);   // transom
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hull.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); hull.computeVertexNormals();
  g.add(new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .55, emissive: '#1a1612' })));
  // ── the cabin: a painted waist-high wall round an open saloon, posts holding up the roof
  const x0 = -1.75, x1 = 1.35, yD = .45, yR = 1.32, hw = .84;
  for (const s of [-1, 1]) {
    add('wood', new THREE.BoxGeometry(x1 - x0, .3, .04).translate((x0 + x1) / 2, yD + .15, s * hw), L.wood);      // waist wall
    add('wood', new THREE.BoxGeometry(x1 - x0, .035, .09).translate((x0 + x1) / 2, yD + .31, s * hw), '#3a2618');  // its rail
    for (let i = 0; i <= 8; i++) add('wood', new THREE.BoxGeometry(.05, yR - yD, .05).translate(x0 + i * (x1 - x0) / 8, (yD + yR) / 2, s * hw), '#4a2a1c');
  }
  add('wood', new THREE.BoxGeometry(.04, .3, hw * 2).translate(x0, yD + .15, 0), L.wood);
  // benches across the saloon, an aisle down the middle
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const x = x0 + .3 + i * .4;
    add('wood', new THREE.BoxGeometry(.12, .05, .62).translate(x, yD + .2, s * .47), '#7a5a3a');
    add('wood', new THREE.BoxGeometry(.03, .2, .62).translate(x - .07, yD + .32, s * .47), '#7a5a3a');
  }
  // ── the roof: a flat canopy with a painted fascia all round, slightly overhanging
  add('roof', new THREE.BoxGeometry(x1 - x0 + .3, .05, hw * 2 + .2).translate((x0 + x1) / 2, yR + .03, 0), L.roof);
  for (const s of [-1, 1]) add('trim', new THREE.BoxGeometry(x1 - x0 + .3, .09, .025).translate((x0 + x1) / 2, yR, s * (hw + .1)), L.rail);
  for (const x of [x0 - .15, x1 + .15]) add('trim', new THREE.BoxGeometry(.025, .09, hw * 2 + .2).translate(x, yR, 0), L.rail);
  // the helmsman's stand at the stern, and a short mast with a flag
  add('wood', new THREE.BoxGeometry(.3, .35, .4).translate(-2.0, yD + .18, 0), '#3a2618');
  add('wood', new THREE.CylinderGeometry(.015, .015, .45, 4).translate(.9, yR + .25, 0), '#d8d8d8');
  add('flag', new THREE.PlaneGeometry(.22, .14).translate(1.01, yR + .4, 0), '#c8102e');
  add('flag', new THREE.PlaneGeometry(.22, .07).translate(1.01, yR + .3, 0), '#f4f4f4');
  // ── passengers on the benches, in all sorts of clothes
  const shirts = ['#1d2433', '#e8e4dc', '#7a2430', '#2f5a6e', '#3a3a3a', '#c9a24a', '#5a3a6a', '#e0b8b0', '#24402c'];
  let k = 0;
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) for (const z of [.3, .62]) {
    k++; if ((k * 7) % 5 === 0 || (k * 3) % 7 === 0) continue;   // empty seats
    const x = x0 + .36 + i * .4 + ((k * 13) % 5 - 2) * .015, zz = s * z;
    add('folk', new THREE.BoxGeometry(.11, .2, .15).translate(x, yD + .34, zz), shirts[k % shirts.length]);
    add('folk', new THREE.SphereGeometry(.055, 6, 5).translate(x + .01, yD + .5, zz), k % 4 ? '#2a1c14' : '#4a3426');
  }
  // ── lights: two rows of tube lights under the roof, which light the whole saloon
  for (const s of [-.35, .35]) add('lamp', new THREE.BoxGeometry(x1 - x0 - .3, .025, .04).translate((x0 + x1) / 2, yR - .02, s), '#ffffff');
  // red lanterns along the eaves, on the old-style boats
  if (L.lanterns) for (const s of [-1, 1]) for (let i = 0; i < 7; i++) add('lantern', new THREE.SphereGeometry(.06, 8, 6).scale(1, 1.25, 1).translate(x0 + .2 + i * .45, yR - .12, s * (hw + .06)), '#ff3a24');
  // ── black tyre fenders along the hull, an orange life ring on the cabin wall
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) add('tyre', new THREE.TorusGeometry(.085, .035, 5, 10).translate(-1.6 + i * .72, .32, s * .97), '#0c0c0c');
  for (const s of [-1, 1]) add('ring', new THREE.TorusGeometry(.1, .03, 5, 12).translate(.95, yD + .2, s * (hw + .03)), '#ff6a1a');
  // ── the painted eye on each side of the bow: white, a black pupil, ringed in red
  for (const s of [-1, 1]) {
    const eye = (r, c, dz) => add('eye', new THREE.CircleGeometry(r, 12).rotateY(s < 0 ? Math.PI : 0).rotateY(s * -.42).translate(1.83, .5, s * (.6 + dz)), c);
    eye(.1, '#b81e1e', 0); eye(.075, '#f2ede0', .004); eye(.035, '#0a0a0a', .008);
  }
  const M = {
    wood: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, emissive: '#4a3018', emissiveIntensity: 1.5 }),   // lit warm by the saloon's tubes
    roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, emissive: L.roofE }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, emissive: '#2a1410' }),
    flag: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    folk: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, emissive: '#2a2018', emissiveIntensity: .6 }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true }),
    lantern: new THREE.MeshBasicMaterial({ vertexColors: true }),
    tyre: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }),
    ring: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#4a1a04' }),
    eye: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  };
  for (const [key, geos] of Object.entries(parts)) g.add(new THREE.Mesh(mergeGeometries(geos), M[key]));
  // the LED strip along the fascia (on the modern liveries)
  if (L.strip) {
    const strip = [];
    for (const s of [-1, 1]) strip.push(new THREE.BoxGeometry(x1 - x0 + .3, .018, .02).translate((x0 + x1) / 2, yR - .05, s * (hw + .115)));
    g.add(new THREE.Mesh(mergeGeometries(strip), new THREE.MeshBasicMaterial({ color: new THREE.Color(L.strip).multiplyScalar(1.3) })));
  }
  // navigation lights: green to starboard, red to port, white on the mast
  const nav = new THREE.BufferGeometry();
  nav.setAttribute('position', new THREE.Float32BufferAttribute([1.2, yR + .08, hw + .1, 1.2, yR + .08, -hw - .1, .9, yR + .5, 0], 3));
  nav.setAttribute('color', new THREE.Float32BufferAttribute([0.2, 1, 0.4, 1, 0.15, 0.15, 1, 1, 1], 3));
  g.add(new THREE.Points(nav, new THREE.PointsMaterial({ size: 0.22, vertexColors: true })));
  // the cabin's light on the water round the boat
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,214,160,.5)'], [0.5, 'rgba(255,190,130,.16)'], [1, 'rgba(255,170,110,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(-.2, .04, 0); g.add(pool);
  return g;
}

// ─────────────────────────────── assemble ───────────────────────────────
function removeStandIn(group) {
  group.removeFromParent();
  const resources = new Set();
  group.traverse(o => {
    if (o.geometry && !o.isSprite) resources.add(o.geometry);   // Three shares sprite geometry
    if (o.material) resources.add(o.material);
  });
  resources.forEach(resource => resource.dispose());
}

export function createBay(renderer, { pixel = false } = {}) {
  // pixel art: windows ~2.6x bigger so each room lands on a whole art pixel
  const WS = pixel ? 2.0 : 1;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#141c29', 0.00053);   // thin enough to see the city out to the horizon
  // night lighting, after photos: little flat ambient light, a moon strong enough to cast real shadows (computed
  // once: nothing that casts them moves), and the warm glow of the city from low down
  scene.add(new THREE.HemisphereLight('#899ab8', '#716351', 0.29));
  const moon = new THREE.DirectionalLight('#9fb0d0', 0.3);
  const SHC = new THREE.Vector3(0, 0, 100);   // centre of the detailed map
  moon.position.copy(SHC).addScaledVector(MOON_DIR, 600); moon.target.position.copy(SHC); scene.add(moon, moon.target);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -380, right: 380, top: 380, bottom: -380, near: 100, far: 1300 });
  moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.09; moon.shadow.radius = 3;
  const cityFill = new THREE.DirectionalLight('#ffb37a', 0.1); cityFill.position.set(0.2, 0.35, 1); scene.add(cityFill);

  const updateLocalLights = localLights(scene);
  const sky = makeSky(); scene.add(sky);
  // environment map from the sky, so glass and steel reflect the clouds and city glow
  let environmentTarget;
  function releaseEnvironment() {
    scene.environment = null;
    environmentTarget?.dispose();
    environmentTarget = null;
  }
  function refreshEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envSky = makeSky();
    envScene.add(envSky);
    // the city round the horizon, so glass towers reflect lit windows and street glow, not just sky
    const cc = document.createElement('canvas'); cc.width = 1024; cc.height = 128;
    const cx = cc.getContext('2d');
    cx.fillStyle = '#010203'; cx.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * 1024, h = 128 - Math.pow(Math.random(), 1.6) * 110, warm = Math.random() < 0.65;
      cx.fillStyle = warm ? `rgba(255,${190 + Math.random() * 50 | 0},${120 + Math.random() * 60 | 0},${0.25 + Math.random() * 0.5})` : `rgba(200,220,255,${0.2 + Math.random() * 0.4})`;
      cx.fillRect(x, h, 2, 2);
    }
    const glow = cx.createLinearGradient(0, 128, 0, 40); glow.addColorStop(0, 'rgba(255,150,80,0.1)'); glow.addColorStop(1, 'rgba(255,150,80,0)');
    cx.fillStyle = glow; cx.fillRect(0, 0, 1024, 128);
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace; ct.wrapS = THREE.RepeatWrapping; ct.repeat.set(3, 1);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(50, 50, 9, 48, 1, true), new THREE.MeshBasicMaterial({ map: ct, side: THREE.BackSide, fog: false }));
    band.position.y = 3.5; envScene.add(band);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), new THREE.MeshBasicMaterial({ color: '#0a0b10', fog: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -1; envScene.add(floor);
    try {
      const next = pmrem.fromScene(envScene, 0.05);
      scene.environment = next.texture;
      environmentTarget?.dispose();
      environmentTarget = next;
    } finally {
      pmrem.dispose();
      envSky.geometry.dispose();
      envSky.material.dispose();
    }
  }
  // the real city as the environment: rendered once into a cube map from above the bay, so every glass tower
  // reflects the actual lit buildings, roads and water round it, not a painted stand-in (nothing big moves)
  let cityEnv = null;
  function captureCity(at = new THREE.Vector3(10, 22, 70)) {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cam = new THREE.CubeCamera(1, 4000, rt); cam.position.copy(at);
    const hide = [];
    scene.traverse(o => { if (o.isReflector || o.isPoints || o.userData.noEnvCapture) { if (o.visible) { hide.push(o); o.visible = false; } } });
    const prevEnv = scene.environment;
    cam.update(renderer, scene);
    hide.forEach(o => { o.visible = true; });
    const pmrem = new THREE.PMREMGenerator(renderer);
    try {
      const next = pmrem.fromCubemap(rt.texture);
      scene.environment = next.texture;
      cityEnv?.dispose(); cityEnv = next;
      if (prevEnv && environmentTarget && prevEnv === environmentTarget.texture) { environmentTarget.dispose(); environmentTarget = null; }
    } finally { pmrem.dispose(); rt.dispose(); }
  }
  refreshEnvironment();

  const water = makeWater(renderer); scene.add(water);
  const mbs = buildMBS({ WS }); scene.add(mbs);
  // the landmarks we have models for stand where they really are (from the OpenStreetMap footprints)
  const museum = artScienceMuseum(); scene.add(museum, bayfront());
  const show = spectra(museum); scene.add(show.root);
  const flyer = singaporeFlyer(MAP.S); flyer.position.set(landscape.flyer.centre[0], 0, landscape.flyer.centre[1]); flyer.rotation.y = landscape.flyer.angle; scene.add(flyer);
  scene.add(jubileeBridge());
  const elgin = elginBridge(); scene.add(elgin.root);
  const durians = makeDurians(); durians.position.set(-65, 0, 146); durians.rotation.y = Math.atan2(-6, 21) - Math.PI; durians.scale.set(0.85, 1, 0.85); scene.add(durians);   // Concert Hall, then the Theatre to its north

  // Gardens by the Bay, behind MBS: the Supertree Grove (real trees, real spots) and its garden lights
  const grove = createGrove(scene);
  const lakes = gardenLakes(); scene.add(lakes.root);   // Dragonfly and Kingfisher Lakes, and the ponds
  // the Flower Dome and the Cloud Forest, on the waterfront north-east of the grove
  // (real sizes from the map: the Flower Dome about 175 m long and 38 m high, the Cloud Forest 58 m high)
  // (real sizes from the map: the Flower Dome about 175 m long, 38 m high; the Cloud Forest 58 m high)
  const d1 = makeDome(16.5, 9.5, 7.2, 0.3); d1.position.set(-52.7, 0.75, -81.8); d1.rotation.y = -1.356; scene.add(d1);
  const d2 = makeDome(11, 9.5, 10.8, 0.25, true); d2.position.set(-51.5, 0.75, -114.4); d2.rotation.y = -1.1; scene.add(d2);

  // skylines and the Merlion's waterfront
  const city = makeOsmCity({ WS }); scene.add(city);
  const park = makeMerlionPark({ WS }); scene.add(park);
  scene.add(civicDistrict());
  scene.add(boatQuay());        // the shophouses along the river   // City Hall and the former Supreme Court, floodlit across the Padang
  const anims = [...mbs.userData.anim, ...city.userData.anim, ...park.userData.anim];

  // ships at anchor in the Singapore Strait, far behind the Gardens
  const sh = [], shc = [];
  // (where they really lie: out in the Strait off the real coast, from the map)
  const SH = MAP.ships?.length ? MAP.ships : Array.from({ length: 220 }, (_, i) => (i % 2 ? R(-330, -520) : R(-500, 500)));
  for (let i = 0; i < SH.length; i += 2) {
    const deck = R(0.3, 1.2);
    for (let k = 0; k < (rnd() < 0.5 ? 2 : 1); k++) {   // a bow light and a stern light on the bigger ones
      sh.push(SH[i] + k * R(1.5, 3), deck + (k ? 0 : R(0.6, 1.8)), SH[i + 1] + k * R(-1, 1));
      const warm = rnd() < 0.6; shc.push(1, warm ? 0.85 : 0.95, warm ? 0.6 : 0.9);
    }
  }
  const shg = new THREE.BufferGeometry(); shg.setAttribute('position', new THREE.Float32BufferAttribute(sh, 3)); shg.setAttribute('color', new THREE.Float32BufferAttribute(shc, 3));
  const ships = new THREE.Points(shg, new THREE.PointsMaterial({ size: 1.1, vertexColors: true, transparent: true, opacity: 0.85, fog: false }));
  scene.add(ships);

  // bumboats
  // the river cruises: a loop round the bay (past the Merlion, the Esplanade, the lotus and MBS), and up and down
  // the Singapore River to Boat Quay, each side keeping to its own side of the river
  const V3 = ([x, z]) => new THREE.Vector3(x, 0, z);
  const BAY_LOOP = new THREE.CatmullRomCurve3([[-40,62],[0,58],[40,60],[72,72],[74,98],[50,112],[20,117],[-15,120],[-38,132],[-48,112],[-56,88],[-48,68]].map(V3), true, 'centripetal');
  // the river as one loop: upstream on one side, a wide turn at Boat Quay, back down the other side, and round
  // again out in the bay
  const RIVER_PTS = [[-38,128],[-34,150],[-22,166],[-6,173],[8,177],[20,183],[29,194],[30,207],[25,221],[17,233],[8,242],[-3,251]];
  const side = (pts, k) => pts.map(([x, z], i) => {
    const [ax, az] = pts[Math.max(i - 1, 0)], [bx, bz] = pts[Math.min(i + 1, pts.length - 1)], L = Math.hypot(bx - ax, bz - az);
    return [x - (bz - az) / L * k, z + (bx - ax) / L * k];
  });
  const RIVER = new THREE.CatmullRomCurve3([...side(RIVER_PTS, -1.1), ...side([...RIVER_PTS].reverse(), -1.1)].map(V3), true, 'centripetal');
  BAY_LOOP.arcLengthDivisions = RIVER.arcLengthDivisions = 600;
  const bayLen = BAY_LOOP.getLength(), riverLen = RIVER.getLength();
  const liv = ['classic', 'taxi', 'classic', 'green', 'cream', 'classic', 'taxi', 'green', 'classic'];
  const boats = [];
  for (let i = 0; i < 8; i++) boats.push({ curve: BAY_LOOP, len: bayLen, u: i / 8 + 0.03 * Math.sin(i * 7), v: 0.5 + 0.12 * Math.sin(i * 3.1), dir: 1, lane: 0 });
  for (let i = 0; i < 4; i++) boats.push({ curve: RIVER, len: riverLen, u: (i + 0.3) / 4, v: 0.42 + 0.06 * i, dir: 1, lane: 0 });
  // above Elgin Bridge, between it and Coleman Bridge: a boat working the upper reach (it can't pass under the deck
  // here, so it turns short of each bridge)
  const UPPER_PTS = [[-8.6, 264.5], [-9.2, 271], [-9.8, 278], [-10.2, 283]];
  const UPPER = new THREE.CatmullRomCurve3([...side(UPPER_PTS, -1.0), ...side([...UPPER_PTS].reverse(), -1.0)].map(V3), true, 'centripetal');
  UPPER.arcLengthDivisions = 200;
  boats.push({ curve: UPPER, len: UPPER.getLength(), u: 0.62, v: 0.35, dir: 1, lane: 0 });
  const _p = new THREE.Vector3(), _t = new THREE.Vector3();
  boats.forEach((o, i) => { o.mesh = makeBoat(liv[i % liv.length]); o.mesh.name = 'bumboat'; o.mesh.scale.setScalar(0.75); o.phase = i * 1.7; scene.add(o.mesh); });
  const sailBoats = (t, dt) => {
    for (const o of boats) {
      o.u = (o.u + o.v * dt / o.len) % 1;
      o.curve.getPointAt(o.u, _p); o.curve.getTangentAt(o.u, _t);
      o.mesh.position.set(_p.x, Math.sin(t * 1.4 + o.phase) * 0.05, _p.z);
      o.mesh.rotation.set(Math.sin(t * 1.1 + o.phase) * 0.02, Math.atan2(-_t.z, _t.x), Math.sin(t * 0.9 + o.phase) * 0.015);
    }
  };

  // land, embankments, promenades, traffic, mist, and the promenade you're standing on
  createShore(scene);
  const traffic = createTraffic(scene);
  const fg = createForeground(scene);

  let laserLevel = 0;
  return {
    scene, water, foreground: fg, refreshEnvironment, releaseEnvironment, captureCity, traffic, moon,
    boats: boats.map(o => o.mesh),
    setLasers(v) { laserLevel = v; },
    update(t, dt, camera) {
      updateLocalLights(camera,dt);
      sky.material.uniforms.time.value = t;
      for (const m of anims) if (m.userData.time) m.userData.time.value = t;
      park.userData.update(t);
      water.material.uniforms.time.value = t;
      flyer.userData.update(t);
      grove.update(t); lakes.update(t); elgin.update(t); show.update(t); traffic.update(t, camera);
      const blink = Math.sin(t * 2.4) > 0.55 ? 1 : 0.08;
      for (const r of city.userData.red) r.material.opacity = blink;
      mbs.userData.av.material.opacity = blink;
      ships.material.opacity = 0.75 + 0.1 * Math.sin(t * 1.3);
      fg.update(t);
      sailBoats(t, dt);
    },
  };
}
