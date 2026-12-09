// ArtScience Museum. The end of each gallery is located by its two mapped
// fingertip corners. The tall western galleries crest above the low bay-facing fan.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import landscape from './data/landscape.json';
import map from './data/marina.json';

const centre = new THREE.Vector2(-35.9, 38.15);
const heights = [35, 35, 35, 35, 35, 60, 53, 47, 42, 37];
const profiles = landscape.museumFingers.map(([ax, az, bx, bz], i) => {
  const a = new THREE.Vector2(ax, az),
    b = new THREE.Vector2(bx, bz);
  const axis = a.clone().add(b).multiplyScalar(0.5).sub(centre);
  return { a, b, bearing: Math.atan2(axis.y, axis.x), radius: axis.length(), height: heights[i] / map.S };
});
const tau = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;
const ease = (t) => t * t * (3 - 2 * t);

function floodlights() {
  // Asymmetric washes from the pond rim. Projectors point up into the cladding.
  return [
    [-42.6, 46.1, -39, 7, 41, 1.1],
    [-32, 47.2, -34, 6, 42, 1.4],
    [-25.8, 37.5, -29.8, 5.6, 36, 1.15],
    [-34, 27.8, -35, 7.3, 32.5, 1.3],
    [-44.7, 32, -40, 8, 35, 1.55],
    [-47, 42.2, -41, 9.3, 39, 1.45],
  ];
}
function washed(material) {
  const lamps = floodlights();
  material.onBeforeCompile = (sh) => {
    sh.uniforms.spots = { value: lamps.map(([x, z]) => new THREE.Vector3(x, 1.08, z)) };
    sh.uniforms.aim = {
      value: lamps.map(([x, z, tx, ty, tz]) => new THREE.Vector3(tx - x, ty - 1.08, tz - z).normalize()),
    };
    sh.uniforms.power = { value: lamps.map((l) => l[5]) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 sitePos; varying vec3 siteNormal;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nsitePos=(modelMatrix*vec4(transformed,1.)).xyz; siteNormal=normalize(mat3(modelMatrix)*objectNormal);',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 sitePos; varying vec3 siteNormal; uniform vec3 spots[6],aim[6]; uniform float power[6];',
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 n=normalize(siteNormal);
        for(int i=0;i<6;i++){
          vec3 ray=spots[i]-sitePos; float d2=max(dot(ray,ray),.01); vec3 l=ray*inversesqrt(d2);
          float cone=smoothstep(.63,.96,dot(-l,aim[i]));
          vec3 tint=mix(vec3(.59,.74,1.),vec3(.97,.89,.78),float(i==1||i==3));
          reflectedLight.directDiffuse += diffuseColor.rgb*tint*(14.*power[i]*cone*max(dot(n,l),0.)/(d2+4.));
        }`,
      );
  };
  return material;
}

// One closed annular shell. Each meridian runs from the lower oculus rim,
// out across the underbelly, through the skylight, and back down the roof.
// Adjacent galleries share the valley position exactly.
export function museumShell() {
  const outer = [],
    roof = [],
    glazing = [],
    lower = [];
  const perFinger = 32,
    up = 20,
    count = profiles.length * perFinger;
  const sections = [],
    glazingBars = [];
  for (let k = 0; k < count; k++) {
    const i = Math.floor(k / perFinger),
      u = ((k % perFinger) / perFinger) * 2 - 1;
    const p = profiles[i],
      neighbour = profiles[(i + (u < 0 ? 9 : 1)) % 10];
    const sign = u < 0 ? -1 : 1,
      abs = Math.abs(u);
    const delta = ((neighbour.bearing - p.bearing + Math.PI * 3) % tau) - Math.PI;
    const valleyAngle = p.bearing + delta / 2;
    const valleyR = (p.radius + neighbour.radius) * 0.32;
    const valleyY = Math.min(p.height, neighbour.height) * 0.48;
    const valley = new THREE.Vector2(Math.cos(valleyAngle), Math.sin(valleyAngle)).multiplyScalar(valleyR);
    const edge = (u < 0 ? p.a : p.b).clone().sub(centre);
    const across = (THREE.MathUtils.clamp(u / 0.52, -1, 1) + 1) * 0.5;
    let end = p.a.clone().lerp(p.b, across).sub(centre);
    let crest = p.height + 0.1 * (1 - u * u);
    if (abs > 0.52) {
      const v = (abs - 0.52) / 0.48;
      end = edge.lerp(valley, v);
      crest = lerp(p.height + 0.1 * (1 - 0.52 * 0.52), valleyY, ease(v));
    }
    const baseAngle = p.bearing + (abs * delta) / 2;
    const direction = new THREE.Vector2(Math.cos(baseAngle), Math.sin(baseAngle));
    const meridian = (t, inside) => {
      const r0 = inside ? 0.77 : 1.38;
      const foot = direction.clone().multiplyScalar(r0);
      const target = end.clone();
      if (inside) target.addScaledVector(end.clone().normalize(), -0.7);
      const radial = inside ? Math.pow(t, 0.91) : Math.sin((t * Math.PI) / 2);
      const xy = foot.lerp(target, radial).add(centre);
      const y = inside ? lerp(3.72, crest + 0.13, Math.pow(t, 1.5)) : lerp(1.65, crest, t);
      return new THREE.Vector3(xy.x, 0.75 + y, xy.y);
    };
    sections.push({
      outside: Array.from({ length: up + 1 }, (_, j) => meridian(j / up, false)),
      inside: Array.from({ length: up + 1 }, (_, j) => meridian(j / up, true)),
      glazed: abs < 0.52,
    });
  }
  // Mullions run across the skylights between the two actual shell edges.
  for (let i = 0; i < count; i++) {
    const local = i % perFinger;
    if (!sections[i].glazed || local % 4 !== 0) continue;
    const a = sections[i].outside[up],
      b = sections[i].inside[up],
      axis = b.clone().sub(a);
    const bar = new THREE.CylinderGeometry(0.012, 0.012, axis.length(), 6);
    bar.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()),
    );
    const mid = a.clone().lerp(b, 0.5);
    bar.translate(mid.x, mid.y + 0.009, mid.z);
    glazingBars.push(bar);
  }
  function sheet(a, b, reverse = false) {
    const pts = [],
      idx = [],
      cols = a[0].length;
    for (let k = 0; k < count; k++) for (const v of a[k]) pts.push(v.x, v.y, v.z);
    for (let k = 0; k < count; k++)
      for (let j = 0; j < cols - 1; j++) {
        const x = k * cols + j,
          y = ((k + 1) % count) * cols + j;
        if (reverse) idx.push(x, y, x + 1, y, y + 1, x + 1);
        else idx.push(x, x + 1, y, y, x + 1, y + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.push(g);
    return g;
  }
  sheet(
    sections.map((s) => s.outside),
    outer,
  );
  sheet(
    sections.map((s) => s.inside),
    roof,
    true,
  );
  const cap = sheet(
    sections.map((s) => [s.outside[up], s.inside[up]]),
    glazing,
  );
  // Keep the glass only on the flat tips; the valleys are clad metal.
  for (let k = 0; k < count; k++)
    cap.addGroup(k * 6, 6, sections[k].glazed && sections[(k + 1) % count].glazed ? 1 : 0);
  sheet(
    sections.map((s) => [s.inside[0], s.outside[0]]),
    lower,
  );
  return { skin: outer[0], roof: roof[0], cap, underside: lower[0], bars: mergeGeometries(glazingBars) };
}

export function artScienceMuseum() {
  const group = new THREE.Group();
  group.name = 'ArtScience Museum';
  const skin = washed(
    new THREE.MeshStandardMaterial({ color: '#f1efea', roughness: 0.34, metalness: 0.04 }),
  );
  const roof = washed(
    new THREE.MeshStandardMaterial({ color: '#abb3b5', roughness: 0.43, metalness: 0.22 }),
  );
  // At night the petals glow: lit white from below and within, brightest towards the fingertips
  skin.emissive = new THREE.Color('#e9eef6'); skin.emissiveIntensity = 0.16;
  const washSkin = skin.onBeforeCompile;
  skin.onBeforeCompile = (sh) => {
    washSkin(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= .25 + 1.1 * smoothstep(2.2, 11., sitePos.y);');
  };
  skin.customProgramCacheKey = () => 'lotusSkin';
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#405966',
    metalness: 0.27,
    roughness: 0.13,
    clearcoat: 0.65,
  });
  const geometry = museumShell();
  const part = (geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  part(geometry.skin, skin, 'Continuous exterior cladding');
  part(geometry.roof, roof, 'Rainwater collection roof');
  // A single geometry per material keeps the number of draw calls independent of panel count.
  const batches = [[], []],
    idx = geometry.cap.index.array;
  for (const g of geometry.cap.groups)
    for (let j = g.start; j < g.start + g.count; j++) batches[g.materialIndex].push(idx[j]);
  for (const [i, indices] of batches.entries()) {
    const g = geometry.cap.clone();
    g.clearGroups();
    g.setIndex(indices);
    part(g, i ? glass : skin, i ? 'Ten glazed fingertips' : 'Clad valley returns');
  }
  part(geometry.underside, roof, 'Oculus return');
  part(geometry.bars, roof, 'Skylight mullions');
  const legs = [];
  function column(a, b, r) {
    const g = new THREE.CylinderGeometry(r, r * 1.12, a.distanceTo(b), 10);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
    );
    const c = a.clone().lerp(b, 0.5);
    g.translate(c.x, c.y, c.z);
    legs.push(g);
  }
  const point = (a, r, y) => new THREE.Vector3(centre.x + Math.cos(a) * r, y, centre.y + Math.sin(a) * r);
  for (let i = 0; i < 10; i++) {
    const a = profiles[i].bearing;
    column(point(a + 0.14, 2.6, 0.78), point(a, 1.65, 2.8), 0.1);
    column(point(a, 1.12, 0.8), point(a + 0.6, 1.4, 2.53), 0.044);
    column(point(a, 1.12, 0.8), point(a - 0.6, 1.4, 2.53), 0.044);
  }
  part(
    mergeGeometries(legs),
    washed(new THREE.MeshStandardMaterial({ color: '#9faaa9', metalness: 0.36, roughness: 0.43 })),
    'Ten columns and central diagrid',
  );
  const lobbyMat = new THREE.MeshStandardMaterial({ color: '#58717a', metalness: 0.42, roughness: 0.19 });
  const drum = new THREE.CylinderGeometry(1.27, 1.54, 1.25, 60, 1, true);
  drum.translate(centre.x, 1.38, centre.y);
  part(drum, lobbyMat, 'Glazed atrium lobby');
  const baseRibs = [];
  for (let i = 0; i < 30; i++) {
    const a = (i * tau) / 30;
    const rib = new THREE.BoxGeometry(0.046, 1.22, 0.053);
    rib.rotateY(-a);
    rib.translate(centre.x + 1.43 * Math.cos(a), 1.4, centre.y + 1.43 * Math.sin(a));
    baseRibs.push(rib);
  }
  const canopyRing = landscape.museumEntrance,
    shape = [];
  for (let i = 0; i < canopyRing.length; i += 2)
    shape.push(new THREE.Vector2(canopyRing[i], -canopyRing[i + 1]));
  const canopy = new THREE.ExtrudeGeometry(new THREE.Shape(shape), { depth: 0.095, bevelEnabled: false });
  canopy.rotateX(-Math.PI / 2);
  const verts = canopy.attributes.position;
  for (let i = 0; i < verts.count; i++)
    verts.setY(i, verts.getY(i) + 1.83 + 0.12 * Math.cos((verts.getZ(i) - 38) * 0.75));
  canopy.computeVertexNormals();
  part(canopy, roof, 'Mapped entrance canopy');
  for (let i = 0; i < canopyRing.length; i += 6) {
    const post = new THREE.CylinderGeometry(0.046, 0.06, 1.06, 8);
    post.translate(canopyRing[i], 1.29, canopyRing[i + 1]);
    baseRibs.push(post);
  }
  part(
    mergeGeometries(baseRibs),
    new THREE.MeshStandardMaterial({ color: '#737f81', metalness: 0.38, roughness: 0.41 }),
    'Entrance canopy posts and glazing bars',
  );
  for (const ring of landscape.museumPonds) {
    const pts = [];
    for (let j = 0; j < ring.length; j += 2) pts.push(new THREE.Vector2(ring[j], -ring[j + 1]));
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.785, 0);
    const pond = part(
      geo,
      new THREE.MeshPhysicalMaterial({
        color: '#15282b',
        roughness: 0.09,
        metalness: 0.43,
        clearcoat: 0.7,
      }),
      'Lily pond',
    );
    pond.castShadow = false;
  }
  return group;
}
