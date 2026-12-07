import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import content from '../content.js';
import { createBay } from './scene.js';
import { createFireworks } from './fireworks.js';
import { sampleManifest } from './memories.js';
import { createLanterns } from './lanterns.js';

const $ = id => document.getElementById(id);
const clean = s => String(s ?? '').replace(/^\s*✏️\s*/u, '');
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// The bay's pixel-art grid stays the same on every device.
const QS = new URLSearchParams(location.search);
const PIXEL = true;   // pixel art is the only style now
let CAM = QS.get('cam') ? QS.get('cam').split(',').map(Number) : null;   // testing: ?cam=x,y,z,lookX,lookY,lookZ
window.__cam = a => { CAM = a; };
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
const pixelRatio = (w, h) => PIXEL ? Math.min(1, (w < h ? 200 : 380) / w) : Math.min(window.devicePixelRatio || 1, 2);
const initialSize = size();
const bufferSize = new THREE.Vector2();
renderer.setDrawingBufferSize(initialSize.w, initialSize.h, pixelRatio(initialSize.w, initialSize.h));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const camera = new THREE.PerspectiveCamera(52, initialSize.w / initialSize.h, 0.5, 3000);
const bay = createBay(renderer, { pixel: PIXEL });
const scene = bay.scene;
const fw = createFireworks(scene);
const lanterns = createLanterns(scene);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PIXEL ? 0 : 4 }));
// Size the passes in drawing-buffer pixels so resizing allocates each target once.
composer.setPixelRatio(1);
composer.addPass(new RenderPass(scene, camera));
const bloom = PIXEL ? new UnrealBloomPass(renderer.getDrawingBufferSize(bufferSize), 0.4, 0.3, 0.6) : new UnrealBloomPass(renderer.getDrawingBufferSize(bufferSize), 0.55, 0.55, 0.62);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const PALETTE = [
  // night blues, from the zenith down to the city glow
  '#03050c', '#070c1c', '#0a1430', '#0e1d44', '#14295c', '#1c3a78', '#2a5290', '#3d6aa8', '#5a86c0',
  // greys and purples for the clouds, steel and shadow
  '#141a30', '#1f2544', '#26303f', '#2e2a4f', '#3a2f66', '#52407a', '#3f3558', '#5a4554', '#7a5a5e', '#9c7468',
  // lamplight, windows, gold
  '#6e4a2a', '#b8813f', '#c98d64', '#e8b07a', '#f6c46c', '#ffcc4d', '#ffd9a0', '#fff3dc',
  // cool whites and glass
  '#cfe0f2', '#8aa6c8', '#4f6a8f',
  // the colours of the lights: Supertree magenta, Shoppes violet, pool teal, aviation red, greens
  '#c45cd6', '#8a3fa0', '#5d3a80', '#ff8fc8', '#3fb7a8', '#2a6b73', '#4fc3d6', '#d9343a', '#16301f', '#2a5233', '#5a7a3a',
].map(h => new THREE.Color(h));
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

