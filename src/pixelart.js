// The pixel-art finish: the full-quality night scene, redrawn as a pixel-art picture.
//   1. Each big pixel is shaded once, on a small grid: a 4×4 spread of samples across its square, the brighter
//      ones counting for more (so a lit window or a lamp stays one crisp bright pixel instead of greying out).
//   2. That colour is snapped to a limited, hand-picked night palette (in a perceptual colour space, so hues
//      hold), with an ordered dither between neighbouring palette colours for gradients: the sky, glows, water.
//   3. The grid is scaled up with hard square edges.
// Shading only once per big pixel also makes it cheaper than drawing every screen pixel.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// ramps of a Marina Bay night: sky, steel and glass, floodlit stone and lamplight, office lights, gardens,
// Supertree and Shoppes purples, pool teals, aviation and signage reds
const HEX = [
  '#030409', '#070a16', '#0b1124', '#111a33', '#18264a', '#213563', '#2d4880', '#3f5f9c', '#5a7cb8',
  '#14181f', '#1d2330', '#283142', '#364257', '#4b5669', '#6a7686', '#8f9aa8', '#b9c2cc', '#dde3ea',
  '#1f1611', '#2e2018', '#45301f', '#5f432a', '#7e5a37', '#a6784a', '#c99d66', '#e3c48f', '#f4e1bb', '#fff6e3',
  '#c2541f', '#e07a2e', '#ff9a3c', '#ffbf5a', '#ffdf8a',
  '#e9f4ff', '#bfe0ff', '#8cc0f5', '#5c93d6',
  '#0c1810', '#15281a', '#203d25', '#2f5a30', '#447a3a', '#6fae4a', '#a6e06a', '#3fe0a0',
  '#1e1229', '#34204a', '#4f2a6e', '#7236a0', '#9e4ccc', '#d06ae6', '#ff94e0',
  '#0f2a30', '#1a4c55', '#2a7c85', '#45b4b8', '#8ef0ea',
  '#3d0f14', '#7a1a20', '#c22c2c', '#ff5a44', '#ff9a8a',
  '#ffffff',
];

// sRGB → OKLab, so "nearest colour" means nearest to the eye
function oklab(c) {
  const lin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const r = lin(c.r), g = lin(c.g), b = lin(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return new THREE.Vector3(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

export class PixelArtPass extends Pass {
  constructor() {
    super();
    // the palette as the screen shows it (the picture arriving here is already in sRGB)
    const srgb = HEX.map(h => { const n = parseInt(h.slice(1), 16); return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); });
    const lab = srgb.map(v => oklab({ r: v.x, g: v.y, b: v.z }));
    this.grid = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false });
    this.shade = new FullScreenQuad(new THREE.ShaderMaterial({
      defines: { PALN: HEX.length },
      uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) }, block: { value: 4 }, gain: { value: 1.5 }, contrast: { value: 1.3 }, palRGB: { value: srgb }, palLab: { value: lab } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform vec2 res; uniform float block; uniform float gain; uniform float contrast; uniform vec3 palRGB[PALN]; uniform vec3 palLab[PALN];
        float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
        float bayer4(vec2 a){ return bayer2(.5 * a) * .25 + bayer2(a); }
        vec3 toLab(vec3 c){
          vec3 lin = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
          float l = pow(dot(lin, vec3(.4122214708, .5363325363, .0514459929)), 1./3.);
          float m = pow(dot(lin, vec3(.2119034982, .6806995451, .1073969566)), 1./3.);
          float s = pow(dot(lin, vec3(.0883024619, .2817188376, .6299787005)), 1./3.);
          return vec3(.2104542553*l + .793617785*m - .0040720468*s, 1.9779984951*l - 2.428592205*m + .4505937099*s, .0259040371*l + .7827717662*m - .808675766*s);
        }
        void main(){
          vec2 cellP = floor(gl_FragCoord.xy) * block;           // this big pixel's square, in screen pixels
          vec3 sum = vec3(0.); float wsum = 0.;
          for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
            vec3 t = texture2D(tDiffuse, min(cellP + (vec2(float(i), float(j)) + .5) * block * .25, res - .5) / res).rgb;
            float w = .2 + dot(t, vec3(.3, .55, .15)) * 3.5; w *= w;
            sum += t * w; wsum += w;
          }
          vec3 c = sum / wsum;
          // brightness, then contrast about a dim mid-tone (night scene): lights and lit stone lift, the sky
          // and shadows stay deep
          c = c * gain;
          c = max(.16 + (c - .16) * contrast, c * .55);
          c = c / (1. + max(c - 1., 0.) * .6);
          // pixel art is bolder than a photo: a little more colour and contrast before choosing from the palette
          float lc = dot(c, vec3(.3, .55, .15));
          c = clamp(mix(vec3(lc), c, 1.25), 0., 1.);
          c = mix(c, c * c * (3. - 2. * c), .25);
          // ordered dither: nudges each pixel by a fixed pattern so in-between tones come out as a checker of
          // the two palette colours either side (a sky gradient, the edge of a glow)
          c = clamp(c + (bayer4(gl_FragCoord.xy) - .5) * .075, 0., 1.);
          vec3 q = toLab(c), best = palRGB[0]; float bd = 1e9;
          for (int k = 0; k < PALN; k++) { vec3 d = (palLab[k] - q) * vec3(1., 1.4, 1.4); float e = dot(d, d); if (e < bd) { bd = e; best = palRGB[k]; } }
          gl_FragColor = vec4(best, 1.);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.up = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tGrid: { value: this.grid.texture }, gridSize: { value: new THREE.Vector2(1, 1) }, block: { value: 4 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tGrid; uniform vec2 gridSize; uniform float block;
        void main(){ gl_FragColor = vec4(texture2D(tGrid, (floor(gl_FragCoord.xy / block) + .5) / gridSize).rgb, 1.); }`,
      depthTest: false, depthWrite: false,
    }));
    this.res = new THREE.Vector2(1, 1);
    this.block = 4;
  }
  setBlock(b) { this.block = Math.max(2, Math.round(b)); this.resizeGrid(); }
  setSize(w, h) { this.res.set(w, h); this.resizeGrid(); }
  resizeGrid() {
    const gw = Math.ceil(this.res.x / this.block), gh = Math.ceil(this.res.y / this.block);
    if (this.grid.width !== gw || this.grid.height !== gh) this.grid.setSize(gw, gh);
    const s = this.shade.material.uniforms, u = this.up.material.uniforms;
    s.res.value.copy(this.res); s.block.value = this.block;
    u.gridSize.value.set(gw, gh); u.block.value = this.block;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.shade.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.grid);
    this.shade.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.up.render(renderer);
  }
  dispose() { this.grid.dispose(); this.shade.dispose(); this.up.dispose(); }
}
