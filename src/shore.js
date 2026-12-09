// The land around Marina Bay: embankments, waterfront promenades, trees, lamps, traffic,
// a foreground promenade with palms, and a low mist over the water.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rainTrees, palms, lamps, along } from './flora.js';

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

function lightPoolTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const x = R(0, 256), y = R(0, 256), r = R(6, 22);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,${R(170, 210) | 0},120,${R(0.25, 0.6)})`); grd.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(30, 30);
  return t;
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
  const land = new THREE.Mesh(landGeo, new THREE.MeshStandardMaterial({ color: '#0c0e11', roughness: 0.95, emissive: '#ffffff', emissiveMap: lightPoolTexture(), emissiveIntensity: 0.22 }));
  land.position.y = LAND_Y;
  root.add(land);

  // ── embankment walls along the real water's edge, catching the promenade light
  const wallPos = [], wallUv = [], edgeLines = [];
  for (const line of MAP.shore) {
    const p = pairs(line);
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      wallPos.push(ax, -0.4, az, bx, -0.4, bz, bx, LAND_Y, bz, ax, -0.4, az, bx, LAND_Y, bz, ax, LAND_Y, az);
      wallUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      edgeLines.push(ax, LAND_Y + 0.02, az, bx, LAND_Y + 0.02, bz);
    }
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.computeVertexNormals();
  root.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ color: '#6d665c', roughness: 0.8, emissive: '#c79a6a', emissiveIntensity: 0.32, side: THREE.DoubleSide })));
  // a thin bright line where the promenade edge catches the lamps
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edgeLines, 3));
  root.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#e9c896', transparent: true, opacity: 0.6 })));

  // ── promenade lamps along the water, rain trees set back from it and in the parks, palms along the MBS promenade
  const nearMerlion = (x, z, r) => Math.hypot(x - MERLION.x, z - MERLION.z) < r;
  root.add(lamps(pairs(MAP.lamps).filter(([x, z]) => !nearMerlion(x, z, 9)).map(([x, z]) => [x, LAND_Y, z])));
  const [gx, gz] = MAP.marks.grove;   // the Supertree Grove keeps its own clearing
  root.add(rainTrees(pairs(MAP.trees).filter(([x, z]) => !nearMerlion(x, z, 11) && Math.hypot(x - gx, z - gz) > 22).map(([x, z]) => [x, LAND_Y, z])));
  const pl = [];
  for (let x = -28; x < 58; x += 3.1) pl.push([x, LAND_Y, 35.4 + (Math.round(x) % 2) * 0.3]);
  root.add(palms(pl));

  // ── traffic: headlights one way, tail lights the other, along roads behind the promenades
  const roads = [];
  const roadFrom = (pts, back, y = LAND_Y + 0.15) => {
    const c = smoothOutline(pts, 2).map(p => p);
    const path = [];
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i], b = c[i + 1];
      const nx = -(b.z - a.z), nz = b.x - a.x, l = Math.hypot(nx, nz) || 1;
      path.push(new THREE.Vector3(a.x - nx / l * back, y, a.z - nz / l * back));
    }
    return new THREE.CatmullRomCurve3(path);
  };
  // the roads that run round the bay, a block back from the water (from the map), and Bayfront Avenue behind MBS
  for (const line of MAP.roads) roads.push(roadFrom(pairs(line), 0));
  roads.push(roadFrom([[-110, -46], [0, -46], [110, -42]], 0, 0.9));
  // an elevated expressway far to the left, like the Benjamin Sheares Bridge
  roads.push(new THREE.CatmullRomCurve3([new THREE.Vector3(-460, 4.5, -260), new THREE.Vector3(-300, 5.5, -200), new THREE.Vector3(-170, 5.5, -170), new THREE.Vector3(-60, 4.5, -230)]));
  const EXPRESS = roads.length - 1;
  const CARS = 360;
  const carPos = new Float32Array(CARS * 3), carCol = new Float32Array(CARS * 3);
  const cars = [];
  for (let i = 0; i < CARS; i++) {
    const r = i % roads.length, dir = rnd() < 0.5 ? 1 : -1;
    cars.push({ r, t: rnd(), v: dir * R(0.006, 0.014) * (r === EXPRESS ? 0.5 : 1), lane: dir });
    const white = dir > 0;
    carCol.set(white ? [1, 0.95, 0.85] : [1, 0.12, 0.08], i * 3);
  }
  const carGeo = new THREE.BufferGeometry();
  carGeo.setAttribute('position', new THREE.BufferAttribute(carPos, 3).setUsage(THREE.DynamicDrawUsage));
  carGeo.setAttribute('color', new THREE.BufferAttribute(carCol, 3));
  const carPts = new THREE.Points(carGeo, new THREE.PointsMaterial({ size: 0.38, vertexColors: true }));
  carPts.frustumCulled = false;
  root.add(carPts);
  // streetlights along the expressway
  const ex = roads[EXPRESS].getSpacedPoints(120).map(p => [p.x, p.y + 1.4, p.z]).flat();
  const exGeo = new THREE.BufferGeometry(); exGeo.setAttribute('position', new THREE.Float32BufferAttribute(ex, 3));
  root.add(new THREE.Points(exGeo, new THREE.PointsMaterial({ color: '#ffb766', size: 0.5 })));
  const deck = new THREE.Mesh(new THREE.TubeGeometry(roads[EXPRESS], 160, 0.6, 4), new THREE.MeshStandardMaterial({ color: '#17191d', emissive: '#3a2a1a', emissiveIntensity: 0.4 }));
  root.add(deck);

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
        gl_FragColor = vec4(vec3(0.42,0.36,0.33), smoothstep(0.35, 0.85, m) * edge * 0.16);
      }`,
  }));
  mist.rotation.x = -Math.PI / 2; mist.position.set(0, 1.2, 40);
  root.add(mist);

  return {
    root,
    update(t, dt) {
      mist.material.uniforms.time.value = t;
      const p = new THREE.Vector3();
      for (let i = 0; i < CARS; i++) {
        const c = cars[i];
        c.t = (c.t + c.v * dt + 1) % 1;
        roads[c.r].getPointAt(c.t, p);
        carPos[i * 3] = p.x; carPos[i * 3 + 1] = p.y; carPos[i * 3 + 2] = p.z + c.lane * 0.5;
      }
      carGeo.attributes.position.needsUpdate = true;
    },
  };
}

export function createForeground() {
  // the old promenade railing is gone: the opening view now stands in Merlion Park itself
  return { group: null, place() {}, update() {} };
}
