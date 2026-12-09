// Marina Bay at night, seen from the Esplanade side of the bay.
// Scale: 1 unit = 5 metres. The camera looks south-east across the water at Marina Bay Sands.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floodlit } from './models.js';
import { createShore, createForeground } from './shore.js';
import { loadModels } from './models.js';
import { makeMBS as buildMBS } from './mbs.js';
import { makeOsmCity, MAP } from './osmcity.js';
import { createGrove } from './supertrees.js';
import { createTraffic } from './traffic.js';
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
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        // base sky: deep slate overhead, warm sodium haze near the horizon
        vec3 zen = vec3(0.0006,0.0012,0.0045), mid = vec3(0.0018,0.0035,0.012), low = vec3(0.006,0.010,0.028), hor = vec3(0.045,0.034,0.026);   // a real night: near-black above, a dull sodium glow low down
        vec3 c = mix(hor, low, smoothstep(-0.01, 0.05, y));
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
            vec3 cloud = mix(vec3(0.004,0.006,0.012), vec3(0.05,0.038,0.028), under * 0.9);   // lit from below by the city: a dull orange-grey, as in photos
            cloud *= 0.75 + 0.5*fbm(uv*2.3 - time*0.01);
            c = mix(c, cloud, cov * 0.92);
          }
        }
        // moon behind thin cloud: soft halo, disc dimmed by cover
        float m = max(dot(d, moonDir), 0.);
        float disc = smoothstep(0.99972, 0.99985, m);
        c += vec3(0.55,0.54,0.5) * disc * (1. - cov*0.75);
        c += vec3(0.04,0.04,0.036) * pow(m, 400.) * (1. - cov*0.4) + vec3(0.008,0.008,0.007) * pow(m, 30.) * (0.5 + cov);
        // a few stars in the clear patches high up
        if (y > 0.35) {
          vec2 sp = floor(d.xz / (y + 0.2) * 260.);
          float st = step(0.9985, h(sp)) * smoothstep(0.35, 0.8, y) * (1. - cov);
          c += vec3(st) * 0.25 * (0.6 + 0.4*sin(time*2. + h(sp+3.)*40.));   // (a city sky shows few stars)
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
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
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
        // chop: small, irregular, from noise
        float e = 0.06; vec2 q = p * 5.0 + vec2(time * 0.6, time * 0.35);
        sl += vec2(n(q + vec2(e,0.)) - n(q - vec2(e,0.)), n(q + vec2(0.,e)) - n(q - vec2(0.,e))) * 0.9 * (1. - smoothstep(0.05, 0.15, fp));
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
        vec4 uv = vUv; uv.xy += vec2(N.x, N.z * 0.6) * 0.09 * uv.w;
        vec3 refl = vec3(0.); float wsum = 0.;
        for (int i=0;i<9;i++){ float o = float(i-4); float w = exp(-o*o/10.); vec4 u = uv; u.y += o*0.0045*uv.w*(0.4+0.6*detail); refl += texture2DProj(tDiffuse, u).rgb * w; wsum += w; }
        refl /= wsum;
        float fres = 0.02 + 0.98*pow(1. - clamp(dot(N, V), 0., 1.), 5.);
        vec3 deep = vec3(0.003, 0.009, 0.014);
        // a little light scattered back up through the steeper wave faces
        deep += vec3(0.004, 0.016, 0.02) * smoothstep(0.02, 0.12, length(sl)) * detail;
        vec3 c = mix(deep, refl, clamp(fres * 1.15 + 0.08, 0., 1.));
        c = mix(c, vec3(0.0022,0.0026,0.0045), smoothstep(500., 2600., dist));
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const water = new Reflector(new THREE.PlaneGeometry(6000, 6000), {
    textureWidth: Math.max(512, size.x * 0.6), textureHeight: Math.max(512, size.y * 0.6),
    clipBias: 0.002, shader, multisample: 4,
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

// ── ArtScience Museum: the white lotus, ten fingers of different heights
// The ArtScience Museum, built smooth from photos: ten tapering petals ("the fingers of a welcoming hand") rising
// from a bowl at the centre, in an open arc, the middle ones tallest; each petal's tip is cut at an angle and
// glazed as a skylight. The bowl stands on slanted columns over its lotus pond. White fibre-reinforced skin,
// floodlit from round the pond at night.
function makeLotus(pos = new THREE.Vector3(-36.2, 0, 37.5), rotY = 0.35) {
  const g = new THREE.Group();
  const toWorld = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(1, 1, 1));
  const lampsLocal = [[0, 0.4, 9], [6.5, 0.4, 6.5], [-6.5, 0.4, 6.5], [8, 0.4, -2], [-8, 0.4, -2], [0, 0.4, -6], [0, 16, 2]];
  const lampCol = [[0.55, 0.5, 0.44, 7], [0.5, 0.46, 0.4, 7], [0.5, 0.46, 0.4, 7], [0.45, 0.42, 0.38, 7], [0.45, 0.42, 0.38, 7], [0.4, 0.38, 0.34, 7], [0.03, 0.03, 0.04, 20]];
  const lamps = lampsLocal.map((l, i) => { const w = new THREE.Vector3(...l).applyMatrix4(toWorld); return [w.x, w.y, w.z, ...lampCol[i]]; });
  const skin = floodlit(new THREE.MeshStandardMaterial({ color: '#ece8e0', roughness: 0.38, metalness: 0.0, emissive: '#0c0b0a', envMapIntensity: 0.8, side: THREE.DoubleSide }), lamps);
  const parts = [], lights = [];
  const N = 10, RIM = 3.1, Y0 = 2.8;
  for (let i = 0; i < N; i++) {
    // petals all round a ring, packed so they touch at the base: tall at the back, short and leaning out at the front
    const phi = (i / N) * Math.PI * 2 + 0.31, back = (1 + Math.cos(phi)) / 2;
    const L = 3.6 + 4.8 * Math.pow(back, 1.3);
    const tilt = (20 + 42 * (1 - back)) * Math.PI / 180;
    const Rh = new THREE.Vector3(Math.sin(phi), 0, -Math.cos(phi) * 0.8).normalize();      // outward
    const side = new THREE.Vector3(Rh.z, 0, -Rh.x);                                         // across the petal
    const B = new THREE.Vector3(Math.sin(phi) * RIM, Y0, -Math.cos(phi) * RIM * 0.8);
    const w0 = 1.85 + 0.45 * back, th0 = 0.36;   // broad and flat, overlapping their neighbours like a lotus
    const S = t => B.clone().addScaledVector(Rh, Math.sin(tilt) * L * t + 0.7 * t * t).addScaledVector(new THREE.Vector3(0, 1, 0), Math.cos(tilt) * L * t - 0.25 * t * t * t);
    const NT = 26, NA = 22, pos = [], idx = [];
    for (let k = 0; k <= NT; k++) {
      const t = k / NT, c = S(t);
      const T = S(Math.min(1, t + 0.01)).sub(S(Math.max(0, t - 0.01))).normalize();
      const Nn = side.clone().cross(T).normalize();
      const w = w0 * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, t * 1.4))) * (1 - 0.5 * t), th = th0 * (1 - 0.5 * t);   // widest a third of the way up
      for (let j = 0; j <= NA; j++) {
        const a = (j / NA) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const cut = t > 0.82 ? (t - 0.82) / 0.18 * (0.5 + 0.5 * sa) * 0.9 : 0;   // the tip is cut at a slant (outer face shorter)
        const lens = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55);   // crisp edges
        const q = c.clone().addScaledVector(side, lens * w).addScaledVector(Nn, sa * th * (1 - 0.35 * ca * ca)).addScaledVector(T, -cut * 0.9);
        pos.push(q.x, q.y, q.z);
      }
    }
    for (let k = 0; k < NT; k++) for (let j = 0; j < NA; j++) { const a0 = k * (NA + 1) + j, b0 = a0 + NA + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    // the tip: closed by a slanted glazed face
    const tipC = S(1), tipStart = NT * (NA + 1);
    pos.push(tipC.x, tipC.y, tipC.z); const ci = pos.length / 3 - 1;
    for (let j = 0; j < NA; j++) idx.push(tipStart + j, tipStart + j + 1, ci);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setIndex(idx); pg.computeVertexNormals();
    parts.push(pg);
    const T1 = S(1).sub(S(0.97)).normalize();
    const sky = new THREE.CircleGeometry(1, 20); sky.scale(w0 * 0.5, th0 * 0.32, 1);
    sky.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), T1)); sky.translate(tipC.x + T1.x * 0.01, tipC.y + T1.y * 0.01, tipC.z + T1.z * 0.01);
    lights.push(sky);
  }
  // the bowl at the centre, and the slanted columns under it
  const bowl = new THREE.LatheGeometry([[0.2, 1.0], [1.8, 1.2], [2.9, 1.9], [3.4, 2.8], [3.2, 3.4]].map(([r, y]) => new THREE.Vector2(r, y)), 48);
  bowl.scale(1, 1, 0.8); bowl.deleteAttribute('uv'); parts.push(bowl);
  const cols = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, top = new THREE.Vector3(Math.cos(a) * 1.4, 1.35, Math.sin(a) * 0.9), bot = new THREE.Vector3(Math.cos(a + 0.5) * 2.2, 0, Math.sin(a + 0.5) * 1.5);
    const c = new THREE.CylinderGeometry(0.1, 0.14, top.distanceTo(bot), 10);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bot).normalize()));
    const m = top.clone().add(bot).multiplyScalar(0.5); c.translate(m.x, m.y, m.z); cols.push(c.toNonIndexed());
  }
  g.add(new THREE.Mesh(mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)), skin));
  g.add(new THREE.Mesh(mergeGeometries(cols), skin));
  g.add(new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ color: '#ffe6c0', side: THREE.DoubleSide })));
  g.position.copy(pos); g.rotation.y = rotY;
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

