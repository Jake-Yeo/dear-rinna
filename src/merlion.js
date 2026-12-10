// Merlion Park and the waterfront behind it: the Merlion on its wave plinth spouting into the bay,
// One Fullerton, The Fullerton Hotel lit gold, and Clifford Pier. The Merlion faces east, across
// the water to Marina Bay Sands.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floodlit } from './models.js';
import { palms } from './flora.js';
import map from './data/marina.json';
import landscape from './data/landscape.json';
import { surfaceTexture } from './surfaces.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const MERLION = { x: landscape.merlion[0], z: landscape.merlion[1], rot: 0.547 };   // where it really stands, on the edge of its platform, facing out over the bay (east)
const LAND_Y = 0.75;

// floodlights from the front-left and below: baked into the colours, face by face, so every facet reads
const KEY = new THREE.Vector3(-0.55, 0.25, -0.8).normalize(), FILL = new THREE.Vector3(0.7, 0.4, 0.3).normalize();
function colored(geo, fn, bake = true) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const p = geo.attributes.position, col = [], c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    if (i % 3 === 0) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
      n.subVectors(d, b).cross(a.clone().sub(b)).normalize();
    }
    fn(c, p.getX(i), p.getY(i), p.getZ(i), i);
    const k = bake ? 0.42 + 0.62 * Math.max(0, n.dot(KEY)) + 0.22 * Math.max(0, n.dot(FILL)) : 1;
    col.push(c.r * k, c.g * k, c.b * k);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}

// the statue: lion's head with a heavy mane, a scaled fish body rising from curling waves.
// Built facing −z. About 8.6 m tall in life; drawn a touch larger so it reads at pixel size.
function statue() {
  const parts = [];
  const cream = new THREE.Color('#fff8ec'), shade = new THREE.Color('#f3dcb8'), deep = new THREE.Color('#d9b48a');
  const shadeBy = (c, x, y, z) => { const k = THREE.MathUtils.clamp(0.35 + y * 0.25, 0, 1); c.copy(deep).lerp(shade, k).lerp(cream, k * k); };

  // (the wave base and pedestal are built separately: see waveBase())
  // fish body: an S of tapering segments, belly towards the bay
  const spine = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.55, 0.15), new THREE.Vector3(0, 1.0, 0.1), new THREE.Vector3(0, 1.45, 0.02), new THREE.Vector3(0, 1.8, 0.05)]);
  for (let k = 0; k < 7; k++) {
    const t = k / 6, p = spine.getPoint(t), r = 0.42 - 0.08 * Math.sin(t * Math.PI) + (t > 0.85 ? 0.05 : 0);
    const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, 1.1, 0.9); g.translate(p.x, p.y, p.z);
    parts.push(colored(g, (c, x, y, z) => { shadeBy(c, x, y, z); if (Math.sin(y * 40) > 0.4 && z > p.z - 0.1) c.multiplyScalar(0.86); }));   // scale rows
  }
  // the tail curling up behind
  const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.55, 0.3), new THREE.Vector3(0, 0.5, 0.75), new THREE.Vector3(0, 0.85, 1.0), new THREE.Vector3(0, 1.15, 0.85)]);
  for (let k = 0; k < 6; k++) {
    const t = k / 5, p = tail.getPoint(t), r = 0.28 - t * 0.18;
    const g = new THREE.IcosahedronGeometry(r, 1); g.translate(p.x, p.y, p.z);
    parts.push(colored(g, shadeBy));
  }
  const fin = new THREE.ConeGeometry(0.3, 0.45, 4); fin.rotateX(-0.6); fin.translate(0, 1.32, 0.95);
  parts.push(colored(fin, shadeBy));

  // head: blocky lion face, snout forward, mane falling in panels down the back and sides
  const head = new THREE.BoxGeometry(0.62, 0.62, 0.62); head.translate(0, 2.2, -0.05);
  parts.push(colored(head, shadeBy));
  const snout = new THREE.BoxGeometry(0.4, 0.3, 0.3); snout.translate(0, 2.08, -0.45);
  parts.push(colored(snout, shadeBy));
  const jaw = new THREE.BoxGeometry(0.36, 0.1, 0.26); jaw.translate(0, 1.9, -0.42);
  parts.push(colored(jaw, shadeBy));
  for (const sx of [-1, 1]) {
    const eye = new THREE.BoxGeometry(0.08, 0.06, 0.04); eye.translate(sx * 0.15, 2.32, -0.37);
    parts.push(colored(eye, c => c.set('#6e4a2a')));
    const ear = new THREE.ConeGeometry(0.1, 0.18, 4); ear.translate(sx * 0.24, 2.58, 0.0);
    parts.push(colored(ear, shadeBy));
  }
  for (let i = 0; i < 9; i++) {
    const a = -1.4 + (i / 8) * 2.8;
    const panel = new THREE.BoxGeometry(0.22, 0.95 - Math.abs(a) * 0.12, 0.12);
    panel.translate(0, -0.35, 0); panel.rotateX(0.35); panel.rotateY(a); panel.translate(Math.sin(a) * 0.34, 2.35, 0.1 + Math.cos(a) * 0.3);
    parts.push(colored(panel, (c, x, y, z) => { shadeBy(c, x, y, z); c.multiplyScalar(i % 2 ? 0.92 : 1); }));
  }
  const g = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));
  g.scale.setScalar(MERLION_H/2.7);
  return g;
}

