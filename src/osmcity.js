// The real city around Marina Bay, from OpenStreetMap: every building at its real footprint and height,
// drawn with the same night-time window shader as Marina Bay Sands. (Map data © OpenStreetMap contributors, ODbL.)
// The data is made by scripts/osm.py: scene units, laid out around MBS's middle tower, 1 unit ≈ 5.4 m.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { facadeMaterial } from './facade.js';
import { financialCentre, financialTowerAt } from './financial-centre.js';
import { streetNetwork, inRing } from './streets.js';
import { terrainMetres } from './relief.js';
import { cityMaps } from './ground.js';
import { lauPaSat } from './laupasat.js';
import { isCivic, isPier } from './civic.js';
import { isShophouse } from './shophouses.js';
import MAP from './data/marina.json';

export { MAP };
// Gardens by the Bay has six Supertrees outside the grove. The three at the waterfront by the north end of the
// Flower Dome are in the map only as small 26–30 m 'buildings' (ways 591619300–2): stand Supertrees there instead
// [x, z, height, canopy radius], and leave those footprints out of the city.
export const LAKESIDE_TRIO = [[-40.4, -60.9, 26 / 5.1888, 1.3], [-37.9, -57.2, 26 / 5.1888, 1.3], [-36.7, -63.4, 30 / 5.1888, 1.5]];
if (MAP.marks.supertrees && !MAP.marks.supertrees.some(([x, z]) => Math.hypot(x + 40.4, z + 60.9) < 0.5)) MAP.marks.supertrees.push(...LAKESIDE_TRIO);
const LAND_Y = 0.75;

// a flat ring of numbers [x0, z0, x1, z1, …] → points
const ring = r => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; };
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; a += x0 * z1 - x1 * z0; } return a / 2; };

function roofDetail(mat, style) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRW;
        float rh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec2 q = vRW.xz;
          float stain = rn(q * 0.35) * 0.6 + rn(q * 1.3) * 0.3 + rn(q * 5.0) * 0.1;      // weathering, water marks
          float grit = rh(floor(q * 40.0)) * 0.12;                                        // gravel and grit
          float k = 1.0;
          if (${style} == 0) {          // concrete slabs with expansion joints
            vec2 f = fract(q / 1.4); k *= 1.0 - 0.35 * (step(f.x, 0.025) + step(f.y, 0.025));
            k *= 0.8 + 0.3 * rh(floor(q / 1.4));
          } else if (${style} == 1) {   // dark waterproof membrane in long sheets, seams every so often
            float f = fract(q.x / 0.55); k *= 1.0 - 0.3 * step(f, 0.05);
            k *= 0.85 + 0.25 * stain;
          } else if (${style} == 2) {   // pale gravel ballast with paving paths across it
            k *= 0.75 + 0.5 * rh(floor(q * 22.0));
            k *= mix(1.0, 1.25, step(abs(fract(q.x / 6.0) - 0.5), 0.05));
          } else if (${style} == 3) {   // clay tiles in courses
            vec2 f = fract(q * vec2(4.0, 2.2) + vec2(0.0, step(0.5, fract(q.x * 2.0)) * 0.5));
            k *= 0.75 + 0.35 * smoothstep(0.0, 0.8, f.y) * (0.85 + 0.3 * rh(floor(q * vec2(4.0, 2.2))));
          } else {                      // planting: beds of shrubs and paths between
            k *= 0.6 + 0.8 * rn(q * 3.0) * rn(q * 0.8);
            k *= mix(1.0, 1.6, step(abs(fract(q.x / 4.0) - 0.5), 0.04));
          }
          diffuseColor.rgb *= k * (0.8 + 0.4 * stain) + grit;
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance *= 0.035;   // lit by the city\'s glow');
  };
  mat.customProgramCacheKey = () => 'roof' + style;
  return mat;
}

