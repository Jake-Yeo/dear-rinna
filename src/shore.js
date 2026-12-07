// The land around Marina Bay: embankments, waterfront promenades, trees, lamps, traffic,
// a foreground promenade with palms, and a low mist over the water.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let S = 777;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

// Outline of the bay's far side (x, z), going left → right. Water is on the camera side of this line.
const FAR_SHORE = [
  [-260, 40], [-200, 52], [-160, 58], [-130, 46], [-108, 40], [-96, 32],   // Marina Centre / Esplanade side
  [-58, 10], [-50, 8], [-46, 13], [-40, 15], [-36, 10], [-31, 6],         // Helix Bridge landing, ArtScience promontory
  [-24, 7], [0, 7.5], [24, 7], [42, 6],                                      // MBS Event Plaza promenade
  [56, 2], [66, -2], [80, 4], [96, 16], [112, 34], [126, 60], [140, 90], [160, 130], [190, 170], [260, 200], // Marina Boulevard curving towards us
];
const LAND_Y = 0.75;

function smoothOutline(pts, step = 1.5) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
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
  const outline = smoothOutline(FAR_SHORE);

  // ── land behind the far shore: one big plane with the bay cut out of it
  const shape = new THREE.Shape();
  // land stops ~1.3 km out, so the open sea of the Singapore Strait shows at the horizon
  shape.moveTo(-1200, 260); shape.lineTo(-1200, -1200); shape.lineTo(1200, -1200); shape.lineTo(1200, 260); shape.lineTo(-1200, 260);
  const hole = new THREE.Path();
  hole.moveTo(outline[0].x, -outline[0].z);
  outline.forEach(p => hole.lineTo(p.x, -p.z));
  hole.lineTo(380, -1150); hole.lineTo(-380, -1150);   // open water all the way back towards the viewer
  hole.lineTo(outline[0].x, -outline[0].z);
  shape.holes.push(hole);
  const landGeo = new THREE.ShapeGeometry(shape, 1);
  landGeo.rotateX(-Math.PI / 2);
  const land = new THREE.Mesh(landGeo, new THREE.MeshStandardMaterial({ color: '#0c0e11', roughness: 0.95, emissive: '#ffffff', emissiveMap: lightPoolTexture(), emissiveIntensity: 0.22 }));
  land.position.y = LAND_Y;
  root.add(land);

  // ── embankment wall along the far shore, catching the promenade light
  const wallPos = [], wallUv = [];
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i], b = outline[i + 1];
    wallPos.push(a.x, -0.4, a.z, b.x, -0.4, b.z, b.x, LAND_Y, b.z, a.x, -0.4, a.z, b.x, LAND_Y, b.z, a.x, LAND_Y, a.z);
    wallUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.computeVertexNormals();
  root.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ color: '#6d665c', roughness: 0.8, emissive: '#c79a6a', emissiveIntensity: 0.32, side: THREE.DoubleSide })));
  // a thin bright line where the promenade edge catches the lamps
  root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outline.map(p => new THREE.Vector3(p.x, LAND_Y + 0.02, p.z))), new THREE.LineBasicMaterial({ color: '#e9c896', transparent: true, opacity: 0.6 })));

  // ── promenade lamps (warm), set back a little from the edge
  const lamps = [], lampGlow = [];
  for (let i = 0; i < outline.length - 1; i += 2) {
    const a = outline[i], b = outline[i + 1];
    const nx = -(b.z - a.z), nz = b.x - a.x, l = Math.hypot(nx, nz) || 1;
    lamps.push(a.x - nx / l * 1.2, LAND_Y + 1.1, a.z - nz / l * 1.2);
  }
  const lampGeo = new THREE.BufferGeometry(); lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  root.add(new THREE.Points(lampGeo, new THREE.PointsMaterial({ color: '#ffd29a', size: 0.42 })));

  // ── trees lining the promenades: dark canopies lit warm from below
  const treeGeo = new THREE.IcosahedronGeometry(1, 1);
  const tCol = new THREE.Color();
  const pos = treeGeo.attributes.position, cols = [];
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); tCol.setRGB(0.10, 0.13, 0.08).lerp(new THREE.Color(0.55, 0.38, 0.18), Math.max(0, -y) * 0.7); cols.push(tCol.r, tCol.g, tCol.b); }
  treeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#3a2612', emissiveIntensity: 0.25 });
  const trees = [];
  for (let i = 0; i < outline.length - 1; i++) {
    if (rnd() < 0.45) continue;
    const a = outline[i], b = outline[i + 1];
    const nx = -(b.z - a.z), nz = b.x - a.x, l = Math.hypot(nx, nz) || 1;
    const back = R(3, 7);
    trees.push([a.x - nx / l * back + R(-0.6, 0.6), a.z - nz / l * back, R(1.0, 1.6)]);
  }
  const inst = new THREE.InstancedMesh(treeGeo, treeMat, trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  trees.forEach(([x, z, s], i) => { m.compose(new THREE.Vector3(x, LAND_Y + s * 1.6, z), q, new THREE.Vector3(s * 1.3, s, s * 1.3)); inst.setMatrixAt(i, m); });
  root.add(inst);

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
  roads.push(roadFrom(FAR_SHORE.slice(13, 26), 16));            // Marina Boulevard
  roads.push(roadFrom(FAR_SHORE.slice(0, 7), 14));              // Raffles Avenue
  roads.push(roadFrom([[-60, -120], [0, -128], [60, -122], [140, -110]], 0, 0.9));   // Bayfront Avenue behind MBS
  // an elevated expressway far to the left, like the Benjamin Sheares Bridge
  roads.push(new THREE.CatmullRomCurve3([new THREE.Vector3(-460, 4.5, -260), new THREE.Vector3(-300, 5.5, -200), new THREE.Vector3(-170, 5.5, -170), new THREE.Vector3(-60, 4.5, -230)]));
  const CARS = 360;
  const carPos = new Float32Array(CARS * 3), carCol = new Float32Array(CARS * 3);
  const cars = [];
  for (let i = 0; i < CARS; i++) {
    const r = i % roads.length, dir = rnd() < 0.5 ? 1 : -1;
    cars.push({ r, t: rnd(), v: dir * R(0.006, 0.014) * (r === 3 ? 0.5 : 1), lane: dir });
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
  const ex = roads[3].getSpacedPoints(120).map(p => [p.x, p.y + 1.4, p.z]).flat();
  const exGeo = new THREE.BufferGeometry(); exGeo.setAttribute('position', new THREE.Float32BufferAttribute(ex, 3));
  root.add(new THREE.Points(exGeo, new THREE.PointsMaterial({ color: '#ffb766', size: 0.5 })));
  const deck = new THREE.Mesh(new THREE.TubeGeometry(roads[3], 160, 0.6, 4), new THREE.MeshStandardMaterial({ color: '#17191d', emissive: '#3a2a1a', emissiveIntensity: 0.4 }));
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

// ── the foreground: you're standing on the promenade across the bay
function makePalm(h, lean) {
  const g = new THREE.Group();
  const trunkCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 0.4, h * 0.55, 0), new THREE.Vector3(lean, h, 0));
  const dark = new THREE.MeshStandardMaterial({ color: '#0a0b0c', roughness: 1, emissive: '#2a1a0e', emissiveIntensity: 0.25 });
  g.add(new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 16, 0.14, 6), dark));
  const top = trunkCurve.getPoint(1);
  const fronds = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + R(-0.2, 0.2), L = R(2.6, 3.6), droop = R(1.0, 1.9);
    const pts = [];
    for (let k = 0; k <= 8; k++) { const s = k / 8; pts.push(new THREE.Vector3(top.x + Math.cos(a) * L * s, top.y + Math.sin(s * Math.PI * 0.55) * 0.7 - s * s * droop, top.z + Math.sin(a) * L * s)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const pos = [];
    const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    for (let k = 1; k <= 26; k++) {
      const s = k / 26, p = curve.getPoint(s), tan = curve.getTangent(s);
      const len = 0.95 * Math.sin(Math.PI * Math.min(1, s * 0.95 + 0.1)) + 0.12;
      for (const sd of [-1, 1]) {
        const tip = p.clone().addScaledVector(side, sd * len).addScaledVector(tan, len * 0.45).add(new THREE.Vector3(0, -len * 0.55, 0));
        const b0 = p.clone().addScaledVector(tan, -0.05), b1 = p.clone().addScaledVector(tan, 0.07);
        pos.push(b0.x, b0.y, b0.z, b1.x, b1.y, b1.z, tip.x, tip.y, tip.z);
      }
    }
    // the rachis itself
    for (let k = 0; k < 16; k++) {
      const p0 = curve.getPoint(k / 16), p1 = curve.getPoint((k + 1) / 16);
      pos.push(p0.x, p0.y - 0.03, p0.z, p1.x, p1.y - 0.03, p1.z, p1.x, p1.y + 0.03, p1.z);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.computeVertexNormals();
    fronds.push(fg);
  }
  const fm = new THREE.Mesh(mergeGeometries(fronds), new THREE.MeshStandardMaterial({ color: '#0b0e0b', roughness: 1, side: THREE.DoubleSide, emissive: '#1c140c', emissiveIntensity: 0.3 }));
  g.add(fm);
  g.userData.fronds = fm;
  return g;
}

export function createForeground(scene) {
  const g = new THREE.Group(); scene.add(g);
  // promenade deck and railing running across the bottom of the view
  const deck = new THREE.Mesh(new THREE.BoxGeometry(400, 1.2, 10), new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.9, emissive: '#3b2a1a', emissiveIntensity: 0.25 }));
  deck.position.set(0, 0.2, 5); g.add(deck);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(400, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: '#7a6448' }));
  edge.position.set(0, 0.82, 0.02); g.add(edge);
  const rail = new THREE.Group();
  const railMat = new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.8, roughness: 0.4, envMapIntensity: 1.2 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 400, 6), railMat); top.rotation.z = Math.PI / 2; top.position.set(0, 1.9, 0.3); rail.add(top);
  const posts = [];
  for (let x = -200; x <= 200; x += 1.6) { const p = new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5); p.translate(x, 1.35, 0.3); posts.push(p); }
  rail.add(new THREE.Mesh(mergeGeometries(posts), railMat));
  g.add(rail);
  // two palms framing the view
  const p1 = makePalm(9, 1.2); p1.position.set(-11, 0.8, 3); p1.rotation.y = 0.3; g.add(p1);
  const p2 = makePalm(11, -1.6); p2.position.set(12, 0.8, 5); p2.rotation.y = 2.1; g.add(p2);
  return {
    group: g,
    place(camPos, aspect, fov) {
      g.position.set(camPos.x, 0, camPos.z - 9);
      const half = d => d * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect;
      if (aspect < 1) { p1.position.set(-half(26) * 1.12, 0.8, -17); p2.visible = false; }
      else { p1.position.set(-half(14) * 0.82, 0.8, -5); p2.position.set(half(16) * 0.86, 0.8, -7); p2.visible = true; }
    },
    update(t) {
      p1.userData.fronds.rotation.y = Math.sin(t * 0.7) * 0.015;
      p2.userData.fronds.rotation.y = Math.sin(t * 0.6 + 1) * 0.015;
    },
  };
}