const MERLION_H = 8.6 / map.S;
// settles once the detailed statue is in the scene (or failed to load): the page warms up after this
export let merlionLoaded = Promise.resolve();
function loadModel() {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((ok, fail) => loader.load('models/merlion.glb', gltf => {
    gltf.scene.updateMatrixWorld(true);
    const parts = [];
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      // unpack the compressed positions into plain statue-space coordinates, one flat face at a time
      const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = src.attributes.position, v = new THREE.Vector3();
      const pos = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).multiplyScalar(MERLION_H); pos.set([v.x, v.y, v.z], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (o.name.includes('waves') || o.parent?.name?.includes('waves')) return;   // replaced by waveBase(), built from photos
      parts.push(colored(g, (c, x, y) => {
        c.set('#b9ae9f').lerp(new THREE.Color('#e4ddd0'), THREE.MathUtils.clamp((y - 0.4) / 3.2, 0, 1));   // pale cement-fondue stone; the floodlights do the shading
      }, false));
    });
    // one smooth statue: shared vertices, normals creased only at real edges, lit per pixel by its floodlights
    let geo = mergeGeometries(parts);
    try { geo = toCreasedNormals(mergeVertices(geo, 1e-3), Math.PI * 0.42); } catch (e) { geo.computeVertexNormals(); }
    const mat = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, emissive: '#0c0a0a', envMapIntensity: 0.5 }),
      // in statue space: lamps on the plinth in front and to the sides, and the bay's glow behind
      [[0, 0.3, -2.6, 1.15, 0.95, 0.75, 3.2], [-2.2, 0.3, -0.6, 0.9, 0.8, 0.65, 2.8], [2.2, 0.3, -0.6, 0.9, 0.8, 0.65, 2.8], [0, 4, 3, 0.18, 0.22, 0.35, 6]]);
    mat.userData.statueSpace = true;
    ok(new THREE.Mesh(geo, mat));
  }, undefined, fail));
}

