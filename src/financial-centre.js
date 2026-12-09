import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { curtainWall } from './glass.js';
import landscape from './data/landscape.json';

// KPF's chamfered glass elevations and projecting horizontal sunshades. All three
// footprints come from OSM; architectural heights are CTBUH's, floors are MBFC's.
const specs = [
  [186.1, 33, 0.42],
  [245, 50, 0.61],
  [240, 46, 0.54],
];
const rings = landscape.mbfc.map((flat) => {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return THREE.ShapeUtils.isClockWise(pts) ? pts.reverse() : pts;
});

export function financialTowerAt(x, z) {
  return rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  });
}

export function financialCentre(scale, maps) {
  const group = new THREE.Group();
  group.name = 'Marina Bay Financial Centre';
  const shades = [],
    screens = [],
    roofParts = [],
    ribs = [];
  const screenMat = new THREE.MeshStandardMaterial({
    color: '#748997',
    metalness: 0.62,
    roughness: 0.28,
    emissive: '#445665',
    emissiveIntensity: 0.42,
    side: THREE.DoubleSide,
  });
  for (const [i, points] of rings.entries()) {
    const [metres, floors, lit] = specs[i],
      base = 0.75,
      peak = base + metres / scale;
    const eave = peak - (i === 1 ? 3 : 2.35),
      floorH = (eave - base) / floors;
    const low = Math.min(...points.map((p) => p.x)),
      high = Math.max(...points.map((p) => p.x));
    const crownY = (p) =>
      eave + 0.24 + ((peak - eave - 0.24) * (i === 1 ? high - p.x : p.x - low)) / (high - low);
    const outline = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.y)));
    const g = new THREE.ExtrudeGeometry(outline, { depth: eave - base, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    g.translate(0, base, 0);
    const attr = (value) =>
      new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(value), 1);
    g.setAttribute('bseed', attr(42 + i * 31));
    g.setAttribute('bbase', attr(base));
    const material = curtainWall({
      kind: 'office',
      cell: [0.55, floorH],
      lit,
      warm: 0.21,
      intensity: 1.05,
      city: true,
      maps,
    });
    group.add(new THREE.Mesh(g, material));
    for (let j = 0; j < points.length; j++) {
      const a = points[j],
        b = points[(j + 1) % points.length],
        dx = b.x - a.x,
        dz = b.y - a.y,
        len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const nx = dz / len,
        nz = -dx / len,
        angle = -Math.atan2(dz, dx);
      for (let f = 2; f <= floors; f++) {
        const blade = new THREE.BoxGeometry(len + 0.03, 0.019, 0.096);
        blade.rotateY(angle);
        blade.translate((a.x + b.x) / 2 + nx * 0.045, base + f * floorH, (a.y + b.y) / 2 + nz * 0.045);
        shades.push(blade);
      }
      const panel = new THREE.BufferGeometry();
      const v = [
        a.x,
        eave,
        a.y,
        b.x,
        crownY(b),
        b.y,
        b.x,
        eave,
        b.y,
        a.x,
        eave,
        a.y,
        a.x,
        crownY(a),
        a.y,
        b.x,
        crownY(b),
        b.y,
      ];
      panel.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      panel.computeVertexNormals();
      screens.push(panel);
      // Vertical fins stop at the rake of the roof; their spacing stays constant in metres.
      const count = Math.max(1, Math.round(len / 0.43));
      for (let k = 0; k < count; k++) {
        const q = a.clone().lerp(b, k / count),
          h = crownY(q) - eave;
        ribs.push(
          new THREE.BoxGeometry(0.029, h, 0.064)
            .rotateY(angle)
            .translate(q.x + nx * 0.035, eave + h / 2, q.y + nz * 0.035),
        );
      }
    }
    const pos = [];
    for (const tri of THREE.ShapeUtils.triangulateShape(points, [])) {
      for (const j of [...tri].reverse()) {
        const p = points[j];
        pos.push(p.x, crownY(p), p.y);
      }
    }
    const roof = new THREE.BufferGeometry();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roof.computeVertexNormals();
    roofParts.push(roof);
  }
  group.add(new THREE.Mesh(mergeGeometries([...screens, ...roofParts]), screenMat));
  group.add(
    new THREE.Mesh(
      mergeGeometries(shades),
      new THREE.MeshStandardMaterial({
        color: '#82959e',
        metalness: 0.52,
        roughness: 0.38,
        emissive: '#526574',
        emissiveIntensity: 0.085,
      }),
    ),
  );
  group.add(new THREE.Mesh(mergeGeometries(ribs), screenMat));
  return group;
}