// The Singapore Flyer, from photos and its specs: 165 m to the top, a 150 m wheel whose hub sits on two slender
// white A-frame legs over a three-storey glass terminal; the rim is a tubular truss (two rings tied by a lattice),
// spun to the hub by fans of cables from both rings; 28 glass capsules hang outside the rim, lit from inside.
function makeFlyer() {
  const g = new THREE.Group(), wheel = new THREE.Group();
  const Rw = 13.9, HUB = 30.6 - Rw, D = 0.55;   // (bottom of the rim about 15 m up)            // radius, hub height, half the rim's depth
  const white = new THREE.MeshStandardMaterial({ color: '#e9edf2', roughness: 0.35, metalness: 0.6, emissive: '#9fb0c8', emissiveIntensity: 0.35 });
  // the rim: two rings and the lattice between them
  for (const z of [-D, D]) { const r = new THREE.Mesh(new THREE.TorusGeometry(Rw, 0.12, 8, 200), white); r.position.z = z; wheel.add(r); }
  const inner = new THREE.Mesh(new THREE.TorusGeometry(Rw - 0.7, 0.07, 6, 200), white); wheel.add(inner);
  const lat = [];
  const N = 112;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
    const P = (ang, r, z) => new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, z);
    lat.push(P(a, Rw, -D), P(b, Rw, D), P(a, Rw, D), P(b, Rw, -D), P(a, Rw, -D), P(a, Rw - 0.7, 0), P(a, Rw, D), P(a, Rw - 0.7, 0));
  }
  wheel.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lat), new THREE.LineBasicMaterial({ color: '#c9d3e2' })));
  // spokes: cables from each side of the hub to the far ring, so they cross when seen side-on
  const sp = [];
  for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2, z = i % 2 ? 2.2 : -2.2; sp.push(new THREE.Vector3(Math.cos(a) * 0.9, Math.sin(a) * 0.9, z), new THREE.Vector3(Math.cos(a) * (Rw - 0.7), Math.sin(a) * (Rw - 0.7), -z * 0.2)); }
  wheel.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sp), new THREE.LineBasicMaterial({ color: '#8f9db8', transparent: true, opacity: 0.6 })));
  // the hub and its spindle
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 4.6, 20), white); hub.rotation.x = Math.PI / 2; wheel.add(hub);
  // capsules: glass pods on the outside of the rim, each lit, with a frame round the middle
  const glass = new THREE.MeshStandardMaterial({ color: '#9ec4d8', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.55, emissive: '#cfe6f2', emissiveIntensity: 0.45, envMapIntensity: 1.5 });
  const cap = new THREE.CapsuleGeometry(0.62, 1.5, 6, 14); cap.rotateX(Math.PI / 2);
  const band = new THREE.TorusGeometry(0.64, 0.05, 4, 16);
  const caps = [], bands = [], inside = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, r = Rw + 1.0;
    const c = cap.clone(); c.translate(Math.cos(a) * r, Math.sin(a) * r, 0); caps.push(c);
    const bd = band.clone(); bd.translate(Math.cos(a) * r, Math.sin(a) * r, 0); bands.push(bd);
    inside.push(Math.cos(a) * r, Math.sin(a) * r, 0);
  }
  wheel.add(new THREE.Mesh(mergeGeometries(caps), glass));
  wheel.add(new THREE.Mesh(mergeGeometries(bands), white));
  const ig = new THREE.BufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute(inside, 3));
  wheel.add(new THREE.Points(ig, new THREE.PointsMaterial({ color: '#dff0ff', size: 0.9, transparent: true, opacity: 0.55 })));
  // a string of LEDs round the rim
  const led = []; for (let i = 0; i < 360; i++) { const a = (i / 360) * Math.PI * 2; for (const z of [-D, D]) led.push(Math.cos(a) * (Rw + 0.13), Math.sin(a) * (Rw + 0.13), z); }
  const lg2 = new THREE.BufferGeometry(); lg2.setAttribute('position', new THREE.Float32BufferAttribute(led, 3));
  wheel.add(new THREE.Points(lg2, new THREE.PointsMaterial({ color: '#cfe4ff', size: 0.12 })));
  wheel.position.y = HUB;
  g.add(wheel);
  // the legs: two A-frames, one each side of the wheel, from the terminal roof up to the ends of the spindle
  const legs = [];
  for (const z of [-2.6, 2.6]) for (const x of [-7.5, 7.5]) {
    const a = new THREE.Vector3(x, 0, z * 1.6), b = new THREE.Vector3(0, HUB, z);
    const L = a.distanceTo(b), c = new THREE.CylinderGeometry(0.32, 0.45, L, 10);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); legs.push(c);
  }
  g.add(new THREE.Mesh(mergeGeometries(legs), white));
  // the terminal: a three-storey oval of glass wrapped round the wheel's foot (as in photos from above), lit warm,
  // under a broad roof garden
  const tt = facade({ cols: 80, rows: 3, lit: 0.85, warm: 0.9, full: 0.5, w: 1024, h: 64, fx: 0.97, fy: 0.85 });
  tt.repeat.set(1, 1);
  const shell = new THREE.CylinderGeometry(1, 1, 2.8, 64, 1, true); shell.scale(17, 1, 9.5); shell.translate(0, 1.4, -4);
  g.add(new THREE.Mesh(shell, new THREE.MeshStandardMaterial({ color: '#1b2430', metalness: 0.7, roughness: 0.12, emissive: '#ffffff', emissiveMap: tt, emissiveIntensity: 0.65, envMapIntensity: 1.3, side: THREE.DoubleSide })));
  const roofG = new THREE.CylinderGeometry(1, 1, 0.3, 64); roofG.scale(17.6, 1, 10); roofG.translate(0, 2.95, -4);
  const hole = new THREE.Mesh(roofG, new THREE.MeshStandardMaterial({ color: '#2e3a2c', roughness: 0.9, emissive: '#1a221a' }));
  g.add(hole);
  // the band of warm light under the roof's edge
  const edge = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 4, 96), new THREE.MeshBasicMaterial({ color: '#ffd29a' }));
  edge.scale.set(17.7, 10.1, 1); edge.rotation.x = Math.PI / 2; edge.position.set(0, 2.78, -4); g.add(edge);
  g.userData.wheel = wheel;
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
  t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  const mat = new THREE.MeshStandardMaterial({ map: t, color: '#b9b4ab', roughness: 0.4, metalness: 0.65, emissive: '#ffffff', emissiveMap: et, emissiveIntensity: 0.9, envMapIntensity: 1.3 });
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
    // shades laid in rings, each ring offset half a step, fewer towards the crown
    const list = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), tilt = new THREE.Quaternion();
    const rings = 30, M = new THREE.Matrix4();
    for (let k = 0; k < rings; k++) {
      const v = ((k + 0.5) / rings) * Math.PI / 2 * 0.97;
      const circ = 2 * Math.PI * Math.pow(Math.cos(v), 0.78) * (rx + rz) / 2;
      const n = Math.max(6, Math.round(circ / 0.55));
      for (let i = 0; i < n; i++) {
        const u = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
        const p = P(u, v), du = P(u + 0.01, v).sub(p), dv = P(u, v + 0.01).sub(p);
        const nrm = du.clone().cross(dv).normalize(); if (nrm.y < -0.01 || nrm.dot(p) < 0) nrm.negate();
        q.setFromUnitVectors(up, nrm);
        tilt.setFromAxisAngle(du.normalize(), -0.35);      // fins lean down, shading the glass from the midday sun
        q.premultiply(tilt);
        const sz = 0.33 + Math.cos(v) * 0.1;
        M.compose(p.add(new THREE.Vector3(dx, 0.5, dz)), q, new THREE.Vector3(sz * 1.25, sz * 0.9, sz * 1.25));
        list.push(M.clone());
      }
    }
    const im = new THREE.InstancedMesh(shadeGeo, shadeMat, list.length);
    list.forEach((mm, i) => im.setMatrixAt(i, mm));
    g.add(im);
    // the glass foot all round, where the foyers are, glowing
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true), new THREE.MeshBasicMaterial({ color: '#d79a55', side: THREE.DoubleSide }));
    foot.scale.set(rx * 0.995, 0.7, rz * 0.995); foot.position.set(dx, 0.85, dz); g.add(foot);
  });
  return g;
}

