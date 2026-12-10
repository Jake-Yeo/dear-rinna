// The ground at night, painted once at load from the real map: asphalt roads with their lane lines, pavements
// round every building, lawns and parks, promenades, and a warm pool of light under every street lamp.
// Beyond the detailed area, a baked OSM district map carries the street and land-use pattern to the horizon.
import * as THREE from 'three';
import landscape from './data/landscape.json';
import { MAP } from './osmcity.js';
import { surfaceTexture, pointIrradiance } from './surfaces.js';
import { roadWidth, streetNetwork, promenadeLamps, rafflesPlace } from './streets.js';

const X0 = -360, Z0 = -260, SPAN = 720, N = 2048;   // the painted area, in scene units, and its size in pixels
const px = u => (u / SPAN) * N;
const P = (x, z) => [px(x - X0), px(z - Z0)];

function paint() {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const localBuildings = MAP.b.filter(([, , , ,ring]) =>
    ring.some((x,i) => i%2===0 && x>=X0-4 && x<=X0+SPAN+4 && ring[i+1]>=Z0-4 && ring[i+1]<=Z0+SPAN+4));
  const pairs = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
  const poly = (pts, close = true) => { g.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = P(x, z); i ? g.lineTo(u, v) : g.moveTo(u, v); }); if (close) g.closePath(); };

  // paving everywhere to start with: grey granite, a little warm
  g.fillStyle = '#121216'; g.fillRect(0, 0, N, N);
  // parks and lawns (from the map, when it has them), else grass round the trees
  // grass at night: barely green at all until a lamp reaches it (the shader adds the blades, the patchiness and the mowing)
  const lawn = '#121a13';
  for (const [kind, ...rings] of landscape.parks) {
    g.fillStyle = kind === 1 ? '#131d14' : kind === 2 ? '#1e2b2e' : kind === 3 ? '#121811' : lawn;
    g.beginPath();
    for (const r of rings) pairs(r).forEach(([x, z], i) => { const [u, v] = P(x, z); i ? g.lineTo(u, v) : g.moveTo(u, v); });
    g.fill('evenodd');
  }
  // pavements round the buildings: a lighter band along every wall
  g.lineJoin = 'round';
  g.strokeStyle = '#151418'; g.lineWidth = px(2.2);
  for (const b of localBuildings) { poly(pairs(b[4])); g.stroke(); }
  // contact shadows: the ground darkens softly where it meets every building (light can't reach into the corner)
  const footprint = document.createElement('canvas');
  footprint.width=footprint.height=N;
  const silhouette=footprint.getContext('2d');
  silhouette.fillStyle='#0a0a0c';
  for (const [, , , ,outer,holes] of localBuildings) {
    silhouette.beginPath();
    for(const ring of [outer,...(holes||[])]) pairs(ring).forEach(([x,z],i)=>{
      const [u,v]=P(x,z);
      if(i) silhouette.lineTo(u,v); else silhouette.moveTo(u,v);
    });
    silhouette.fill('evenodd');
  }
  g.save(); g.shadowColor='rgba(0,0,0,.82)';g.shadowBlur=px(2.4);
  g.drawImage(footprint,0,0);g.restore();
  // footpaths, promenades and plazas (from the map, when it has them)
  for (const [kind, w, flat] of landscape.paths) {
    g.strokeStyle = kind === 1 ? '#17161a' : '#151519'; g.lineWidth = px(w); g.lineCap = 'round';   // granite, barely lighter than the paving: at night the lamps' pools are what show a path
    poly(pairs(flat), false); g.stroke();
  }
  // the roads: kerb, asphalt, then the lane lines
  const roads = (MAP.traffic || []).map(([cls, lanes, one, flat]) => {
    const pts = []; for (let i = 0; i < flat.length; i += 3) pts.push([flat[i], flat[i + 2]]);
    return { cls, w: roadWidth(cls, lanes), pts, one, lanes, high: flat[1] > 1.2 };
  }).filter(r => !r.high);
  g.lineCap = 'round';
  g.strokeStyle = '#1e1e22'; for (const r of roads) { g.lineWidth = px(r.w + 0.5); poly(r.pts, false); g.stroke(); }
  g.strokeStyle = '#0b0b0d'; for (const r of roads) { g.lineWidth = px(r.w); poly(r.pts, false); g.stroke(); }
  // Crisp edges. The painted map is about 1.75 m a pixel, so every lawn, kerb and road edge in it smears over
  // a couple of metres. Draw the same shapes again as coverage masks (red: grass, green: road with kerb,
  // blue: asphalt); the shader cuts each one at half coverage, anti-aliased to the screen pixel, so edges stay
  // sharp however close the camera comes, and diagonal and curved edges stay smooth.
  const layer = () => { const k = document.createElement('canvas'); k.width = k.height = N; const x = k.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.lineJoin = x.lineCap = 'round'; return [k, x]; };
  const trace = (x, pts, close = true) => { x.beginPath(); pts.forEach(([px_, pz], i) => { const [u, v] = P(px_, pz); i ? x.lineTo(u, v) : x.moveTo(u, v); }); if (close) x.closePath(); };
  const [lawnC, lx_] = layer(), [kerbC, kx_] = layer(), [asphC, ax_] = layer();
  lx_.fillStyle = '#f00';
  for (const [kind, ...rings] of landscape.parks) {
    if (kind === 2) continue;
    lx_.beginPath();
    for (const r of rings) pairs(r).forEach(([x, z], i) => { const [u, v] = P(x, z); i ? lx_.lineTo(u, v) : lx_.moveTo(u, v); });
    lx_.fill('evenodd');
  }
  lx_.strokeStyle = '#000'; lx_.lineWidth = px(2.2);
  for (const b of localBuildings) { trace(lx_, pairs(b[4])); lx_.stroke(); }
  for (const [, w, flat] of landscape.paths) { lx_.lineWidth = px(w); trace(lx_, pairs(flat), false); lx_.stroke(); }
  kx_.strokeStyle = '#0f0'; ax_.strokeStyle = '#00f';
  for (const r of roads) {
    lx_.lineWidth = kx_.lineWidth = px(r.w + 0.5); ax_.lineWidth = px(r.w);
    trace(lx_, r.pts, false); lx_.stroke(); trace(kx_, r.pts, false); kx_.stroke(); trace(ax_, r.pts, false); ax_.stroke();
  }
  const mc_ = document.createElement('canvas'); mc_.width = mc_.height = N;
  const mx_ = mc_.getContext('2d'); mx_.fillStyle = '#000'; mx_.fillRect(0, 0, N, N);
  mx_.globalCompositeOperation = 'lighter'; for (const k of [lawnC, kerbC, asphC]) { mx_.drawImage(k, 0, 0); k.width = k.height = 1; }
  EDGES = new THREE.CanvasTexture(mc_); EDGES.flipY = false; EDGES.anisotropy = 4;
  // light: warm sodium pools along the roads, whiter under the street and promenade lamps
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = lightCanvas.height = N;
  const lighting = lightCanvas.getContext('2d');
  lighting.fillStyle = '#000'; lighting.fillRect(0, 0, N, N);
  lighting.globalCompositeOperation = 'lighter';
  const glow = (x, z, r, rgb, a) => {
    const [u, v] = P(x, z), R = px(r), gr = lighting.createRadialGradient(u, v, 0, u, v, R);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.45, `rgba(${rgb},${a * 0.45})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    lighting.fillStyle = gr; lighting.fillRect(u - R, v - R, R * 2, R * 2);
  };
  // (the street and promenade lamps' pools on the ground are computed exactly in the shader, from LAMPS below;
  // painted at this map's 1.75 m a pixel they only smeared into blotches. They're painted into a separate layer
  // used to wash the building walls.)
  const wallCanvas = document.createElement('canvas'); wallCanvas.width = wallCanvas.height = N;
  const wallLight = wallCanvas.getContext('2d'); wallLight.fillStyle = '#000'; wallLight.fillRect(0, 0, N, N); wallLight.globalCompositeOperation = 'lighter';
  const wallGlow = (x, z, r, rgb, a) => {
    const [u, v] = P(x, z), R = px(r), gr = wallLight.createRadialGradient(u, v, 0, u, v, R);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.45, `rgba(${rgb},${a * 0.45})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    wallLight.fillStyle = gr; wallLight.fillRect(u - R, v - R, R * 2, R * 2);
  };
  const lampList = [];
  for (const {x,z,angle,cls} of streetNetwork().lamps) {
    const armX=Math.cos(angle), armZ=-Math.sin(angle);
    const rgb=cls===0?'255,179,109':'245,217,180';
    wallGlow(x+armX*.6,z+armZ*.6,4.5,rgb,.40);
    lampList.push([x+armX*.6, z+armZ*.6, cls===0?1.1:0.9, 1.35]);
  }
  for (const [x,z] of promenadeLamps) { wallGlow(x,z, 2.9, '255,222,181', 0.32); lampList.push([x, z, 1.0, 0.6]); }
  // Raffles Place's rain trees are uplit from the lawn: a warm spot at each trunk lights the canopy from below
  // (the trees read this map), and leaves a small bright patch on the grass round the fitting
  for (const [x, z] of rafflesPlace.trees) { wallGlow(x, z, 1.7, '255,214,160', 0.7); glow(x, z, 0.9, '255,214,160', 0.22); }
  // the lamps in a grid, one per 2-unit cell, for the shader to find the few near each spot of ground
  const G = SPAN / 2, grid = new Float32Array(G * G * 4);
  for (const [x, z, k, hh] of lampList) {
    const i = Math.floor((x - X0) / 2), j = Math.floor((z - Z0) / 2);
    if (i < 0 || j < 0 || i >= G || j >= G) continue;
    let o = (j * G + i) * 4;
    if (grid[o + 2] > 0) {   // taken: use a free neighbour, the shader searches round each cell anyway
      const free = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]].map(([a,b]) => ((j+b) * G + (i+a)) * 4).find(q => q >= 0 && q < grid.length && grid[q + 2] === 0);
      if (free === undefined) continue; o = free;
    }
    grid.set([x, z, k, hh], o);
  }
  LAMPS = new THREE.DataTexture(grid, G, G, THREE.RGBAFormat, THREE.FloatType);
  LAMPS.minFilter = LAMPS.magFilter = THREE.NearestFilter; LAMPS.needsUpdate = true;
  for (const [x,z,h] of MAP.marks.supertrees) {
    for(let j=0;j<3;j++) {
      const a=j*Math.PI*2/3;
      glow(x+Math.cos(a)*1.12,z+Math.sin(a)*1.12,1.6,'198,127,197',.23);
    }
    glow(x,z,h*.42,'125,87,144',.13);
  }
  // Light leaving the street-level glazing lands on adjoining paving. Use only
  // ground-level footprints, so stacked building parts cannot duplicate a lobby.
  for (const [kind, seed, bottom, top, ring] of localBuildings) {
    if (bottom > .1 || top < 4 || kind > 7) continue;
    const tint = kind >= 6 || seed % 3 === 0 ? '251,197,138' : '222,224,205';
    const points = pairs(ring);
    for (let j=0;j<points.length;j++) {
      const [ax,az]=points[j], [bx,bz]=points[(j+1)%points.length], len=Math.hypot(bx-ax,bz-az);
      if (len<2) continue;
      const count=Math.ceil(len/3.1);
      for(let k=0;k<count;k++) {
        if ((seed*13+j*7+k*19)%11<4) continue;
        const t=(k+.5)/count;
        wallGlow(ax+(bx-ax)*t,az+(bz-az)*t,1.3,tint,.14);
        // and out across the pavement in front: a lit lobby or shopfront throws a soft fan of light a few metres
        // onto the paving, which is most of what lights a CBD street at night
        const nx=-(bz-az)/len, nz=(bx-ax)/len;
        glow(ax+(bx-ax)*t+nx*.9,az+(bz-az)*t+nz*.9,2.6,tint,.26);
        glow(ax+(bx-ax)*t-nx*.9,az+(bz-az)*t-nz*.9,2.6,tint,.26);
      }
    }
  }
  g.globalCompositeOperation = 'lighter';
  g.drawImage(lightCanvas, 0, 0);
  g.globalCompositeOperation = 'source-over';
  // the light alone (for washing building walls from the street), at a quarter of the size
  const lc = document.createElement('canvas'); lc.width = lc.height = N / 2;
  const lx = lc.getContext('2d'); lx.fillStyle = '#000'; lx.fillRect(0, 0, N / 2, N / 2);
  lx.drawImage(lightCanvas, 0, 0, N / 2, N / 2);
  lx.globalCompositeOperation = 'lighter'; lx.drawImage(wallCanvas, 0, 0, N / 2, N / 2);
  // and the same without the lamp pools, for the ground itself
  const gc_ = document.createElement('canvas'); gc_.width = gc_.height = N / 2;
  const gx_ = gc_.getContext('2d'); gx_.fillStyle = '#000'; gx_.fillRect(0, 0, N / 2, N / 2); gx_.drawImage(lightCanvas, 0, 0, N / 2, N / 2);
  GROUND_LIGHT = new THREE.CanvasTexture(gc_); GROUND_LIGHT.flipY = false; GROUND_LIGHT.colorSpace = THREE.SRGBColorSpace;
  LIGHT = new THREE.CanvasTexture(lc); LIGHT.flipY = false; LIGHT.colorSpace = THREE.SRGBColorSpace;
  // how built-up each spot is: footprints, blurred, so narrow streets between big blocks read as enclosed
  const dc = document.createElement('canvas'); dc.width = dc.height = N / 8;
  const dx = dc.getContext('2d'); dx.fillStyle = '#000'; dx.fillRect(0, 0, N / 8, N / 8);
  const mask=document.createElement('canvas'); mask.width=mask.height=N/8;
  const mc=mask.getContext('2d'); mc.drawImage(footprint,0,0,mask.width,mask.height);
  mc.globalCompositeOperation='source-in'; mc.fillStyle='#fff'; mc.fillRect(0,0,mask.width,mask.height);
  dx.filter='blur(3px)'; dx.drawImage(mask,0,0);
  DENSITY = new THREE.CanvasTexture(dc); DENSITY.flipY = false;
  // A height field for reflected sight lines between local towers. Store the
  // tallest roof last and preserve courtyards so rays can pass through them.
  const hc=document.createElement('canvas'); hc.width=hc.height=1024;
  const hctx=hc.getContext('2d');
  const roofs=localBuildings.map(([kind,seed,,top,ext,holes])=>({kind,seed,top,ext,holes}));
  for(const [i,ext] of landscape.mbfc.entries()) roofs.push({kind:0,seed:42+i*31,top:[186.1,245,240][i]/MAP.S,ext});
  for(const {kind,seed,top,ext,holes} of roofs.sort((a,b)=>a.top-b.top)){
    hctx.fillStyle='rgb('+[Math.min(255,Math.ceil((top+.75)*3)),seed%251+1,kind+1].join(',')+')';
    hctx.beginPath();
    for(const ring of [ext,...(holes||[])]) pairs(ring).forEach(([x,z],j)=>{
      const u=(x-X0)*1024/SPAN,v=(z-Z0)*1024/SPAN;
      if(j)hctx.lineTo(u,v);else hctx.moveTo(u,v);
    });
    hctx.fill('evenodd');
  }
  HEIGHTS=new THREE.CanvasTexture(hc);HEIGHTS.flipY=false;
  HEIGHTS.minFilter=HEIGHTS.magFilter=THREE.NearestFilter;HEIGHTS.generateMipmaps=false;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