// The base as it really is (from night photos of Merlion Park): the statue rises out of a long, low
// wave of horizontal cement ridges that sweeps up behind it, the same pale stone as the statue, set on a
// dark granite pedestal that lifts it above the promontory. Built facing −z like the statue.
const PEDESTAL_H = 1.3 / map.S, WAVE_H = 1.15 / map.S, LIFT = PEDESTAL_H + WAVE_H * 0.82;
function waveBase() {
  const g = new THREE.Group();
  const M = 1 / map.S;
  // footprint: a rounded teardrop, blunt at the front (towards the bay), drawn out behind into the tail of the wave
  const outline = (s, back) => {
    const sh = new THREE.Shape(), N = 48;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, cx = Math.sin(a), cz = -Math.cos(a);   // cz −1 front … +1 back
      const half = cz > 0 ? 3.9 * M * back : 2.6 * M;                         // longer behind than in front
      const wide = 2.55 * M * (1 - 0.28 * Math.max(0, cz) * Math.max(0, cz));  // narrows into the tail
      const p = new THREE.Vector2(cx * wide * s, cz * half * s);
      i ? sh.lineTo(p.x, p.y) : sh.moveTo(p.x, p.y);
    }
    return sh;
  };
  // the lamps that light the base (in base space): the ground projectors in front, a cool uplight along each
  // side as on the real base, and the bay's glow behind
  const baseLamps = [[0, PEDESTAL_H * 0.4, -1.9, 1.0, 0.92, 0.8, 1.7], [-1.2, PEDESTAL_H * 0.3, -0.2, 0.62, 0.72, 0.95, 1.0], [1.2, PEDESTAL_H * 0.3, -0.2, 0.62, 0.72, 0.95, 1.0], [0, 2, 2.5, 0.12, 0.15, 0.25, 4]];
  // the pedestal: honed dark granite, speckled, a little lighter where it has weathered at the top edge
  const ped = new THREE.ExtrudeGeometry(outline(1.08, 1.02), { depth: PEDESTAL_H - 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 4 });
  ped.rotateX(Math.PI / 2); ped.translate(0, PEDESTAL_H - 0.012, 0);
  {
    const p = ped.attributes.position, col = [], c = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const speck = Math.sin(x * 913.1 + z * 377.3) * Math.sin(y * 641.7 + x * 211.9);   // granite grain
      c.set('#4b4845').multiplyScalar(0.86 + 0.14 * speck + 0.25 * THREE.MathUtils.smoothstep(y, PEDESTAL_H * 0.75, PEDESTAL_H));
      col.push(c.r, c.g, c.b);
    }
    ped.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  const granite = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02, emissive: '#060606', envMapIntensity: 0.35 }), baseLamps);
  granite.userData.baseSpace = true;
  const pm = new THREE.Mesh(ped, granite); pm.receiveShadow = true; g.add(pm);
  // the wave: one sculpted cement mass, its horizontal ridges uneven and wavering around the base, rising
  // towards the back where the wave crests behind the statue; the grooves between them stay in shadow
  const NU = 120, NV = 72, RN = 6, verts = [], cols = [], idx = [], cc = new THREE.Color();
  const radius = (a) => {   // the outline at the foot of the wave, as the pedestal's but a touch inside it
    const cx = Math.sin(a), cz = -Math.cos(a), half = cz > 0 ? 3.9 * M : 2.6 * M, wide = 2.55 * M * (1 - 0.28 * Math.max(0, cz) ** 2);
    return [cx * wide * 0.98, cz * half * 0.98, cz];
  };
  const surf = (u, v) => {
    const a = u * Math.PI * 2, [bx, bz, back] = radius(a);
    const lift = 1 + 0.55 * Math.max(0, back) ** 1.5 - 0.15 * Math.max(0, -back);               // crest climbs behind
    const waver = 0.06 * Math.sin(a * 3 + v * 4) + 0.04 * Math.sin(a * 7 - v * 2.5);            // bands are not level
    const band = (v * RN + waver * RN * 0.6) % 1;
    const bulge = Math.sqrt(Math.max(0, Math.sin(Math.PI * band)));                              // a rounded ridge, a sharp groove
    const shrink = (1 - 0.2 * v * v) * (1 - 0.06 * (1 - bulge)) + 0.012 * Math.sin(a * 5 + v * 9);
    const y = PEDESTAL_H + WAVE_H * lift * v + 0.012 * Math.sin(a * 4 + v * 6);
    return { x: bx * shrink, y, z: bz * shrink + v * 0.3 * M, shade: 0.38 + 0.62 * bulge };
  };
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const q = surf(i / NU, j / NV);
    verts.push(q.x, q.y, q.z);
    cc.set('#d6cfc1').multiplyScalar(q.shade * (0.94 + 0.06 * Math.sin(i * 1.7 + j * 2.3)));
    cols.push(cc.r, cc.g, cc.b);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a0 = j * (NU + 1) + i, a1 = a0 + 1, b0 = a0 + NU + 1, b1 = b0 + 1;
    idx.push(a0, b0, a1, a1, b0, b1);
  }
  // the top: closed over towards a point just behind the statue's feet
  const topC = verts.length / 3, ring0 = NV * (NU + 1);
  let tx = 0, ty = 0, tz = 0; for (let i = 0; i < NU; i++) { tx += verts[(ring0 + i) * 3]; ty += verts[(ring0 + i) * 3 + 1]; tz += verts[(ring0 + i) * 3 + 2]; }
  verts.push(tx / NU, ty / NU + 0.01, tz / NU); cc.set('#d6cfc1'); cols.push(cc.r, cc.g, cc.b);
  for (let i = 0; i < NU; i++) idx.push(ring0 + i, topC, ring0 + i + 1);
  const wave = new THREE.BufferGeometry();
  wave.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  wave.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  wave.setIndex(idx); wave.computeVertexNormals();
  const cement = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: '#0a0a0b', envMapIntensity: 0.4 }), baseLamps);
  cement.userData.baseSpace = true;
  const wm = new THREE.Mesh(wave, cement); wm.castShadow = wm.receiveShadow = true; g.add(wm);
  g.userData.granite = granite;
  g.userData.cement = cement;
  return g;
}

