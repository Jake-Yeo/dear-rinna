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
// ?style=pixel renders the bay as pixel art: tiny resolution, night palette, ordered dithering
const QS = new URLSearchParams(location.search);
const PIXEL = QS.get('style') === 'pixel';
const pixelDpr = () => Math.min(1, (innerWidth < innerHeight ? 200 : 380) / innerWidth);
document.documentElement.classList.toggle('pixel', PIXEL);
document.documentElement.classList.toggle('clean', QS.has('clean'));
const clean = s => String(s ?? '').replace(/^\s*✏️\s*/u, '');
const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- fill in personal text ----------
document.querySelectorAll('[data-c]').forEach(el => {
  const v = el.dataset.c.split('.').reduce((o, k) => o?.[k], content);
  if (v != null) el.textContent = clean(v);
});
document.title = `Dear ${content.name}`;
$('letterBody').replaceChildren(...(content.letter?.paragraphs || []).map(p => Object.assign(document.createElement('p'), { textContent: clean(p) })));

// ---------- renderer ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('bay'), antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('noGL').hidden = false; $('gate').classList.remove('show');
  throw e;
}
const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
let dpr = PIXEL ? pixelDpr() : maxDpr;
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.5, 3000);
const bay = createBay(renderer, { pixel: PIXEL });
const scene = bay.scene;
const fw = createFireworks(scene);

// Apple GPUs make 4x MSAA nearly free, so keep it on for clean edges on thin structures
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PIXEL ? 0 : 4 }));
composer.setPixelRatio(dpr);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = PIXEL ? new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.3, 0.6) : new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.55, 0.62);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// film finish: gentle teal/amber split-tone, vignette, fine grain
const PALETTE = ['#05060d', '#0b0f1e', '#10152a', '#141a30', '#181d36', '#1f2544', '#25223f', '#2e2a4f', '#332c4a', '#3f3558', '#4a3a55', '#5a4554', '#695060', '#7a5a5e', '#9c7468',
  '#c98d64', '#e8b07a', '#ffd9a0', '#fff3dc', '#f6c46c', '#b8813f', '#6e4a2a', '#cfe0f2', '#8aa6c8', '#4f6a8f',
  '#c45cd6', '#8a3fa0', '#ff8fc8', '#3fb7a8', '#2a6b73', '#d9343a', '#0f2236', '#1a3a52', '#26303f'].map(h => new THREE.Color(h));
