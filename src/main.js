import landscape from './data/landscape.json';
import mapData from './data/marina.json';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { PixelArtPass } from './pixelart.js';
import content from '../content.js';
import { createBay } from './scene.js';
import { createFireworks, createShow } from './fireworks.js';
import { sampleManifest } from './memories.js';
import { createLanterns, createLanternField } from './lanterns.js';
import { BAY } from './shore.js';
import { MAP as OSM } from './osmcity.js';
import { createGallery } from './gallery.js';
import { createKueh, RAINBOW } from './kueh.js';
import { createAudio } from './audio.js';
import { merlionLoaded } from './merlion.js';
import { surfacesLoaded, surfaceCount } from './surfaces.js';

const $ = id => document.getElementById(id);
const clean = s => String(s ?? '').replace(/^\s*✏️\s*/u, '');
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// The bay's pixel-art grid stays the same on every device.
const QS = new URLSearchParams(location.search);
// note which vertex buffers have gone up to the GPU (see releaseCpuCopies)
THREE.BufferAttribute.prototype.onUploadCallback = function () { this.__onGpu = true; };
// a reload always starts from the opening, not wherever the browser last left the page
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (!QS.get('ch')) scrollTo(0, 0);
const PIXEL = QS.has('pixel');   // (the old low-resolution pixel-art renderer, kept for reference: ?pixel=1)
// The look: the full-quality scene, drawn at the very end in big square pixels (a pixel-art screen). On by
// default; ?smooth shows it without, ?pixels=4 sets the pixel size in screen points (0 = automatic).
const PIXELATE = QS.has('smooth') || PIXEL ? 0 : -1;
const PIXEL_PTS = Math.max(0, Math.min(12, Number(QS.get('pixels')) || 0));
let CAM = QS.get('cam') ? QS.get('cam').split(',').map(Number) : null;   // testing: ?cam=x,y,z,lookX,lookY,lookZ[,fov]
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
  // no synchronous GPU error query after each of the ~220 shaders compiles (each one stalls a phone's GPU); ?debug brings it back
  renderer.debug.checkShaderErrors = !!QS.get('debug');
} catch (e) { $('noGL').hidden = false; $('gate').classList.remove('show'); throw e; }
// Resolution: sharp (up to 1.75 render pixels per screen point; pixel-art mode: about 420 across an upright phone).
// If her phone can't keep up it steps down a notch at a time, and back up if it has room to spare.
let quality = 1;
const Q_MIN = PIXEL ? 300 / 420 : 0.5;
const pixelRatio = (w, h) => PIXEL ? Math.min(1, ((w < h ? 420 : 800) * quality) / w) : Math.max(1, Math.min(window.devicePixelRatio || 1, 1.75) * quality);
function applyQuality() {
  const { w, h } = size();
  renderer.setDrawingBufferSize(w, h, pixelRatio(w, h));
  renderer.getDrawingBufferSize(bufferSize);
  composer.setSize(bufferSize.x, bufferSize.y);
  bay.traffic?.resize(bufferSize.y);
  const mirror = bay.water.getRenderTarget();
  const factor = .28 + .30 * quality;
  mirror.setSize(Math.max(256,Math.round(w*factor)),Math.max(256,Math.round(h*factor)));
}
// Each change of resolution re-allocates every render target (a hitch of its own), so it changes rarely: it only
// starts judging once the warm-up is done, steps up only after a long run of spare time, and if a step up has
// to be taken back it stops trying (no see-sawing between two sizes, which felt like recurring lag spikes).
let perfT = 0, perfN = 0, perfGood = 0, perfWait = Infinity, lastUp = -1e9, upsLocked = false, perfClock = 0;
function watchPerformance(rawDt) {
  if (document.hidden || rawDt > 0.25) return;   // ignore hiccups from switching apps
  perfClock += rawDt;
  if ((perfWait -= rawDt) > 0) return;          // let everything load and settle first
  perfT += rawDt; perfN++;
  if (perfT < 2) return;
  const fps = perfN / perfT; perfT = 0; perfN = 0;
  if (fps < 38 && quality > Q_MIN + 0.01) {
    if (perfClock - lastUp < 15) upsLocked = true;
    quality = Math.max(Q_MIN, quality - 0.1); applyQuality(); perfGood = 0; perfWait = 1.5;
  }
  else if (fps > 56 && quality < 1 && !upsLocked) { if (++perfGood >= 5) { quality = Math.min(1, quality + 0.05); applyQuality(); perfGood = 0; perfWait = 1.5; lastUp = perfClock; } }
  else perfGood = 0;
}
const initialSize = size();
const bufferSize = new THREE.Vector2();
renderer.setDrawingBufferSize(initialSize.w, initialSize.h, pixelRatio(initialSize.w, initialSize.h));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// real shadows from the moon, drawn once when everything has arrived (nothing that casts them moves)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMappingExposure = 0.95;

