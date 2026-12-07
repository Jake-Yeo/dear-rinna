// The land around Marina Bay: embankments, waterfront promenades, trees, lamps, traffic,
// a foreground promenade with palms, and a low mist over the water.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rainTrees, palms, lamps, along } from './flora.js';

let S = 777;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

// The whole shoreline of Marina Bay as one loop (x, z): west shore from the Merlion south past
// Clifford Pier to MBFC, along Marina Boulevard, MBS's Event Plaza, the ArtScience promontory,
// the Helix landing, the Esplanade, and back round the river mouth to the Merlion.
export const BAY = [
  [-77, 122], [-70, 127], [-62, 133], [-50, 140], [-32, 146], [-8, 151], [24, 153], [60, 151], [96, 145], [124, 134], [138, 116],
  [136, 88], [126, 60], [112, 34], [96, 16], [80, 4], [66, -2], [56, 2], [42, 6], [24, 7], [0, 7.5], [-24, 7], [-31, 6],
  [-36, 10], [-40, 15], [-46, 13], [-50, 8], [-58, 10], [-80, 22], [-96, 32], [-108, 40], [-118, 56], [-124, 76], [-126, 96],
  [-122, 112], [-110, 124], [-96, 130], [-86, 128],
];
const FAR_SHORE = BAY;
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
  const LOOP = [...BAY].reverse();   // land on the right of travel
  const outline = smoothOutline(LOOP, 1.5, true);

  // ── land behind the far shore: one big plane with the bay cut out of it
  const shape = new THREE.Shape();
  // land stops ~1.3 km out, so the open sea of the Singapore Strait shows at the horizon
  shape.moveTo(-1200, 260); shape.lineTo(-1200, -1200); shape.lineTo(1200, -1200); shape.lineTo(1200, 260); shape.lineTo(-1200, 260);
  const hole = new THREE.Path();
  hole.moveTo(outline[0].x, -outline[0].z);
  outline.forEach(p => hole.lineTo(p.x, -p.z));
  hole.lineTo(outline[0].x, -outline[0].z);
  shape.holes.push(hole);
  const landGeo = new THREE.ShapeGeometry(shape, 1);
  landGeo.rotateX(-Math.PI / 2);
  const land = new THREE.Mesh(landGeo, new THREE.MeshStandardMaterial({ color: '#0c0e11', roughness: 0.95, emissive: '#ffffff', emissiveMap: lightPoolTexture(), emissiveIntensity: 0.22 }));
  land.position.y = LAND_Y;
  root.add(land);

  // ── embankment wall along the far shore, catching the promenade light
  const wallPos = [], wallUv = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    wallPos.push(a.x, -0.4, a.z, b.x, -0.4, b.z, b.x, LAND_Y, b.z, a.x, -0.4, a.z, b.x, LAND_Y, b.z, a.x, LAND_Y, a.z);
    wallUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.computeVertexNormals();
  root.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ color: '#6d665c', roughness: 0.8, emissive: '#c79a6a', emissiveIntensity: 0.32, side: THREE.DoubleSide })));
  // a thin bright line where the promenade edge catches the lamps
  root.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outline.map(p => new THREE.Vector3(p.x, LAND_Y + 0.02, p.z))), new THREE.LineBasicMaterial({ color: '#e9c896', transparent: true, opacity: 0.6 })));

  // ── promenade lamps, rain trees set back from the edge, palms along the MBS promenade
  const loop2 = outline.map(p => [p.x, p.z]); loop2.push(loop2[0]);
  const nearMerlion = (x, z) => Math.hypot(x + 78, z - 121) < 16;
  const mbsFront = (x, z) => x > -36 && x < 62 && z > -14 && z < 9;
  root.add(lamps(along(loop2, 3.2, -1.1).filter(([x, z]) => !nearMerlion(x, z)).map(([x, z]) => [x, LAND_Y, z])));
  const rt = along(loop2, 5.5, -5, 1.2).filter(([x, z]) => !mbsFront(x, z) && !nearMerlion(x, z) && !(x < -30 && x > -56 && z < 20 && z > -2) && rnd() < 0.8);
  // parks: behind the Merlion, the Esplanade waterfront, Bayfront and the Gardens around the grove
  for (let i = 0; i < 40; i++) rt.push([R(-100, -84), R(126, 150)]);
  for (let i = 0; i < 40; i++) rt.push([R(-150, -128), R(36, 80)]);
  for (let i = 0; i < 160; i++) { const x = R(-40, 110), z = R(-150, -30); if (Math.hypot(x - 14, z + 86) < 16 || (x > 38 && x < 72 && z > -100 && z < -74)) continue; rt.push([x, z]); }
  for (let i = 0; i < 40; i++) rt.push([R(-90, -60), R(-40, 0)]);
  root.add(rainTrees(rt.map(([x, z]) => [x, LAND_Y, z])));
  const pl = [];
  for (let x = -30; x < 60; x += 3.1) pl.push([x, LAND_Y, 5.4 + (Math.round(x) % 2) * 0.3]);
  for (let x = -26; x < 58; x += 6.2) pl.push([x + 1.5, LAND_Y, 1.0]);
  root.add(palms(pl));
  root.add(lamps(pl.filter((_, i) => i % 2).map(([x, y, z]) => [x + 1.5, y, z - 0.6]), { h: 1.1 }));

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
  roads.push(roadFrom(BAY.slice(9, 18).reverse(), 16));                   // Marina Boulevard
  roads.push(roadFrom(BAY.slice(29, 36).reverse(), 14));                  // Raffles Avenue
  roads.push(roadFrom(BAY.slice(1, 10).reverse(), 12));                   // Collyer Quay, past The Fullerton
  roads.push(roadFrom([[-60, -120], [0, -128], [60, -122], [140, -110]], 0, 0.9));   // Bayfront Avenue behind MBS
  // an elevated expressway far to the left, like the Benjamin Sheares Bridge
  roads.push(new THREE.CatmullRomCurve3([new THREE.Vector3(-460, 4.5, -260), new THREE.Vector3(-300, 5.5, -200), new THREE.Vector3(-170, 5.5, -170), new THREE.Vector3(-60, 4.5, -230)]));
  const CARS = 360;
  const carPos = new Float32Array(CARS * 3), carCol = new Float32Array(CARS * 3);
  const cars = [];
  for (let i = 0; i < CARS; i++) {
    const r = i % roads.length, dir = rnd() < 0.5 ? 1 : -1;
    cars.push({ r, t: rnd(), v: dir * R(0.006, 0.014) * (r === 4 ? 0.5 : 1), lane: dir });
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
  const ex = roads[4].getSpacedPoints(120).map(p => [p.x, p.y + 1.4, p.z]).flat();
  const exGeo = new THREE.BufferGeometry(); exGeo.setAttribute('position', new THREE.Float32BufferAttribute(ex, 3));
  root.add(new THREE.Points(exGeo, new THREE.PointsMaterial({ color: '#ffb766', size: 0.5 })));
  const deck = new THREE.Mesh(new THREE.TubeGeometry(roads[4], 160, 0.6, 4), new THREE.MeshStandardMaterial({ color: '#17191d', emissive: '#3a2a1a', emissiveIntensity: 0.4 }));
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
