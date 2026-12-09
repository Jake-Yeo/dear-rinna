// The land around Marina Bay: embankments, waterfront promenades, trees, lamps, traffic,
// a foreground promenade with palms, and a low mist over the water.
import * as THREE from 'three';
import landscape from './data/landscape.json';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plantingSpace, inRing, promenadeLamps } from './streets.js';
import { gardenTerrain } from './landscape.js';
import { rainTrees, palms, lamps } from './flora.js';
import { groundMaterial, groundTexture, cityMaps } from './ground.js';

let S = 777;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

// The real shoreline, from OpenStreetMap (see osmcity.js and scripts/osm.py). BAY is the open water of the bay
// itself, between the Merlion and Marina Bay Sands, as a loop of [x, z]: the lanterns float on it.
import { MAP } from './osmcity.js';
import { MERLION } from './merlion.js';
const pairs = r => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; };
export const BAY = pairs(MAP.bay);
const LAND_Y = 0.75;

function smoothOutline(pts, step = 1.5, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal');
  return curve.getSpacedPoints(Math.ceil(curve.getLength() / step));
}

export function createShore(scene) {
  const root = new THREE.Group(); scene.add(root);
  // ── the land: everything that isn't water, as far as the map goes (past the Gardens it stops: the open sea)
  const shapes = MAP.land.map(([ext, ...holes]) => {
    const sh = new THREE.Shape(pairs(ext).map(([x, z]) => new THREE.Vector2(x, -z)));
    sh.holes = holes.map(h => new THREE.Path(pairs(h).map(([x, z]) => new THREE.Vector2(x, -z))));
    return sh;
  });
  const landGeo = new THREE.ShapeGeometry(shapes, 1);
  landGeo.rotateX(-Math.PI / 2);
  const gm = groundMaterial(); gm.uniforms.map.value = groundTexture();
  const land = new THREE.Mesh(landGeo, gm);
  land.position.y = LAND_Y;
  root.add(land);

  // ── embankment walls along the real water's edge, catching the promenade light
  const wallPos = [], wallUv = [];
  for (const line of MAP.shore) {
    const p = pairs(line);
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      wallPos.push(ax, -0.4, az, bx, -0.4, bz, bx, LAND_Y, bz, ax, -0.4, az, bx, LAND_Y, bz, ax, LAND_Y, az);
      wallUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.computeVertexNormals();
  const quayMat = new THREE.MeshStandardMaterial({color:'#968d80',roughness:.72,side:THREE.DoubleSide});
  const {light,region}=cityMaps();
  quayMat.onBeforeCompile=sh=>{
    sh.uniforms.bankLight={value:light};sh.uniforms.bounds={value:region};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 bankPos;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nbankPos=position;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 bankPos; uniform sampler2D bankLight; uniform vec3 bounds;')
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        vec3 spill=texture2D(bankLight,(bankPos.xz-bounds.xy)/bounds.z).rgb;
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*spill*(.65+smoothstep(-.3,.76,bankPos.y));`);
  };
  const quay = new THREE.Mesh(wallGeo,quayMat); quay.receiveShadow=true; root.add(quay);

  // ── promenade lamps along the water, rain trees set back from it and in the parks, palms along the MBS promenade
  const nearMerlion = (x, z, r) => Math.hypot(x - MERLION.x, z - MERLION.z) < r;
  root.add(lamps(promenadeLamps.map(([x, z]) => [x, LAND_Y, z])));
  const allowed = plantingSpace();
  const terrain = gardenTerrain(allowed, MAP.marks.grove);
  root.add(terrain.mesh);
  const planted = [];
  for (const [x, z] of [...pairs(landscape.trees), ...pairs(MAP.trees)]) {
    const fx = x - MAP.marks.flyer[0], fz = z - MAP.marks.flyer[1];
    const localX = fx * Math.cos(0.7) - fz * Math.sin(0.7), localZ = fx * Math.sin(0.7) + fz * Math.cos(0.7);
    if ((localX / 18) ** 2 + (localZ / 12) ** 2 < 1) continue;
    if (landscape.museumPonds.some(ring => inRing(ring,x,z))) continue;
    if (!allowed(x, z) || nearMerlion(x, z, 11) || MAP.marks.supertrees.some(([tx,tz]) => Math.hypot(x-tx,z-tz) < 3.4)) continue;
    if (planted.some(t => Math.hypot(t[0] - x, t[2] - z) < 2.7)) continue;
    planted.push([x, terrain.height(x, z), z, R(0.74, 0.99), R(0, Math.PI * 2)]);
  }
  root.add(rainTrees(planted));
  const pl = [];
  for (let x = -28; x < 58; x += 3.6) {
    const z = 35.4 + 0.25 * Math.sin(x * 0.2);
    if (allowed(x, z)) pl.push([x, LAND_Y, z]);
  }
  root.add(palms(pl));

  // (traffic and the bridges are in traffic.js, on the real roads)

  // ── mist lying low over the water
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(700, 340), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: `uniform float time; varying vec2 vUv; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vW.xz*0.02 + vec2(time*0.012, time*0.004);
        float m = n(p) * 0.6 + n(p*2.3 - time*0.01) * 0.4;
        float edge = smoothstep(0., 0.25, vUv.y) * smoothstep(1., 0.6, vUv.y) * smoothstep(0., 0.15, vUv.x) * smoothstep(1., 0.85, vUv.x);
        // a haze seen across the distance, never a sheet under your feet
        float far = smoothstep(18., 90., length(vW - cameraPosition));
        gl_FragColor = vec4(vec3(0.2,0.18,0.17), smoothstep(0.35, 0.85, m) * edge * 0.12 * far);
      }`,
  }));
  mist.rotation.x = -Math.PI / 2; mist.position.set(0, 1.2, 40);
  root.add(mist);

  return {
    root,
    update(t, dt) {
      mist.material.uniforms.time.value = t;
    },
  };
}

export function createForeground() {
  // the old promenade railing is gone: the opening view now stands in Merlion Park itself
  return { group: null, place() {}, update() {} };
}
