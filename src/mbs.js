// Marina Bay Sands, built from photos and the published dimensions (1 unit = 5 m):
// three 200 m towers, each a straight west slab and an east slab that curves out to the ground;
// the SkyPark, 340 m long and 40 m wide, running north–south across them with its 66.5 m
// cantilever past the NORTH tower (−x); The Shoppes along the water with its arched roofs;
// and the two Crystal Pavilions on the bay. +z is west (towards the city), −z is east (Gardens).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { facadeMaterial } from './facade.js';
import { palms, rainTrees } from './flora.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

let S = 5150;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

export const TOWER_X = [-21, 0, 21];   // north, middle, south
const H = 40;                          // tower tops
export const TOP = 41.8;               // SkyPark deck surface
const W = 11.3;                           // tower width (north–south)
const X0 = -38.3, XN = -25, X1 = 29.7; // SkyPark: north tip, north tower edge, south end
const ZC = 0.4;                        // SkyPark centre line (slightly west of the towers)

const C = h => new THREE.Color(h);
let dotTex = null;
function softDot() {   // a round, soft-edged sprite for glows
  if (dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  return (dotTex = new THREE.CanvasTexture(c));
}

// ── tower profile, seen from the north: west face straight, east leg sweeping out to the ground
function towerProfile() {
  const s = new THREE.Shape();
  s.moveTo(3.2, 0); s.lineTo(3.2, H); s.lineTo(-2.8, H);
  s.bezierCurveTo(-3.2, H * 0.55, -5.6, H * 0.18, -12, 0);
  s.lineTo(-8.2, 0);
  s.bezierCurveTo(-4.8, H * 0.1, -1.2, H * 0.24, 0.3, H * 0.36);   // atrium: the legs meet a third of the way up
  s.lineTo(0.3, 0); s.lineTo(3.2, 0);
  return s;
}
function outerEdge() {
  const c = new THREE.CubicBezierCurve(new THREE.Vector2(-2.8, H), new THREE.Vector2(-3.2, H * 0.55), new THREE.Vector2(-5.6, H * 0.18), new THREE.Vector2(-12, 0));
  return [new THREE.Vector2(3.2, 0), new THREE.Vector2(3.2, H), ...c.getPoints(24)];
}

// ── SkyPark plan and section
function halfW(x) {
  if (x >= XN && x <= 27) return 4;
  if (x > 27) { const t = (x - 27) / (X1 - 27); return 4 * Math.sqrt(Math.max(0, 1 - t * t)); }
  const r = 3.0, xc = X0 + r;
  if (x >= xc) return 4 - ((XN - x) / (XN - xc)) * (4 - r);
  const t = (xc - x) / r; return r * Math.sqrt(Math.max(0, 1 - t * t));
}
function thick(x) {
  if (x < XN) { const t = (XN - x) / (XN - X0); return 1.8 - 1.15 * Math.pow(t, 1.5); }   // the bow's hull sweeps up to a thin tip
  if (x > 25) { const t = (x - 25) / (X1 - 25); return 1.8 - 0.7 * t * t; }
  const near = Math.min(...TOWER_X.map(tx => Math.abs(x - tx)));
  return 1.55 + 0.25 * Math.max(0, 1 - near / 7);
}
function section(x) {
  const w = halfW(x), T = thick(x);
  return [[-w, TOP], [w, TOP], [w * 0.99, TOP - 0.5], [w * 0.74, TOP - T], [-w * 0.74, TOP - T], [-w * 0.99, TOP - 0.5]];
}
const EDGE_COL = [C('#262c33'), C('#d6d6d8'), C('#8a90a0'), C('#3c4252'), C('#8a90a0'), C('#d6d6d8')];   // top, fascia, hull, belly, hull, fascia
const EDGE_COL2 = [C('#262c33'), C('#a9adb8'), C('#5a6072'), C('#2c3140'), C('#5a6072'), C('#a9adb8')];

function skyParkGeo() {
  const xs = [];
  for (let x = X0; x < X1; ) { xs.push(x); x += (x < X0 + 3 || x > X1 - 3) ? 0.2 : 0.6; }
  xs.push(X1);
  const pos = [], col = [];
  const put = (x, p, c) => { pos.push(x, p[1], ZC + p[0]); col.push(c.r, c.g, c.b); };
  for (let i = 0; i < xs.length - 1; i++) {
    const a = section(xs[i]), b = section(xs[i + 1]);
    for (let e = 0; e < 6; e++) {
      const f = (e + 1) % 6;
      const c1 = EDGE_COL[e], c2 = EDGE_COL2[e];
      // gradient down each band: the fascia is brightest at its top, the hull fades towards the belly
      put(xs[i], a[e], c1); put(xs[i + 1], b[f], c2); put(xs[i + 1], b[e], c1);
      put(xs[i], a[e], c1); put(xs[i], a[f], c2); put(xs[i + 1], b[f], c2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return { geo: g, xs };
}

export function makeMBS({ WS = 2.6 } = {}) {
  const g = new THREE.Group();
  const anim = [];

  // ── towers
  const hotel = facadeMaterial({ kind: 'hotel', cell: [W / 12 * WS, H / 55 * WS], lit: 0.62, warm: 0.85, color: '#121925', intensity: 1.45, hMax: 42, metal: 0.65, rough: 0.3 });
  anim.push(hotel);
  const tgeos = [], ends = [], fins = [], edgePts = [];
  const prof = towerProfile(), outer = outerEdge();
  const angles = [0.13,-0.025,-0.19];
  function fanTower(geometry, tx, i) {
    return geometry.translate(-tx,0,0).rotateY(angles[i]).translate(tx,0, i===1 ? 0 : 1.55);
  }
  TOWER_X.forEach((tx, i) => {
    const geo = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: false, curveSegments: 20 });
    geo.rotateY(-Math.PI / 2);
    geo.translate(tx + W / 2, 0, 0);
    geo.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(17 + i * 31), 1));
    const positions = geo.attributes.position;
    const hotelUV = [];
    for (let j = 0; j < positions.count; j++) {
      const across = THREE.MathUtils.clamp((positions.getX(j)-tx)/W+.5,.002,.998);
      hotelUV.push(i+across, THREE.MathUtils.clamp(positions.getY(j)/H,.002,.998));
    }
    geo.setAttribute('hotelUV',new THREE.Float32BufferAttribute(hotelUV,2));
    // the extrusion's caps are the towers' narrow north and south ends: in photos they are blank, pale panelling,
    // with no windows; only the long faces (the extruded sides) carry the hotel's rooms
    const part = grp => {
      const out = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(geo.attributes)) out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(grp.start * a.itemSize, (grp.start + grp.count) * a.itemSize), a.itemSize));
      return out;
    };
    tgeos.push(fanTower(part(geo.groups[1]), tx, i));
    ends.push(fanTower(part(geo.groups[0]), tx, i));
    // white frames down both edges of the west face, as in every photo
    for (const sx of [-1, 1]) {
      const f = new THREE.BoxGeometry(0.35, H, 0.35); f.translate(tx + sx * (W / 2 - 0.1), H / 2, 3.3); fins.push(fanTower(f,tx,i));
      // and the sweep of the east leg, outlined
      for (let k = 0; k < outer.length - 1; k++) for (const point of [outer[k], outer[k+1]]) {
        const dx = sx * (W / 2 + 0.02), angle = angles[i];
        edgePts.push(tx + dx*Math.cos(angle) + point.x*Math.sin(angle), point.y, point.x*Math.cos(angle)-dx*Math.sin(angle)+(i===1?0:1.55));
      }
    }
    const crown = new THREE.BoxGeometry(W, 0.3, 6.2); crown.translate(tx, H - 0.1, 0.2); fins.push(fanTower(crown,tx,i));
  });
  // Horizontal spandrels and the projecting fins of the west-facing curtain wall.
  // These catch the skyline between rooms and give the 55 floors a consistent scale.
  const trim = [];
  for (const [i,x] of TOWER_X.entries()) {
    for (let floor = 1; floor < 55; floor++) {
      trim.push(fanTower(new THREE.BoxGeometry(W, 0.072, 0.12).translate(x, floor * H / 55, 3.24),x,i));
    }
    for (let bay = 1; bay < 12; bay++) {
      trim.push(fanTower(new THREE.BoxGeometry(0.035, H - 0.4, 0.12).translate(x - W / 2 + bay * W / 12, H / 2, 3.25),x,i));
    }
  }
  g.add(new THREE.Mesh(mergeGeometries(trim), new THREE.MeshStandardMaterial({
    color: '#879194', roughness: 0.34, metalness: 0.5, emissive: '#42525e', emissiveIntensity: 0.29,
  })));
  g.add(new THREE.Mesh(mergeGeometries(tgeos), hotel));
  g.add(new THREE.Mesh(mergeGeometries(ends), new THREE.MeshStandardMaterial({ color: '#a9a8a4', roughness: 0.55, metalness: 0.2, emissive: '#2e2d2c', emissiveIntensity: 1 })));
  g.add(new THREE.Mesh(mergeGeometries(fins), new THREE.MeshStandardMaterial({ color: '#b9b6ae', roughness: 0.42, metalness: 0.22, emissive: '#382c21', emissiveIntensity: 0.14 })));
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
  g.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#75777c' })));

  // ── SkyPark
  const { geo: spGeo, xs } = skyParkGeo();
  const hullMetal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.33, roughness: 0.33 });
  hullMetal.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHull;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHull = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHull;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float underside = 1.-smoothstep(40.3,41.8,vHull.y);
        float spacing = .5+.5*cos(vHull.x*1.3);
        totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(.035,.037,.045),vec3(.22,.13,.065)*(.16+.84*pow(spacing,3.)),underside);`);
  };
  g.add(new THREE.Mesh(spGeo,hullMetal));
  // LED line under the fascia, and downlights along the belly
  const led = [], down = [];
  for (const x of xs) { const s = section(x); led.push(new THREE.Vector3(x, s[2][1] - 0.02, ZC + s[2][0] + 0.03)); }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(led), new THREE.LineBasicMaterial({ color: '#fff3dc' })));
  for (let x = X0 + 2; x < X1 - 1; x += 1.1) { const s = section(x); down.push(x, s[3][1] - 0.05, ZC + s[3][0] * 0.7, x, s[3][1] - 0.05, ZC - s[3][0] * 0.7); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(down, 3));
  g.add(new THREE.Points(dg, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.22 })));

  // ── on top of the SkyPark, laid out from photos and the hotel's own descriptions:
  // timber decking over the whole deck; the 150 m infinity pool along the west (city) edge in three sections, one
  // over each tower, with its vanishing edge spilling over the side; palms and rows of white loungers beside it;
  // jacuzzis and the children's pool by Tower 1 (south); the restaurants on the east side: CÉ LA VI over Tower 3
  // (north), Spago over Tower 2, LAVO over Tower 1; gardens and a jogging path; and the public observation deck
  // out on the cantilevered bow.
  const WEST = ZC + 4;   // the pool's edge, facing the city
  // decking
  {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#1c1612'; x.fillRect(0, 0, 64, 256);   // the gaps
    for (let i = 0; i < 16; i++) {
      const v = 46 + rnd() * 10;
      x.fillStyle = `rgb(${v + 12 | 0},${v | 0},${v - 10 | 0})`; x.fillRect(0, i * 16, 64, 15);
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(rnd() * 64 | 0, i * 16, 1, 15);   // board ends
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    const outline = [];
    for (const x0 of xs) outline.push(new THREE.Vector2(x0, -(ZC + halfW(x0) - 0.06)));
    for (let i = xs.length - 1; i >= 0; i--) outline.push(new THREE.Vector2(xs[i], -(ZC - halfW(xs[i]) + 0.06)));
    const dg = new THREE.ShapeGeometry(new THREE.Shape(outline));
    dg.rotateX(-Math.PI / 2); dg.translate(0, TOP + 0.004, 0);
    const uv = dg.attributes.uv, pp = dg.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pp.getX(i) / 1.6, pp.getZ(i) / 1.6);   // boards run across the deck
    g.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#d7c2a3', map: t, roughness:.69 })));
  }
  // the pool: still, dark water that mirrors the night skyline (a real reflection, drawn only while the camera is up
  // here), with the soft blue of the underwater lights showing through where you look down into it
  const POOL_W = 1.7, L = 9.8;   // three ~50 m pools: 150 m in all
  const waterShader = {
    name: 'SkyParkPool',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 }, uWestEdge: { value: WEST - 12 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main(){ vUv = textureMatrix*vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time, uWestEdge; varying vec4 vUv; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vW.xz*6.;
        vec2 rip = vec2(n(p + vec2(time*0.3, time*0.5)) - 0.5, n(p*1.3 - vec2(time*0.4, time*0.2)) - 0.5);
        vec4 uv = vUv; uv.xy += rip * 0.006 * uv.w;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb;
        vec3 V = normalize(cameraPosition - vW);
        float fres = 0.12 + 0.88*pow(1. - clamp(V.y, 0., 1.), 4.);
        // like the real pool at night: dark, still water mirroring the skyline, a soft blue glow from the lights
        // set in its walls, brightest near them; no tiles to be seen through the dark
        float wall = min(abs(vW.z - uWestEdge) , abs(vW.z - (uWestEdge - ${POOL_W.toFixed(2)})));
        float lamp = 0.6 + 1.1 * exp(-wall * 2.0) * (0.75 + 0.25 * cos(vW.x * 2.4));
        // clear water lit from the walls: an even blue-green glow, with only the faint moving shimmer of the surface
        float caustic = n(vW.xz * 4. + vec2(time * .3, -time * .2)) * n(vW.xz * 3. - vec2(time * .25, time * .15));
        // at night the whole pool glows a vivid turquoise from the lights in its floor and walls (photos)
        vec3 under = vec3(0.012, 0.13, 0.27) * lamp * (.8 + .45 * caustic);
        vec3 c = mix(under, refl, fres * 0.45);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const wg = [];
  TOWER_X.forEach(tx => { const pl = new THREE.PlaneGeometry(L, POOL_W); pl.translate(tx, -(WEST - POOL_W / 2 - 0.02), 0); wg.push(pl); });
  const kid = new THREE.CircleGeometry(0.9, 20); kid.scale(1.6, 0.8, 1); kid.translate(TOWER_X[2] + 6.2, -(WEST - 3.2), 0); wg.push(kid);
  const JAC = [[TOWER_X[2] - 6.6, WEST - 2.6], [TOWER_X[2] + 7.6, WEST - 1.1], [TOWER_X[0] - 6.4, WEST - 2.4], [TOWER_X[1] + 6.2, WEST - 2.5]];
  for (const [x, z] of JAC) { const j = new THREE.CircleGeometry(0.45, 16); j.translate(x, -z, 0); wg.push(j); }
  const poolWater = new Reflector(mergeGeometries(wg.map(q => q.toNonIndexed())), { textureWidth: 512, textureHeight: 512, clipBias: 0.003, shader: waterShader, multisample: 0 });
  poolWater.rotation.x = -Math.PI / 2; poolWater.position.y = TOP + 0.03;
  const drawPool = poolWater.onBeforeRender, poolCentre = new THREE.Vector3();
  poolWater.onBeforeRender = (r, sc_, cam) => {
    poolWater.getWorldPosition(poolCentre);
    if (cam.position.y > TOP - 6 && cam.position.distanceTo(poolCentre) < 70) drawPool.call(poolWater, r, sc_, cam);   // only while we're up here
  };
  const poolTime = poolWater.material.uniforms.time;
  anim.push({ userData: { time: poolTime } });
  g.add(poolWater);
  // the pools' tiled walls glowing just under the surface, and the stone coping round them
  const glowLines = [], copes = [], spill = [];
  const coping = new THREE.MeshLambertMaterial({ color: '#8f8b84', emissive: '#2e2c29' });
  TOWER_X.forEach(tx => {
    const z0 = WEST - POOL_W - 0.02, z1 = WEST - 0.02, x0 = tx - L / 2, x1 = tx + L / 2, y = TOP + 0.02;
    glowLines.push(x0, y, z0, x1, y, z0, x0, y, z0, x0, y, z1, x1, y, z0, x1, y, z1);
    for (const [cx, cz, sx, sz] of [[tx, z0 - 0.1, L + 0.4, 0.2], [x0 - 0.1, (z0 + z1) / 2, 0.2, POOL_W], [x1 + 0.1, (z0 + z1) / 2, 0.2, POOL_W]]) {
      const bx = new THREE.BoxGeometry(sx, 0.05, sz); bx.translate(cx, TOP + 0.035, cz); copes.push(bx);
    }
    // the vanishing edge: a thin sheet of water over the side, catching the light
    const sp_ = new THREE.PlaneGeometry(L, 0.3); sp_.translate(tx, TOP - 0.12, WEST + 0.02); spill.push(sp_);
  });
  for (const [x, z] of JAC) { const r = new THREE.TorusGeometry(0.47, 0.05, 4, 16); r.rotateX(Math.PI / 2); r.translate(x, TOP + 0.04, z); copes.push(r); }
  const glg = new THREE.BufferGeometry(); glg.setAttribute('position', new THREE.Float32BufferAttribute(glowLines, 3));
  g.add(new THREE.LineSegments(glg, new THREE.LineBasicMaterial({ color: '#5fd0f0' })));
  g.add(new THREE.Mesh(mergeGeometries(copes.map(q => q.toNonIndexed())), coping));
  g.add(new THREE.Mesh(mergeGeometries(spill), new THREE.MeshBasicMaterial({ color: '#2a8fb8', transparent: true, opacity: 0.7, side: THREE.DoubleSide })));

  // loungers in rows beside the pools, and palms in planters behind them
  const lounge = new THREE.BoxGeometry(0.36, 0.05, 0.12); lounge.translate(0, 0.07, 0);
  const back = new THREE.BoxGeometry(0.12, 0.05, 0.12); back.rotateZ(0.7); back.translate(-0.2, 0.13, 0);
  const lg = mergeGeometries([lounge, back]);
  const L_ = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3(), cc = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
  TOWER_X.forEach(tx => { for (let x = tx - 4.4; x <= tx + 4.4; x += 0.42) for (const row of [0, 1]) L_.push([x + row * 0.2, WEST - POOL_W - 0.45 - row * 0.5]); });
  const loungers = new THREE.InstancedMesh(lg, new THREE.MeshLambertMaterial({ color: '#f2efe8', emissive: '#6a6a66' }), L_.length);
  L_.forEach(([x, z], i) => { m4.compose(p3.set(x, TOP, z), q.setFromAxisAngle(Y, Math.PI / 2), sc.set(1, 1, 1)); loungers.setMatrixAt(i, m4); });
  g.add(loungers);
  const palmList = [];
  TOWER_X.forEach(tx => { for (let x = tx - 4.6; x <= tx + 4.7; x += 1.55) palmList.push([x + R(-0.2, 0.2), TOP + 0.12, WEST - POOL_W - 1.75 + R(-0.15, 0.15), R(0.42, 0.55)]); });
  g.add(palms(palmList));
  const planter = [];
  for (const [x, , z] of palmList) { const b = new THREE.CylinderGeometry(0.26, 0.22, 0.14, 8); b.translate(x, TOP + 0.07, z); planter.push(b); }
  g.add(new THREE.Mesh(mergeGeometries(planter), new THREE.MeshLambertMaterial({ color: '#8a8478', emissive: '#2c2a26' })));

  // pools of light on the decking: warm under each palm's uplight, and a faint blue spill along the pools
  {
    const warm = [], blue = [];
    for (const [x, , z] of palmList) warm.push(x, TOP + 0.02, z);
    TOWER_X.forEach(tx => { for (let x = tx - 4.5; x <= tx + 4.5; x += 1.1) blue.push(x, TOP + 0.02, WEST - POOL_W - 0.25); });
    const glow = (pts, color, size, opacity) => {
      const gg_ = new THREE.BufferGeometry(); gg_.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return new THREE.Points(gg_, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, map: softDot() }));
    };
    g.add(glow(warm, '#ffb46a', 1.9, 0.55), glow(blue, '#3fc4e0', 1.5, 0.5));
    // the warm lights set in the deck along the back of the lounger rows, and a cool line along the pool's coping
    const strip = [], cope = [];
    TOWER_X.forEach(tx => { for (let x = tx - 4.8; x <= tx + 4.8; x += 0.22) { strip.push(x, TOP + 0.03, WEST - POOL_W - 1.3); cope.push(x, TOP + 0.07, WEST - POOL_W - 0.13); } });
    const pts = (a, color, size) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); return new THREE.Points(q, new THREE.PointsMaterial({ color, size })); };
    g.add(pts(strip, '#ffd49a', 0.07), pts(cope, '#bff6ff', 0.06));
  }

  // gardens on the east side: trees in planters, uplit, either side of a jogging path
  const N_TREES = 120;
  const treeList = [];
  const up = [], path = [];
  let n = 0, guard = 0;
  while (n < N_TREES && guard++ < 5000) {
    const x = R(X0 + 3.5, X1 - 1.5), w = halfW(x);
    const z = ZC + R(-w + 0.6, Math.min(w - 0.6, WEST - ZC - POOL_W - 2.4));
    if (x < XN + 1 && x > X0 + 1) continue;                                  // the observation deck stays open
    if (Math.abs(z - (ZC - 1.4)) < 0.45) continue;                            // the path
    if (TOWER_X.some(tx => Math.abs(x - tx) < 2.8 && z < ZC - 0.6)) continue;  // the restaurants
    treeList.push([x, TOP + 0.05, z, R(0.22, 0.32), R(0, 6.3)]);
    if (rnd() < 0.5) up.push(x, TOP + 0.12, z);
    n++;
  }
  g.add(rainTrees(treeList));
  for (let x = XN + 1; x < X1 - 2; x += 0.7) path.push(x, TOP + 0.02, ZC - 1.4 + Math.sin(x * 0.25) * 0.25);
  const ug = new THREE.BufferGeometry(); ug.setAttribute('position', new THREE.Float32BufferAttribute(up, 3));
  g.add(new THREE.Points(ug, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.14 })));
  // each uplight throws a warm pool on the deck and into the canopy above it
  g.add(new THREE.Points(ug, new THREE.PointsMaterial({ color: '#ffb066', size: 1.5, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, map: softDot() })));
  {
    const canopy = []; for (let i = 0; i < up.length; i += 3) canopy.push(up[i], up[i + 1] + 0.55, up[i + 2]);
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(canopy, 3));
    g.add(new THREE.Points(cg, new THREE.PointsMaterial({ color: '#c8a050', size: 0.9, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, map: softDot() })));
  }
  // lights set in the deck along the east balustrade, every few metres
  {
    const east = [];
    for (let x = XN + 0.5; x < X1 - 0.5; x += 0.55) east.push(x, TOP + 0.03, ZC - halfW(x) + 0.3);
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(east, 3));
    g.add(new THREE.Points(eg, new THREE.PointsMaterial({ color: '#ffe2b0', size: 0.09 })));
    g.add(new THREE.Points(eg, new THREE.PointsMaterial({ color: '#ffb870', size: 0.7, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, map: softDot() })));
  }
  const pg2 = new THREE.BufferGeometry(); pg2.setAttribute('position', new THREE.Float32BufferAttribute(path, 3));
  g.add(new THREE.Points(pg2, new THREE.PointsMaterial({ color: '#ffe6bf', size: 0.11 })));

  // the restaurants: glass pavilions under deep timber roofs, warm inside, tables and umbrellas on their terraces
  const pav = facadeMaterial({ kind: 'mall', cell: [0.5 * WS * 0.6, 0.45 * WS * 0.6], lit: 0.85, warm: 0.95, color: '#1c2430', intensity: 0.9, hMax: 46 });
  anim.push(pav);
  // [x, z, width, height, depth]: CÉ LA VI (north, with its Skybar terrace), Spago (middle), LAVO (south), lift cores
  const boxes = [[TOWER_X[0] - 0.5, -2.2, 6.0, 1.3, 3.0], [TOWER_X[1] + 0.5, -2.3, 5.0, 1.1, 2.8], [TOWER_X[2] + 0.2, -2.2, 5.4, 1.2, 3.0], [TOWER_X[0] + 3.8, 0.2, 1.4, 1.6, 1.4], [TOWER_X[1] - 3.4, 0.2, 1.4, 1.6, 1.4], [TOWER_X[2] - 3.4, 0.2, 1.4, 1.6, 1.4]];
  g.add(new THREE.Mesh(mergeGeometries(boxes.map(([x, z, w, h, d], i) => {
    const b = new THREE.BoxGeometry(w, h, d); b.translate(x, TOP + h / 2, ZC + z);
    b.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(b.attributes.position.count).fill(i * 7 + 3), 1));
    return b;
  })), pav));
  const roofs = mergeGeometries(boxes.map(([x, z, w, h, d], i) => { const b = new THREE.BoxGeometry(w + (i < 3 ? 1.2 : 0.2), 0.12, d + (i < 3 ? 1.0 : 0.2)); b.translate(x, TOP + h + 0.06, ZC + z + (i < 3 ? 0.4 : 0)); return b; }));
  g.add(new THREE.Mesh(roofs, new THREE.MeshLambertMaterial({ color: '#3a3532', emissive: '#16120f' })));
  {
    const fas = [];
    boxes.slice(0, 3).forEach(([x, z, w, h, d]) => {
      const y = TOP + h + 0.02, x0 = x - (w + 1.2) / 2, x1 = x + (w + 1.2) / 2, z0 = ZC + z + 0.4 - (d + 1) / 2, z1 = ZC + z + 0.4 + (d + 1) / 2;
      fas.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
    });
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fas, 3));
    g.add(new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: '#ffcf8f' })));   // warm downlights under the eaves
  }
  const tables = [], umbrellas = [];
  boxes.slice(0, 3).forEach(([x, z, w, , d]) => {
    for (let i = 0; i < 10; i++) {
      const tx = x + R(-w / 2, w / 2), tz = ZC + z + d / 2 + R(0.5, 1.5);
      tables.push(tx, TOP + 0.12, tz);
      if (i % 3 === 0) { const u = new THREE.ConeGeometry(0.42, 0.18, 8); u.translate(tx, TOP + 0.48, tz); umbrellas.push(u); }
    }
  });
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tables, 3));
  g.add(new THREE.Points(tg, new THREE.PointsMaterial({ color: '#ffcf8a', size: 0.1 })));   // candles on the tables
  g.add(new THREE.Mesh(mergeGeometries(umbrellas), new THREE.MeshLambertMaterial({ color: '#efe8dc', emissive: '#5a4a38' })));

  // the observation deck on the bow: open timber, benches, coin telescopes along the rail, lights in the floor
  const bench = [], scope = [], floorLights = [];
  for (let x = X0 + 2.2; x < XN; x += 1.6) {
    const w = halfW(x);
    for (const sgn of [-1, 1]) {
      const sc_ = new THREE.CylinderGeometry(0.04, 0.05, 0.3, 5); sc_.translate(x, TOP + 0.15, ZC + sgn * (w - 0.35)); scope.push(sc_);
      floorLights.push(x + 0.8, TOP + 0.02, ZC + sgn * (w - 0.6));
    }
    if (w > 2) { const b = new THREE.BoxGeometry(0.9, 0.1, 0.25); b.translate(x + 0.5, TOP + 0.1, ZC); bench.push(b); }
  }
  g.add(new THREE.Mesh(mergeGeometries([...bench, ...scope]), new THREE.MeshLambertMaterial({ color: '#56585e', emissive: '#22242a' })));
  const fl = new THREE.BufferGeometry(); fl.setAttribute('position', new THREE.Float32BufferAttribute(floorLights, 3));
  g.add(new THREE.Points(fl, new THREE.PointsMaterial({ color: '#cfe0f2', size: 0.12 })));

  // glass balustrade all round (not along the pools' vanishing edge): a pane you can see through, a lit handrail
  const glassPos = [], railTop = [];
  const glassRun = sgn => {
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i], xb = xs[i + 1], xm = (xa + xb) / 2;
      if (sgn > 0 && TOWER_X.some(tx => Math.abs(xm - tx) < 4.95)) continue;
      const za = ZC + sgn * (halfW(xa) - 0.04), zb = ZC + sgn * (halfW(xb) - 0.04);
      glassPos.push(xa, TOP, za, xb, TOP, zb, xb, TOP + 0.26, zb, xa, TOP, za, xb, TOP + 0.26, zb, xa, TOP + 0.26, za);
      railTop.push(xa, TOP + 0.27, za, xb, TOP + 0.27, zb);
    }
  };
  glassRun(1); glassRun(-1);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glassPos, 3));
  g.add(new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: '#8aa6c8', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })));
  const rt = new THREE.BufferGeometry(); rt.setAttribute('position', new THREE.Float32BufferAttribute(railTop, 3));
  g.add(new THREE.LineSegments(rt, new THREE.LineBasicMaterial({ color: '#c9d8ea' })));

  // aviation lights
  const av = new THREE.BufferGeometry();
  av.setAttribute('position', new THREE.Float32BufferAttribute([X0 + 0.3, TOP + 0.4, ZC, X1 - 0.3, TOP + 0.4, ZC, TOWER_X[0] + 3.8, TOP + 1.75, ZC + 0.2, TOWER_X[2] - 3.4, TOP + 1.75, ZC + 0.2], 3));
  const avPts = new THREE.Points(av, new THREE.PointsMaterial({ color: '#ff2a2a', size: 0.55, transparent: true }));
  g.add(avPts);

  g.position.set(0, 0, -12);
  g.userData = { av: avPts, anim };
  return g;
}
