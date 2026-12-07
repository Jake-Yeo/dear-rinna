import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import content from '../content.js';
import { createBay } from './scene.js';
import { createFireworks } from './fireworks.js';
import { createMemories, sampleManifest, HELIX } from './memories.js';

const $ = id => document.getElementById(id);
const clean = s => String(s ?? '').replace(/^\s*✏️\s*/u, '');
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ?style=pixel renders the bay as pixel art: tiny resolution, night palette, ordered dithering
const QS = new URLSearchParams(location.search);
const PIXEL = QS.get('style') === 'pixel';
document.documentElement.classList.toggle('pixel', PIXEL);
document.documentElement.classList.toggle('clean', QS.has('clean'));

// ---------- personal text ----------
document.querySelectorAll('[data-c]').forEach(el => {
  const v = el.dataset.c.split('.').reduce((o, k) => o?.[k], content);
  if (v != null) el.textContent = clean(v);
});
document.title = `Dear ${content.name}`;
$('letterBody').replaceChildren(...(content.letter?.paragraphs || []).map(p => Object.assign(document.createElement('p'), { textContent: clean(p) })));

// ---------- renderer ----------
const canvas = $('bay');
const size = () => ({ w: canvas.clientWidth || innerWidth, h: canvas.clientHeight || innerHeight });
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) { $('noGL').hidden = false; $('gate').classList.remove('show'); throw e; }
const pixelDpr = () => { const { w, h } = size(); return Math.min(1, (w < h ? 200 : 380) / w); };
const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
let dpr = PIXEL ? pixelDpr() : maxDpr;
renderer.setPixelRatio(dpr);
renderer.setSize(size().w, size().h, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const camera = new THREE.PerspectiveCamera(52, size().w / size().h, 0.5, 3000);
const bay = createBay(renderer, { pixel: PIXEL });
const scene = bay.scene;
const fw = createFireworks(scene);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PIXEL ? 0 : 4 }));
composer.setPixelRatio(dpr);
composer.setSize(size().w, size().h);
composer.addPass(new RenderPass(scene, camera));
const bloom = PIXEL ? new UnrealBloomPass(new THREE.Vector2(size().w, size().h), 0.4, 0.3, 0.6) : new UnrealBloomPass(new THREE.Vector2(size().w, size().h), 0.55, 0.55, 0.62);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const PALETTE = ['#05060d', '#0b0f1e', '#10152a', '#141a30', '#181d36', '#1f2544', '#25223f', '#2e2a4f', '#332c4a', '#3f3558', '#4a3a55', '#5a4554', '#695060', '#7a5a5e', '#9c7468',
  '#c98d64', '#e8b07a', '#ffd9a0', '#fff3dc', '#f6c46c', '#b8813f', '#6e4a2a', '#cfe0f2', '#8aa6c8', '#4f6a8f',
  '#c45cd6', '#8a3fa0', '#ff8fc8', '#3fb7a8', '#2a6b73', '#d9343a', '#0f2236', '#1a3a52', '#26303f'].map(h => new THREE.Color(h));
