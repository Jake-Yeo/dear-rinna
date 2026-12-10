// Night traffic on the real roads, and the bridges that carry them over the water.
// Every car is one point of light that the GPU moves along its road: each frame it works out how far along
// the car has got, finds that spot in a texture holding the road's points, and shows a headlight if the car
// is coming towards you or a tail light if it's going away. Singapore drives on the left.
// Road and bridge lines: OpenStreetMap contributors (ODbL), prepared by scripts/osm.py.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nearTraffic } from './vehicles.js';
import { crossingPaint, roadSurface } from './streets.js';
import { cityMaps } from './ground.js';
import { MAP } from './osmcity.js';

let seed = 99;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const LAND_Y = 0.75;

// per road class (0 expressway … 3 small street): cars per unit of lane, speed in units a second
const DENSITY = [1 / 3.2, 1 / 5, 1 / 8, 1 / 13, 1 / 26, 1 / 75];
const SPEED = [3.6, 2.6, 2.0, 1.5, 1.1, .68];
const SEGS = 256;   // longest road the search handles; longer ones are split

export function createTraffic(scene) {
  const root = new THREE.Group(); root.name = 'traffic'; scene.add(root);
  const roads = [];   // { pts: [[x,y,z,cum]], cls, lanes, one }
  for (const [cls, lanes, one, flat] of MAP.traffic || []) {
    const p = [];
    for (let i = 0, c = 0; i < flat.length; i += 3) {
      if (p.length) { const q = p[p.length - 1]; c += Math.hypot(flat[i] - q[0], flat[i + 1] - q[1], flat[i + 2] - q[2]); if (c - q[3] < 1e-3) continue; }
      p.push([flat[i], flat[i + 1], flat[i + 2], c]);
    }
    if (p.length < 2) continue;
    for (let s = 0; s < p.length - 1; s += SEGS - 1) {
      const part = p.slice(s, s + SEGS), c0 = part[0][3];
      roads.push({ pts: part.map(q => [q[0], q[1], q[2], q[3] - c0]), cls, lanes, one });
    }
  }

  // the roads' points, packed into a float texture
  const W = 2048, total = roads.reduce((n, r) => n + r.pts.length, 0), H = Math.max(1, Math.ceil(total / W));
  const tex = new Float32Array(W * H * 4);
  let at = 0;
  for (const r of roads) { r.start = at; for (const q of r.pts) { tex.set(q, at * 4); at++; } r.len = r.pts[r.pts.length - 1][3]; }
  const roadTex = new THREE.DataTexture(tex, W, H, THREE.RGBAFormat, THREE.FloatType);
  roadTex.needsUpdate = true;

  // the cars: which road, how far to the side, where along it, how fast (negative: the other way)
  const aRoad = [], aMove = [];
  for (const r of roads) {
    const perDir = r.one ? Math.min(3, r.lanes) : Math.min(2, Math.ceil(r.lanes / 2));
    const lanes = [];
    if (r.one) for (let k = 0; k < perDir; k++) lanes.push([(k - (perDir - 1) / 2) * 0.55, 1]);
    else for (let k = 0; k < perDir; k++) { lanes.push([0.32 + k * 0.5, 1]); lanes.push([-(0.32 + k * 0.5), -1]); }
    for (const [off, dir] of lanes) {
      const n = Math.max(r.len > 6 ? 1 : 0, Math.round(r.len * DENSITY[r.cls] * (0.6 + rnd() * 0.8)));
      for (let i = 0; i < n; i++) {
        aRoad.push(r.start, r.pts.length, r.len, off);
        aMove.push(rnd() * r.len, dir * SPEED[r.cls] * (0.8 + rnd() * 0.4), r.cls, rnd());
      }
    }
  }
  const updateCars = nearTraffic(root, roads, aRoad, aMove);
  const cars = aRoad.length / 4;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cars * 3), 3));
  geo.setAttribute('aRoad', new THREE.Float32BufferAttribute(aRoad, 4));
  geo.setAttribute('aMove', new THREE.Float32BufferAttribute(aMove, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e5);
  const mat = new THREE.ShaderMaterial({
    uniforms: { roads: { value: roadTex }, time: { value: 0 }, scale: { value: 400 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      precision highp float; precision highp sampler2D;
      uniform sampler2D roads; uniform float time, scale;
      attribute vec4 aRoad, aMove;
      varying vec3 vCol;
      vec4 node(int i) { return texelFetch(roads, ivec2(i % ${W}, i / ${W}), 0); }
      void main() {
        int start = int(aRoad.x), count = int(aRoad.y);
        float len = aRoad.z, s = mod(aMove.x + time * aMove.y, len);
        int lo = 0, hi = count - 1;
        for (int k = 0; k < 8; k++) { int mid = (lo + hi) / 2; if (node(start + mid).w <= s) lo = mid; else hi = mid; }
        vec4 a = node(start + lo), b = node(start + lo + 1);
        vec3 p = mix(a.xyz, b.xyz, clamp((s - a.w) / max(b.w - a.w, 1e-3), 0., 1.));
        vec2 d = normalize(b.xz - a.xz + 1e-5);
        p.xz += vec2(d.y, -d.x) * aRoad.w;            // to its lane (left of the road's direction)
        p.y += 0.12;
        vec2 travel = d * sign(aMove.y);
        vec2 toCam = cameraPosition.xz - p.xz;
        float facing = dot(travel, toCam / max(length(toCam), 1e-3));
        // coming towards you: warm white headlights; going away: red tail lights; side-on: dim
        vec3 head = vec3(1.0, 0.92, 0.74) * 1.25, tail = vec3(0.95, 0.03, 0.02);   // kept below 1 so the film tone-mapping leaves it red, not orange
        vCol = facing > 0. ? head * (0.35 + 0.65 * facing) : tail * (0.6 + 0.4 * -facing);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float px = 0.42 * scale * projectionMatrix[1][1] / -mv.z;
        vCol *= clamp(px, facing > 0. ? 0.25 : 0.5, 1.);                 // far away: fainter, not smaller than a pixel
        vCol *= 0.8 + 0.4 * fract(aMove.w * 7.3);     // not every car's lights are the same
        gl_PointSize = clamp(px, facing > 0. ? 1. : 1.5, 3.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol;
      void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(vCol * (1. - r * 2.6), 1.); }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 2;
  root.add(points);

  const { light, region } = cityMaps();
  root.add(roadSurface(light, region), crossingPaint());
  const bridges = makeBridges(); root.add(bridges);

  return {
    root,
    update(t, camera) { mat.uniforms.time.value = t; updateCars(t, camera); bridges.userData.update?.(t); },
    resize(h) { mat.uniforms.scale.value = h * 0.5; },
  };
}

// ── the bridges: a deck that follows the real line, piers down into the water, lights along the rails
function makeBridges() {
  const g = new THREE.Group(); g.name = 'bridges';
  const pos = [], idx = [], piers = [], rails = [], helix = [];
  const quad = (a, b, c, d) => { const n = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (const [kind, width, flat] of MAP.bridges || []) {
    const P = []; for (let i = 0; i < flat.length; i += 3) P.push(new THREE.Vector3(flat[i], flat[i + 1], flat[i + 2]));
    if (P.length < 2) continue;
    const w = width / 2, T = kind === 0 ? 0.35 : 0.22;
    const side = P.map((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      return new THREE.Vector3(dz / l, 0, -dx / l);
    });
    let run = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const L0 = P[i].clone().addScaledVector(side[i], w), R0 = P[i].clone().addScaledVector(side[i], -w);
      const L1 = P[i + 1].clone().addScaledVector(side[i + 1], w), R1 = P[i + 1].clone().addScaledVector(side[i + 1], -w);
      const dn = v => [v.x, v.y - T, v.z];
      quad([L0.x, L0.y, L0.z], [L1.x, L1.y, L1.z], [R1.x, R1.y, R1.z], [R0.x, R0.y, R0.z]);   // deck
      quad(dn(R0), dn(R1), dn(L1), dn(L0));                                                     // underside
      quad([L0.x, L0.y, L0.z], dn(L0), dn(L1), [L1.x, L1.y, L1.z]);                             // edges
      quad([R1.x, R1.y, R1.z], dn(R1), dn(R0), [R0.x, R0.y, R0.z]);
      const seg = P[i].distanceTo(P[i + 1]);
      // lights along both rails, and a pier every so often where it's over the water
      for (let u = 0; u < seg; u += kind === 0 ? 1.6 : 1.1) {
        const k = u / seg;
        for (const s of [w, -w]) {
          const p = P[i].clone().lerp(P[i + 1], k).addScaledVector(side[i], s);
          rails.push(p.x, p.y + (kind === 0 ? 0.35 : 0.22), p.z);
        }
      }
      run += seg;
      if (run > (kind === 0 ? 11 : 8) && P[i].y > LAND_Y + 0.6) {
        run = 0;
        piers.push([P[i].x, P[i].z, P[i].y - T, Math.max(0.3, width * 0.35), Math.atan2(side[i].x, side[i].z)]);
      }
    }
    // the Helix: two steel tubes wound round each other along the walkway (the outer, major helix and the
    // inner, minor one, half a turn apart), tied together by struts, lit along their length at night
    if (kind === 2) helix.push(new THREE.CatmullRomCurve3(P));
  }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dg.setIndex(idx); dg.computeVertexNormals();
  g.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#3a3c40', roughness: 0.8, metalness: 0.1, emissive: '#3b2a1a', emissiveIntensity: 0.35, side: THREE.DoubleSide })));
  if (piers.length) {
    const pg = new THREE.BoxGeometry(1, 1, 1); pg.translate(0, 0.5, 0);
    const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: '#4a4b4e', roughness: 0.9, emissive: '#22201c', emissiveIntensity: 0.4 }), piers.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    piers.forEach(([x, z, top, wd, rot], i) => { m.compose(new THREE.Vector3(x, -0.2, z), q.setFromEuler(e.set(0, rot, 0)), new THREE.Vector3(wd, top + 0.2, 0.35)); pm.setMatrixAt(i, m); });
    g.add(pm);
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rails, 3));
  g.add(new THREE.Points(rg, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.14 })));
  if (helix.length) {
    const tubes = [], struts = [], leds = [], ledsWarm = [];
    const at = (curve, L, sd, j) => {
      const t = Math.min(1, Math.max(0, sd / L)), p = curve.getPointAt(t), tg = curve.getTangentAt(t);
      const sx = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
      const a = sd * 4.2 + j * Math.PI, rr = j ? 0.68 : 0.9;   // a turn every 1.5 units (about 8 m)
      return new THREE.Vector3(p.x + sx.x * Math.cos(a) * rr, p.y + 0.6 + Math.sin(a) * rr, p.z + sx.z * Math.cos(a) * rr);
    };
    for (const curve of helix) {
      const L = curve.getLength(); if (L < 1) continue;
      for (let j = 0; j < 2; j++) {
        const pts = []; for (let sd = 0; sd <= L; sd += 0.09) pts.push(at(curve, L, sd, j));
        if (pts.length < 2) continue;
        tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, j ? 0.032 : 0.045, 5, false));
        for (let sd = 0; sd <= L; sd += 0.12) { const q = at(curve, L, sd, j); (j ? ledsWarm : leds).push(q.x, q.y, q.z); }
      }
      // struts: short rods from the major helix in to the minor one where they pass each other (at the same angle
      // round the walkway, so they never cross it)
      for (let sd = 0.4; sd < L - 0.2; sd += 0.19) {
        const a = at(curve, L, sd, 0), b = at(curve, L, sd - Math.PI / 4.2, 1), d = b.clone().sub(a), len = d.length();
        const c = new THREE.CylinderGeometry(0.02, 0.02, len, 4); c.translate(0, len / 2, 0);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate(a.x, a.y, a.z);
        struts.push(c);
      }
    }
    // steel lit by its own LEDs: in night photos the tubes glow a soft blue-white along the whole span
    const steel = new THREE.MeshStandardMaterial({ color: '#b9c6d6', metalness: 0.55, roughness: 0.35, emissive: '#6d8db8', emissiveIntensity: 0.8 });
    if (tubes.length) g.add(new THREE.Mesh(mergeGeometries(tubes), steel));
    if (struts.length) g.add(new THREE.Mesh(mergeGeometries(struts), steel));
    const pts = (a, color, size) => { const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); return new THREE.Points(hg, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.9, depthWrite: false })); };
    const cool = pts(leds, '#d8eeff', 0.12), warm = pts(ledsWarm, '#ffd6e8', 0.1);
    g.add(cool, warm);
    // the DNA letters along the walkway, lit at night: c and g in red, a and t in green (Arup's lighting scheme)
    const red = [], green = [];
    for (const curve of helix) {
      const L = curve.getLength();
      for (let sd = 1.2, k = 0; sd < L - 1; sd += 2.6, k++) {
        const t = sd / L, p = curve.getPointAt(t), tg = curve.getTangentAt(t), sx = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
        for (const s of [1, -1]) { const q = p.clone().addScaledVector(sx, s * 0.55).add(new THREE.Vector3(0, 0.05, 0)); (k % 2 ? green : red).push(q.x, q.y, q.z); }
      }
    }
    const R = pts(red, '#ff3a3a', 0.3), G = pts(green, '#3aff6a', 0.3);
    g.add(R, G);
    // the RGB tubes: a very slow drift of the cool white towards lavender and ice blue, with soft transitions
    const c0 = new THREE.Color('#d8eeff'), c1 = new THREE.Color('#e6d8ff'), c2 = new THREE.Color('#cfe8ff'), e0 = steel.emissive.clone(), e1 = new THREE.Color('#8c7cc8');
    g.userData.update = t => {
      const a = (Math.sin(t * 0.05) + 1) / 2, b = (Math.sin(t * 0.031 + 1.3) + 1) / 2;
      cool.material.color.copy(c0).lerp(c1, a * 0.7).lerp(c2, b * 0.4);
      steel.emissive.copy(e0).lerp(e1, a * 0.35);
      const pr = 0.8 + 0.2 * Math.sin(t * 0.6), pg = 0.8 + 0.2 * Math.sin(t * 0.6 + Math.PI);
      R.material.opacity = 0.9 * pr; G.material.opacity = 0.9 * pg;
    };
  }
  return g;
}