export function groundMaterial() {
  const m = new THREE.ShaderMaterial({
    fog: true, lights: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights, { map: { value: null }, region: { value: new THREE.Vector3(X0, Z0, SPAN) } }]),
    vertexShader: /* glsl */`
      #include <common>
      #include <shadowmap_pars_vertex>
      #include <fog_pars_vertex>
      varying vec3 vW;
      void main() {
        vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.);
        vec4 worldPosition = modelMatrix * vec4(position, 1.);
        vW = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <packing>
      #include <fog_pars_fragment>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      ${pointIrradiance}
      uniform sampler2D map, scans, districts, edges, lampMap, lampGrid, density; uniform vec3 region;
      // the pools of light under the street and promenade lamps, worked out exactly: each lamp lights the ground
      // in proportion to cos(angle)/distance², so a tight bright pool under it fading smoothly out
      vec3 lampPools(vec2 p) {
        vec2 c = floor((p - region.xy) / 2.);
        vec3 s = vec3(0.);
        for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
          vec4 L = texture2D(lampGrid, (c + vec2(dx, dy) + .5) / ${(SPAN/2).toFixed(1)});
          if (L.z <= 0.) continue;
          vec2 d = p - L.xy; float hh = L.w * L.w;
          float e = pow(hh / (hh + dot(d, d)), 1.5);
          vec3 tint = L.w > 1. ? vec3(1., .66, .36) : vec3(1., .82, .6);
          s += tint * L.z * e;
        }
        return s;
      }
      // light thrown back off the floodlit facades of City Hall and the Supreme Court onto the road, pavement and
      // the edge of the Padang in front: each facade is a tall warm wall of light, and the ground in front gets
      // the share of the sky that wall fills (bright at its foot, fading over a few storeys' distance)
      float facadeSpill(vec2 p, vec2 a, vec2 b, float hgt) {
        vec2 ab = b - a; float L = length(ab); vec2 t = ab / L, n = vec2(t.y, -t.x);
        float u = dot(p - a, t), d = dot(p - a, n);
        if (d < 0.) return 0.;
        float along = smoothstep(-2.5, 1.5, u) * smoothstep(-2.5, 1.5, L - u);
        return along * (1. - d / sqrt(d * d + hgt * hgt));
      }
      vec3 civicSpill(vec2 p, float reach) {
        if (p.x < -90. || p.x > -20. || p.y < 180. || p.y > 224.) return vec3(0.);
        float s = facadeSpill(p, vec2(-70.9, 217.7), vec2(-46.0, 220.3), 3.6 * reach) + facadeSpill(p, vec2(-46.0, 220.3), vec2(-35.7, 221.3), 4.2 * reach);
        return vec3(1., .8, .56) * s;
      }
      varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main() {
        vec2 uv = (vW.xz - region.xy) / region.z;
        vec3 painted = texture2D(map, uv).rgb;
        vec2 districtUV = vW.xz / 6400. + .5;
        vec3 far = texture2D(districts, clamp(districtUV,.001,.999)).rgb;
        float inside = smoothstep(0., 0.03, min(min(uv.x, uv.y), min(1. - uv.x, 1. - uv.y)));
        vec3 col = mix(far, painted, inside);
        // cut the lawns, kerbs and asphalt out of their sharp masks; each side takes its own surface plus the lamp light
        vec3 cover = texture2D(edges, uv).rgb;
        vec3 cw = max(fwidth(cover), vec3(1e-4));
        vec3 cut = clamp((cover - .5) / cw * .75 + .5, 0., 1.) * inside;
        vec3 pools = inside > 0. ? lampPools(vW.xz) : vec3(0.);
        vec3 spill = civicSpill(vW.xz, 1.);
        vec3 spillFar = civicSpill(vW.xz, 3.2);   // the glow carried out across the lawn
        // among the towers the ground is never dark: hundreds of lit floors above throw light down into every
        // plaza, lawn and street (strongest where it's most built up; the map is blurred, so it fades smoothly)
        float built = smoothstep(.1, .7, texture2D(density, uv).r) * inside;
        vec3 lamp = texture2D(lampMap, uv).rgb + pools * .12 + spill * .07 + vec3(.024, .022, .019) * built;   // (roads, kerbs and grass are dark: a pool lifts them less)
        col = mix(col, vec3(.0068, .0068, .0083) + lamp, cut.g);    // kerb
        col = mix(col, vec3(.0034, .0034, .0040) + lamp, cut.b);    // asphalt
        // grass: in night photos a lawn reads as dark green, not black (moonlight and the city's glow), and a lamp's
        // pool shows clearly on it
        col = mix(col, vec3(.0135, .027, .012) + (lamp + pools * .3 + spillFar * .05 + vec3(.012, .012, .01) * built) * vec3(.95, 1.05, .8), cut.r);    // grass
        // the moon's shadows: buildings and trees darken the ground behind them (the lamp pools still glow)
        float lum = dot(col, vec3(0.3, 0.55, 0.15));
        float sh = getShadowMask();
        col *= mix(mix(0.5, 1.0, sh), 1.0, smoothstep(0.08, 0.3, lum));
        col += vec3(0.0016, 0.0022, 0.003) * sh * inside;   // open ground catches a little cool moonlight; shade is where it doesn't
        // Scanned paving and turf use their physical tile sizes. Mipmaps integrate
        // them at grazing angles; individual grains disappear naturally in the distance.
        vec3 tile = texture2D(scans, vW.xz / .47).rgb;
        float lawn = cut.r;
        // turf: the scanned blades, then patchiness at two scales (worn, damp and thick patches), all fading
        // into an even tone with distance, as the eye can't resolve blades far off
        float fpx = length(fwidth(vW.xz));
        float near = 1. - smoothstep(.15, .9, fpx);
        float mottle = .62 * vn(vW.xz * .23) + .38 * vn(vW.xz * .9 + 7.3);
        float turf = mix(1., .55 + .9 * tile.b, near) * (.72 + .56 * mottle);
        // the Padang is mown in broad stripes along its length, which catch the light alternately
        vec2 pd = vW.xz;
        float onPadang = step(-102., pd.x) * step(pd.x, -40.) * step(186., pd.y) * step(pd.y, 214.);
        float stripe = smoothstep(-.25, .25, sin(pd.y * 3.14159 / 1.1)) * 2. - 1.;
        turf *= 1. + onPadang * .085 * stripe * (1. - smoothstep(.12, .6, fpx));
        // the cricket square in the middle of the Padang: rolled, paler, browner
        float square = onPadang * (1. - smoothstep(0., .25, max(abs(pd.x + 71.) - 2.2, abs(pd.y - 200.) - 4.4)));
        vec3 grassCol = mix(col, col * vec3(1.35, 1.1, .8), square);
        // moonlight bleaches what colour there is towards a cool grey
        float gl = dot(grassCol, vec3(.3, .55, .15));
        grassCol = mix(grassCol, vec3(gl) * vec3(.85, .95, 1.1), .2) * turf;
        col = mix(col * (.69 + .57 * tile.g), grassCol, lawn);
        // Paving: the same granite slabs as the Merlion's plaza, drawn here at full sharpness (the painted map only
        // says where paving is, and how far into a building's shadow). Staggered 1.3 m × 0.9 m slabs, each its own
        // shade, open joints between them, the stone's grain within; lit by moonlight and the lamps' exact pools.
        float hard = (1. - max(max(cut.r, cut.g), cut.b)) * inside;
        vec2 st = vW.xz * vec2(4., 6.); st.x += .5 * mod(floor(st.y), 2.);
        vec2 sfw = max(fwidth(st), vec2(1e-4));
        vec2 ln = abs(fract(st + .5) - .5) / sfw;
        vec2 sl = floor(st);
        float tiny = smoothstep(.18, .4, max(sfw.x, sfw.y));          // slabs under a few pixels: show their average
        float tone = mix(.84 + .24 * fract(sin(dot(sl, vec2(12.9898, 78.233))) * 43758.5453), .96, tiny);
        float jointK = mix(mix(.42, 1., smoothstep(0., 1.4, min(ln.x, ln.y))), .86, tiny);
        vec3 granite = vec3(.36, .34, .31) * tone * (.7 + .45 * tile.g) * jointK;
        float contact = clamp(dot(painted, vec3(.3, .55, .15)) / .0058, .3, 1.15);   // darker into the corners by buildings
        vec3 cityBounce = vec3(.13, .12, .105) * built;
        vec3 paved = granite * (vec3(.016, .018, .024) * contact * mix(.55, 1., sh) + pools * .75 + texture2D(lampMap, uv).rgb + spill * .32 + cityBounce);
        col = mix(col, paved, hard);
        gl_FragColor = vec4(col, 1.);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const districts = surfaceTexture('districts');
  districts.flipY = false;
  districts.colorSpace = THREE.SRGBColorSpace;
  m.uniforms.districts = {value:districts};
  m.uniforms.scans = { value: surfaceTexture('ground-scans') };
  m.uniforms.edges = { value: null }; m.uniforms.lampMap = { value: null }; m.uniforms.lampGrid = { value: null }; m.uniforms.density = { value: null };
  m.onBeforeRender = () => { if (!m.uniforms.edges.value && EDGES) { m.uniforms.edges.value = EDGES; m.uniforms.lampMap.value = GROUND_LIGHT; m.uniforms.lampGrid.value = LAMPS; m.uniforms.density.value = DENSITY; } };
  m.userData.shadows = true;
  return m;
}

let painted = null, EDGES = null, LIGHT = null, LAMPS = null, GROUND_LIGHT = null, DENSITY = null, HEIGHTS = null;
export function groundTexture() { return painted || (painted = paint()); }
// for the facades: the street light and the built-up map, and where they sit in the world (x0, z0, span)
export function cityMaps() { groundTexture(); return { light: LIGHT, density: DENSITY, heights: HEIGHTS, region: new THREE.Vector3(X0, Z0, SPAN) }; }