PALETTE.forEach(c => c.convertLinearToSRGB());
// film finish (teal/amber split tone, vignette, grain) or, in pixel mode, palette + ordered dither
const grade = new ShaderPass({
  defines: { PALN: PALETTE.length },
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1 }, pixelMode: { value: PIXEL ? 1 : 0 }, pal: { value: PALETTE } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float aspect; uniform float pixelMode; uniform vec3 pal[PALN]; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
    float bayer4(vec2 a){ return bayer2(.5 * a) * .25 + bayer2(a); }
    vec3 nearest(vec3 c){
      vec3 best = pal[0]; float bd = 1e9;
      for (int i = 0; i < PALN; i++){ vec3 d = (pal[i] - c) * vec3(0.9, 1.2, 0.7); float e = dot(d, d); if (e < bd){ bd = e; best = pal[i]; } }
      return best;
    }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(c, c*vec3(0.90,1.0,1.10), smoothstep(0.3,0.0,l)*0.6);
      c = mix(c, c*vec3(1.06,1.0,0.90), smoothstep(0.35,0.9,l)*0.45);
      vec2 d = (vUv-0.5)*vec2(aspect,1.);
      c *= 1.0 - smoothstep(0.35, 1.05, length(d))*0.55;
      if (pixelMode > 0.5) { c += (bayer4(gl_FragCoord.xy) - 0.5) * 0.045; c = nearest(clamp(c, 0., 1.)); }
      else c += (h(vUv*vec2(1000.,1700.) + fract(time*7.))-0.5)*0.022;
      gl_FragColor = vec4(c,1.);
    }`,
});
composer.addPass(grade);
let useBloom = true;

// ---------- photos ----------
let manifest = sampleManifest();
let memories = null;
const fontsReady = Promise.race([
  Promise.all([document.fonts.load('italic 500 40px "Cormorant Garamond"'), document.fonts.load('italic 600 40px "Cormorant Garamond"'), document.fonts.load('500 20px Manrope')]),
  new Promise(r => setTimeout(r, 3000)),
]);
const manifestReady = fetch('photos.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : null))
  .then(m => { if (m && m.years && m.years.length) manifest = m; })
  .catch(() => {})
  .then(() => fontsReady)
  .then(() => {
    memories = createMemories(scene, manifest);
    document.documentElement.style.setProperty('--years', manifest.years.length);
    if (manifest.sample) $('memHint').textContent = 'These are sample frames until real photos are added. Keep scrolling through the years.';
  });

// ---------- layout ----------
const look = V(0, 0, 0), pos = V(0, 0, 0);
const tLook = V(0, 0, 0), tPos = V(0, 0, 0);
let layout = {};
function computeLayout() {
  // The classic view across the bay: MBS a little right of centre, ArtScience and the
  // Helix Bridge to its left, the financial district to its right. Horizon ~62% down.
  const a = camera.aspect, vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needW = a < 1 ? 104 : 160, cx = a < 1 ? -6 : -10;
  const halfH = Math.max(46 / 0.62, needW / 2 / a);
  const dist = halfH / vt;
  const lookY = 0.22 * halfH;
  layout = {
    dist, visW: 2 * halfH * a,
    hub: { pos: V(cx, 3.2, -12 + dist), look: V(cx, lookY, -12) },
    gate: { pos: V(cx + 30, 6, -12 + dist + 220), look: V(cx, lookY + 10, -12) },
    // close, slowly drifting views of MBS for the messages and the letter
    layers: { pos: V(-58, 7, 72), look: V(4, 24, -12) },
    letter: { pos: V(44, 5, 64), look: V(-6, 20, -12) },
  };
  bay.foreground.place(layout.hub.pos, a, camera.fov);
}
let lastW = 0;
function onResize() {
  const { w, h } = size();
  // iOS shows/hides its toolbar while scrolling; the canvas is sized to the large viewport, so ignore that
  if (w === lastW && Math.abs(h - renderer.domElement.height / renderer.getPixelRatio()) < 2) return;
  lastW = w;
  if (PIXEL) { dpr = pixelDpr(); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); }
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 56 : 48;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  computeLayout();
  routes = null;
}
addEventListener('resize', onResize);
onResize();
pos.copy(layout.gate.pos); look.copy(layout.gate.look);

// ---------- chapters ----------
const chapters = [...document.querySelectorAll('.ch')];
const dots = $('dots');
chapters.forEach((c, i) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', c.dataset.label);
  b.addEventListener('click', () => scrollTo({ top: c.offsetTop + (i === 1 ? innerHeight * 0.3 : 0), behavior: 'smooth' }));
  dots.append(b);
});
function chapterProgress(c) {
  const r = c.getBoundingClientRect(), span = Math.max(1, r.height - innerHeight);
  return clamp01(-r.top / span);
}
function activeChapter() {
  const mid = innerHeight * 0.5;
  for (let i = chapters.length - 1; i >= 0; i--) if (chapters[i].getBoundingClientRect().top <= mid) return i;
  return 0;
}

// ---------- opening ----------
let started = false, startT = 0;
document.body.classList.add('locked');
$('openBtn').addEventListener('click', async () => {
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch {}
  start();
});
function start() {
  started = true; startT = performance.now();
  $('gate').classList.remove('show');
  document.body.classList.remove('locked');
  scrollTo(0, 0);
  setTimeout(() => document.body.classList.add('begun'), 2600);
}
$('replayBtn').addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
$('styleBtn').textContent = PIXEL ? 'Switch to realistic' : 'Switch to pixel art';
$('styleBtn').addEventListener('click', () => {
  const q = new URLSearchParams(location.search);
  if (PIXEL) q.delete('style'); else q.set('style', 'pixel');
  q.set('skip', '1');
  location.search = q.toString();
});

const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('deviceorientation', e => {
  if (e.gamma == null) return;
  tilt.tx = THREE.MathUtils.clamp(e.gamma / 30, -1, 1);
  tilt.ty = THREE.MathUtils.clamp((e.beta - 55) / 30, -1, 1);
});
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { tilt.tx = (e.clientX / innerWidth - 0.5) * 1.2; tilt.ty = -(e.clientY / innerHeight - 0.5) * 0.6; } });

// ---------- taps on the bay (the story layer sits on top, so we raycast from its clicks) ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
$('story').addEventListener('click', e => {
  if (e.target.closest('button, a, .msg-card, .letter')) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const ch = chapters[activeChapter()].id;
  if (ch === 'ch-mem' && memories) {
    for (const h of ray.intersectObjects(memories.frames, false)) {
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.dot(ray.ray.direction) < 0) { openLightbox(h.object.userData.yearIndex, h.object.userData.photoIndex); return; }
    }
  }
  if (ch === 'ch-finale') {
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(new THREE.Plane(V(0, 0, 1), 16), hit)) { hit.y = THREE.MathUtils.clamp(hit.y, 22, 95); fw.launch(hit); }
  }
});

// ---------- photo viewer ----------
const track = $('lbTrack');
let lbYear = null;
function openLightbox(yi, pi) {
  const y = manifest.years[yi];
  lbYear = y;
  track.replaceChildren(...y.photos.map((p, i) => {
    const s = document.createElement('figure'); s.className = 'lb-slide'; s.style.margin = '0';
    if (p.sample) {
      const d = document.createElement('div'); d.className = 'lb-sample';
      d.style.background = `linear-gradient(135deg, hsl(${(y.year * 37 + i * 50) % 360} 22% 32%), hsl(${(y.year * 37 + i * 50 + 60) % 360} 20% 46%))`;
      d.textContent = `Your ${y.year} photo goes here`;
      s.append(d);
    } else {
      const img = new Image(); img.decoding = 'async'; img.loading = Math.abs(i - pi) < 2 ? 'eager' : 'lazy';
      img.src = p.lg; img.alt = p.caption || `A photo from ${y.year}`;
      if (p.w && p.h) { img.width = p.w; img.height = p.h; }
      s.append(img);
    }
    if (p.caption) s.append(Object.assign(document.createElement('figcaption'), { className: 'lb-cap', textContent: p.caption }));
    if (p.date) s.append(Object.assign(document.createElement('p'), { className: 'lb-date', textContent: new Date(p.date).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) }));
    return s;
  }));
  $('lightbox').hidden = false;
  document.body.classList.add('locked');
  requestAnimationFrame(() => { track.scrollLeft = pi * track.clientWidth; updateCount(); });
}
function closeLightbox() { $('lightbox').hidden = true; document.body.classList.remove('locked'); }
function updateCount() { if (lbYear) $('lbCount').textContent = `${lbYear.year} · ${Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) + 1} of ${lbYear.photos.length}`; }
track.addEventListener('scroll', updateCount, { passive: true });
$('lbClose').addEventListener('click', closeLightbox);
addEventListener('keydown', e => {
  if ($('lightbox').hidden) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowRight') track.scrollBy({ left: track.clientWidth, behavior: 'smooth' });
  if (e.key === 'ArrowLeft') track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' });
});

// ---------- Layers of Love: each scroll step peels one layer ----------
const LAYER_COLORS = ['#d9587a', '#e9a15b', '#e8cf72', '#74b98d', '#5e9fcf', '#9a84cc', '#d97aa6', '#62b8ad', '#d9785a', '#a6c46a'];
const layers = (content.layers || []).filter(l => l && l.message);
document.documentElement.style.setProperty('--layers', layers.length);
const cake = $('cake');
const lh = Math.round(Math.min(40, Math.max(26, 240 / Math.max(1, layers.length))));
cake.style.setProperty('--lh', lh + 'px');
cake.replaceChildren(...layers.map((l, i) => { const d = document.createElement('div'); d.className = 'layer'; d.style.setProperty('--c', LAYER_COLORS[i % LAYER_COLORS.length]); return d; }));
let shownStep = -2;
function updateLayers(p) {
  const n = layers.length;
  const step = Math.min(n, Math.floor(p * (n + 0.6)));     // 0 = whole cake, k = k layers peeled
  if (step === shownStep) return;
  shownStep = step;
  [...cake.children].forEach((el, i) => el.classList.toggle('peeled', i < step));
  const card = $('msgCard');
  if (step === 0) { card.classList.remove('show'); $('peelCount').textContent = `A kueh lapis, one layer for each of us`; return; }
  const l = layers[step - 1];
  card.style.setProperty('--c', LAYER_COLORS[(step - 1) % LAYER_COLORS.length]);
  card.querySelector('.msg-from').textContent = `From ${clean(l.from)}`;
  card.querySelector('.msg-text').textContent = clean(l.message);
  card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
  $('peelCount').textContent = step < n ? `Layer ${step} of ${n}` : 'Every layer, every one of us';
}

// ---------- the ang bao: scroll opens it, then the letter reads up the screen ----------
const angbao = $('angbao'), letter = $('letter'), letterInner = $('letterInner');
function updateLetter(p) {
  const open = smooth(0.04, 0.16, p);           // flap opens
  const lift = smooth(0.16, 0.3, p);            // letter rises out
  const read = clamp01((p - 0.3) / 0.65);       // then the text scrolls past
  angbao.style.setProperty('--open', open.toFixed(3));
  angbao.style.opacity = String(1 - lift);
  angbao.style.transform = `translateY(${lift * 40}px) scale(${1 - lift * 0.15})`;
  letter.style.opacity = String(lift);
  letter.style.transform = `translateY(${(1 - lift) * 60}px)`;
  const extra = Math.max(0, letterInner.scrollHeight - letter.clientHeight + 40);
  letterInner.style.transform = `translateY(${-read * extra}px)`;
}

// ---------- the flight: scroll position → where the camera is in Marina Bay ----------
// Each chapter has its own path. Entering a chapter, the camera flies from where the last one
// ended along a curve (through a control point, so it never cuts through a building).
const catmull = pts => new THREE.CatmullRomCurve3(pts, false, 'centripetal');
const bez = (a, c, b, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * (1 - t) * t).addScaledVector(b, t * t);
let routes = null;
function buildRoutes() {
  const h = layout.hub;
  const D = () => (camera.aspect < 1 ? 21 : 23);
  const helixPose = s => {
    const ang = s * Math.PI * 2, y = HELIX.baseY + s * HELIX.perYear;
    return { pos: V(HELIX.x + Math.sin(ang) * D(), y + 2.4, HELIX.z + Math.cos(ang) * D()), look: V(HELIX.x, y + 0.5, HELIX.z) };
  };
  // 1. from the Esplanade railing, low across the water, past the ArtScience lotus, to the foot of the spiral
  const introPos = catmull([h.pos.clone(), V(-14, 4.5, 118), V(-46, 5, 52), V(-30, 6.5, 40), helixPose(0).pos]);
  const introLook = catmull([h.look.clone(), V(-24, 16, -12), V(-44, 7, 3), V(-10, 8, 12), helixPose(0).look]);
  // 3. walking the SkyPark deck, looking over the financial district and out to sea
  const deckPos = catmull([V(36, 44.4, -7), V(18, 44.6, -6.5), V(-2, 44.4, -7), V(-22, 44.6, -8)]);
  const deckLook = catmull([V(150, 26, -40), V(140, 22, -70), V(110, 18, -110), V(60, 16, -150)]);
  // 4. down behind MBS, drifting between the Supertrees
  // drifting along the back of the grove: Supertrees in front, Marina Bay Sands glowing behind them
  const arc = [V(-6, 3.4, -104), V(4, 3.8, -109), V(14, 3.6, -111), V(24, 3.9, -109), V(34, 3.5, -103)];
  const arcLook = [V(-2, 22, -12), V(2, 24, -12), V(6, 25, -12), V(10, 24, -12), V(14, 22, -12)];
  const grovePos = catmull(arc), groveLook = catmull(arcLook);
  // 5. up and out for the aerial view of the whole bay
  // over the SkyPark, then down to the water in front of the bay for the fireworks
  const restPos = h.pos.clone().add(V(4, 0.6, -34)), restLook = h.look.clone().add(V(4, 5, 0));
  const finPos = catmull([grovePos.getPoint(1), V(20, 20, -114), V(-42, 22, -68), V(-52, 16, -8), V(-28, 10, 56), restPos.clone().add(V(-8, 2, 20)), restPos]);
  const finLook = catmull([groveLook.getPoint(1), V(6, 26, -12), V(0, 24, -12), V(0, 22, -12), V(2, 22, -12), restLook, restLook]);
  routes = [
    { fn: p => ({ pos: introPos.getPoint(p), look: introLook.getPoint(p) }) },
    { fn: p => { memS = p * (manifest.years.length - 0.05); return helixPose(memS); } },
    { fn: p => ({ pos: deckPos.getPoint(p), look: deckLook.getPoint(p) }), ctrl: V(40, 70, 20), tin: 0.12 },
    { fn: p => ({ pos: grovePos.getPoint(p), look: groveLook.getPoint(p) }), ctrl: V(-34, 52, -40), tin: 0.1 },
    { fn: p => { const q = smooth(0, 0.7, p); return { pos: finPos.getPoint(q), look: finLook.getPoint(q) }; } },
  ];
}
function routePose(i, p) {
  if (!routes) buildRoutes();
  const r = routes[i];
  if (!r.tin) return r.fn(p);
  const start = r.fn(0);
  if (p >= r.tin) return r.fn((p - r.tin) / (1 - r.tin));
  const prev = routes[i - 1].fn(1), k = smooth(0, r.tin, p);
  return { pos: bez(prev.pos, r.ctrl, start.pos, k), look: prev.look.clone().lerp(start.look, k) };
}

// ---------- frame loop ----------
let memS = 0, shownYear = -1;
let lastNow = performance.now(), elapsed = 0, frameTimes = [], lastCheck = 0, nextFw = 0, finaleShown = false;
function frame() {
  const now = performance.now(); const dt = Math.min((now - lastNow) / 1000, 0.05); lastNow = now; elapsed += dt;
  const t = elapsed;
  tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 3);
  tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 3);

  let follow = 3;
  if (!started) {
    tPos.copy(layout.gate.pos); tPos.x += Math.sin(t * 0.15) * 6; tLook.copy(layout.gate.look);
    follow = 2;
  } else {
    const ai = activeChapter();
    const id = chapters[ai].id;
    const p = chapterProgress(chapters[ai]);
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === ai));
    const since = (now - startT) / 1000;
    const pose = routePose(ai, p);
    document.body.classList.toggle('scrolled', scrollY > 30);
    // the greeting fades as the flight begins
    $('ch-intro').querySelector('.title').style.opacity = id === 'ch-intro' ? String(1 - smooth(0.1, 0.24, p)) : '0';
    if (id === 'ch-mem' && memories) {
      const yi = Math.min(manifest.years.length - 1, Math.floor(memS + 0.2));
      if (yi !== shownYear) { shownYear = yi; $('memYear').textContent = manifest.years[yi].year; $('memTitle').textContent = manifest.years[yi].title || ''; }
    }
    if (id === 'ch-layers') updateLayers(clamp01((p - 0.12) / 0.88));
    if (id === 'ch-letter') updateLetter(clamp01((p - 0.1) / 0.9));
    if (memories) memories.group.visible = ai === 1 || (ai === 0 && p > 0.6) || (ai === 2 && p < 0.15);
    if (id === 'ch-finale') {
      if (!finaleShown) { finaleShown = true; nextFw = 0.8; }
      nextFw -= dt;
      if (nextFw <= 0 && p > 0.25) {
        nextFw = 1.1 + Math.random() * 1.6;
        const heart = Math.random() < 0.2;
        fw.launch(V(-10 + (Math.random() - 0.5) * 110, 46 + Math.random() * 30, -14 - Math.random() * 24), heart ? { style: 'heart', palette: fw.palettes[1] } : {});
      }
    }
    if (id !== 'ch-finale') finaleShown = false;
    tPos.copy(pose.pos); tLook.copy(pose.look);
    tPos.x += tilt.x * 5; tLook.x += tilt.x * 8; tLook.y += tilt.y * 4;
    follow = QS.has('snap') ? 60 : since < 4 ? 0.9 + since * 0.4 : 2.6;   // a slow glide in after "Open", then follows the scroll smoothly
  }
  const f = 1 - Math.exp(-dt * follow);
  pos.lerp(tPos, f); look.lerp(tLook, f);
  camera.position.copy(pos); camera.lookAt(look);

  bay.update(t, dt);
  fw.update(dt, renderer.getPixelRatio());
  if (memories && memories.group.visible) memories.update(t, memS);

  grade.uniforms.time.value = t; grade.uniforms.aspect.value = camera.aspect;
  if (useBloom) composer.render(); else renderer.render(scene, camera);

  frameTimes.push(dt);
  if (t - lastCheck > 2.5 && frameTimes.length > 60) {
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    frameTimes = []; lastCheck = t;
    if (avg > 0.026 && !PIXEL) {
      if (dpr > 1.25) { dpr = Math.max(1, dpr - 0.5); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); lastW = 0; onResize(); }
      else if (useBloom) useBloom = false;
    }
  }
}

Promise.all([fontsReady, manifestReady]).then(() => {
  renderer.setAnimationLoop(frame);
  const btn = $('openBtn');
  btn.disabled = false; btn.textContent = 'Open';
  if (QS.get('skip')) { pos.copy(layout.hub.pos); look.copy(layout.hub.look); start(); startT -= 10000; }
  if (QS.get('ch')) setTimeout(() => { const c = $(QS.get('ch')); if (c) scrollTo(0, c.offsetTop + (Number(QS.get('p') || 0) * (c.offsetHeight - innerHeight))); }, 400);
});
document.addEventListener('visibilitychange', () => { lastNow = performance.now(); renderer.setAnimationLoop(document.hidden ? null : frame); });
window.__bay = { scene, renderer, openLightbox };