let baseFov = 48, fovShift = 0;   // fovShift: a finale view's own lens, relative to the 48° desktop default
const camera = new THREE.PerspectiveCamera(52, initialSize.w / initialSize.h, 0.5, 3000);
window.__progress?.(0.36);   // the code is here: building the bay
const bay = createBay(renderer, { pixel: PIXEL });
window.__progress?.(0.5);
const scene = bay.scene;
// Smooth mode: every point of light is a soft round glow, not a square
if (!PIXEL) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const dot = new THREE.CanvasTexture(c);
  const soften = root => root.traverse(o => {
    const m = o.isPoints && o.material;
    if (!m || !m.isPointsMaterial || m.map || m.userData.soft) return;
    m.map = dot; m.transparent = true; m.depthWrite = false; m.alphaTest = 0.01; m.userData.soft = true; m.needsUpdate = true;
  });
  soften(scene);
  window.__soften = soften;   // and again once the models that arrive later are in (warmUp)
}
// which things cast and catch the moon's shadows: solid things; not the sky, water, glass domes, lights or lines
function castShadows() {
  scene.traverse(o => {
    if (!o.isMesh || o.userData.noShadow) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.isShaderMaterial && !m.userData.shadows || o.isReflector) return;
    if (!o.receiveShadow) { o.castShadow = true; o.receiveShadow = true; (Array.isArray(o.material) ? o.material : [o.material]).forEach(mm => { mm.needsUpdate = true; }); }
  });
  renderer.shadowMap.needsUpdate = true;
}
castShadows();
// once the models are in: shadows, and the real city captured for reflections
const settle = () => { castShadows(); try { if (!PIXEL) bay.captureCity(); } catch (e) { console.warn('city capture', e); } };
// Everything that costs a one-off stall (shaders compiling, textures going up to the GPU, the shadow map, the
// city's reflection capture, building the kueh) is done here, while the opening screen is still up, so none of
// it lands as a hitch in the middle of the flight. "Open" is offered once it's done.
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const loadsSettled = () => surfacesLoaded();
function uploadTextures(root) {
  const seen = new Set();
  root.traverse(o => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) for (const k in m) {
      const v = m[k];
      if (v && v.isTexture && !v.isRenderTargetTexture && !seen.has(v) && (v.image || v.isDataTexture)) { seen.add(v); try { renderer.initTexture(v); } catch (e) {} }
    }
    if (ms[0]?.uniforms) for (const u of Object.values(ms[0].uniforms)) {
      const v = u?.value;
      if (v && v.isTexture && !v.isRenderTargetTexture && !seen.has(v) && v.image) { seen.add(v); try { renderer.initTexture(v); } catch (e) {} }
    }
  });
}
async function compileAll(root, cam) {
  try { if (renderer.compileAsync) await renderer.compileAsync(root, cam); else renderer.compile(root, cam); }
  catch (e) { try { renderer.compile(root, cam); } catch (e2) {} }
}
// Once the city is on the GPU, the browser's own copies of its biggest pieces (the vertex arrays of the large
// static meshes, and the pictures and painted canvases behind the textures) are only dead weight: on an iPhone
// they count against the same memory as the GPU's, and too much gets the page closed. Let them go. Anything that
// changes later (instances, particles, the gallery, the kueh) is left alone.
let released = false;
function releaseCpuCopies(root) {
  const geos = new Set(), texs = new Set();
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences || o.userData.keepCpu) return;
    if (o.geometry) geos.add(o.geometry);
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (!m) continue;
      for (const k in m) if (m[k] && m[k].isTexture) texs.add(m[k]);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) texs.add(u.value);
    }
  });
  const gallerySet = new Set(gallery ? gallery.meshes.map(m => m.geometry) : []);
  const props = renderer.properties;
  let freed = 0;
  for (const g of geos) {
    if (gallerySet.has(g)) continue;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!g.boundingBox) g.computeBoundingBox();
    const attrs = [...Object.values(g.attributes), g.index].filter(Boolean);
    for (const a of attrs) {
      if (a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.usage !== THREE.StaticDrawUsage || !a.array || a.array.byteLength < 262144) continue;
      if (a.version !== 0) continue;   // something has written to it since it was made: it may change again
      freed += a.array.byteLength;
      if (a.__onGpu) a.array = null;
      else a.onUploadCallback = function () { this.__onGpu = true; this.array = null; };   // (once it is drawn)
    }
  }
  for (const t of texs) {
    if (t.isRenderTargetTexture || t.isDataTexture || t.isCubeTexture || t.isVideoTexture || t.version > 1) continue;
    const img = t.image;
    if (!img || !(img.width * img.height >= 512 * 512)) continue;
    if (!props.get(t).__webglTexture) continue;   // never went up to the GPU: keep it
    const stub = { width: img.width, height: img.height };
    if (img.getContext && !img.isConnected) { freed += img.width * img.height * 4; img.width = img.height = 0; }
    else if (img instanceof ImageBitmap) { freed += img.width * img.height * 4; img.close(); }
    else if (img instanceof HTMLImageElement) freed += img.width * img.height * 4;
    else continue;
    t.source.data = stub;
  }
  released = true;
  return freed;
}
let warmed = null;
function warmUp() {
  if (warmed) return warmed;
  warmed = (async () => {
    const photos = loadPhotoManifest();
    let merlionIn = false; merlionLoaded.finally(() => { merlionIn = true; });
    const bar = setInterval(() => { const [a, n] = surfaceCount(); window.__progress?.(0.5 + 0.28 * (a + (merlionIn ? 1 : 0)) / (n + 1)); }, 100);
    await Promise.race([Promise.all([loadsSettled(), merlionLoaded.catch(() => {}), photos]), new Promise(r => setTimeout(r, 15000))]);
    clearInterval(bar); window.__progress?.(0.8);
    await nextFrame();
    window.__soften?.(scene);
    settle();
    window.__progress?.(0.85);
    await nextFrame();
    uploadTextures(scene);
    window.__progress?.(0.9);
    await compileAll(scene, camera);
    window.__progress?.(0.96);
    await nextFrame();
    // the kueh has its own little renderer: build it now, in a quiet moment, not halfway through the memories,
    // and draw it once so its meshes and textures are already on the GPU
    const k = getKueh();
    if (k) { try { k.update(0.001, 0); } catch (e) {} }
    await nextFrame();
    await nextFrame(); await nextFrame();   // (every buffer has now been drawn at least once, so it's on the GPU)
    if (!QS.has('keepcpu')) { const mb = releaseCpuCopies(scene) / 1e6; if (QS.has('mem')) console.log('released MB', mb.toFixed(0)); }
  })().catch(e => console.warn('warm up', e));
  return warmed;
}
const fw = createFireworks(scene);
// the birthday show is staged in the sky of whatever view is on screen: about 110 units out (the bursts a fifth
// of the frame across), above the horizon, fired from barges on the water below
const showAt = (() => {
  const f = new THREE.Vector3(), r = new THREE.Vector3(), out = new THREE.Vector3();
  const frame = () => {
    camera.getWorldDirection(f); f.y = 0;
    if (f.lengthSq() < 1e-4) f.set(0, 0, 1);
    f.normalize(); r.set(-f.z, 0, f.x);
    const D = 110, half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * D;
    return { D, half };
  };
  return {
    sky(nx, ny) {
      const { D, half } = frame();
      out.copy(camera.position).addScaledVector(f, D).addScaledVector(r, nx * half * camera.aspect * 0.8);
      const pitch = Math.asin(THREE.MathUtils.clamp(camera.getWorldDirection(new THREE.Vector3()).y, -1, 1));
      out.y = Math.max(24, camera.position.y + Math.tan(pitch) * D + (0.02 + ny * 0.5) * half);
      return out.clone();
    },
    ground(nx) {
      const { D, half } = frame();
      const g = camera.position.clone().addScaledVector(f, D).addScaledVector(r, nx * half * camera.aspect * 0.8); g.y = 0.8;
      return g;
    },
  };
})();
const show = createShow(fw, showAt.sky, showAt.ground);
const lanterns = createLanterns(scene);
const field = createLanternField(scene, BAY);
const audio = createAudio();
// fireworks and lanterns make their sounds; booms arrive late, from however far across the bay they burst
{
  const launch = fw.launch.bind(fw);
  fw.launch = (target, o = {}) => {
    const gain = o.quiet ? 0.4 : 1;
    audio.launch(camera.position.distanceTo(target), o.delay || 0, gain);
    launch(target, { ...o, onBurst: p => { o.onBurst?.(p); audio.burst(camera.position.distanceTo(p), o.style === 'heart', gain); } });
  };
  const releaseAt = lanterns.releaseAt.bind(lanterns);
  lanterns.releaseAt = p => { audio.whoosh(); releaseAt(p); };
}

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PIXEL ? 0 : 2 }));
// Size the passes in drawing-buffer pixels so resizing allocates each target once.
composer.setPixelRatio(1);
composer.addPass(new RenderPass(scene, camera));
const bloom = PIXEL ? new UnrealBloomPass(renderer.getDrawingBufferSize(bufferSize), 0.4, 0.3, 0.6) : new UnrealBloomPass(renderer.getDrawingBufferSize(bufferSize), 0.14, 0.33, 1.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const PALETTE = [
  // night blues, from the zenith down to the city glow
  '#03050c', '#070c1c', '#0a1430', '#0e1d44', '#14295c', '#1c3a78', '#2a5290', '#3d6aa8', '#5a86c0',
  // greys and purples for the clouds, steel and shadow
  '#141a30', '#1f2544', '#26303f', '#2e2a4f', '#3a2f66', '#52407a', '#3f3558', '#5a4554', '#7a5a5e', '#9c7468',
  // lamplight, windows, gold
  '#2e221c', '#4a3628', '#6e4a2a', '#b8813f', '#c98d64', '#e8b07a', '#f6c46c', '#ffcc4d', '#ffd9a0', '#fff3dc',
  // cool whites and glass
  '#cfe0f2', '#8aa6c8', '#4f6a8f',
  // the colours of the lights: Supertree magenta, Shoppes violet, pool teal, aviation red, greens
  '#c45cd6', '#8a3fa0', '#5d3a80', '#ff8fc8', '#3fb7a8', '#2a6b73', '#4fc3d6', '#d9343a', '#ff4b3a', '#8e1f24', '#16301f', '#2a5233', '#5a7a3a',
].map(h => new THREE.Color(h));
PALETTE.forEach(c => c.convertLinearToSRGB());
// film finish (teal/amber split tone and vignette) or, in pixel mode, palette + ordered dither
const grade = new ShaderPass({
  defines: { PALN: PALETTE.length },
  uniforms: { tDiffuse: { value: null }, aspect: { value: 1 }, pixelMode: { value: PIXEL ? 1 : 0 }, pal: { value: PALETTE }, block: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float aspect; uniform float pixelMode; uniform vec3 pal[PALN]; uniform float block; uniform vec2 res; varying vec2 vUv;
    float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
    float bayer4(vec2 a){ return bayer2(.5 * a) * .25 + bayer2(a); }
    vec3 nearest(vec3 c){
      vec3 best = pal[0]; float bd = 1e9;
      for (int i = 0; i < PALN; i++){ vec3 d = (pal[i] - c) * vec3(0.9, 1.2, 0.7); float e = dot(d, d); if (e < bd){ bd = e; best = pal[i]; } }
      return best;
    }
    void main(){
      vec3 c;
      vec2 sUv = vUv;
      if (block > 0.) {
        // One colour per big pixel, from a 4×4 grid of samples across it. Brighter samples count for more, so a
        // lit window or a lamp keeps its own vivid pixel instead of being greyed into the dark around it, the way
        // a pixel artist picks the colour that matters in each square. Steady as the camera moves.
        vec2 cellP = floor(gl_FragCoord.xy / block) * block;
        vec3 sum = vec3(0.); float wsum = 0.;
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
          vec3 t = texture2D(tDiffuse, (cellP + (vec2(float(i), float(j)) + .5) * block * .25) / res).rgb;
          float w = .25 + dot(t, vec3(.3, .55, .15)) * 3.;
          w *= w; sum += t * w; wsum += w;
        }
        c = sum / wsum;
        sUv = (cellP + block * .5) / res;   // the grading and vignette step with the pixels too
      } else c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(c, c*vec3(0.90,1.0,1.10), smoothstep(0.3,0.0,l)*0.6);
      c = mix(c, c*vec3(1.06,1.0,0.90), smoothstep(0.35,0.9,l)*0.45);
      vec2 d = (sUv-0.5)*vec2(aspect,1.);
      c *= 1.0 - smoothstep(0.35, 1.05, length(d))*0.55;
      if (pixelMode > 0.5) { c += (bayer4(gl_FragCoord.xy) - 0.5) * 0.045; c = nearest(clamp(c, 0., 1.)); }
      if (block > 0.) {
        // pixel-art colour: a touch more saturated and punchy, then a limited set of tones per channel with a
        // 4×4 ordered dither between them (the dither pattern sits on the big pixels, like a sprite's shading)
        float lc = dot(c, vec3(.3, .55, .15));
        c = max(mix(vec3(lc), c, 1.18), 0.);
        c = c * c * (3.0 - 2.0 * c) * .18 + c * .82;
        float levels = 18.;
        c += (bayer4(floor(gl_FragCoord.xy / block)) - .5) / levels;
        c = floor(clamp(c, 0., 1.) * levels + .5) / levels;
      }

      gl_FragColor = vec4(c,1.);
    }`,
});
composer.addPass(grade);
const pixelArt = PIXELATE ? new PixelArtPass() : null;
if (pixelArt) composer.addPass(pixelArt);
if (pixelArt) { if (QS.has('pxb')) pixelArt.shade.material.uniforms.gain.value = +QS.get('pxb'); if (QS.has('pxc')) pixelArt.shade.material.uniforms.contrast.value = +QS.get('pxc'); }   // ?pxb= ?pxc= for testing

// ---------- photos ----------
let manifest = sampleManifest();
let gallery = null;
// Memories: a long loop out over the bay at lantern height and back towards the SkyPark
const MEM_PATH = new THREE.CatmullRomCurve3([[-54, 52, 2], [-62, 48, 30], [-60, 46, 64], [-44, 45, 96], [-14, 45, 116], [22, 46, 112], [46, 47, 84], [50, 48, 50], [34, 49, 24], [6, 50, 14], [-14, 48, 12]].map(p => new THREE.Vector3(...p)), false, 'centripetal');
MEM_PATH.arcLengthDivisions = 800;
function loadPhotoManifest() {
  return fetch('photos.json', { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : null)
    .then(m => {
      if (!m?.years?.length) return;
      manifest = m;
      try { gallery = createGallery(renderer, manifest, MEM_PATH); } catch (e) { console.error('gallery', e); return; }
      document.documentElement.style.setProperty('--photos', gallery.count);
      $('memSub').textContent = `${m.years[0].year} to ${m.years[m.years.length - 1].year}`;
    })
    .catch(() => {});   // the sample manifest is available while photos load
}

// ---------- layout ----------
const look = V(0, 0, 0), pos = V(0, 0, 0);
const tLook = V(0, 0, 0), tPos = V(0, 0, 0);
let layout = {};
let routes = null, finViews = [], finShow = null;
function computeLayout() {
  // The opening view is the classic one from Merlion Park: the Merlion close on the right,
  // spouting into the bay, with Marina Bay Sands across the water. The camera
  // stands on mapped pedestrian way 164881352, between the bridge and the statue.
  const a = camera.aspect;
  const [ax,az,bx,bz]=landscape.merlionWalk;
  const pedestrianView=V(THREE.MathUtils.lerp(ax,bx,.73),.75+1.68/mapData.S,THREE.MathUtils.lerp(az,bz,.73));
  layout = {
    // just behind the Merlion, on its platform at the river mouth, looking across the bay to Marina Bay Sands
    hub: { pos: pedestrianView, look: a < 1 ? V(7.8, 13, -12) : V(2, 14, -12) },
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
  baseFov = camera.aspect < 1 ? 56 : 48;
  camera.fov = baseFov + fovShift;
  camera.updateProjectionMatrix();
  renderer.getSize(bufferSize);
  if (w !== bufferSize.x || h !== bufferSize.y) {
    renderer.setDrawingBufferSize(w, h, pixelRatio(w, h));
  }
  renderer.getDrawingBufferSize(bufferSize);
  composer.setSize(bufferSize.x, bufferSize.y);
  bay.traffic?.resize(bufferSize.y);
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
// iPhones mute web audio with the ring/silent switch; ask for "playback" so her music plays like a video would
// (she can still turn it off with the sound button)
function playbackSession() { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} }
openButton.addEventListener('click', () => {
  playbackSession();
  try { audio.start(); } catch (e) { console.warn('audio', e); }
  updateSoundBtn();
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
// sound on/off, remembered on her phone
function updateSoundBtn() { const b = $('soundBtn'); b.classList.toggle('off', audio.muted); b.setAttribute('aria-label', audio.muted ? 'Turn sound on' : 'Turn sound off'); }
$('soundBtn').addEventListener('click', () => { playbackSession(); if (!audio.started) audio.start(); else audio.toggle(); updateSoundBtn(); });
// Phones pause sound when she switches away (or a call comes in), and only let it start again from a tap.
// So any tap or touch brings it back.
const wakeAudio = () => { if (audio.started) Promise.resolve(audio.resume(frozenFor > 0.3)).catch(() => {}); };
// Phones (iPhones especially) won't let the music start again when she comes back to the page until she
// taps; scrolling doesn't count. If it's stuck like that, show a small "Tap for music" note by the sound button.
const soundTap = $('soundTap');
let stuckFor = 0, frozenFor = 0, lastAudioT = -1;
function checkSound(dt) {
  const live = started && audio.started && !audio.muted && !document.hidden;
  // after the screen locks, an iPhone can leave the sound "running" with its clock stopped: silent, but not paused
  if (live && audio.running) { const at = audio.time; frozenFor = at === lastAudioT ? frozenFor + dt : 0; lastAudioT = at; } else frozenFor = 0;
  const stuck = live && (!audio.running || frozenFor > 0.6);
  stuckFor = stuck ? stuckFor + dt : 0;
  const show = stuckFor > 0.8;
  if (soundTap.hidden === show) soundTap.hidden = !show;
}
soundTap.addEventListener('click', () => { wakeAudio(); soundTap.hidden = true; stuckFor = 0; });
for (const t of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(t, wakeAudio, { capture: true, passive: true });
// Back to the start sits in the top-left corner; going back still takes a second, deliberate tap
{
  const b = $('replayBtn'); let armed = 0;
  const disarm = () => { clearTimeout(armed); armed = 0; b.classList.remove('armed'); };
  b.addEventListener('click', () => {
    if (armed) { disarm(); scrollTo({ top: 0, behavior: 'smooth' }); return; }
    b.classList.add('armed');
    armed = setTimeout(disarm, 3000);
  });
}
// skip to the next postcard view: jump to the start of this view's fade to dark, so it still dips and cuts softly
const finNext = $('finNext');
finNext.addEventListener('click', () => {
  if (!finViews) return;
  if (restT < SHOW_T) { restT = Math.max(restT, SHOW_T - DIP_S); return; }   // during the fireworks: on to the views
  const s = (restT - SHOW_T) % VIEW_S;
  if (s < VIEW_S - DIP_S) restT += VIEW_S - DIP_S - s;
});
// or pick one from the list of every view by name: dip to dark and cut straight to it
const finScenes = $('finScenes'), finList = $('finList');
let finPick = null;
finScenes.addEventListener('click', e => {
  e.stopPropagation();
  if (!finViews) return;
  if (!finList.childElementCount) {
    finViews.forEach((v, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = v.place; b.dataset.i = i;
      b.addEventListener('click', ev => {
        ev.stopPropagation(); finList.hidden = true; finScenes.setAttribute('aria-expanded', 'false');
        if (i === viewIdx && restT >= SHOW_T) return;
        jumpTo = i;
        if (restT < SHOW_T) { restT = Math.max(restT, SHOW_T - DIP_S); return; }
        const s = (restT - SHOW_T) % VIEW_S;
        if (s < VIEW_S - DIP_S) restT += VIEW_S - DIP_S - s;
      });
      finList.append(b);
    });
  }
  finList.hidden = !finList.hidden;
  finScenes.setAttribute('aria-expanded', String(!finList.hidden));
  finPick();
});
finPick = () => { for (const b of finList.children) b.classList.toggle('cur', Number(b.dataset.i) === viewIdx); };
addEventListener('click', e => { if (!finList.hidden && !e.target.closest('#finList')) { finList.hidden = true; finScenes.setAttribute('aria-expanded', 'false'); } });

// ---------- taps on the bay (the story layer sits on top, so we raycast from its clicks) ----------
// is (x, z) open water? the bay, the river and the Gardens' water (the mapped water polygons, holes included)
function isWater(x, z) {
  let c = false;
  const ring = (r) => { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } };
  for (const poly of OSM.water || []) { c = false; for (const r of poly) ring(r); if (c) return true; }
  c = false; for (let i = 0, j = BAY.length - 1; i < BAY.length; j = i++) { const [xi, zi] = BAY[i], [xj, zj] = BAY[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; }
  return c;
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
$('story').addEventListener('click', e => {
  if (e.target.closest('button, a, .msg-card, .letter')) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const ch = chapters[activeChapter()].id;
  if (ch === 'ch-memories' && gallery) {
    const h = ray.intersectObjects(gallery.meshes, false)[0];
    if (h && h.object.material.opacity > 0.3) { openLightbox(h.object.userData.yi, h.object.userData.pi); return; }
  }
  // tap the water: send up your own lantern
  const hitW = new THREE.Vector3();
  if (ray.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), 0), hitW) && hitW.distanceTo(camera.position) < 260 && (ch === 'ch-lanterns' || ray.ray.direction.y < -0.05)) {
    // (only where the tap really lands on water: never out of the promenade, a road or a lawn)
    if ((ch !== 'ch-finale' || ray.ray.direction.y < -0.02) && [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].every(([dx, dz]) => isWater(hitW.x + dx, hitW.z + dz))) { lanterns.releaseAt(hitW, isWater); return; }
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
// Each person keeps their own colour (their place in the family order), whatever order the notes arrive in.
let layers = (content.layers || []).filter(l => l && l.message).map((l, i) => ({ ...l, color: RAINBOW[i % RAINBOW.length] }));
function setLayers(list) {
  layers = list; READ = [];
  document.documentElement.style.setProperty('--layers', layers.length); document.documentElement.style.setProperty('--extra', Math.max(0, 9 - layers.length));
  shownStep = -2;
}
// the family's notes, written on their private edit pages, fetched live from the notes service. A copy saved
// with the site at build time (notes.json) shows first, so the real messages are there however slow or blocked
// the network is; the live notes replace it when they arrive (retried a few times). The samples in content.js
// are used only if neither can be had. (The kueh's colours go by position, so the notes can land at any time,
// even after it's been built.)
if (content.notesApi) {
  const api = content.notesApi.replace(/\/+$/, '');
  let live = false;
  const useNotes = (d) => {
    const notes = (d?.notes || []).map((n, i) => ({ from: n.name, message: (n.message || '').trim(), color: RAINBOW[i % RAINBOW.length] })).filter(n => n.message);
    if (!notes.length) return false;
    const same = notes.length === layers.length && notes.every((n, i) => n.from === layers[i].from && n.message === layers[i].message);
    if (!same) setLayers(notes);
    return true;
  };
  const useLetter = (l) => {
    if (!l || !(l.body || '').trim()) return;
    const set = (k, v) => document.querySelectorAll(`[data-c="letter.${k}"]`).forEach(el => { el.textContent = v; });
    set('greeting', l.greeting || ''); set('signoff', l.signoff || ''); set('signature', l.signature || '');
    $('letterBody').replaceChildren(...l.body.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean)
      .map(x => Object.assign(document.createElement('p'), { textContent: x })));
  };
  const getJSON = (url, ms) => fetch(url, { cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined }).then(r => (r.ok ? r.json() : null));
  getJSON('notes.json', 15000).then(d => { if (!live && d) { useNotes(d); useLetter(d.letter); } }).catch(() => {});
  const tryLive = (n) => Promise.all([getJSON(api + '/notes', 9000), getJSON(api + '/letter', 9000).catch(() => null)])
    .then(([d, l]) => { if (useNotes(d)) { live = true; useLetter(l); } else throw 0; })
    .catch(() => { if (n > 0) setTimeout(() => tryLive(n - 1), 2500); });
  tryLive(3);
}
document.documentElement.style.setProperty('--layers', layers.length); document.documentElement.style.setProperty('--extra', Math.max(0, 9 - layers.length));
// the kueh gets its own small renderer, made only when it's first needed so it can never hold up the opening
let kueh = null, kuehFailed = false, kuehValue = 0, kuehSized = false;
const KUEH_LAYERS = 9, EXTRA_PEEL = 0.45;   // the kueh always has nine layers; the ones without a note take 0.45 of a layer's scroll each
function getKueh() {
  if (!kueh && !kuehFailed) {
    try { kueh = createKueh($('kueh'), { peelable: KUEH_LAYERS, top: layers.map(l => l.color) }); sizeKueh(); kueh.set(kuehValue); }
    catch (e) { kuehFailed = true; console.error('kueh', e); }
  }
  return kueh;
}
// past the cake for good: give its renderer back (iPhones close the whole page when it holds too much); it is
// rebuilt on a fresh canvas if she scrolls back up to it
function dropKueh() {
  if (!kueh) return;
  try { kueh.dispose(); } catch (e) {}
  kueh = null; kuehSized = false;
  const c = $('kueh'), n = c.cloneNode(false); c.replaceWith(n);
}
function sizeKueh() { const c = $('kueh'); if (kueh) kueh.resize(c.clientWidth || 300, c.clientHeight || 300); }
addEventListener('resize', sizeKueh);
let shownStep = -2;
// Long notes: the card is a fixed size, so the kueh stays in view, and the words scroll up inside it as she
// scrolls. Each long note gets extra scroll for this (READ[i], in layers' worth of scroll), and the next layer
// only starts peeling once she's reached the end of it.
let READ = [], OVER = [];
const LONG = 300;   // characters: past this, a slightly smaller size
function measureNotes() {
  const card = $('msgCard'), win = card.querySelector('.msg-window'), txt = card.querySelector('.msg-text');
  const keep = [txt.textContent, card.classList.contains('long'), card.classList.contains('overflow')];
  READ = []; OVER = [];
  for (const l of layers) {
    card.classList.toggle('long', clean(l.message).length > LONG);
    txt.textContent = clean(l.message);
    card.classList.remove('overflow');
    let over = Math.max(0, txt.scrollHeight - win.clientHeight);
    if (over > 0) { card.classList.add('overflow'); over = Math.max(0, txt.scrollHeight - win.clientHeight); }   // measured with its padding
    OVER.push(over);
    READ.push(over / (0.4 * innerHeight));   // the words move at about half the speed of the page
  }
  txt.textContent = keep[0]; card.classList.toggle('long', keep[1]); card.classList.toggle('overflow', keep[2]);
  document.documentElement.style.setProperty('--read', READ.reduce((s, r) => s + r, 0).toFixed(3));
  shownStep = -2;
}
addEventListener('resize', () => { if (layers.length) measureNotes(); });
document.fonts?.ready.then(() => { if (layers.length) measureNotes(); });
function updateLayers(p) {
  const n = layers.length, extra = Math.max(0, KUEH_LAYERS - n);
  if (READ.length !== n) measureNotes();
  const total = n + READ.reduce((s, r) => s + r, 0) + 0.5 + extra * EXTRA_PEEL;
  // walk the timeline: each layer peels (1), then its note is read (READ[i]); then the rest of the kueh comes off
  let t = Math.max(0, p * total - 0.15), value = 0, step = 0, read = 1;
  for (let i = 0; i < n; i++) {
    if (t < 1) { value = i + t; step = t >= 0.6 ? i + 1 : i; read = step === i + 1 ? 0 : 1; break; }   // its note appears once it's mostly off
    t -= 1;
    if (t < READ[i]) { value = i + 1; step = i + 1; read = t / READ[i]; break; }
    t -= READ[i];
    if (i === n - 1) { value = Math.min(KUEH_LAYERS, n + t / EXTRA_PEEL); step = n; read = 1; }   // after the last note, nothing's left on the leaf
  }
  kuehValue = value;
  if (kueh) kueh.set(kuehValue);
  const card = $('msgCard');
  if (step !== shownStep) {
    shownStep = step;
    if (step === 0) { card.classList.remove('show'); $('peelCount').textContent = `A kueh lapis, one layer from each of us`; }
    else {
      const l = layers[step - 1];
      card.style.setProperty('--c', l.color);
      card.querySelector('.msg-from').textContent = `From ${clean(l.from)}`;
      card.querySelector('.msg-text').textContent = clean(l.message);
      card.classList.toggle('long', clean(l.message).length > LONG);
      card.classList.toggle('overflow', OVER[step - 1] > 0);
      card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
      $('peelCount').textContent = step < n ? `Layer ${step} of ${n}` : 'Every layer, every one of us';
    }
  }
  if (step > 0) card.querySelector('.msg-text').style.transform = `translateY(${(-read * (OVER[step - 1] || 0)).toFixed(1)}px)`;
}

// ---------- the ang bao: scroll opens it, then the letter reads up the screen ----------
const angbao = $('angbao'), letter = $('letter'), letterInner = $('letterInner');
function updateLetter(p, appear = 1) {
  const open = smooth(0.04, 0.16, p);           // flap opens
  const lift = smooth(0.16, 0.3, p);            // letter rises out
  const read = clamp01((p - 0.3) / 0.65);       // then the text scrolls past
  angbao.style.setProperty('--open', open.toFixed(3));
  angbao.style.opacity = String((1 - lift) * appear);
  angbao.style.transform = `translateY(${lift * 40}px) scale(${1 - lift * 0.15})`;
  letter.style.opacity = String(lift);
  // hidden outright while invisible: its frosted-glass blur would otherwise be redone over the moving scene every frame
  letter.style.visibility = lift > 0 ? 'visible' : 'hidden';
  letter.style.transform = `translateY(${(1 - lift) * 60}px)`;
  // measured once (and again on resize), not every frame: reading it straight after the writes above forced a
  // full page layout each frame
  if (letterExtra < 0 && lift > 0) letterExtra = Math.max(0, letterInner.scrollHeight - letter.clientHeight + 40);
  letterInner.style.transform = `translateY(${-read * Math.max(0, letterExtra)}px)`;
}
let letterExtra = -1;
addEventListener('resize', () => { letterExtra = -1; });
document.fonts?.ready.then(() => { letterExtra = -1; });   // the real fonts set the letter's length

// ---------- the flight: scroll position → where the camera is in Marina Bay ----------
// Each chapter has its own path. Entering a chapter, the camera flies from where the last one
// ended along a curve (through a control point, so it never cuts through a building).
const catmull = pts => new THREE.CatmullRomCurve3(pts, false, 'centripetal');
const bez = (a, c, b, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * (1 - t) * t).addScaledVector(b, t * t);
// A flight along a path at an even speed: the position curve is walked by arc length, and the look
// curve follows the same control points, so each framing stays paired with its viewpoint.
function flight(posPts, lookPts, turnWeight = 0) {
  const P = catmull(posPts.map(p => (p.isVector3 ? p.clone() : V(...p)))), L = catmull(lookPts.map(p => (p.isVector3 ? p.clone() : V(...p))));
  P.arcLengthDivisions = 600;
  if (!turnWeight) return q => { const t = P.getUtoTmapping(clamp01(q)); return { pos: P.getPoint(t), look: L.getPoint(t) }; };
  // Pace the flight by how much the view changes, not just distance: turning gets scroll too,
  // so the camera never whips round while covering little ground.
  const N = 1200, cum = new Float32Array(N + 1);
  let prevP = P.getPoint(0), prevD = L.getPoint(0).sub(prevP).normalize();
  for (let i = 1; i <= N; i++) {
    const t = i / N, p = P.getPoint(t), d = L.getPoint(t).sub(p).normalize();
    cum[i] = cum[i - 1] + p.distanceTo(prevP) + turnWeight * THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(d.dot(prevD), -1, 1)));
    prevP = p; prevD = d;
  }
  return q => {
    const target = clamp01(q) * cum[N];
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < target) lo = m; else hi = m; }
    const t = (lo + (target - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo])) / N;
    return { pos: P.getPoint(t), look: L.getPoint(t) };
  };
}
const ease = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
// steady speed with a gentle start and finish (for long tours: easeIO would rush the middle)
const cruise = (x, a = 0.12) => { x = clamp01(x); return (x < a ? x * x / (2 * a) : x > 1 - a ? 1 - a - (1 - x) * (1 - x) / (2 * a) : x - a / 2) / (1 - a); };
const easeIO = x => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
// Every stop is framed after a real photo of the bay. Each chapter eases out of one view and
// settles into the next, so nothing lurches; long trips get long stretches of scroll.
const LOW = [-30, 2.2, 68], LOWLOOK = [-18, 4, -12];
function buildRoutes() {
  const h = layout.hub;
  // 1. Merlion Park (the title), then a slow glide out over the water into the lantern field
  const intro = flight([h.pos, h.pos.clone().add(V(0.3, 0.6, -2.5)), [-18, 4.5, 120], [-26, 3, 92], LOW],
                       [h.look, h.look, [-8, 18, -12], [-10, 12, -12], LOWLOOK]);
  // 2. lanterns: low on the water among them, then rising as they rise, up the towers to the SkyPark's bow
  // rising, the camera tips its gaze up to follow the lanterns climbing past the towers
  const lanRise = flight([LOW, [-30, 3.5, 67.5], [-31, 11, 67], [-33, 23, 65], [-36, 36, 61]],
                         [LOWLOOK, [-18, 12, -12], [-18, 30, -12], [-19, 50, -12], [-21, 60, -12]]);
  const lanFly = flight([[-36, 36, 61], [-41, 44, 44], [-48, 50, 22], [-54, 52, 2]],
                        [[-21, 60, -12], [-25, 52, -12], [-29, 44, -12], [-31, 42, -11.6]]);
  const lan = p => (p < 0.68 ? lanRise(easeIO(p / 0.68)) : lanFly(easeIO((p - 0.68) / 0.32)));
  // 3. memories: her photos hung in the sky among the lanterns; the camera visits them one by one
  const memStartLook = V(-31, 42, -11.6), memEndLook = V(4, 24, 180);
  const mem = p => {
    const u = clamp01(p - (Math.sin(2 * Math.PI * p) / (2 * Math.PI)) * 0.6);   // eases in and out, never stops
    const pos = MEM_PATH.getPointAt(u);
    let look;
    if (gallery && gallery.count) {
      const f = THREE.MathUtils.clamp(gallery.focus(u), -1, gallery.count), k = Math.floor(f);
      const A = i => (i < 0 ? memStartLook : i >= gallery.count ? memEndLook : gallery.anchors[i]);
      look = A(k).clone().lerp(A(k + 1), smooth(0.35, 0.95, f - k));
    } else look = MEM_PATH.getPointAt(Math.min(1, u + 0.04)).add(V(0, -2, 0));
    look.lerp(memStartLook, 1 - smooth(0, 0.05, u)).lerp(memEndLook, smooth(0.95, 1, u));
    return { pos, look };
  };
  // 4. the messages: hovering off the SkyPark's west edge, looking out over the lanterns to the city
  const deck = flight([[-14, 48, 12], [-22, 49, 9], [-32, 51, 6], [-40, 52, 4]],
                      [[4, 24, 180], [-4, 25, 175], [-14, 27, 170], [-22, 28, 165]]);
  // 5. the letter: a long arc high over the towers and down into the Supertree Grove
  const toGrove = flight([[-40, 52, 4], [-20, 64, 4], [14, 70, -24], [19.7, 40, -74], [17.7, 10, -102], [12.7, 2.3, -107]],
                         [[-22, 28, 165], [0, 30, 60], [0, 24, -12], [2, 22, -12], [4, 26, -12], [4, 29, -12]]);
  const grove = flight([[12.7, 2.3, -107], [7.7, 2.2, -104], [2.7, 2.2, -102], [-2.3, 2.4, -103]], [[4, 29, -12], [0, 30, -12], [-2, 30, -12], [-6, 29, -12]]);
  // 6. the finale, a last tour of the bay before home: up past the Supertrees' crowns, over the
  //    SkyPark, down to the ArtScience Museum (the Flyer behind it), round the face of the Flyer,
  //    along the Esplanade to the durians, and across the river mouth to Merlion Park.
  //    Each landmark is framed so the next one is already in view, so the camera only ever pans gently.
  const restPos = h.pos.clone(), restLook = h.look.clone().add(V(0, 4, 0));
  const fin = flight([
    [-2.3, 2.4, -103], [-1.3, 7, -103], [-2.3, 13, -101], [-12, 24, -88],     // rising past the Supertrees' crowns
    [-10, 36, -50], [-6, 58, -22], [-2, 42, 30],                              // up and over the SkyPark
    [-6, 22, 62], [-14, 10, 50], [-34, 14, 64],                               // down to the ArtScience Museum, the Flyer behind it
    [-62, 15, 42], [-95.8, 24, 34.2], [-113.9, 26, 44.7],                     // round the face of the Flyer
    [-106, 22, 84], [-84, 15, 120], [-50, 9, 150],                            // home past the Esplanade's durians, MBS ahead across the bay
    [-24, 6, 137], restPos.clone().add(V(-0.4, 0.5, -0.5)), restPos],         // over the river mouth, to the Merlion
  [
    [-6, 29, -12], [3, 8, -91], [3, 9, -90], [-6, 40, -12],
    [-8, 44, -12], [-16, 30, 120], [-34, 22, 110],
    [-36, 9, 37.5], [-36, 7, 37.5], [-70, 18, 10],
    [-134.4, 23, -11.7], [-134.4, 22.5, -11.7], [-134.4, 22.5, -11.7],
    [-60, 14, 40], [-30, 16, -12], [-16, 16, -12],
    [-10, 16, -12], restLook, restLook], 3.5);
  // once home, the finale slowly cycles through postcard views of the bay, and of places she'll remember from
  // growing up; each is framed so the sky (where the fireworks go up) stays in shot, and drifts a little while it's on
  // fov: the lens of the photo the view is framed on: one number, or [start, end] for a slow zoom across the view
  const view = (a, b, la, lb, place = '', fov = null) => ({ a: V(...a), b: V(...b), la: V(...la), lb: V(...lb), place, fov });
  // the birthday fireworks: first, from Merlion Park's waterfront across the open bay, the whole sky clear
  // over Marina Bay Sands, the lotus and the Flyer (where the crowds stand for the countdown)
  finShow = { from: restPos.clone(), fromLook: restLook.clone(), a: V(2, 2.5, 128), b: V(1.2, 2.6, 126.5), la: V(-12, 22, 0), lb: V(-12, 22.5, 0), fov: 60, place: 'Fireworks over the bay' };
  finViews = [
    { a: restPos.clone(), b: restPos.clone().add(V(0.4, 0.3, -1.2)), la: restLook.clone(), lb: restLook.clone().add(V(0, 1.2, 0)), place: 'Merlion Park' },
    view([31, 44.6, -9.5], [30, 44.8, -9.2], [-30, 40, -3], [-30, 40.3, -2.6], 'Infinity Pool'),      // along the SkyPark pool, the city beyond its edge
    view([-1.3, 6.3, -103], [-2.1, 7.4, -102.6], [5.7, 12, -64], [3.7, 14.5, -64], 'Supertree Grove'),   // up through the Supertrees to the SkyPark
    view([-10, 8.5, -106], [-9, 8.6, -105.4], [8, 8, -75], [8.5, 8.3, -74], 'OCBC Skyway'),            // the walkway curving between the trees to MBS
    view([-16, 1.2, -58], [-15.6, 1.3, -59], [-45, 4.5, -76], [-45, 4.8, -77], 'Gardens by the Bay'),     // across the water: three Supertrees, the Flower Dome, the Cloud Forest
    view([-92, 3, -165], [-90.5, 3.3, -163], [-5, 18, -12], [-4, 18.5, -12], 'MBS and the Domes'),   // across the water: the Cloud Forest and Flower Dome before MBS
    view([-52.5, 5, 60], [-50.5, 6, 57], [0, 22, -12], [2, 24, -12], 'ArtScience'),               // the lotus and MBS
    view([-174.4, 14, -11.7], [-172, 15, -9], [-10, 30, -14], [-8, 32, -14], 'Singapore Flyer'),     // MBS framed in the Flyer
    view([-102.7, 14, 162], [-100, 15, 158], [0, 24, -12], [2, 26, -12], 'Esplanade View'),   // over the durians
    view([34.6, 6, 106.8], [36.5, 6.5, 109], [55.2, 4, 131.3], [55.2, 4.5, 133.5], 'Clifford Pier'),
    view([-4.6, 10, 225], [-2, 10.5, 228], [30, 5, 245], [31, 5.5, 248], 'Boat Quay'),
    view([165.4, 11, 173.8], [167, 12, 172.5], [146.3, 4, 162.8], [146.3, 4.5, 162.8], 'Lau Pa Sat'),
    view([-54.3, 7, 190.5], [-56, 7.5, 194], [-48, 6, 226], [-49, 6.5, 226], 'The Padang'),
    view([-35.5, 42.9, -11.8], [-36.2, 43, -11.4], [-200, 22, 400], [-215, 22, 392], 'SkyPark Lookout'),
    // the city: the CBD at night from around the bay, from the water, from the street and from above
    view([0, 52, -35], [-3, 52.5, -33], [-30, 15, 80], [-28, 15, 82], 'Above the SkyPark'),             // the deck, the lotus, the CBD
    view([-55, 46, -20], [-52, 46.5, -17], [-30, 8, 50], [-29, 8, 52], 'Over the Museum'),   // to the Esplanade and the city
    view([-20, 8, 60], [-17, 8.5, 63], [60, 25, 160], [62, 25, 160], 'CBD across the Bay'),
    view([20, 1.5, 115], [23, 1.7, 117], [80, 15, 170], [81, 16, 170], 'The Fullerton'),
    view([-30, 5, 150], [-28, 5.5, 147], [60, 20, 150], [60, 21, 153], 'Fullerton and CBD'),    // the traffic on the bridge
    view([40, 6, 40], [42, 6.5, 43], [90, 20, 150], [91, 21, 152], 'Marina South'),
    view([10, 2, 232], [12, 2.2, 234], [40, 4, 250], [41, 4.3, 251], 'Singapore River'),           // along the river at Boat Quay
    view([104, 10, 154], [103, 10.5, 156], [64, 3, 176], [64, 3.5, 177], 'Raffles Place'),             // down the park between the towers
    view([-85, 65, 100], [-80, 66, 96], [-38, 2, 32], [-37, 2, 33], 'Bay from Above'),           // high over the lotus, MBS and the Gardens
    view([-90, 2.1, 41], [-89.2, 2.2, 40.2], [-28, 15, -10], [-27, 15, -11], 'Helix Bridge', [74, 68]),   // as in the photo: the Helix sweeping in from the left to MBS, a wide lens
    view([-11.5, 4, 293], [-11.3, 4, 291.5], [-7, 3.2, 240], [-7, 3.2, 240], 'Elgin Bridge', [26, 20]),   // the arch in rainbow light, MBS behind, a boat below: a long lens, slowly closing in
    view([-16, 1.1, 133], [-17, 1.15, 133.6], [-66, 6.5, 152], [-66, 6.5, 152.4], 'Jubilee Bridge'),   // from the water, the bridge sweeping in to the durians
    view([-22, 1.3, 80], [-20.5, 1.3, 80.5], [42, 12, 170], [43, 12, 170], 'CBD in Colour', [40, 36]),   // the towers in their own colours over the water, the Fullerton below
    view([14.6, 0.82, -112.4], [14, 0.82, -112], [6.5, 3.6, -93], [6.5, 3.6, -93], 'Dragonfly Lake', [62, 56]),   // the Skyway between the trees, mirrored in the lake
    view([34.6, 1.0, 189.4], [34, 1.0, 190], [-14, 4.8, 210], [-14, 4.8, 210], 'Victoria Theatre', [38, 34]),   // the clock tower over the floodlit Empress Place frontage
    view([-40, 9, 168], [-42, 9.5, 166], [-65, 3, 146], [-65, 3.5, 147], 'The Esplanade'),            // close by the durians, their sunshades lit
    { follow: 0, place: 'Bumboat Ride' },                                                        // out on the water with a bumboat
    view([-30, 64, 200], [-26, 66, 194], [0, 30, -12], [2, 32, -12], 'The Whole Bay'),                 // from above
  ];
  routes = [
    p => intro(easeIO((p - 0.16) / 0.84)),
    p => lan(p),
    mem,
    p => deck(easeIO(p)),
    p => (p < 0.3 ? toGrove(easeIO(p / 0.3)) : grove(ease((p - 0.3) / 0.7))),
    p => fin(cruise(p / 0.88)),
  ];
}
function routePose(i, p) {
  if (!routes) buildRoutes();
  return routes[i](p);
}

// ---------- frame loop ----------
let lastCh = '', lanternsWarm = false, memFocus = 0, shownPhoto = -1;
// the finale's resting views: every VIEW_S seconds a soft dip to dark and on to the next one
const finPlace = $('finPlace');
const FIN_REST = 0.9, VIEW_S = Number(QS.get('viewS')) || 10, DIP_S = Math.min(0.8, VIEW_S * 0.15), cutEl = $('cut');   // ?viewS= is for testing
// the ending opens with the whole orchestrated show from one clear spot, then the views begin (the fireworks go on, quieter)
const SHOW_GLIDE = 4, SHOW_START = 2.5, SHOW_T = Number(QS.get('showS')) || 46;   // ?showS= is for testing
let restT = 0, viewIdx = -1, viewShift = 0, jumpTo = null, lastK = -1, snapCam = false, cycleFade = 0, cutFlash = 0, lastDark = 0;
function restPose(T) {
  if (T < SHOW_T) {
    // gliding from Merlion Park to the viewing spot, then holding still (a slow drift) for the show
    if (viewIdx !== -1) { viewIdx = -1; finPick?.(); }
    cycleFade = smooth(SHOW_T - DIP_S, SHOW_T, T);
    const v = finShow, g = smooth(0, SHOW_GLIDE, T), u = Math.max(0, T - SHOW_GLIDE) / (SHOW_T - SHOW_GLIDE);
    return { pos: v.from.clone().lerp(v.a.clone().lerp(v.b, u), g), look: v.fromLook.clone().lerp(v.la.clone().lerp(v.lb, u), g), fov: v.fov };
  }
  T -= SHOW_T;
  const k = Math.floor(T / VIEW_S), s = T - k * VIEW_S, u = s / VIEW_S, L = finViews.length;
  if (k !== lastK) { lastK = k; if (jumpTo != null) { viewShift = ((jumpTo - k) % L + L) % L; jumpTo = null; } }   // a view picked from the list: cut to it in the dark
  const i = (k + viewShift) % L;
  if (i !== viewIdx) { viewIdx = i; snapCam = true; finPick?.(); }     // switched while the screen is dark
  cycleFade = Math.max(smooth(VIEW_S - DIP_S, VIEW_S, s), 1 - smooth(0, DIP_S, s));   // (the first view too: the show dips to dark before it)
  const v = finViews[i], e = smooth(0, 1, u) * 0.5 + u * 0.5;   // an unhurried drift
  if (v.follow != null && bay.boats?.[v.follow]) {
    // riding alongside a bumboat across the bay: just off its south side and low over the water, looking north
    // past it to the skyline, so the boat and the city move against each other
    const b = bay.boats[v.follow].position;
    return { pos: V(b.x - 2.5 + 2 * e, 1.5, b.z - 7.5), look: V(b.x + 1, 1.9, b.z + 10) };
  }
  const fov = v.fov == null ? null : Array.isArray(v.fov) ? v.fov[0] + (v.fov[1] - v.fov[0]) * e : v.fov;
  return { pos: v.a.clone().lerp(v.b, e), look: v.la.clone().lerp(v.lb, e), fov };
}
const replayBtn = $('replayBtn'), finCap = document.querySelector('#ch-finale .cap.top'), finEnd = document.querySelector('#ch-finale .cap.end');
let lastNow = performance.now(), elapsed = Number(QS.get('t0')) || 0,   // ?t0= starts the clock later (testing the light shows)
  nextFw = 0, finaleShown = false;
let ready = false, pageActive = true, contextLost = false, needsEnvironment = false;
function frame() {
  if (needsEnvironment) {
    bay.refreshEnvironment();
    needsEnvironment = false;
    renderer.shadowMap.needsUpdate = true;
    setTimeout(settle, 1500);
  }
  const now = performance.now(); const rawDt = (now - lastNow) / 1000, dt = window.__freeze ? 0 : Math.min(rawDt, 0.05); lastNow = now; elapsed += dt;   // (__freeze: the visual check holds time still)
  watchPerformance(rawDt);
  const t = elapsed;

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
    let pose = routePose(ai, p);
    if (id === 'ch-finale' && p >= FIN_REST) { restT += dt; pose = restPose(restT); }
    else if (restT > 0) { if (viewIdx > 0) { cutFlash = 1; snapCam = true; } restT = 0; viewIdx = -1; viewShift = 0; jumpTo = null; lastK = -1; cycleFade = 0; }   // scrolled back up mid-cycle: cut back to the flight
    {   // the lens: a finale view's own, else the default; eased, but cut while the screen is dark between views
      const want = (CAM && CAM[6]) ? CAM[6] - 48 : pose.fov != null ? pose.fov - 48 : 0;
      const next = snapCam ? want : fovShift + (want - fovShift) * Math.min(1, dt * 3);
      if (Math.abs(next - fovShift) > 1e-3) { fovShift = next; camera.fov = baseFov + fovShift; camera.updateProjectionMatrix(); }
    }
    document.body.classList.toggle('scrolled', scrollY > 30);
    // the greeting fades as the flight begins
    $('ch-intro').querySelector('.title').style.opacity = id === 'ch-intro' ? String(1 - smooth(0.06, 0.18, p)) : '0';
    // lanterns: a few drift up all the time; the lantern chapter fills the bay, and the finale lets them all go
    if (id !== lastCh) {
      if (id === 'ch-finale') lanterns.burst(140);
      lastCh = id;
    }
    lanterns.setRate(id === 'ch-layers' ? 0.5 : id === 'ch-finale' ? 1.2 : 0.15);
    audio.setMood({
      'ch-intro':    { water: 0.9, city: 0.5, insects: 0.35, music: 0.45 },
      'ch-lanterns': { water: 0.9, city: 0.35, insects: 0.2, music: 0.6 },
      'ch-memories': { water: 0.35, city: 0.3, insects: 0.1, music: 0.85 },
      'ch-layers':   { water: 0.25, city: 0.25, insects: 0.1, music: 0.8 },
      'ch-letter':   { water: 0.1, city: 0.2, insects: 1, music: 0.55 },
      'ch-finale':   { water: 0.7, city: 0.4, insects: 0.2, music: 0.5 },
    }[id] || {});
    // the field: lit one by one as we glide in, lifted off the water as she scrolls through the lantern chapter
    const order = chapters.findIndex(c => c.id === 'ch-lanterns');
    field.set(ai < order ? smooth(0.3, 0.97, p) : 1, ai < order ? 0 : ai === order ? clamp01((p - 0.04) / 0.86) : 1, dt);
    if (gallery) {
      gallery.visible = id === 'ch-memories' || (id === 'ch-lanterns' && p > 0.7) || (id === 'ch-layers' && p < 0.3);
      if (id === 'ch-memories') {
        const u = clamp01(p - (Math.sin(2 * Math.PI * p) / (2 * Math.PI)) * 0.6);
        const f = gallery.focus(u), i = THREE.MathUtils.clamp(Math.round(f), 0, gallery.count - 1), ph = gallery.list[i];
        memFocus = f;
        if (i !== shownPhoto) {
          shownPhoto = i;
          $('memYear').textContent = ph.year;
          $('memTitle').textContent = ph.caption || ph.title || '';
        }
        $('memCap').style.opacity = String(smooth(-0.5, -0.1, f) * (1 - smooth(gallery.count - 0.5, gallery.count - 0.1, f)));
      }
    }
    if (id === 'ch-memories' && p > 0.5 && !kuehSized) { kuehSized = true; getKueh(); sizeKueh(); }   // (built during the warm-up; sized here, once its card is laid out)
    if (id === 'ch-layers' || (id === 'ch-memories' && p > 0.9)) { const k = getKueh(); if (k && !kuehSized) { kuehSized = true; sizeKueh(); } if (k) { try { k.update(dt, t); } catch (e) { kuehFailed = true; kueh = null; console.error(e); } } }
    if (id === 'ch-lanterns') $('lanHint').style.opacity = String(1 - smooth(0.22, 0.32, p));   // once we're looking up, there's no water to tap
    if ((id === 'ch-letter' && p > 0.3) || id === 'ch-finale') dropKueh();
    if (id === 'ch-layers') updateLayers(clamp01((p - 0.12) / 0.88));
    if (id === 'ch-letter') updateLetter(clamp01((p - 0.32) / 0.68), smooth(0.22, 0.31, p));   // the packet appears once we've landed in the grove
    else if (ai < chapters.findIndex(c => c.id === 'ch-letter')) angbao.style.opacity = '0';   // and stays hidden while its section slides into view
    // the finale's words wait until we're home at Merlion Park
    // (hidden, not reset, everywhere else, or they'd flash past as the finale's section slides into view)
    finCap.style.opacity = id === 'ch-finale' ? String(smooth(0.83, 0.9, p)) : '0';
    const endA = id === 'ch-finale' ? smooth(0.87, 0.95, p) : 0;
    finEnd.style.opacity = String(endA);
    finEnd.classList.toggle('live', endA > 0.6);   // tappable only once it can be seen
    replayBtn.classList.toggle('on', endA > 0.6);
    // the place's name, in the postcard views that are of somewhere she'll remember
    const place = id === 'ch-finale' && p >= FIN_REST ? (viewIdx === -1 ? finShow?.place : finViews[viewIdx]?.place) || '' : '';
    if (place && finPlace.textContent !== place) finPlace.textContent = place;
    finPlace.style.opacity = place ? (1 - cycleFade).toFixed(3) : '0';
    const finOn = id === 'ch-finale' && p >= FIN_REST;
    finNext.classList.toggle('on', finOn); finScenes.classList.toggle('on', finOn);
    if (!finOn && !finList.hidden) finList.hidden = true;
    if (id !== 'ch-memories') $('memCap').style.opacity = '0';
    if (id === 'ch-finale') {
      if (!finaleShown) { finaleShown = true; nextFw = 0.8; }
      const atRest = p >= FIN_REST;
      if (atRest && restT < SHOW_START) show.reset();
      if (atRest && restT < SHOW_T) { if (restT >= SHOW_START) show.update(dt); }   // the orchestrated show, once, from the viewing spot
      else if (p > 0.78) {
        // before and after it: a shell now and then, softer, wherever she's looking
        nextFw -= dt;
        if (nextFw <= 0) {
          nextFw = 2.2 + Math.random() * 2.8;
          fw.launch(showAt.sky(Math.random() * 1.3 - 0.65, 0.25 + Math.random() * 0.45), { quiet: true, ...(Math.random() < 0.15 ? { style: 'heart', palette: fw.palettes[1] } : {}) });
        }
      }
    }
    if (id !== 'ch-finale') finaleShown = false;
    tPos.copy(pose.pos); tLook.copy(pose.look);
    if (CAM) { tPos.set(CAM[0], CAM[1], CAM[2]); tLook.set(CAM[3], CAM[4], CAM[5]); }
    follow = QS.has('snap') ? 60 : since < 4 ? 0.9 + since * 0.4 : 2.6;   // a slow glide in after "Open", then follows the scroll smoothly
  }
  const f = 1 - Math.exp(-(window.__freeze ? Math.min(rawDt, 0.05) : dt) * follow);   // (the camera still moves while the check holds time)
  if (snapCam) { pos.copy(tPos); look.copy(tLook); snapCam = false; }
  pos.lerp(tPos, f); look.lerp(tLook, f);
  cutFlash = Math.max(0, cutFlash - dt / 0.7);
  const dark = Math.max(cycleFade, cutFlash);
  if (dark !== lastDark) { cutEl.style.opacity = dark.toFixed(3); lastDark = dark; }
  camera.position.copy(pos); camera.lookAt(look);

  checkSound(dt);
  bay.update(t, dt, camera);
  fw.update(dt, renderer.getPixelRatio());
  lanterns.update(t, dt, camera, renderer);
  audio.update();
  field.update(t, camera, renderer);

  grade.uniforms.aspect.value = camera.aspect;
  if (pixelArt) {
    // about 240 big pixels across the short side of the screen, whatever the device
    const b = PIXEL_PTS ? Math.max(2, Math.round(PIXEL_PTS * renderer.getPixelRatio()))
      : Math.max(2, Math.round(Math.min(innerWidth, innerHeight) * renderer.getPixelRatio() / 240));
    if (b !== pixelArt.block) pixelArt.setBlock(b);
  }
  if (gallery && gallery.visible) gallery.update(t, camera, memFocus);
  composer.render();
  if (gallery) gallery.render(camera);
  if (!ready && !renderer.getContext().isContextLost()) {
    ready = true;
    const offer = () => { openButton.disabled = false; openButton.textContent = 'Open'; };
    const failSafe = setTimeout(offer, 20000);   // never leave her waiting at the gate
    warmUp().catch(e => console.warn('warm-up', e)).then(() => {
      clearTimeout(failSafe); offer();
      perfWait = 2;   // now the frame rate means something
    });
    if (QS.get('ch')) setTimeout(() => { const c = $(QS.get('ch')); if (c) scrollTo(0, c.offsetTop + (Number(QS.get('p') || 0) * (c.offsetHeight - innerHeight))); }, 400);
  }
}

// one bad frame (a phone's GPU hiccup) mustn't stop the loop for good: three.js asks for the next frame only after this returns
let frameErrors = 0;
function safeFrame() {
  try { frame(); } catch (e) { if (frameErrors++ < 3) console.error('frame', e); }
}
function syncAnimation() {
  lastNow = performance.now();
  renderer.setAnimationLoop(pageActive && !document.hidden && !contextLost ? safeFrame : null);
}
document.addEventListener('visibilitychange', () => {
  syncAnimation();
  if (document.hidden) { audio.suspend(); return; }
  // coming back (screen unlocked, back from another app): the phone may still be holding the sound for a moment, so try a few times
  for (const ms of [0, 400, 1200, 2500]) setTimeout(() => { if (!document.hidden) Promise.resolve(audio.resume()).catch(() => {}); }, ms);
});
addEventListener('pagehide', () => { pageActive = false; syncAnimation(); audio.suspend(); });
// Coming back to the page from the browser's history (or reopening the link in the same tab) brings back the
// old, already-opened page with its sound stopped. Start fresh instead, from the "Dear Rinna" screen.
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
addEventListener('pageshow', () => { pageActive = true; syncAnimation(); audio.resume(); });
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
  syncAnimation();
  bay.releaseEnvironment();
});
canvas.addEventListener('webglcontextrestored', () => {
  // the browser's copies of the city were let go once it was on the GPU, so a lost GPU means starting the page afresh
  if (released) { location.reload(); return; }
  contextLost = false;
  // The reflection and composer targets are recreated by Three. The baked sky needs a fresh render.
  needsEnvironment = true;
  syncAnimation();
});

lanterns.burst(24, 140);   // a few already drifting high over the bay
if (QS.get('skip')) { pos.copy(layout.hub.pos); look.copy(layout.hub.look); start(); startT -= 10000; }
window.__bay = { scene, renderer, openLightbox, THREE, routePose, rest: () => ({ restT, viewIdx }), clock: () => elapsed, kuehValue: () => kuehValue };
syncAnimation();
