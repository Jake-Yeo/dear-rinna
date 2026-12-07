// Trees and street furniture, built low-poly so they read clearly as pixel art.
// Rain trees: the wide umbrella canopies that line every Singapore waterfront, lit warm from below.
// Palms along the promenades, and lamp posts with a bright head.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let S = 4242;
const rnd = () => ((S = (S * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);

function paint(geo, fn) {
  const p = geo.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(c, p.getX(i), p.getY(i), p.getZ(i)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  for (const k of ['normal', 'uv']) if (geo.attributes[k]) geo.deleteAttribute(k);   // flat-shaded: normals come from the faces
  return geo;
}

// one rain tree, about 4 units across and 3 tall (20 m × 15 m); flat top, wide skirt, a few limbs
function rainTreeGeo(seed) {
  S = seed;
  const parts = [];
  const dark = new THREE.Color('#16301f'), mid = new THREE.Color('#2a5233'), lit = new THREE.Color('#c98d64'), warm = new THREE.Color('#6e4a2a');
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + R(-0.3, 0.3), r = i === 0 ? 0 : R(0.9, 1.6);
    const b = new THREE.IcosahedronGeometry(R(0.75, 1.05), 0);
    b.scale(1.15, R(0.5, 0.65), 1.15);
    b.translate(Math.cos(a) * r, 2.6 + R(-0.15, 0.25) - r * 0.12, Math.sin(a) * r);
    parts.push(paint(b, (c, x, y) => {
      const up = THREE.MathUtils.clamp((y - 2.3) / 0.9, 0, 1);
      c.copy(warm).lerp(lit, 0.15 + 0.25 * (1 - up)).lerp(mid, up * 0.85).lerp(dark, Math.max(0, up - 0.6));
      // leafy speckle
      const s = Math.sin(x * 12.9 + y * 7.1) * Math.sin(y * 9.3 + x * 3.7);
      c.multiplyScalar(0.85 + 0.3 * (s > 0.2 ? 1 : 0));
    }));
  }
  const trunk = new THREE.CylinderGeometry(0.12, 0.2, 2.3, 5).toNonIndexed(); trunk.translate(0, 1.15, 0);
  parts.push(paint(trunk, c => c.set('#3a2a20')));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + R(0, 1), limb = new THREE.CylinderGeometry(0.05, 0.09, 1.5, 4).toNonIndexed();
    limb.translate(0, 0.75, 0); limb.rotateZ(0.9); limb.rotateY(a); limb.translate(0, 1.8, 0);
    parts.push(paint(limb, c => c.set('#3a2a20')));
  }
  return mergeGeometries(parts);
}

function palmGeo(seed) {
  S = seed;
  const parts = [];
  const h = 2.4, lean = R(-0.25, 0.25);
  const trunk = new THREE.CylinderGeometry(0.06, 0.1, h, 5, 3).toNonIndexed();
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) { const y = tp.getY(i) + h / 2; tp.setX(i, tp.getX(i) + lean * (y / h) ** 2); }
  trunk.translate(0, h / 2, 0);
  parts.push(paint(trunk, (c, x, y) => c.set(Math.floor(y * 4) % 2 ? '#4a3a30' : '#3a2c24')));
  const top = new THREE.Vector3(lean, h, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + R(-0.2, 0.2), L = R(1.0, 1.35), droop = R(0.45, 0.8);
    const pos = [];
    const pt = s => new THREE.Vector3(top.x + Math.cos(a) * L * s, top.y + Math.sin(s * Math.PI * 0.6) * 0.25 - s * s * droop, top.z + Math.sin(a) * L * s);
    const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    for (let k = 0; k < 6; k++) {
      const s0 = k / 6, s1 = (k + 1) / 6, w0 = 0.32 * Math.sin(Math.PI * Math.min(1, s0 + 0.15)), w1 = 0.32 * Math.sin(Math.PI * Math.min(1, s1 + 0.15));
      const p0 = pt(s0), p1 = pt(s1);
      const a0 = p0.clone().addScaledVector(side, w0).add(new THREE.Vector3(0, -w0 * 0.5, 0)), b0 = p0.clone().addScaledVector(side, -w0).add(new THREE.Vector3(0, -w0 * 0.5, 0));
      const a1 = p1.clone().addScaledVector(side, w1).add(new THREE.Vector3(0, -w1 * 0.5, 0)), b1 = p1.clone().addScaledVector(side, -w1).add(new THREE.Vector3(0, -w1 * 0.5, 0));
      for (const v of [p0, a0, a1, p0, a1, p1, p0, p1, b1, p0, b1, b0]) pos.push(v.x, v.y, v.z);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    parts.push(paint(fg, (c, x, y) => c.set('#1f3d26').lerp(new THREE.Color('#5a7a3a'), THREE.MathUtils.clamp((y - h + 0.6) / 0.8, 0, 1) * 0.6)));
  }
  return mergeGeometries(parts);
}

const MAT = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, emissive: '#0d0f12' });

function instances(geos, list, mat) {
  const g = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // A bound per stretch of shore lets both cameras skip trees outside their own frusta.
  const cellSize = 64;   // scene units
  geos.forEach((geometry, gi) => {
    // Index the shared mesh at machine precision so each instance reuses its vertices.
    const geo = mergeVertices(geometry, Number.EPSILON);
    const cells = new Map();
    for (let i = gi; i < list.length; i += geos.length) {
      const [x, , z] = list[i];
      const key = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
    for (const indices of cells.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, indices.length);
      indices.forEach((sourceIndex, i) => {
        const [x, y, z, sc = 1, rot = 0] = list[sourceIndex];
        const heightVariant = Math.floor(sourceIndex / geos.length) % 3;
        m.compose(v.set(x, y, z), q.setFromAxisAngle(up, rot), s.set(sc, sc * (0.9 + heightVariant * 0.08), sc));
        mesh.setMatrixAt(i, m);
      });
      g.add(mesh);
    }
  });
  return g;
}

// list: [x, y, z, scale?, rotation?]
export function rainTrees(list) { return instances([rainTreeGeo(11), rainTreeGeo(27), rainTreeGeo(53)], list.map(t => [t[0], t[1], t[2], t[3] ?? R(0.8, 1.15), t[4] ?? R(0, 6.3)]), MAT()); }
export function palms(list) { return instances([palmGeo(7), palmGeo(19)], list.map(t => [t[0], t[1], t[2], t[3] ?? R(0.85, 1.2), t[4] ?? R(0, 6.3)]), MAT()); }

// lamp posts: dark pole, warm head; plus a soft pool of light on the paving below
export function lamps(list, { h = 1.4, color = '#ffd9a0' } = {}) {
  const g = new THREE.Group();
  const poles = [], heads = [];
  for (const [x, y, z] of list) { poles.push(x, y, z, x, y + h, z); heads.push(x, y + h + 0.05, z); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(poles, 3));
  g.add(new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: '#2e2a4f' })));
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(heads, 3));
  g.add(new THREE.Points(hg, new THREE.PointsMaterial({ color, size: 0.32 })));
  return g;
}

// points spaced along a polyline of [x, z], offset sideways (positive = left of travel direction)
export function along(pts, step, offset = 0, jitter = 0) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (let d = 0; d < L; d += step) {
      const t = d / L;
      out.push([ax + (bx - ax) * t + nx * offset + R(-jitter, jitter), az + (bz - az) * t + nz * offset + R(-jitter, jitter)]);
    }
  }
  return out;
}