// ── bumboats crossing the bay
function makeBoat() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 1.1), new THREE.MeshStandardMaterial({ color: '#2a1c14', roughness: 0.7 }));
  hull.position.y = 0.25; g.add(hull);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 0.95), new THREE.MeshStandardMaterial({ color: '#2a2018', emissive: '#ffb060', emissiveIntensity: 0.55 }));
  cab.position.set(-0.2, 0.8, 0); g.add(cab);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 1.15), new THREE.MeshStandardMaterial({ color: '#7a1f1f' }));
  roof.position.set(-0.2, 1.14, 0); g.add(roof);
  const nav = new THREE.BufferGeometry();
  nav.setAttribute('position', new THREE.Float32BufferAttribute([1.4, 0.7, 0.55, 1.4, 0.7, -0.55, -1.5, 1.3, 0], 3));
  nav.setAttribute('color', new THREE.Float32BufferAttribute([0.2, 1, 0.4, 1, 0.15, 0.15, 1, 1, 1], 3));
  g.add(new THREE.Points(nav, new THREE.PointsMaterial({ size: 0.35, vertexColors: true })));
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.9), new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]), transparent: true, opacity: 0.18, depthWrite: false }));
  wake.rotation.x = -Math.PI / 2; wake.position.set(-5.5, 0.05, 0); g.add(wake);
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
  scene.fog = new THREE.FogExp2('#07080d', 0.00095);   // thin enough to see the city out to the horizon
  // night lighting, after photos: little flat ambient light, a moon strong enough to cast real shadows (computed
  // once: nothing that casts them moves), and the warm glow of the city from low down
  scene.add(new THREE.HemisphereLight('#1c2233', '#1a140f', 0.12));
  const moon = new THREE.DirectionalLight('#9fb0d0', 0.3);
  const SHC = new THREE.Vector3(0, 0, 100);   // centre of the detailed map
  moon.position.copy(SHC).addScaledVector(MOON_DIR, 600); moon.target.position.copy(SHC); scene.add(moon, moon.target);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -380, right: 380, top: 380, bottom: -380, near: 100, far: 1300 });
  moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.6; moon.shadow.radius = 3;
  const cityFill = new THREE.DirectionalLight('#ffb37a', 0.1); cityFill.position.set(0.2, 0.35, 1); scene.add(cityFill);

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
  const lotus = makeLotus(new THREE.Vector3(-36.2, 0, 37.5), 0.35); scene.add(lotus);
  const flyer = makeFlyer(); flyer.position.set(-134.4, 0, -11.7); flyer.rotation.y = 0.7; scene.add(flyer);
  const durians = makeDurians(); durians.position.set(-65, 0, 146); durians.rotation.y = Math.atan2(-6, 21) - Math.PI; durians.scale.set(0.85, 1, 0.85); scene.add(durians);   // Concert Hall, then the Theatre to its north

  // Gardens by the Bay, behind MBS: the Supertree Grove (real trees, real spots) and its garden lights
  const GD = [-10.3, -4];
  const grove = createGrove(scene);
  const gl = [];
  for (let i = 0; i < 260; i++) { const a = R(0, Math.PI * 2), r = R(4, 40); gl.push(14 + GD[0] + Math.cos(a) * r, 0.95, -86 + GD[1] + Math.sin(a) * r * 0.9); }
  const glg = new THREE.BufferGeometry(); glg.setAttribute('position', new THREE.Float32BufferAttribute(gl, 3));
  scene.add(new THREE.Points(glg, new THREE.PointsMaterial({ color: '#ffd6a0', size: 0.22 })));
  // the Flower Dome and the Cloud Forest, on the waterfront north-east of the grove
  // (real sizes from the map: the Flower Dome about 175 m long and 38 m high, the Cloud Forest 58 m high)
  // (real sizes from the map: the Flower Dome about 175 m long, 38 m high; the Cloud Forest 58 m high)
  const d1 = makeDome(16.5, 9.5, 7.2, 0.3); d1.position.set(-52.7, 0.75, -81.8); d1.rotation.y = -1.356; scene.add(d1);
  const d2 = makeDome(11, 9.5, 10.8, 0.25, true); d2.position.set(-51.5, 0.75, -114.4); d2.rotation.y = -1.1; scene.add(d2);

  // skylines and the Merlion's waterfront
  const city = makeOsmCity({ WS }); scene.add(city);
  const park = makeMerlionPark({ WS }); scene.add(park);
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
  const boats = [[-50, 80, 0.7], [30, 95, -0.55], [60, 72, 0.45], [-20, 108, 0.35]].map(([x, z, v]) => {   // across the open bay
    const b = makeBoat(); b.scale.setScalar(0.75); b.position.set(x, 0, z); b.rotation.y = v > 0 ? 0 : Math.PI; b.userData.v = v; scene.add(b); return b;
  });

  // land, embankments, promenades, traffic, mist, and the promenade you're standing on
  const shore = createShore(scene);
  const traffic = createTraffic(scene);
  const fg = createForeground(scene);

  // real models replace the hand-built stand-ins as they arrive
  loadModels(scene, {
    windowScale: WS,
    // (the ArtScience Museum is built in code now, smooth: the downloaded model was too faceted)
  });

  let laserLevel = 0;
  return {
    scene, water, foreground: fg, refreshEnvironment, releaseEnvironment, captureCity, traffic, moon,
    setLasers(v) { laserLevel = v; },
    update(t, dt) {
      sky.material.uniforms.time.value = t;
      for (const m of anims) if (m.userData.time) m.userData.time.value = t;
      park.userData.update(t);
      water.material.uniforms.time.value = t;
      flyer.userData.wheel.rotation.z = t * 0.02;
      grove.update(t); traffic.update(t);
      const blink = Math.sin(t * 2.4) > 0.55 ? 1 : 0.08;
      for (const r of city.userData.red) r.material.opacity = blink;
      mbs.userData.av.material.opacity = blink;
      ships.material.opacity = 0.75 + 0.1 * Math.sin(t * 1.3);
      shore.update(t, dt); fg.update(t);
      boats.forEach(b => { b.position.x += b.userData.v * dt; if (b.position.x > 84) b.position.x = -54; if (b.position.x < -54) b.position.x = 84; b.position.y = Math.sin(t * 1.4 + b.position.z) * 0.06; });
    },
  };
}