export function makeOsmCity({ WS = 2.6 } = {}) {
  const root = new THREE.Group();
  const anim = [];
  const maps = cityMaps();
  root.add(financialCentre(MAP.S,maps));
  const M = o => { const m = facadeMaterial({ hMax: 60, city: true, maps, ...o }); anim.push(m); return m; };
  const cellO = [0.62 * WS, 0.8 * WS], cellH = [0.42 * WS, 0.62 * WS];
  const mats = [
    M({ kind: 'office', cell: cellO, lit: 0.5, warm: 0.25, color: '#0f1726', intensity: 1.35 }),
    M({ kind: 'office', cell: cellO, lit: 0.3, warm: 0.6, color: '#121a2a', intensity: 1.3 }),
    M({ kind: 'office', cell: [0.5 * WS, 0.8 * WS], lit: 0.7, warm: 0.15, color: '#14223a', intensity: 1.4 }),
    M({ kind: 'office', cell: cellO, lit: 0.18, warm: 0.3, color: '#0b111c', intensity: 1.2 }),
    M({ kind: 'hotel', cell: cellH, lit: 0.45, warm: 0.88, color: '#141822', metal: 0.4, rough: 0.5 }),
    M({ kind: 'hotel', cell: cellH, lit: 0.3, warm: 0.75, color: '#161a24', metal: 0.4, rough: 0.5, intensity: 0.9 }),
    // the old colonial buildings along the river and the bay (The Fullerton, Clifford Pier…) are floodlit gold at night
    M({ kind: 'hotel', cell: [0.5 * WS * 0.7, 0.7 * WS * 0.7], lit: 0.7, warm: 1, color: '#6e4a2a', metal: 0.1, rough: 0.9, hMax: 8, glow: '#7a5222' }),
    M({ kind: 'mall', cell: [0.55 * WS * 0.8, 0.5 * WS * 0.8], lit: 0.6, warm: 0.8, color: '#151922', intensity: 0.85, hMax: 10 }),
  ];
  // roofs: the heritage buildings' catch the floodlights; the rest are concrete, dark membrane, or rooftop gardens
  // each roof surface is drawn in the shader: slabs or membrane sheets with their seams, weathering and puddle
  // stains, gravel, drains; tile courses on the heritage roofs; planting beds on the gardens
  const R = (c, e, i, style) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0.05, emissive: e, emissiveIntensity: i }); return style === undefined ? m : roofDetail(m, style); };
  mats.push(R('#7a4a32', '#6b4426', 0.45, 3), R('#6a6d72', '#2a2f39', 0.7, 0), R('#4a4e56', '#1f232b', 0.7, 1), R('#7d7f84', '#30353f', 0.7, 2), R('#3e5a40', '#1d3323', 0.8, 4));
  // parapets: the low wall round every roof's edge, which gives a flat roof its thickness
  const PARAPET = mats.length;
  mats.push(new THREE.MeshStandardMaterial({ color: '#8a8c90', roughness: 0.85, metalness: 0.05, emissive: '#2c2e33', emissiveIntensity: 1 }));
  const HERITAGE = 6, HERITAGE_ROOF = 8, ROOFS = [9, 10, 11], GARDEN = 12;
  const buf = mats.map(() => ({ p: [], n: [], s: [], t: [], b: [] }));
  const roofOf = (kind, seed) => kind === HERITAGE ? HERITAGE_ROOF : (kind === 4 || kind === 5) && seed % 5 === 0 ? GARDEN : ROOFS[seed % 3];
  const lobbyFrames = [], lobbyDownlights = [], stonePiers = [], crownFins = [];
  const mech = [], tanks = [];
  const red = [];

  // Outward-facing vertical wall section along a surveyed footprint edge.
  // Many footprints in the map overlap exactly: a building's outline and its building:parts are both mapped,
  // so two facades would be drawn in the same plane and fight for every pixel (windows flickering in and out
  // as the camera moves). Every wall is checked against those already placed on the same line facing the same
  // way: heights already covered are cut out, and a wall that only partly overlaps is set a hair in front.
  const walls = new Map();
  const quad = (B, a, b, y0, y1, seed, top = y1, base = y0, push = 0) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-4 || y1 - y0 < 1e-4) return;
    const ux = dx / len, uz = dz / len, ang = Math.round(Math.atan2(uz, ux) * 180 / Math.PI * 2);
    const off = Math.round((a[0] * uz - a[1] * ux) * 40), key = ang + ':' + off;
    const t0 = a[0] * ux + a[1] * uz, t1 = t0 + len;
    const list = walls.get(key) || []; walls.set(key, list);
    const near = [...list, ...(walls.get(ang + ':' + (off - 1)) || []), ...(walls.get(ang + ':' + (off + 1)) || [])];
    let spans = [[y0, y1]], nudge = 0;
    for (const w of near) {
      const over = Math.min(t1, w.t1) - Math.max(t0, w.t0);
      if (over <= 0.02) continue;
      if (over >= (t1 - t0) - 0.05) {                               // this wall lies wholly within one already placed
        spans = spans.flatMap(([s0, s1]) => (w.y1 <= s0 || w.y0 >= s1) ? [[s0, s1]] : [[s0, Math.max(s0, w.y0)], [Math.min(s1, w.y1), s1]].filter(([u, v]) => v - u > 1e-3));
      } else if (Math.min(y1, w.y1) - Math.max(y0, w.y0) > 1e-3) nudge = Math.max(nudge, (w.n || 0) + 0.012);
    }
    for (const [s0, s1] of spans) { list.push({ t0, t1, y0: s0, y1: s1, n: nudge }); emit(B, a, b, s0, s1, seed, top, base, push + nudge); }
  };
  const emit = (B, a, b, y0, y1, seed, top = y1, base = y0, push = 0) => {
    let [ax, az] = a, [bx, bz] = b;
    let nx = bz - az, nz = -(bx - ax); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    ax += nx * push; az += nz * push; bx += nx * push; bz += nz * push;
    B.p.push(ax, y0, az, bx, y1, bz, bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz);   // wound to face out
    for (let k = 0; k < 6; k++) { B.n.push(nx, 0, nz); B.s.push(seed); if (B.t) { B.t.push(top); B.b.push(base); } }
  };
  const LPS = MAP.marks.lauPaSat;
  const signSites = [];
  for (const [id, record] of MAP.b.entries()) {
    const [kind, seed, base, top, ext, holes, roof] = record;
    if (Math.hypot(ext[0] + 87.9, ext[1] - 93.5) < 0.3) continue;   // NS Square: a building site (the old Float), not a block
    if (LAKESIDE_TRIO.some(([tx, tz]) => Math.hypot(ext[0] - tx, ext[1] - tz) < 1.6)) continue;   // the lakeside Supertrees
    const name=MAP.lightingNames[id];
    const B = buf[kind];
    let out = ring(ext); if (area(out) < 0) out.reverse();          // walls face out
    if (top > 19 && financialTowerAt(out.reduce((v,p)=>v+p[0],0)/out.length,out.reduce((v,p)=>v+p[1],0)/out.length)) continue;
    if (LPS && top < 4) {                                            // the market itself is modelled separately
      let cx = 0, cz = 0; for (const [px, pz] of out) { cx += px; cz += pz; } cx /= out.length; cz /= out.length;
      if (Math.hypot(cx - LPS[0], cz - LPS[1]) < LPS[2] * 0.8) continue;
    }
    {                                                                 // the Supreme Court's drum and dome are modelled in civic.js
      let cx = 0, cz = 0; for (const [px, pz] of out) { cx += px; cz += pz; } cx /= out.length; cz /= out.length;
      if (Math.hypot(cx + 38.45, cz - 223.1) < 1.2 && out.length > 8) continue;
    }
    if (isCivic(kind, out) || isPier(kind, out) || (base < 0.1 && isShophouse(kind, out, top))) continue;                                // City Hall and the Supreme Court: stone, in civic.js
    const hs = (holes || []).map(h => { const p = ring(h); if (area(p) > 0) p.reverse(); return p; });
    const terrain = terrainMetres(out[0][0], out[0][1]) / MAP.S;
    const y0 = LAND_Y + terrain + base - 0.05, y1 = LAND_Y + terrain + top;
    if (top > 26 && (seed * 37 % 100) < 55) signSites.push([out, y1, seed]);   // a lit sign near the top
    if(name==='The Fullerton Hotel' || name==='National Gallery Singapore' || name==='Victoria Theatre and Concert Hall'){
      for(let i=0;i<out.length;i++){
        const [ax,az]=out[i],[bx,bz]=out[(i+1)%out.length];
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
        if(len<2.5 || top-base<2.1)continue;
        const angle=-Math.atan2(dz,dx), nx=dz/len,nz=-dx/len;
        const yy=y0+(y1-y0)*.51, count=Math.max(2,Math.round(len/.93));
        for(let j=0;j<count;j++){
          const t=(j+.5)/count;
          stonePiers.push([ax+dx*t+.09*nx,yy,az+dz*t+.09*nz,.16,(y1-y0)*.76,.17,angle]);
        }
        for(const t of [.14,.87])stonePiers.push([(ax+bx)/2+.07*nx,y0+(y1-y0)*t,(az+bz)/2+.07*nz,len,.11,.21,angle]);
      }
    }
    if(name?.startsWith('UOB Plaza Tower') && top>43 && !roof){
      for(let i=0;i<out.length;i++){
        const [ax,az]=out[i],[bx,bz]=out[(i+1)%out.length],dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
        if(len<.45)continue;
        const count=Math.max(1,Math.round(len/.55)), height=Math.min(y1-y0,3.3);
        for(let j=0;j<count;j++){
          const t=(j+.5)/count;
          crownFins.push([ax+dx*t+.035*dz/len,y1-height/2,az+dz*t-.035*dx/len,.075,height,.075,-Math.atan2(dz,dx)]);
        }
      }
    }
    if (roof) {
      const [shape,rise,dx,dz] = roof;
      const eave=y1-rise, roofBuffer=buf[ROOFS[0]];
      const heights=out.map(([x,z])=>x*dx+z*dz);
      const lo=Math.min(...heights), hi=Math.max(...heights);
      const slope=([x,z])=>y1-rise*(x*dx+z*dz-lo)/Math.max(.001,hi-lo);
      const vertex=(p,y)=>new THREE.Vector3(p[0],y,p[1]);
      function triangle(batch,a,b,c) {
        const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        for(const v of [a,b,c]){
          batch.p.push(v.x,v.y,v.z);batch.n.push(normal.x,normal.y,normal.z);
          batch.s.push(seed);batch.t.push(y1);batch.b.push(y0);
        }
      }
      const centre=out.reduce((v,p)=>v.add(new THREE.Vector2(...p)),new THREE.Vector2()).divideScalar(out.length);
      const apex=new THREE.Vector3(centre.x,y1,centre.y);
      for(const r of [out,...hs]) for(let i=0;i<r.length;i++) {
        const a=r[i], b=r[(i+1)%r.length];
        if(eave>y0+.002)quad(B,a,b,y0,eave,seed,y1,y0);
        if(shape==='skillion'){
          const p=vertex(a,eave), q=vertex(b,eave), highA=vertex(a,slope(a)),highB=vertex(b,slope(b));
          triangle(B,p,highB,q);triangle(B,p,highA,highB);
        } else if(r===out) triangle(roofBuffer,vertex(b,eave),vertex(a,eave),apex);
      }
      if(shape==='skillion'){
        const points=[out,...hs].flat();
        const triangles=THREE.ShapeUtils.triangulateShape(out.map(p=>new THREE.Vector2(...p)),hs.map(r=>r.map(p=>new THREE.Vector2(...p))));
        for(const face of triangles){
          const [a,b,c]=face.map(i=>vertex(points[i],slope(points[i])));
          if(b.clone().sub(a).cross(c.clone().sub(a)).y<0)triangle(roofBuffer,a,c,b);
          else triangle(roofBuffer,a,b,c);
        }
      }
      continue;
    }
    // Keep the survey perimeter, including courtyards. On long ground-level
    // frontages the glazing sits back under a soffit, with stone returns at both ends.
    for (const r of [out,...hs]) for(let i=0;i<r.length;i++) {
      const a=r[i], b=r[(i+1)%r.length], dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      const lobby=r===out && kind<6 && base<.1 && top>6 && len>3.5 && Math.hypot(a[0],a[1]-120)<210;
      if(!lobby){ quad(B,a,b,y0,y1,seed); continue; }
      const nx=dz/len,nz=-dx/len, offset=.21, h=1.04, yy=y0+h;
      const p=[a[0]+nx*-offset,a[1]+nz*-offset], q=[b[0]-nx*offset,b[1]-nz*offset];
      quad(B,a,b,yy,y1,seed,y1,y0);
      quad(B,p,q,y0,yy,seed,y1,y0);
      quad(buf[PARAPET],a,p,y0,yy,seed);quad(buf[PARAPET],q,b,y0,yy,seed);
      const heading=-Math.atan2(dz,dx), cx=(a[0]+b[0])/2, cz=(a[1]+b[1])/2;
      lobbyFrames.push([cx-nx*.11,yy-.028,cz-nz*.11,len,.065,.24,heading]);
      const bays=Math.ceil(len/1.52);
      for(let j=0;j<bays;j++){
        const t=j/bays;
        lobbyFrames.push([a[0]+t*dx-nx*.10,y0+h/2,a[1]+t*dz-nz*.10,.10,h,.19,heading]);
        if((seed+j)%3===0)lobbyDownlights.push([a[0]+(t+.5/bays)*dx-nx*.06,yy-.066,a[1]+(t+.5/bays)*dz-nz*.06,.32,.014,.06,heading]);
      }
    }
    // the parapet: outside face, inside face a little in, and a capping line along the top
    if (top > 2.5 && kind !== HERITAGE && Math.hypot(out[0][0], out[0][1]-80)<260) {
      const ph = 0.16 + (seed % 3) * 0.05, PB = buf[PARAPET];
      for (let i = 0; i < out.length; i++) {
        const a = out[i], b = out[(i + 1) % out.length];
        quad(PB, a, b, y1, y1 + ph, seed);
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, ix = -dz / l * 0.08, iz = dx / l * 0.08;
        quad(PB, [b[0] + ix, b[1] + iz], [a[0] + ix, a[1] + iz], y1, y1 + ph, seed);
      }
    }
    // the roof
    const tris = THREE.ShapeUtils.triangulateShape(out.map(([x, z]) => new THREE.Vector2(x, z)), hs.map(h => h.map(([x, z]) => new THREE.Vector2(x, z))));
    const all = [out, ...hs].flat();
    const RB = buf[roofOf(kind, seed)];
    for (let [a, b, c] of tris) {
      const A = all[a], Bv = all[b], C = all[c];
      if ((Bv[1] - A[1]) * (C[0] - A[0]) - (Bv[0] - A[0]) * (C[1] - A[1]) < 0) [b, c] = [c, b];   // wound to face up
      for (const k of [a, b, c]) { RB.p.push(all[k][0], y1 + (id % 5) * 0.006, all[k][1]); RB.n.push(0, 1, 0); RB.s.push(seed); RB.t.push(y1); RB.b.push(y0); }
    }
    // Flat roofs retain their plant rooms and aviation beacons.
    let cx = 0, cz = 0, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const [x, z] of out) { cx += x; cz += z; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    cx /= out.length; cz /= out.length;
    const w = maxX - minX, d = maxZ - minZ;
    if (top > 30) red.push(cx, y1 + 0.5, cz);
    if (top > 6 && kind !== HERITAGE && w > 3 && d > 3) {
      const mw = w * (0.25 + (seed % 7) * 0.04), md = d * (0.25 + (seed % 5) * 0.05), mh = 0.35 + (seed % 4) * 0.2;
      mech.push([cx + ((seed % 3) - 1) * w * 0.12, y1 + mh / 2, cz + ((seed % 5) - 2) * d * 0.06, mw, mh, md]);
      if (seed % 3 === 0) tanks.push([cx - w * 0.22, y1, cz + d * 0.22]);
    }
  }
  // the wider city out to the horizon (every building of 8 storeys or more, up to ~13 km away), as plain lit boxes
  // with the same windows: from this far the shape that matters is the skyline
  // The far list is a coarse box per tall building, and some of them repeat a building the map already has in
  // detail (the Supreme Court, towers near Raffles Place…): drawn too, they'd stand through it, a building in a
  // building. Skip any box that sits on mapped footprints.
  const CELL = 8, footprints = new Map();
  MAP.b.forEach(([, , , , ring]) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < ring.length; k += 2) { x0 = Math.min(x0, ring[k]); x1 = Math.max(x1, ring[k]); z0 = Math.min(z0, ring[k + 1]); z1 = Math.max(z1, ring[k + 1]); }
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const key = gx + ',' + gz; if (!footprints.has(key)) footprints.set(key, []); footprints.get(key).push(ring);
      }
  });
  const mapped = (x, z) => (footprints.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []).some(r => inRing(r, x, z));
  (MAP.far || []).forEach(([cx, cz, L, Wd, ang, top, kind], i) => {
    {
      const c = Math.cos(ang), sn = Math.sin(ang); let hits = 0;
      for (const u of [-0.4, 0, 0.4]) for (const v of [-0.4, 0, 0.4]) if (mapped(cx + u * L * c - v * Wd * sn, cz + u * L * sn + v * Wd * c)) hits++;
      if (hits >= 2) return;
    }
    // the Esplanade's two durians are modelled (scene.js): the far-city filler must not box them in
    if (Math.hypot(cx + 65, cz - 146) < 4 || Math.hypot(cx + 84.5, cz - 146) < 4) return;
    // nor the Gardens' two glass conservatories (modelled in scene.js), which the far list has as 30 m boxes
    if (Math.hypot(cx + 52.7, cz + 81.8) < 4 || Math.hypot(cx + 51.5, cz + 114.4) < 4) return;
    const seed = (i * 7919) % 997;
    const k = kind === 4 ? 4 + (seed % 2) : seed % 4;
    const c = Math.cos(ang), sn = Math.sin(ang), hl = L / 2, hw = Wd / 2;
    let out = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([u, v]) => [cx + u * c - v * sn, cz + u * sn + v * c]);
    if (area(out) < 0) out.reverse();
    const ground = LAND_Y + terrainMetres(cx, cz) / MAP.S;
    const y0 = ground - 0.05, y1 = ground + top;
    for (let j = 0; j < 4; j++) quad(buf[k], out[j], out[(j + 1) % 4], y0, y1, seed);
    const RB = buf[ROOFS[seed % 3]];
    const [a, b, cc, d] = out;
    for (const t of [[a, cc, b], [a, d, cc]]) {
      let [p0, p1, p2] = t;
      if ((p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]) < 0) [p1, p2] = [p2, p1];
      for (const q of [p0, p1, p2]) { RB.p.push(q[0], y1, q[1]); RB.n.push(0, 1, 0); RB.s.push(seed); RB.t.push(y1); RB.b.push(y0); }
    }
    if (top > 30) red.push(cx, y1 + 0.5, cz);
  });
  buf.forEach((B, i) => {
    if (!B.p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('bseed', new THREE.Float32BufferAttribute(B.s, 1));
    g.setAttribute('btop', new THREE.Float32BufferAttribute(B.t, 1));
    g.setAttribute('bbase', new THREE.Float32BufferAttribute(B.b, 1));
    root.add(new THREE.Mesh(g, mats[i]));
  });
  for (const [items,material,name] of [
    [stonePiers,new THREE.MeshStandardMaterial({color:'#dbca9f',emissive:'#ffce7b',emissiveIntensity:.67}),'Floodlit civic colonnades'],
    [crownFins,new THREE.MeshStandardMaterial({color:'#c8c6b8',emissive:'#f2dda5',emissiveIntensity:.39}),'UOB crown fins'],
    [lobbyFrames,new THREE.MeshStandardMaterial({color:'#a19786',metalness:.34,roughness:.37}),'Recessed lobby columns and soffits'],
    [lobbyDownlights,new THREE.MeshStandardMaterial({color:'#bba588',emissive:'#ffd4a0',emissiveIntensity:1.35}),'Lobby downlights'],
  ]){
    const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,items.length);
    const pose=new THREE.Object3D();
    items.forEach(([x,y,z,w,h,d,heading],i)=>{pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.rotation.y=heading;pose.updateMatrix();batch.setMatrixAt(i,pose.matrix);});
    batch.name=name;batch.castShadow=batch.receiveShadow=true;root.add(batch);
  }
  // rooftop plant, tanks and helipads, merged into a few meshes
  const box = new THREE.BoxGeometry(1, 1, 1), boxes = new THREE.InstancedMesh(box, R('#4a505b', '#2c313b', 1.0), mech.length), mtx = new THREE.Matrix4();
  mech.forEach(([x, y, z, w, h, d], i) => boxes.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d))));
  root.add(boxes);
  const tank = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.9, 10), R('#6b6f78', '#3b3f48', 1.0), tanks.length);
  tanks.forEach(([x, y, z], i) => tank.setMatrixAt(i, mtx.makeTranslation(x, y + 0.45, z)));
  root.add(tank);
  // street lights between the buildings, so the city stands on lit streets
  if (MAP.streets) {
    // Singapore's street lights: a tall grey column (about 9 m) with an arm reaching over the road and a lamp head,
    // the head glowing; their light on the road is painted into the ground
    const H = 1.7, pole = new THREE.CylinderGeometry(0.03, 0.05, H, 8); pole.translate(0, H / 2, 0);
    const arm = new THREE.CylinderGeometry(0.018, 0.018, 0.55, 6); arm.rotateZ(Math.PI / 2 - 0.25); arm.translate(0.26, H + 0.05, 0);
    const head = new THREE.BoxGeometry(0.26, 0.05, 0.11); head.translate(0.52, H + 0.11, 0);
    const lens = new THREE.BoxGeometry(0.2, 0.012, 0.08); lens.translate(0.52, H + 0.08, 0);
    const streetLamps = streetNetwork().lamps, n = streetLamps.length;
    const poles = new THREE.InstancedMesh(mergeGeometries([pole, arm, head]), new THREE.MeshStandardMaterial({ color: '#5a5e66', metalness: 0.6, roughness: 0.5 }), n);
    const lenses = new THREE.InstancedMesh(lens, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc879').multiplyScalar(2) }), n);
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pp = new THREE.Vector3();
    const sl = [];
    for (let i = 0; i < n; i++) {
      const { x, z, angle: a } = streetLamps[i];
      const LP = MAP.marks.lauPaSat, inLPS = LP && Math.hypot(x - LP[0], z - LP[1]) < LP[2] * 1.05;   // none inside the market
      mm.compose(pp.set(x, inLPS ? -50 : LAND_Y, z), qq.setFromAxisAngle(up, a), one);
      poles.setMatrixAt(i, mm); lenses.setMatrixAt(i, mm);
      if (!inLPS) sl.push(x + Math.cos(a) * 0.52, LAND_Y + H + 0.06, z - Math.sin(a) * 0.52);
    }
    root.add(poles, lenses);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sl, 3));
    root.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffe2b2', size: 0.25, transparent: true, opacity: 0.46, depthWrite: false })));
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(red, 3));
  const redPts = new THREE.Points(rg, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true }));
  root.add(redPts);
  // Lau Pa Sat: its own detailed model (src/laupasat.js) stands in for the map's plain octagon
  if (MAP.marks.lauPaSat) { const [x, z, r] = MAP.marks.lauPaSat; root.add(lauPaSat(x, z, r, LAND_Y)); }
  // ── lit signs near the tops of the towers, and a tower crane over a building site: the skyline's colour.
  // The signs are generic marks and wordmark bars, not real logos, in the colours the real ones glow at night.
  {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d');
    const rnd = (k => () => ((k = (k * 16807) % 2147483647) / 2147483647))(7);
    const bars = (x0, y, h, color, w = 112) => {   // a word: letters of uneven width
      x.fillStyle = color; let px = x0;
      while (px < x0 + w - 8) { const lw = 5 + rnd() * 9; x.fillRect(px, y, lw, h); px += lw + 2 + (rnd() < 0.2 ? 6 : 0); }
    };
    const T = i => i * 128;
    // 0: red square mark with a white sweep
    x.fillStyle = '#ff2a1e'; x.fillRect(T(0) + 24, 24, 80, 80); x.strokeStyle = '#fff'; x.lineWidth = 12; x.beginPath(); x.arc(T(0) + 64, 52, 26, 0.2, Math.PI - 0.2); x.stroke();
    // 1: white wordmark
    bars(T(1) + 8, 52, 24, '#ffffff');
    // 2: yellow box, dark word
    x.fillStyle = '#ffd21f'; x.fillRect(T(2) + 6, 40, 116, 48); bars(T(2) + 16, 54, 20, '#2a2410', 96);
    // 3: red disc and white word
    x.fillStyle = '#ff3030'; x.beginPath(); x.arc(T(3) + 22, 64, 14, 0, 7); x.fill(); bars(T(3) + 42, 54, 20, '#ffffff', 80);
    // 4: magenta mark, lilac word
    x.fillStyle = '#ff3cc8'; x.fillRect(T(4) + 8, 50, 26, 26); bars(T(4) + 40, 54, 18, '#c9b6ff', 80);
    // 5: green mark, white word
    x.fillStyle = '#3cff7a'; x.beginPath(); x.ellipse(T(5) + 22, 64, 10, 16, 0.6, 0, 7); x.fill(); bars(T(5) + 40, 54, 20, '#ffffff', 80);
    // 6: cyan word
    bars(T(6) + 8, 52, 22, '#7ae8ff');
    // 7: red word
    bars(T(7) + 8, 52, 24, '#ff4a3a');
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const geos = [];
    const placed = [];
    signSites.sort((a, b) => b[1] - a[1]);
    for (const [out, y1, seed] of signSites) {
      const ox0 = out.reduce((q, v) => q + v[0], 0) / out.length, oz0 = out.reduce((q, v) => q + v[1], 0) / out.length;
      if (placed.some(([px, pz]) => Math.hypot(px - ox0, pz - oz0) < 5)) continue;   // one sign to a tower
      placed.push([ox0, oz0]);
      let best = -1, bl = 0;
      for (let i = 0; i < out.length; i++) { const [ax, az] = out[i], [bx, bz] = out[(i + 1) % out.length]; const l = Math.hypot(bx - ax, bz - az); if (l > bl) { bl = l; best = i; } }
      if (bl < 1.5) continue;
      const tile = seed % 8, size = Math.min(bl * 0.62, 5.5);
      const faces = [best, (best + Math.floor(out.length / 2)) % out.length];
      for (const i of faces) {
        const [ax, az] = out[i], [bx, bz] = out[(i + 1) % out.length], l = Math.hypot(bx - ax, bz - az);
        if (l < 1.5) continue;
        let nx = (bz - az) / l, nz = -(bx - ax) / l;
        const ox = out.reduce((q, v) => q + v[0], 0) / out.length, oz = out.reduce((q, v) => q + v[1], 0) / out.length;
        if (nx * ((ax + bx) / 2 - ox) + nz * ((az + bz) / 2 - oz) < 0) { nx = -nx; nz = -nz; }   // face outward
        const g = new THREE.PlaneGeometry(size, size * 0.5);
        const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) { uv.setX(k, (tile + uv.getX(k)) / 8); uv.setY(k, 0.25 + uv.getY(k) * 0.5); }
        g.rotateY(Math.atan2(nx, nz)); g.translate((ax + bx) / 2 + nx * 0.08, y1 - size * 0.25 - 0.45, (az + bz) / 2 + nz * 0.08);
        geos.push(g);
      }
    }
    if (geos.length) root.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.25, 1.25, 1.25), transparent: true, alphaTest: 0.35, depthWrite: false, toneMapped: false })));
    // a tower crane on a building site among the towers, its jib lit by a red light at the tip and the top
    {
      let site = null;
      for (let r = 0; r < 30 && !site; r += 1.5) for (let a = 0; a < 6.3 && !site; a += 0.5) {
        const px = 52 + r * Math.cos(a), pz = 196 + r * Math.sin(a);
        if (![[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dz]) => mapped(px + dx, pz + dz))) site = [px, pz];
      }
      if (site) {
        const [cx, cz] = site, H = 30, parts = [];
        const box = (w, h, d, x0, y0, z0) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x0, y0, z0); parts.push(b); };
        for (const [dx, dz] of [[-.17, -.17], [.17, -.17], [-.17, .17], [.17, .17]]) box(.05, H, .05, cx + dx, LAND_Y + H / 2, cz + dz);
        for (let y = 1; y < H; y += 0.9) { box(.38, .03, .03, cx, LAND_Y + y, cz - .17); box(.38, .03, .03, cx, LAND_Y + y, cz + .17); box(.03, .03, .38, cx - .17, LAND_Y + y, cz); box(.03, .03, .38, cx + .17, LAND_Y + y, cz); }
        box(.6, .5, .6, cx, LAND_Y + H + .25, cz);                       // the cab and slewing ring
        box(12, .22, .26, cx - 5.5, LAND_Y + H + .6, cz);                 // the jib
        box(4, .3, .3, cx + 2.5, LAND_Y + H + .6, cz);                    // the counter-jib
        box(1, .7, .5, cx + 4, LAND_Y + H + .2, cz);                      // its counterweight
        box(.08, 2.2, .08, cx, LAND_Y + H + 1.5, cz);                     // the A-frame
        const mesh = new THREE.Mesh(mergeGeometries(parts.map(q => q.toNonIndexed())), new THREE.MeshStandardMaterial({ color: '#c9a032', roughness: .6, emissive: '#3a2c10', emissiveIntensity: .8 }));
        root.add(mesh);
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([cx - 11.4, LAND_Y + H + .75, cz, cx, LAND_Y + H + 2.65, cz, cx + 4.4, LAND_Y + H + .8, cz], 3));
        root.add(new THREE.Points(lg, new THREE.PointsMaterial({ color: '#ff2a2a', size: .5 })));
      }
    }
  }
  root.userData = { anim, red: [redPts] };
  return root;
}
