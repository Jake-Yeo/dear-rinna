// Marina Bay at night, seen from the Esplanade side of the bay.
// Scale: 1 unit = 5 metres. The camera looks south-east across the water at Marina Bay Sands.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
        vec3 zen = vec3(0.004,0.009,0.032), mid = vec3(0.012,0.030,0.090), low = vec3(0.040,0.070,0.170), hor = vec3(0.20,0.13,0.22);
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
            vec3 cloud = mix(vec3(0.030,0.040,0.095), vec3(0.20,0.13,0.26), under * 0.9);
            cloud *= 0.75 + 0.5*fbm(uv*2.3 - time*0.01);
            c = mix(c, cloud, cov * 0.92);
          }
        }
        // moon behind thin cloud: soft halo, disc dimmed by cover
        float m = max(dot(d, moonDir), 0.);
        float disc = smoothstep(0.99972, 0.99985, m);
        c += vec3(0.62,0.6,0.55) * disc * (1. - cov*0.75);
        c += vec3(0.10,0.095,0.085) * pow(m, 400.) * (1. - cov*0.4) + vec3(0.035,0.033,0.03) * pow(m, 30.) * (0.5 + cov);
        // a few stars in the clear patches high up
        if (y > 0.35) {
          vec2 sp = floor(d.xz / (y + 0.2) * 260.);
          float st = step(0.9985, h(sp)) * smoothstep(0.35, 0.8, y) * (1. - cov);
          c += vec3(st) * 0.6 * (0.6 + 0.4*sin(time*2. + h(sp+3.)*40.));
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
      float wave(vec2 p){ return n(p*vec2(0.5,1.6) + vec2(time*0.10, time*0.55)) + 0.5*n(p*vec2(1.3,3.8) - vec2(time*0.16, time*0.8)) + 0.25*n(p*vec2(3.1,7.) + time*0.9); }
      void main(){
        vec2 p = vWorld.xz;
        float e = 0.12;
        vec2 grad = vec2(wave(p+vec2(e,0.)) - wave(p-vec2(e,0.)), wave(p+vec2(0.,e)) - wave(p-vec2(0.,e)));
        float dist = length(vWorld.xz - cameraPosition.xz);
        vec3 V = normalize(cameraPosition - vWorld);
        // ripples push the reflection sideways a little and stretch it a lot vertically
        vec4 uv = vUv; uv.x += grad.x * 0.022 * uv.w; uv.y += grad.y * 0.012 * uv.w;
        vec3 refl = vec3(0.); float wsum = 0.;
        for (int i=0;i<9;i++){ float o = float(i-4); float w = exp(-o*o/9.); vec4 u = uv; u.y += o*0.0065*uv.w; refl += texture2DProj(tDiffuse, u).rgb * w; wsum += w; }
        refl /= wsum;
        // bright reflections break up on the ripples into shimmering dashes, the way city lights do on a bay
        float lum = dot(refl, vec3(0.3,0.55,0.15));
        float chop = n(p*vec2(1.1,7.5) + vec2(time*0.25, time*1.7)) * n(p*vec2(2.3,4.1) - vec2(time*0.4, time*0.9));
        float glint = smoothstep(0.08, 0.32, chop);
        refl *= mix(1., 0.35 + 1.9*glint, smoothstep(0.25, 0.9, lum) * (1. - smoothstep(60., 260., dist)));
        float fres = 0.03 + 0.97*pow(1. - clamp(V.y, 0., 1.), 5.);
        vec3 deep = vec3(0.004,0.010,0.016);
        vec3 c = deep + refl * (0.18 + 0.82*fres);
        // ripple crests facing the sky catch a little of its glow, so the water has a surface up close
        c += vec3(0.030,0.032,0.060) * smoothstep(0.02, 0.2, grad.y) * (1. - smoothstep(20., 140., dist));
        c = mix(c, vec3(0.008,0.011,0.03), smoothstep(500., 2600., dist));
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
function makeLotus() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#d9d6d0', roughness: 0.55, metalness: 0.15, emissive: '#3a332b', emissiveIntensity: 0.55, envMapIntensity: 0.7 });
  const N = 10;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), a = -1.15 + t * 2.3;
    const L = 6.5 + 4.2 * Math.cos(a * 1.1);
    const prof = [];
    for (let k = 0; k <= 14; k++) { const s = k / 14; prof.push(new THREE.Vector2(1.35 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.92 + 0.08)), 0.75) * (1 - s * 0.45), s * L)); }
    prof.push(new THREE.Vector2(0, L));
    const geo = new THREE.LatheGeometry(prof, 14);
    geo.scale(1, 1, 0.42);
    const p = new THREE.Mesh(geo, mat);
    p.position.set(Math.sin(a) * 2.2, 2.4, Math.cos(a) * -0.6);
    p.rotation.set(-0.32, 0, -a * 0.85);
    g.add(p);
  }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 2.4, 32), new THREE.MeshStandardMaterial({ color: '#23252c', roughness: 0.6, emissive: '#ffcf96', emissiveIntensity: 0.12 }));
  base.position.y = 1.2; g.add(base);
  const up = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW(), color: '#ffd6a0', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  up.scale.set(16, 10, 1); up.position.y = 4; g.add(up);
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
// The Gardens' conservatories: glass gridshells on a steel frame, lit from inside: the Flower Dome full of
// flower beds and olive trees, the Cloud Forest with its planted mountain and waterfall
function makeDome(rx, ry, rz, cloud = false) {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2); geo.scale(rx, ry, rz);
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#28414a', metalness: 0.3, roughness: 0.15, emissive: cloud ? '#2f6a5a' : '#5a6a4a', emissiveIntensity: 0.45, transparent: true, opacity: 0.55, depthWrite: false, envMapIntensity: 1.4 })));
  // the steel gridshell: arches over the top and rings round it
  const L = [], P = (u, v) => [Math.cos(u) * Math.cos(v) * rx, Math.sin(v) * ry + 0.02, Math.sin(u) * Math.cos(v) * rz];
  for (let i = 0; i < 28; i++) { const u = (i / 28) * Math.PI * 2; for (let k = 0; k < 8; k++) L.push(...P(u, (k / 8) * Math.PI / 2), ...P(u, ((k + 1) / 8) * Math.PI / 2)); }
  for (let k = 1; k < 7; k++) { const v = (k / 8) * Math.PI / 2; for (let i = 0; i < 56; i++) L.push(...P((i / 56) * Math.PI * 2, v), ...P(((i + 1) / 56) * Math.PI * 2, v)); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#a9c4c8', transparent: true, opacity: 0.55 })));
  // what's inside, glowing through the glass
  const pts = [], col = [], c = new THREE.Color();
  for (let i = 0; i < 520; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.85;
    const x = Math.cos(a) * r * rx, z = Math.sin(a) * r * rz;
    const y = cloud ? Math.max(0.3, (1 - r / 0.5) * ry * 0.8) * rnd() + 0.3 : 0.3 + rnd() * 0.8;
    c.set(cloud ? (rnd() < 0.7 ? '#6fd08a' : '#cfeee0') : (rnd() < 0.5 ? '#ff9a6a' : rnd() < 0.5 ? '#ffd36a' : '#ff7ab0'));
    pts.push(x, y, z); col.push(c.r, c.g, c.b);
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.22, vertexColors: true })));
  if (cloud) {   // the mountain, and the waterfall down its side
    const m = new THREE.Mesh(new THREE.ConeGeometry(rx * 0.32, ry * 0.85, 10), new THREE.MeshStandardMaterial({ color: '#1f3a2a', emissive: '#2c5a3c', emissiveIntensity: 0.6, roughness: 0.9 }));
    m.position.y = ry * 0.42; g.add(m);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.5, ry * 0.8), new THREE.MeshBasicMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.8 }));
    w.position.set(rx * 0.12, ry * 0.42, rz * 0.2); g.add(w);
  }
  return g;
}

