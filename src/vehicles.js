// Nearby traffic shares the routes, phase and speed of the distant headlight sprites.
// Only the nearest vehicles get bodywork, glazing, wheels and separate head/tail lamps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const limit = 48,
  radius = 26;
export function nearTraffic(root, roads, roadAttrs, movement) {
  const batches = [];
  function batch(geo, mat) {
    const m = new THREE.InstancedMesh(geo, mat, limit);
    m.frustumCulled = false;
    m.count = 0;
    m.userData.noShadow = true;
    m.userData.noEnvCapture = true;
    root.add(m);
    batches.push(m);
    return m;
  }
  // Forward is +X. Cross-sections form a rounded nose, boot and swept windscreen.
  function shell(stations) {
    const pos = [],
      idx = [];
    for (const [x, w, low, high] of stations) {
      pos.push(
        x,
        low,
        -w * 0.92,
        x,
        low + 0.055,
        -w,
        x,
        high,
        -w * 0.84,
        x,
        high,
        w * 0.84,
        x,
        low + 0.055,
        w,
        x,
        low,
        w * 0.92,
      );
    }
    for (let i = 0; i < stations.length - 1; i++)
      for (let j = 0; j < 6; j++) {
        const a = i * 6 + j,
          b = i * 6 + ((j + 1) % 6);
        idx.push(a, a + 6, b, b, a + 6, b + 6);
      }
    for (const [i, rev] of [
      [0, true],
      [(stations.length - 1) * 6, false],
    ])
      for (let j = 1; j < 5; j++) idx.push(i, i + (rev ? j : j + 1), i + (rev ? j + 1 : j));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  const exterior = batch(
    shell([
      [-0.42, 0.14, 0.06, 0.17],
      [-0.34, 0.17, 0.045, 0.2],
      [0.15, 0.175, 0.045, 0.205],
      [0.36, 0.165, 0.055, 0.18],
      [0.43, 0.12, 0.07, 0.15],
    ]),
    new THREE.MeshStandardMaterial({
      color: '#b9bec3',
      roughness: 0.31,
      metalness: 0.4,
      emissive: '#171a20',
      side: THREE.DoubleSide,
    }),
  );
  batch(
    shell([
      [-0.29, 0.145, 0.175, 0.195],
      [-0.17, 0.14, 0.185, 0.294],
      [0.055, 0.14, 0.19, 0.295],
      [0.206, 0.145, 0.184, 0.198],
    ]),
    new THREE.MeshStandardMaterial({
      color: '#243843',
      roughness: 0.15,
      metalness: 0.5,
      emissive: '#374550',
      emissiveIntensity: 0.5,
      side: THREE.DoubleSide,
    }),
  );
  const tires = [],
    head = [],
    tail = [];
  for (const z of [-0.156, 0.156]) {
    for (const x of [-0.26, 0.265])
      tires.push(
        new THREE.CylinderGeometry(0.078, 0.078, 0.04, 12).rotateX(Math.PI / 2).translate(x, 0.079, z),
      );
    head.push(new THREE.BoxGeometry(0.03, 0.035, 0.076).translate(0.397, 0.145, z * 0.67));
    tail.push(new THREE.BoxGeometry(0.025, 0.035, 0.08).translate(-0.412, 0.15, z * 0.67));
  }
  batch(mergeGeometries(tires), new THREE.MeshStandardMaterial({ color: '#191b1e', roughness: 0.92 }));
  batch(
    mergeGeometries(head),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffefce').multiplyScalar(2.4) }),
  );
  batch(
    mergeGeometries(tail),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ef4d3f').multiplyScalar(1.4) }),
  );
  const paints = ['#a1a6ac', '#464a50', '#b8a57c', '#576476', '#974f45', '#ced0ce'].map(
    (c) => new THREE.Color(c),
  );
  const byStart = new Map(roads.map((r) => [r.start, r]));
  const buckets = new Map(),
    size = 32;
  const roadBounds = new Map();
  for (let i = 0; i < movement.length; i += 4) {
    const r = byStart.get(roadAttrs[i]);
    if (!roadBounds.has(r)) {
      const xs = r.pts.map((p) => p[0]),
        zs = r.pts.map((p) => p[2]);
      roadBounds.set(r, [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]);
    }
    const [x0, x1, z0, z1] = roadBounds.get(r);
    for (let x = Math.floor((x0 - radius) / size); x <= Math.floor((x1 + radius) / size); x++)
      for (let z = Math.floor((z0 - radius) / size); z <= Math.floor((z1 + radius) / size); z++) {
        const key = x + ',' + z;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(i);
      }
  }
  const transform = new THREE.Object3D();
  return (time, camera) => {
    const eye = camera.position,
      candidates = [];
    if (eye.y < radius + 6)
      for (const i of buckets.get(Math.floor(eye.x / size) + ',' + Math.floor(eye.z / size)) || []) {
        const r = byStart.get(roadAttrs[i]),
          s = THREE.MathUtils.euclideanModulo(movement[i] + time * movement[i + 1], r.len);
        let lo = 0,
          hi = r.pts.length - 1;
        while (hi - lo > 1) {
          const mid = (hi + lo) >> 1;
          if (r.pts[mid][3] <= s) lo = mid;
          else hi = mid;
        }
        const a = r.pts[lo],
          b = r.pts[hi],
          t = (s - a[3]) / (b[3] - a[3]),
          dx = b[0] - a[0],
          dz = b[2] - a[2],
          len = Math.hypot(dx, dz) || 1;
        const x = a[0] + dx * t + (dz / len) * roadAttrs[i + 3],
          z = a[2] + dz * t - (dx / len) * roadAttrs[i + 3],
          y = a[1] + (b[1] - a[1]) * t;
        const d = (x - eye.x) ** 2 + (z - eye.z) ** 2 + (y - eye.y) ** 2;
        if (d < radius * radius)
          candidates.push({
            d,
            i,
            x,
            z,
            y,
            heading: Math.atan2(-dz, dx) + (movement[i + 1] < 0 ? Math.PI : 0),
          });
      }
    candidates.sort((a, b) => a.d - b.d);
    const n = Math.min(limit, candidates.length);
    for (let j = 0; j < n; j++) {
      const c = candidates[j],
        seed = movement[c.i + 3];
      transform.position.set(c.x, c.y > 0.88 ? c.y + 0.01 : 0.78, c.z);
      transform.rotation.y = c.heading;
      transform.scale.set(.84 + seed*.34, seed>.68?1.22:.92, .94+seed*.12);
      transform.updateMatrix();
      for (const m of batches) m.setMatrixAt(j, transform.matrix);
      exterior.setColorAt(j, paints[Math.floor(seed * paints.length)]);
    }
    if (exterior.instanceColor) exterior.instanceColor.needsUpdate = true;
    for (const m of batches) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  };
}