// colours here are compared in display (sRGB) space, after the output pass
PALETTE.forEach(c => c.convertLinearToSRGB());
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
      if (pixelMode > 0.5) {
        c += (bayer4(gl_FragCoord.xy) - 0.5) * 0.045;   // ordered dither, the classic pixel-art texture
        c = nearest(clamp(c, 0., 1.));
      } else {
        c += (h(vUv*vec2(1000.,1700.) + fract(time*7.))-0.5)*0.022;
      }
      gl_FragColor = vec4(c,1.);
    }`,
});
composer.addPass(grade);
let useBloom = true;

// ---------- photos ----------
let manifest = sampleManifest();
let memories = null;
const manifestReady = fetch('photos.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : null))
  .then(m => { if (m && m.years && m.years.length) manifest = m; })
  .catch(() => {})
  .finally(() => {
    memories = createMemories(scene, manifest);
    const ys = manifest.years;
    $('scrub').max = String(ys.length - 1);
    $('scrubFirst').textContent = ys[0].year;
    $('scrubLast').textContent = ys[ys.length - 1].year;
    $('memSample').hidden = !manifest.sample;
  });

// ---------- layout ----------
const look = V(0, 0, 0), pos = V(0, 0, 0);
const tLook = V(0, 0, 0), tPos = V(0, 0, 0);
let layout = {};
function computeLayout() {
  // The classic view across the bay: MBS a little right of centre, ArtScience and the
  // Helix Bridge to its left, the financial district to its right. Horizon ~60% down.
  const a = camera.aspect, vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needW = a < 1 ? 104 : 160, cx = a < 1 ? -6 : -10;
  const halfH = Math.max(46 / 0.62, needW / 2 / a);
  const dist = halfH / vt;
  const lookY = 0.2 * halfH;
  layout = {
    dist, visW: 2 * halfH * a,
    hub: { pos: V(cx, 3.2, -12 + dist), look: V(cx, lookY, -12) },
    gate: { pos: V(cx + 30, 6, -12 + dist + 220), look: V(cx, lookY + 10, -12) },
  };
  bay.foreground.place(layout.hub.pos, a, camera.fov);
}
function onResize() {
  if (PIXEL) { dpr = pixelDpr(); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); }
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 56 : 48;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setSize(innerWidth, innerHeight);
  bloom.resolution.set(innerWidth, innerHeight);
  computeLayout();
}
addEventListener('resize', onResize);
onResize();
pos.copy(layout.gate.pos); look.copy(layout.gate.look);

// ---------- fonts ----------
const fontsReady = Promise.race([
  Promise.all([document.fonts.load('italic 500 40px "Cormorant Garamond"'), document.fonts.load('italic 600 40px "Cormorant Garamond"'), document.fonts.load('500 20px Manrope')]),
  new Promise(r => setTimeout(r, 3000)),
]);

// ---------- modes ----------
let mode = 'gate';
let modeT = 0;
let memS = 0, memTarget = 0, memVel = 0;
const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
let introDone = false;

function setPose(p, l) { tPos.copy(p); tLook.copy(l); }

function showOnly(...ids) {
  ['hub', 'memUI', 'layersRoom', 'letterRoom', 'fwUI', 'lightbox'].forEach(id => { $(id).hidden = !ids.includes(id); });
}

function goHub() {
  const from = mode;
  mode = 'hub'; modeT = 0;
  showOnly('hub');
  requestAnimationFrame(() => { $('hub').classList.add('show'); $('title').classList.add('show'); });
  if (from === 'memories') setTimeout(() => { if (mode !== 'memories' && memories) memories.group.visible = false; }, 1800);
}

function enterRoom(room) {
  $('hub').classList.remove('show');
  $('title').classList.remove('show');
  if (room === 'memories') {
    if (!memories) return;
    mode = 'memories';
    memories.group.visible = true;
    showOnly('memUI');
  } else if (room === 'fireworks') {
    mode = 'fireworks';
    showOnly('fwUI');
    setTimeout(() => fw.launch(V(-10, 48, -12)), 400);
  } else if (room === 'layers') {
    mode = 'layers'; showOnly('layersRoom'); buildCake();
  } else if (room === 'letter') {
    mode = 'letter'; showOnly('letterRoom'); resetAngbao();
  }
  modeT = 0;
}
document.querySelectorAll('.tile').forEach(b => b.addEventListener('click', () => enterRoom(b.dataset.room)));
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { if (mode === 'letter') resetAngbao(); goHub(); }));

// ---------- opening sequence ----------
let introT = 0;
const introEvents = [];
function startIntro() {
  mode = 'intro'; introT = 0; introDone = false;
  $('gate').classList.remove('show');
  $('hub').classList.remove('show'); $('title').classList.remove('show');
  showOnly();
  pos.copy(layout.gate.pos); look.copy(layout.gate.look);
  setTimeout(() => { if (mode === 'intro') $('skipBtn').hidden = false; }, 1500);
  introEvents.length = 0;
  introEvents.push(
    [4.2, () => $('title').classList.add('show')],
    [9.0, () => finishIntro()],
  );
}
function finishIntro() {
  if (introDone) return;
  introDone = true;
  $('skipBtn').hidden = true;
  goHub();
}
$('skipBtn').addEventListener('click', () => { introEvents.length = 0; finishIntro(); });
$('replayBtn').addEventListener('click', startIntro);
$('styleBtn').textContent = PIXEL ? 'Switch to realistic' : 'Switch to pixel art';
$('styleBtn').addEventListener('click', () => {
  const q = new URLSearchParams(location.search);
  if (PIXEL) q.delete('style'); else q.set('style', 'pixel');
  q.set('skip', '1');
  location.search = q.toString();
});

$('openBtn').addEventListener('click', async () => {
  // iPhone asks permission for motion; used for the gentle tilt-to-look effect
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch {}
  startIntro();
});
addEventListener('deviceorientation', e => {
  if (e.gamma == null) return;
  tilt.tx = THREE.MathUtils.clamp(e.gamma / 30, -1, 1);
  tilt.ty = THREE.MathUtils.clamp((e.beta - 55) / 30, -1, 1);
});

// ---------- touch on the bay ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = null;
const canvas = $('bay');
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now() }; memVel = 0; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!down) {
    if (e.pointerType === 'mouse' && mode === 'hub') { tilt.tx = (e.clientX / innerWidth - 0.5) * 1.4; tilt.ty = -(e.clientY / innerHeight - 0.5) * 0.8; }
    return;
  }
  const dx = e.clientX - down.lx, dy = e.clientY - down.ly;
  down.lx = e.clientX; down.ly = e.clientY;
  if (mode === 'memories') {
    const d = (-dx / innerWidth) * 0.6 + (-dy / innerHeight) * 0.9;
    memTarget = THREE.MathUtils.clamp(memTarget + d, 0, manifest.years.length - 0.05);
    memVel = d / Math.max(1, (performance.now() - down.t) / 1000) * 0.02 + memVel * 0.6;
  } else if (mode === 'hub') {
    tilt.tx = THREE.MathUtils.clamp(tilt.tx + dx / innerWidth * 2, -1, 1);
    tilt.ty = THREE.MathUtils.clamp(tilt.ty - dy / innerHeight * 1.2, -1, 1);
  }
});
canvas.addEventListener('pointerup', e => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
  down = null;
  if (moved > 10 || dt > 450) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (mode === 'memories' && memories) {
    const hits = ray.intersectObjects(memories.frames, false);
    for (const h of hits) {
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.dot(ray.ray.direction) < 0) { openLightbox(h.object.userData.yearIndex, h.object.userData.photoIndex); break; }
    }
  } else if (mode === 'fireworks') {
    const plane = new THREE.Plane(V(0, 0, 1), 12 + 4);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) {
      hit.y = THREE.MathUtils.clamp(hit.y, 22, 95);
      fw.launch(hit);
    }
  }
});

// ---------- Memory Bay UI ----------
const scrub = $('scrub');
scrub.addEventListener('input', () => { memTarget = Number(scrub.value) + 0.0; memVel = 0; });
let shownYear = -1;
function updateMemUI() {
  const yi = THREE.MathUtils.clamp(Math.floor(memS + 0.2), 0, manifest.years.length - 1);
  if (yi === shownYear) return;
  shownYear = yi;
  const y = manifest.years[yi];
  $('memYear').textContent = y.year;
  $('memTitle').textContent = y.title || '';
  if (document.activeElement !== scrub) scrub.value = String(yi);
}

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
  requestAnimationFrame(() => { track.scrollLeft = pi * track.clientWidth; updateCount(); });
}
function updateCount() { if (lbYear) $('lbCount').textContent = `${lbYear.year} · ${Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) + 1} of ${lbYear.photos.length}`; }
track.addEventListener('scroll', updateCount, { passive: true });
$('lbClose').addEventListener('click', () => { $('lightbox').hidden = true; });
addEventListener('keydown', e => {
  if ($('lightbox').hidden) return;
  if (e.key === 'Escape') $('lightbox').hidden = true;
  if (e.key === 'ArrowRight') track.scrollBy({ left: track.clientWidth, behavior: 'smooth' });
  if (e.key === 'ArrowLeft') track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' });
});

// ---------- Layers of Love ----------
const LAYER_COLORS = ['#d9587a', '#e9a15b', '#e8cf72', '#74b98d', '#5e9fcf', '#9a84cc', '#d97aa6', '#62b8ad', '#d9785a', '#a6c46a'];
const layers = (content.layers || []).filter(l => l && l.message);
let peeled = 0, currentLayer = null;
function buildCake() {
  const cake = $('cake');
  const lh = Math.round(Math.min(48, Math.max(30, 300 / Math.max(1, layers.length))));
  cake.style.setProperty('--lh', lh + 'px');
  $('cake').parentElement.style.setProperty('--plate', `${(lh * layers.length) / 2 + 8}px`);
  peeled = 0; $('msgCard').hidden = true;
  cake.replaceChildren(...layers.map((l, i) => {
    const b = document.createElement('button');
    b.className = 'layer'; b.style.setProperty('--c', LAYER_COLORS[i % LAYER_COLORS.length]);
    b.setAttribute('aria-label', `Layer from ${clean(l.from)}`);
    b.addEventListener('click', () => peel(b, l, i));
    return b;
  }));
  updatePeel();
}
function updatePeel() {
  $('peelCount').textContent = peeled === 0 ? `${layers.length} layers, ${layers.length} messages`
    : peeled < layers.length ? `${peeled} of ${layers.length} layers peeled` : 'Every layer, every one of us';
}
function peel(btn, l, i) {
  if (btn.classList.contains('peeled')) { showMsg(l, i); return; }
  btn.classList.add('peeled'); peeled++; updatePeel();
  setTimeout(() => showMsg(l, i), 350);
}
function showMsg(l, i) {
  const card = $('msgCard');
  card.style.setProperty('--c', LAYER_COLORS[i % LAYER_COLORS.length]);
  card.querySelector('.msg-from').textContent = `From ${clean(l.from)}`;
  card.querySelector('.msg-text').textContent = clean(l.message);
  $('msgClose').textContent = peeled >= layers.length ? 'Put the cake back together' : 'Next layer';
  $('peelCount').style.visibility = 'hidden';
  card.hidden = false; card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
}
$('msgClose').addEventListener('click', () => {
  $('msgCard').hidden = true; $('peelCount').style.visibility = '';
  if (peeled >= layers.length) buildCake();
});

// ---------- ang bao ----------
const angbao = $('angbao'), letter = $('letter');
function resetAngbao() {
  angbao.classList.remove('open');
  if (letter.parentElement !== angbao) angbao.insertBefore(letter, angbao.firstChild);
  letter.classList.remove('reading'); letter.scrollTop = 0;
  $('angHint').textContent = 'Tap to open';
}
angbao.addEventListener('click', () => {
  if (!angbao.classList.contains('open')) {
    angbao.classList.add('open');
    $('angHint').textContent = 'Tap the letter to read';
  } else if (!letter.classList.contains('reading')) {
    $('letterRoom').append(letter);
    letter.classList.add('reading');
    $('angHint').textContent = 'With love';
  }
});

// ---------- finale ----------
$('finaleBtn').addEventListener('click', () => {
  for (let i = 0; i < 16; i++) {
    const x = (Math.random() - 0.5) * layout.visW * 0.9;
    fw.launch(V(x, 50 + Math.random() * 25, -14 - Math.random() * 16), {
      delay: i * 0.22, style: i >= 13 ? 'heart' : undefined, palette: i >= 13 ? fw.palettes[1] : undefined,
    });
  }
});

// ---------- frame loop ----------
let lastNow = performance.now(), elapsed = 0;
let frameTimes = [], lastCheck = 0;
function frame() {
  const now = performance.now(); const dt = Math.min((now - lastNow) / 1000, 0.05); lastNow = now; elapsed += dt;
  const t = elapsed;
  modeT += dt;

  tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 3);
  tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 3);

  let follow = 2.2;
  if (mode === 'gate') {
    setPose(layout.gate.pos, layout.gate.look);
    tPos.x += Math.sin(t * 0.15) * 6;
  } else if (mode === 'intro') {
    introT += dt;
    const k = ease(Math.min(1, introT / 9));
    tPos.lerpVectors(layout.gate.pos, layout.hub.pos, k); tPos.x += Math.sin(k * Math.PI) * -10;
    tLook.lerpVectors(layout.gate.look, layout.hub.look, k);
    follow = 4;
    while (introEvents.length && introEvents[0][0] <= introT) introEvents.shift()[1]();
  } else if (mode === 'hub' || mode === 'fireworks' || mode === 'layers' || mode === 'letter') {
    setPose(layout.hub.pos, layout.hub.look);
    if (mode === 'layers' || mode === 'letter') { tPos.x += Math.sin(t * 0.12) * 10; tPos.y += 2; }
    tPos.x += tilt.x * 6; tLook.x += tilt.x * 9; tLook.y += tilt.y * 5;
  } else if (mode === 'memories' && memories) {
    if (!down) { memTarget = THREE.MathUtils.clamp(memTarget + memVel, 0, manifest.years.length - 0.05); memVel *= Math.exp(-dt * 3); }
    memS += (memTarget - memS) * Math.min(1, dt * 3.2);
    const ang = memS * Math.PI * 2, y = HELIX.baseY + memS * HELIX.perYear;
    const D = camera.aspect < 1 ? 21 : 23;
    tPos.set(HELIX.x + Math.sin(ang) * D, y + 2.4, HELIX.z + Math.cos(ang) * D);
    tLook.set(HELIX.x, y + 0.5, HELIX.z);
    follow = modeT < 2 ? 1.6 : 5;
    updateMemUI();
  }
  const f = 1 - Math.exp(-dt * follow);
  pos.lerp(tPos, f); look.lerp(tLook, f);
  camera.position.copy(pos); camera.lookAt(look);

  bay.update(t, dt);
  fw.update(dt, renderer.getPixelRatio());
  if (memories && memories.group.visible) memories.update(t, memS);

  grade.uniforms.time.value = t; grade.uniforms.aspect.value = camera.aspect;
  if (useBloom) composer.render(); else renderer.render(scene, camera);

  // keep it smooth on older phones
  frameTimes.push(dt);
  if (t - lastCheck > 2.5 && frameTimes.length > 60) {
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    frameTimes = []; lastCheck = t;
    if (avg > 0.026 && !PIXEL) {
      if (dpr > 1.25) { dpr = Math.max(1, dpr - 0.5); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); onResize(); }
      else if (useBloom) useBloom = false;
    }
  }
}

Promise.all([fontsReady, manifestReady]).then(() => {
  renderer.setAnimationLoop(frame);
  const btn = $('openBtn');
  btn.disabled = false; btn.textContent = 'Open';
});
document.addEventListener('visibilitychange', () => { lastNow = performance.now(); renderer.setAnimationLoop(document.hidden ? null : frame); });

// handy for testing: ?room=memories etc.
const q = new URLSearchParams(location.search);
window.__bay = { startIntro, finishIntro, enterRoom, goHub, openLightbox, scene, renderer, get mode() { return mode; } };
if (q.get('skip')) Promise.all([fontsReady, manifestReady]).then(() => { $('gate').classList.remove('show'); mode = 'intro'; pos.copy(layout.hub.pos); look.copy(layout.hub.look); finishIntro(); if (q.get('room')) setTimeout(() => enterRoom(q.get('room')), 300); });