// ---------- photos ----------
let manifest = sampleManifest();
function loadPhotoManifest() {
  fetch('photos.json', { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : null)
    .then(m => { if (m?.years?.length) manifest = m; })
    .catch(() => {});   // the sample manifest is available while photos load
}

// ---------- layout ----------
const look = V(0, 0, 0), pos = V(0, 0, 0);
const tLook = V(0, 0, 0), tPos = V(0, 0, 0);
let layout = {};
let routes = null;
function computeLayout() {
  // The opening view is the classic one from Merlion Park: the Merlion close on the right,
  // spouting into the bay, Marina Bay Sands across the water. Portrait phones stand a little
  // further back so the whole SkyPark fits.
  const a = camera.aspect, back = a < 1 ? 1 : 0;
  layout = {
    hub: { pos: V(-85 - back * 0.4, 2.4, 128.5 + back * 0.8), look: a < 1 ? V(0, 18, 4) : V(-14, 18, 0) },
    gate: { pos: V(-40, 9, 96), look: V(0, 24, -12) },
  };
}
let lastW = 0, lastH = 0;
function onResize() {
  const { w, h } = size();
  // iOS shows/hides its toolbar while scrolling; the canvas is sized to the large viewport, so ignore that
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 56 : 48;
  camera.updateProjectionMatrix();
  renderer.getSize(bufferSize);
  if (w !== bufferSize.x || h !== bufferSize.y) {
    renderer.setDrawingBufferSize(w, h, pixelRatio(w, h));
  }
  renderer.getDrawingBufferSize(bufferSize);
  composer.setSize(bufferSize.x, bufferSize.y);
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
  b.addEventListener('click', () => scrollTo({ top: c.offsetTop, behavior: 'smooth' }));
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
const openButton = $('openBtn');
document.body.classList.add('locked');
openButton.addEventListener('click', () => {
  // iOS can leave the motion permission prompt pending while the story starts.
  try { window.DeviceOrientationEvent?.requestPermission?.().catch(() => {}); } catch {}
  start();
});
function start() {
  if (started) return;
  started = true; startT = performance.now();
  $('gate').classList.remove('show');
  document.body.classList.remove('locked');
  scrollTo(0, 0);
  setTimeout(() => document.body.classList.add('begun'), 2600);
}
$('replayBtn').addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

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
  // tap the water: send up your own lantern
  const hitW = new THREE.Vector3();
  if (ray.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), 0), hitW) && hitW.distanceTo(camera.position) < 260 && (ch === 'ch-lanterns' || ray.ray.direction.y < -0.05)) {
    if (ch !== 'ch-finale' || ray.ray.direction.y < -0.02) { lanterns.releaseAt(hitW); return; }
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
// Every stop is framed after a real photo of the bay.
function buildRoutes() {
  const h = layout.hub;
  const path = (pts) => catmull(pts.map(p => V(...p)));
  // 1. Merlion Park (the title), then out across the water to the front of Marina Bay Sands
  const introPos = catmull([h.pos.clone(), h.pos.clone().add(V(1.5, 0.8, -1.5)), V(-70, 6, 100), V(-50, 5, 72), V(-30, 3.6, 54)]);
  const introLook = catmull([h.look.clone(), h.look.clone(), V(-8, 20, -12), V(0, 22, -12), V(-2, 22, -12)]);
  // 2. lanterns: rising with them from the water, up the face of the towers, to the SkyPark's bow
  const lanPos = path([[-30, 3.6, 54], [-31, 9, 46], [-36, 20, 34], [-44, 33, 22], [-52, 46, 10], [-54, 52, 2]]);
  const lanLook = path([[-2, 22, -12], [-6, 26, -12], [-14, 32, -12], [-22, 38, -12], [-29, 41, -12], [-31, 42, -11.6]]);
  // 3. the messages: over the bow, then along the SkyPark's west edge, looking out over the lanterns to the city
  const deckPos = path([[-54, 52, 2], [-50, 54, 6], [-40, 52, 10], [-28, 50, 12], [-14, 48, 12]]);
  const deckLook = path([[-31, 42, -11.6], [-30, 38, 40], [-20, 31, 90], [-10, 27, 140], [4, 24, 180]]);
  // 4. the letter: in the Supertree Grove, looking up through the trees at the towers
  const grovePos = path([[23, 2.3, -103], [18, 2.2, -100], [13, 2.2, -98], [8, 2.4, -99]]);
  const groveLook = path([[4, 29, -12], [0, 30, -12], [-2, 30, -12], [-6, 29, -12]]);
  // 5. the finale: up over the Gardens and MBS, the aerial over the bay from above Clifford Pier,
  //    down onto the water facing the Merlion and the CBD skyline, then home to Merlion Park for the fireworks
  const restPos = h.pos.clone(), restLook = h.look.clone().add(V(0, 4, 0));
  const finPos = catmull([grovePos.getPoint(1), V(30, 70, -50), V(-16, 78, 60), V(-20, 60, 150), V(-60, 26, 116), V(-94, 4, 100), V(-96, 3.5, 116), restPos.clone().add(V(-1, 0.6, 2)), restPos]);
  const finLook = catmull([groveLook.getPoint(1), V(0, 30, -12), V(4, 14, -24), V(5, 16, -25), V(-30, 18, 160), V(-29, 18, 200), V(-40, 16, 40), restLook, restLook]);
  routes = [
    { fn: p => { const q = smooth(0.12, 1, p); return { pos: introPos.getPoint(q), look: introLook.getPoint(q) }; } },
    { fn: p => ({ pos: lanPos.getPoint(p), look: lanLook.getPoint(p) }) },
    { fn: p => ({ pos: deckPos.getPoint(p), look: deckLook.getPoint(p) }) },
    { fn: p => ({ pos: grovePos.getPoint(p), look: groveLook.getPoint(p) }), ctrl: V(10, 80, -40), tin: 0.14 },
    { fn: p => { const q = smooth(0, 0.75, p); return { pos: finPos.getPoint(q), look: finLook.getPoint(q) }; } },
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
let lastCh = '', lanternsWarm = false;
let lastNow = performance.now(), elapsed = 0, nextFw = 0, finaleShown = false;
let ready = false, pageActive = true, contextLost = false, needsEnvironment = false;
function frame() {
  if (needsEnvironment) {
    bay.refreshEnvironment();
    needsEnvironment = false;
  }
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
    // lanterns: a few drift up all the time; the lantern chapter fills the bay, and the finale lets them all go
    if (id !== lastCh) {
      if (id === 'ch-lanterns' && !lanternsWarm) { lanternsWarm = true; lanterns.burst(90, 70); }
      if (id === 'ch-finale') lanterns.burst(140);
      lastCh = id;
    }
    lanterns.setRate(id === 'ch-lanterns' ? 2.2 : id === 'ch-layers' ? 1.2 : id === 'ch-finale' ? 1.5 : id === 'ch-intro' && p > 0.6 ? 0.8 : 0.35);
    if (id === 'ch-layers') updateLayers(clamp01((p - 0.12) / 0.88));
    if (id === 'ch-letter') updateLetter(clamp01((p - 0.1) / 0.9));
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
    if (CAM) { tPos.set(CAM[0], CAM[1], CAM[2]); tLook.set(CAM[3], CAM[4], CAM[5]); }
    tPos.x += tilt.x * 5; tLook.x += tilt.x * 8; tLook.y += tilt.y * 4;
    follow = QS.has('snap') ? 60 : since < 4 ? 0.9 + since * 0.4 : 2.6;   // a slow glide in after "Open", then follows the scroll smoothly
  }
  const f = 1 - Math.exp(-dt * follow);
  pos.lerp(tPos, f); look.lerp(tLook, f);
  camera.position.copy(pos); camera.lookAt(look);

  bay.update(t, dt);
  fw.update(dt, renderer.getPixelRatio());
  lanterns.update(t, dt, camera, renderer);

  grade.uniforms.time.value = t; grade.uniforms.aspect.value = camera.aspect;
  composer.render();
  if (!ready && !renderer.getContext().isContextLost()) {
    ready = true;
    openButton.disabled = false;
    openButton.textContent = 'Open';
    loadPhotoManifest();
    if (QS.get('ch')) setTimeout(() => { const c = $(QS.get('ch')); if (c) scrollTo(0, c.offsetTop + (Number(QS.get('p') || 0) * (c.offsetHeight - innerHeight))); }, 400);
  }
}

function syncAnimation() {
  lastNow = performance.now();
  renderer.setAnimationLoop(pageActive && !document.hidden && !contextLost ? frame : null);
}
document.addEventListener('visibilitychange', syncAnimation);
addEventListener('pagehide', () => { pageActive = false; syncAnimation(); });
addEventListener('pageshow', () => { pageActive = true; syncAnimation(); });
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
  syncAnimation();
  bay.releaseEnvironment();
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  // The reflection and composer targets are recreated by Three. The baked sky needs a fresh render.
  needsEnvironment = true;
  syncAnimation();
});

lanterns.burst(24, 140);   // a few already drifting high over the bay
if (QS.get('skip')) { pos.copy(layout.hub.pos); look.copy(layout.hub.look); start(); startT -= 10000; }
window.__bay = { scene, renderer, openLightbox };
syncAnimation();
