// The land around Marina Bay: embankments, waterfront promenades, trees, lamps, traffic,
// a foreground promenade with palms, and the inland terrain.
import * as THREE from 'three';
import landscape from './data/landscape.json';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plantingSpace, inRing, promenadeLamps, rafflesPlace } from './streets.js';
import { groveLandscape } from './garden-paths.js';
import { inlandRelief } from './relief.js';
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
  root.add(land, inlandRelief(MAP.S, gm));

  // ── embankment walls along the real water's edge, catching the promenade light
  // (each vertex carries its true distance along the wall, so the stone courses keep their size on every bend)
  const wallPos = [], wallUv = [], wallRun = [];
  for (const line of MAP.shore) {
    const p = pairs(line);
    let run = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1], r0 = run, r1 = run + Math.hypot(bx - ax, bz - az);
      wallPos.push(ax, -0.4, az, bx, -0.4, bz, bx, LAND_Y, bz, ax, -0.4, az, bx, LAND_Y, bz, ax, LAND_Y, az);
      wallUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      wallRun.push(r0, r1, r1, r0, r1, r0);
      run = r1;
    }
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.setAttribute('run', new THREE.Float32BufferAttribute(wallRun, 1));
  wallGeo.computeVertexNormals();
  const quayMat = new THREE.MeshStandardMaterial({color:'#968d80',roughness:.72,side:THREE.DoubleSide});
  const {light,region}=cityMaps();
  quayMat.onBeforeCompile=sh=>{
    sh.uniforms.bankLight={value:light};sh.uniforms.bounds={value:region};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 bankPos; attribute float run; varying float vRun;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nbankPos=position; vRun=run;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 bankPos; varying float vRun; uniform sampler2D bankLight; uniform vec3 bounds;')
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        vec3 spill=texture2D(bankLight,(bankPos.xz-bounds.xy)/bounds.z).rgb;
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*spill*(.65+smoothstep(-.3,.76,bankPos.y));`)
      // granite blocks in courses with dark joints, a pale coping along the top, and the wet, dark tide band
      .replace('#include <color_fragment>',`#include <color_fragment>
        float run=vRun*4.5, row=floor((bankPos.y+.4)/.19);
        float jy=abs(fract((bankPos.y+.4)/.19)-.5), jx=abs(fract(run*.55+row*.5)-.5);
        float fw=fwidth((bankPos.y+.4)/.19)+1e-4, joint=smoothstep(.5-fw*1.5,.5-fw*.2,max(jy,jx));
        float tone=.82+.3*fract(sin(dot(vec2(floor(run*.55+row*.5),row),vec2(12.9898,78.233)))*43758.5453);
        diffuseColor.rgb*=tone*mix(1.,.45,joint);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.75,.7),smoothstep(.66,.69,bankPos.y));
        diffuseColor.rgb*=mix(.35,1.,smoothstep(-.1,.18,bankPos.y));`);
  };
  const quay = new THREE.Mesh(wallGeo,quayMat); quay.receiveShadow=true; root.add(quay);

  // ── promenade lamps along the water, rain trees set back from it and in the parks, palms along the MBS promenade
  const nearMerlion = (x, z, r) => Math.hypot(x - MERLION.x, z - MERLION.z) < r;
  root.add(lamps(promenadeLamps.map(([x, z]) => [x, LAND_Y, z])));
  const allowed = plantingSpace();
  const terrain = gardenTerrain(allowed, MAP.marks.grove);
  root.add(terrain.mesh, groveLandscape(MAP.marks.grove, terrain, allowed, MAP.marks.supertrees));
  const planted = [];
  for (const [x, z] of [...pairs(landscape.trees), ...pairs(MAP.trees)]) {
    if (inRing(landscape.flyer.footprint,x,z)) continue;
    if (landscape.museumPonds.some(ring => inRing(ring,x,z))) continue;
    if (!allowed(x, z) || nearMerlion(x, z, 11) || MAP.marks.supertrees.some(([tx,tz]) => Math.hypot(x-tx,z-tz) < 3.4)) continue;
    if (planted.some(t => Math.hypot(t[0] - x, t[2] - z) < 2.7)) continue;
    planted.push([x, terrain.height(x, z), z, R(0.74, 0.99), R(0, Math.PI * 2)]);
  }
  // Raffles Place's rows of rain trees (not in the map)
  for (const [x, z] of rafflesPlace.trees) planted.push([x, LAND_Y, z, R(0.62, 0.8), R(0, Math.PI * 2)]);
  root.add(rainTrees(planted));
  const pl = [];
  for (let x = -28; x < 58; x += 3.6) {
    const z = 35.4 + 0.25 * Math.sin(x * 0.2);
    if (allowed(x, z)) pl.push([x, LAND_Y, z]);
  }
  root.add(palms(pl));

  // (traffic and the bridges are in traffic.js, on the real roads)

  return { root };
}

export function createForeground() {
  // the old promenade railing is gone: the opening view now stands in Merlion Park itself
  return { group: null, place() {}, update() {} };
}
