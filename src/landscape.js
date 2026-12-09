import * as THREE from 'three';

// A shallow, graded park surface around the Grove. The waterfront, clearings and streets
// stay at their engineered elevations. Heights between those constraints are simulated.
export function gardenTerrain(canPlant, grove) {
  const [cx, cz] = grove,
    step = 2,
    nx = 76,
    nz = 59;
  const x0 = cx - 70,
    z0 = cz - 78;
  const field = new Float32Array(nx * nz),
    heights = new Float32Array(field.length);
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const x = x0 + i * step,
        z = z0 + j * step;
      if (Math.hypot(x - cx, z - cz) > 21 && canPlant(x, z)) field[j * nx + i] = 15;
    }
  // Distance to the nearest fixed edge, so banks meet the paths without a cliff.
  for (const direction of [1, -1])
    for (let jj = 1; jj < nz - 1; jj++)
      for (let ii = 1; ii < nx - 1; ii++) {
        const j = direction === 1 ? jj : nz - 1 - jj,
          i = direction === 1 ? ii : nx - 1 - ii;
        const k = j * nx + i;
        field[k] = Math.min(
          field[k],
          field[k - direction] + step,
          field[k - nx * direction] + step,
          field[k - (nx + 1) * direction] + step * Math.SQRT2,
          field[k - (nx - 1) * direction] + step * Math.SQRT2,
        );
      }
  const pos = [],
    colors = [],
    indices = [];
  const shade = new THREE.Color();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = x0 + i * step,
        z = z0 + j * step;
      const rolling = 0.51 + 0.26 * Math.sin(x * 0.09 + z * 0.05) + 0.2 * Math.sin(z * 0.14 - x * 0.03);
      const h = (heights[k] = rolling * THREE.MathUtils.smoothstep(field[k], 2.1, 13));
      pos.push(x, 0.745 + h, z);
      shade.set('#141c14').multiplyScalar(0.7 + rolling * 0.5);   // dark night turf, as the lawns
      colors.push(shade.r, shade.g, shade.b);
      if (i && j && Math.max(h, heights[k - 1], heights[k - nx], heights[k - nx - 1]) > 0.005)
        indices.push(k - nx - 1, k - 1, k, k - nx - 1, k, k - nx);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, emissive: '#020302' }),
  );
  mesh.name = 'Bay South planted slopes';
  function height(x, z) {
    const u = (x - x0) / step,
      v = (z - z0) / step,
      i = Math.floor(u),
      j = Math.floor(v);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return 0.75;
    const k = j * nx + i,
      a = u - i,
      b = v - j;
    const h =
      heights[k] * (1 - Math.max(a, b)) +
      heights[k + nx + 1] * Math.min(a, b) +
      (a > b ? heights[k + 1] : heights[k + nx]) * Math.abs(a - b);
    return Math.max(0.75, 0.745 + h);
  }
  return { mesh, height };
}