// ── Singapore Flyer
function makeFlyer() {
  const g = new THREE.Group(), wheel = new THREE.Group();
  const Rw = 16.5;
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(Rw, 0.16, 6, 160), new THREE.MeshBasicMaterial({ color: '#c9d4e6' })));
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(Rw - 1.0, 0.08, 6, 160), new THREE.MeshBasicMaterial({ color: '#7d8bb0' })));
  const sp = [];
  for (let i = 0; i < 56; i++) { const a = (i / 56) * Math.PI * 2; sp.push(new THREE.Vector3(Math.cos(a) * 0.6, Math.sin(a) * 0.6, i % 2 ? 0.5 : -0.5), new THREE.Vector3(Math.cos(a) * (Rw - 1), Math.sin(a) * (Rw - 1), 0)); }
  wheel.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sp), new THREE.LineBasicMaterial({ color: '#56648a', transparent: true, opacity: 0.55 })));
  const cap = new THREE.CapsuleGeometry(0.55, 1.2, 3, 8); cap.rotateZ(Math.PI / 2);
  const caps = [];
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; const c = cap.clone(); c.translate(Math.cos(a) * (Rw + 0.7), Math.sin(a) * (Rw + 0.7), 0); caps.push(c); }
  wheel.add(new THREE.Mesh(mergeGeometries(caps), new THREE.MeshBasicMaterial({ color: '#e6dcc6' })));
  wheel.position.y = Rw + 6;
  g.add(wheel);
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-7, 4, 3), new THREE.Vector3(0, Rw + 6, 0), new THREE.Vector3(7, 4, -3), new THREE.Vector3(0, Rw + 6, 0),
    new THREE.Vector3(-7, 4, -3), new THREE.Vector3(0, Rw + 6, 0), new THREE.Vector3(7, 4, 3), new THREE.Vector3(0, Rw + 6, 0)]), new THREE.LineBasicMaterial({ color: '#4a5676' })));
  const tt = facade({ cols: 40, rows: 4, lit: 0.8, warm: 0.9, full: 0.3, w: 512, h: 64, fx: 0.95, fy: 0.7 });
  tt.repeat.set(1 / 24, 1 / 4);
  const base = new THREE.Mesh(boxGeo(0, 0, 24, 9, 4, 24, 4), new THREE.MeshStandardMaterial({ color: '#191d26', emissive: '#ffffff', emissiveMap: tt, emissiveIntensity: 0.7 }));
  g.add(base);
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
    const rings = 15, M = new THREE.Matrix4();
    for (let k = 0; k < rings; k++) {
      const v = ((k + 0.5) / rings) * Math.PI / 2 * 0.97;
      const circ = 2 * Math.PI * Math.pow(Math.cos(v), 0.78) * (rx + rz) / 2;
      const n = Math.max(6, Math.round(circ / 1.05));
      for (let i = 0; i < n; i++) {
        const u = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
        const p = P(u, v), du = P(u + 0.01, v).sub(p), dv = P(u, v + 0.01).sub(p);
        const nrm = du.clone().cross(dv).normalize(); if (nrm.y < -0.01 || nrm.dot(p) < 0) nrm.negate();
        q.setFromUnitVectors(up, nrm);
        tilt.setFromAxisAngle(du.normalize(), -0.35);      // fins lean down, shading the glass from the midday sun
        q.premultiply(tilt);
        const sz = 0.62 + Math.cos(v) * 0.2;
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
  scene.fog = new THREE.FogExp2('#141a33', 0.00095);   // thin enough to see the city out to the horizon
  scene.add(new THREE.HemisphereLight('#3d4766', '#2b2018', 0.55));
  const moon = new THREE.DirectionalLight('#a7b5d6', 0.25); moon.position.copy(MOON_DIR).multiplyScalar(100); scene.add(moon);
  const cityFill = new THREE.DirectionalLight('#ffb37a', 0.22); cityFill.position.set(0.2, 0.35, 1); scene.add(cityFill);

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
    try {
      const next = pmrem.fromScene(envScene, 0.03);
      scene.environment = next.texture;
      environmentTarget?.dispose();
      environmentTarget = next;
    } finally {
      pmrem.dispose();
      envSky.geometry.dispose();
      envSky.material.dispose();
    }
  }
  refreshEnvironment();

  const water = makeWater(renderer); scene.add(water);
  const mbs = buildMBS({ WS }); scene.add(mbs);
  // the landmarks we have models for stand where they really are (from the OpenStreetMap footprints)
  const lotus = makeLotus(); lotus.position.set(-36.2, 0, 37.5); lotus.rotation.y = 0.35; scene.add(lotus);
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
  const d1 = makeDome(16, 7, 9.4); d1.position.set(-52.7, 0.75, -81.8); d1.rotation.y = -1.356; scene.add(d1);
  const d2 = makeDome(9.6, 10.8, 9, true); d2.position.set(-51.5, 0.75, -114.4); scene.add(d2);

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
    onLotus: holder => {
      holder.position.copy(lotus.position);
      holder.rotation.y = lotus.rotation.y + Math.PI;
      scene.add(holder);
      removeStandIn(lotus);
    },
  });

  let laserLevel = 0;
  return {
    scene, water, foreground: fg, refreshEnvironment, releaseEnvironment, traffic,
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