// the jet of water from the Merlion's mouth: a stream of droplets on a parabola into the bay
function jet(mouth = new THREE.Vector3(0, MERLION_H*.87, -MERLION_H*.24)) {
  const N = 220, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#cfe0f2', size: 0.047, transparent: true, opacity: 0.61, depthWrite:false }));
  const centreline=new THREE.CatmullRomCurve3(Array.from({length:13},(_,i)=>{
    const t=i/16;return new THREE.Vector3(0,mouth.y+t*.56-t*t*(mouth.y+LAND_Y+.56),mouth.z-t*4.7);
  }));
  const stream=new THREE.Mesh(new THREE.TubeGeometry(centreline,28,.019,8,false),
    new THREE.MeshStandardMaterial({color:'#cad5d8',metalness:.18,roughness:.22,transparent:true,opacity:.64,depthWrite:false}));
  pts.add(stream);
  pts.frustumCulled = false;
  pts.userData.update = t => {
    for (let i = 0; i < N; i++) {
      const s = (seed[i] + t * 0.55) % 1;          // position along the arc
      const sp = (Math.sin(i * 12.9) * 0.5) * 0.12; // a little spread
      pos[i * 3] = sp * s * s * 1.55;
      pos[i * 3 + 2] = mouth.z - s * 4.7;
      pos[i * 3 + 1] = mouth.y + s * .56 - s * s * (mouth.y + LAND_Y + .56) + sp * s;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return pts;
}

export function makeMerlionPark({ WS = 2.6 } = {}) {
  const root = new THREE.Group(), anim = [];

  const m = new THREE.Group();
  const base = waveBase(); m.add(base);
  const up = new THREE.Group(); up.position.y = LIFT; m.add(up);   // the statue stands on the wave, on the pedestal
  const simple = statue();
  up.add(simple);
  let j = jet(new THREE.Vector3(0, MERLION_H * .87 + LIFT, -MERLION_H * .24)); m.add(j);
  // the detailed sculpted Merlion (simplified from a 260k-triangle model to about 15k), swapped in once loaded
  merlionLoaded = loadModel().then(model => {
    up.remove(simple); up.add(model);
    // its floodlights were set in statue space: carry them to where the statue stands
    m.updateMatrixWorld(true);
    if (model.material.userData.statueSpace) { model.material.userData.lampP.forEach(v => v.applyMatrix4(model.matrixWorld)); model.material.userData.statueSpace = false; }
    m.remove(j); j.traverse(o=>{o.geometry.dispose();o.material.dispose();}); j = jet(new THREE.Vector3(0, 0.878 * MERLION_H + 0.02 + LIFT, -0.238 * MERLION_H - 0.05)); m.add(j);
  }).catch(e => console.warn('merlion model', e));
  const splash = new THREE.Mesh(new THREE.CircleGeometry(0.28, 28), new THREE.MeshBasicMaterial({ color: '#8aa6c8', transparent: true, opacity: 0.22, depthWrite:false }));
  splash.rotation.x = -Math.PI / 2; splash.position.set(0, 0.02 - LAND_Y, -5.15); m.add(splash);
  m.position.set(MERLION.x, LAND_Y, MERLION.z);
  m.rotation.y = MERLION.rot;
  root.add(m);
  m.updateMatrixWorld(true);
  for (const mt of [base.userData.cement, base.userData.granite]) mt.userData.lampP.forEach(v => v.applyMatrix4(base.matrixWorld));
  // Small recessed projectors at the plinth; the bright part is the lens.
  const bezel=new THREE.MeshStandardMaterial({color:'#383a3c',roughness:.62,metalness:.32});
  const lens=new THREE.MeshStandardMaterial({color:'#ead8b9',emissive:'#ffe7c7',emissiveIntensity:1.8});
  for(const [dx,dz] of [[-1.15,-.7],[.9,-.65]]){
    const fitting=new THREE.Mesh(new THREE.CylinderGeometry(.055,.065,.037,12),bezel);
    fitting.position.set(MERLION.x+dx,LAND_Y+.053,MERLION.z+dz);root.add(fitting);
    const light=new THREE.Mesh(new THREE.CircleGeometry(.032,14),lens);
    light.rotation.x=-Math.PI/2;light.position.copy(fitting.position);light.position.y+=.019;root.add(light);
  }
  // Granite follows the boundary of Merlion Park in the source map.
  const outline = [];
  for (let i=0; i<landscape.merlionPark.length; i+=2)
    outline.push(new THREE.Vector2(landscape.merlionPark[i],-landscape.merlionPark[i+1]));
  const pg = new THREE.ShapeGeometry(new THREE.Shape(outline)); pg.rotateX(-Math.PI/2);
  const granite = new THREE.MeshStandardMaterial({color:'#a69c8e',roughness:.58,metalness:.06});
  granite.onBeforeCompile = sh => {
    sh.uniforms.granite = {value:surfaceTexture('ground-scans')};
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D granite; varying vec2 pavement;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 tile=pavement*vec2(4.,6.);
        tile.x+=.5*mod(floor(tile.y),2.);
        vec2 line=abs(fract(tile+.5)-.5)/max(fwidth(tile),.0001);
        // each slab its own shade of granite, fine grain within it, and dark open joints between slabs
        vec2 slab=floor(tile);
        float tone=.84+.24*fract(sin(dot(slab,vec2(12.9898,78.233)))*43758.5453);
        float grain=.7+.45*texture2D(granite,pavement*2.).g;
        diffuseColor.rgb *= tone*grain*mix(.42,1.,smoothstep(0.,1.4,min(line.x,line.y)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(.38, .62, fract(sin(dot(slab,vec2(39.3,11.7)))*24634.6345));`);
    sh.vertexShader=sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 pavement;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\npavement=position.xz;');
  };
  const paving = new THREE.Mesh(pg,granite); paving.position.y=LAND_Y+.032;
  paving.name='Merlion Park pedestrian paving'; paving.receiveShadow=true; root.add(paving);
  const steps = [];
  for (let i = 0; i < 4; i++) { const s = new THREE.BoxGeometry(12 - i * 0.6, 0.2, 0.5); s.translate(0, LAND_Y - 0.2 * i - 0.1, -2.7 - i * 0.5); steps.push(s); }
  const st = new THREE.Mesh(mergeGeometries(steps), new THREE.MeshStandardMaterial({ color: '#8f877b', roughness: .6, emissive: '#070706' }));
  st.position.set(MERLION.x, 0, MERLION.z); st.rotation.y = MERLION.rot; root.add(st);
  // The short stairway and handrails at the landward approach follow way 164881351.
  const [ax,az,bx,bz]=landscape.merlionStairs, dx=bx-ax, dz=bz-az;
  const run=Math.hypot(dx,dz), heading=-Math.atan2(dz,dx), stair=[];
  for(let i=0;i<10;i++){
    const t=(i+.5)/10,h=.045+i*.026;
    const tread=new THREE.BoxGeometry(run/10+.008,h,.72);tread.rotateY(heading);
    tread.translate(ax+dx*t,LAND_Y+h*.5,az+dz*t);stair.push(tread);
  }
  for(const sign of [-1,1]){
    const sx=sign*dz/run*.35,sz=-sign*dx/run*.35;
    const start=new THREE.Vector3(ax+sx,LAND_Y+.23,az+sz),end=new THREE.Vector3(bx+sx,LAND_Y+.47,bz+sz);
    const rail=new THREE.CylinderGeometry(.014,.014,start.distanceTo(end),8);
    rail.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),end.clone().sub(start).normalize()));
    const mid=start.clone().lerp(end,.5);rail.translate(mid.x,mid.y,mid.z);stair.push(rail);
    for(let k=0;k<5;k++){const v=start.clone().lerp(end,k/4),post=new THREE.CylinderGeometry(.012,.012,.20,8);post.translate(v.x,v.y-.1,v.z);stair.push(post);}
  }
  const entrySteps=new THREE.Mesh(mergeGeometries(stair),new THREE.MeshStandardMaterial({color:'#918a7e',roughness:.65}));
  entrySteps.receiveShadow=true;root.add(entrySteps);
  // (The Fullerton, One Fullerton and Clifford Pier now come from the real map, floodlit gold: see osmcity.js)
  // The terraced granite steps that run down to the water along the promenade beside the Merlion (from photos of
  // Merlion Park: wide, shallow tiers where people sit to watch the bay), with people sitting on them, and palms
  // along the back of the promenade, uplit from the paving.
  {
    const rnd = (k => () => ((k = (k * 16807) % 2147483647) / 2147483647))(91);
    const steps = [], folk = [], glow = [], palmList = [];
    const shirts = ['#e8e4dc', '#1d2433', '#7a2430', '#2f5a6e', '#c9a24a', '#5a3a6a', '#e0b8b0', '#3a3a3a', '#f2d16b', '#24402c'].map(c => new THREE.Color(c));
    const fc = [];
    const person = (x, y, z, yaw, seated) => {
      const sh = shirts[(rnd() * shirts.length) | 0], hgt = seated ? .14 : .26;
      const body = new THREE.BoxGeometry(.085, hgt, .055); body.rotateY(yaw); body.translate(x, y + hgt / 2, z);
      const head = new THREE.SphereGeometry(.033, 6, 5); head.translate(x, y + hgt + .03, z);
      for (const [g, c] of [[body, sh], [head, new THREE.Color(rnd() < .7 ? '#20140e' : '#3a2a1e')]]) { const n = g.toNonIndexed(); folk.push(n); for (let i = 0; i < n.attributes.position.count; i++) fc.push(c.r, c.g, c.b); }
    };
    const N = 6, RISE = .1, TREAD = .3;
    for (const [[ax, az], [bx, bz]] of [[[31.72, 132.15], [-0.03, 134.44]], [[0.44, 133.18], [-6.5, 132.87]]]) {
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;   // n: out over the water
      const yaw = -Math.atan2(uz, ux);
      for (let k = 0; k < N; k++) {
        const top = LAND_Y - k * RISE, out = (k + .5) * TREAD;
        const b = new THREE.BoxGeometry(L, top + .02, TREAD); b.rotateY(yaw);
        b.translate((ax + bx) / 2 + nx * out, top / 2 - .01, (az + bz) / 2 + nz * out); steps.push(b);
        // people sitting along the tiers, facing the bay, more of them near the Merlion
        for (let d = .3; d < L - .3; d += .16) {
          const near = Math.max(0, 1 - Math.hypot(ax + ux * d - MERLION.x, az + uz * d - MERLION.z) / 30);
          if (rnd() < .05 + .22 * near && k < N - 1) person(ax + ux * d + nx * (out - .05), top - RISE * 0 + .0, az + uz * d + nz * (out - .05), yaw, true);
        }
      }
      // standing and strolling along the top of the steps, and the lights set in the promenade's edge
      for (let d = .5; d < L; d += .5) {
        if (rnd() < .25) person(ax + ux * d - nx * (.3 + rnd() * .8), LAND_Y, az + uz * d - nz * (.3 + rnd() * .8), rnd() * 6.3, false);
        glow.push(ax + ux * d - nx * .06, LAND_Y + .02, az + uz * d - nz * .06);
      }
    }
    // palms along the back of the promenade
    {
      const [ax, az] = [-0.23, 136.53], [bx, bz] = [30.51, 133.85], L = Math.hypot(bx - ax, bz - az);
      for (let d = 1.2; d < L - 1; d += 2.6) palmList.push([ax + (bx - ax) * d / L, LAND_Y, az + (bz - az) * d / L - 0.9, .45 + rnd() * .12]);
      for (const [x, z] of [[-3.5, 141.5], [-5.6, 143.2], [-1.6, 139.3]]) palmList.push([x, LAND_Y, z, .5 + rnd() * .1]);
    }
    const stoneM = new THREE.MeshStandardMaterial({ color: '#a8a296', roughness: .7, emissive: '#2c2924', emissiveIntensity: 1 });
    const st_ = new THREE.Mesh(mergeGeometries(steps.map(g => g.toNonIndexed())), stoneM); st_.receiveShadow = true; root.add(st_);
    const fg = mergeGeometries(folk); fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    root.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, emissive: '#3a3026', emissiveIntensity: .8 })));
    root.add(palms(palmList));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    const rg = x.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.fillRect(0, 0, 32, 32);
    const dot = new THREE.CanvasTexture(c);
    const up = palmList.map(([x, y, z]) => [x, y + .03, z]).flat();
    const pts = (a, color, size, opacity) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: dot, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })); };
    root.add(pts(up, '#ffc27a', 1.6, .5), pts(glow, '#ffd9a8', .6, .35));
  }

  root.userData = { anim, update: t => j.userData.update(t) };
  return root;
}
