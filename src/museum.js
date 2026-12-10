// ArtScience Museum. The end of each gallery is located by its two mapped
// fingertip corners. The tall western galleries crest above the low bay-facing fan.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import landscape from './data/landscape.json';
import map from './data/marina.json';

const centre = new THREE.Vector2(-35.9, 38.15);
// (aerial photo: the petals step down in a spiral, from the tall western crescent all the way round to the lowest beside it)
const heights = [35, 33, 31.5, 30, 29, 60, 53, 47, 42, 38];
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
  const perFinger = 48,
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
    const valleyR = (p.radius + neighbour.radius) * 0.5 * 0.93;
    const valleyY = Math.min(p.height, neighbour.height) * 0.66;
    const valley = new THREE.Vector2(Math.cos(valleyAngle), Math.sin(valleyAngle)).multiplyScalar(valleyR);
    const edge = (u < 0 ? p.a : p.b).clone().sub(centre);
    const across = (THREE.MathUtils.clamp(u / 0.52, -1, 1) + 1) * 0.5;
    let end = p.a.clone().lerp(p.b, across).sub(centre);
    // (photos: each petal is cut off flat at the top, a broad skylight face; the front petals are deep bulging
    // cups that meet their neighbours in a shallow crease about half-way up, not thin slabs split by deep V cuts)
    let crest = p.height + 0.1 * (1 - u * u);
    if (abs > 0.52) {
      const v = (abs - 0.52) / 0.48;
      end = edge.lerp(valley, v);
      crest = lerp(p.height + 0.1 * (1 - 0.52 * 0.52), valleyY, v * v * (3 - 2 * v));
    }
    end.multiplyScalar(1 + 0.11 * Math.cos(u * Math.PI / 2));   // the petal's face bulges outward across its width
    const baseAngle = p.bearing + (abs * delta) / 2;
    const direction = new THREE.Vector2(Math.cos(baseAngle), Math.sin(baseAngle));
    const meridian = (t, inside) => {
      const r0 = inside ? 0.77 : 3.1;   // (photos: a broad bowl underneath, not a narrow stem)
      const foot = direction.clone().multiplyScalar(r0);
      const target = end.clone();
      if (inside) target.addScaledVector(end.clone().normalize(), p.height > 40 / map.S ? -0.5 : -1.1)   /* the tall rear petals are thin crescents */;   // a deep skylight face across each tip
      const radial = inside ? Math.pow(t, 0.91) : Math.sin((t * Math.PI) / 2);
      const xy = foot.lerp(target, radial).add(centre);
      const y = inside ? lerp(3.72, crest + 1.9, Math.pow(t, 1.5)) : lerp(1.65, crest, t);   // the tip is cut on a slope: its skylight faces outward and up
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


// The petals, rebuilt from photos (an aerial straight down, and side views across the bay) and Safdie's
// description: ten straight-sided "fingers" radiating from a round central dish with an oculus. Each is a body
// of its own: vertical stainless-steel sides, a rounded underside (part of a spheroid, so that together the
// undersides make the bowl the building floats on), a concave top running down into the rainwater dish, and a
// square-cut end with the skylight in it, facing outward. Where neighbours overlap near the middle their
// undersides cut into each other, making the creases seen in photos.
export function museumPetals() {
  const under = [], top = [], sides = [], ends = [], glassG = [], reveals = [];
  const Rh = 2.6, rimY = 0.75 + 4.85, yb = 0.75 + 1.9;
  const N = 40, M = 14;
  const grid = (fn, flip) => {
    const pts = [], idx = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const v = fn(i / N, j / M * 2 - 1); pts.push(v.x, v.y, v.z); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const a = i * (M + 1) + j, b = a + M + 1;
      if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const strip = (lo, hi, flip) => {   // a wall between two edge curves (arrays of Vector3)
    const pts = [], idx = [];
    lo.forEach((v, i) => { pts.push(v.x, v.y, v.z, hi[i].x, hi[i].y, hi[i].z); });
    for (let i = 0; i < lo.length - 1; i++) { const a = i * 2; if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  profiles.forEach((p, i) => {
    const R = p.radius, H = 0.75 + p.height, tall = p.height > 40 / map.S;
    const T = tall ? 0.95 : 1.45;
    // each petal fills its slot in the ring, its neighbours close beside it: a wedge with straight radial sides
    const gap = (q) => Math.abs(((q.bearing - p.bearing + Math.PI * 3) % tau) - Math.PI);
    const half = Math.min(gap(profiles[(i + 1) % 10]), gap(profiles[(i + 9) % 10])) / 2;
    const W = 2 * R * Math.sin(half) * 0.93;
    const ax = new THREE.Vector2(Math.cos(p.bearing), Math.sin(p.bearing)), pr = new THREE.Vector2(-ax.y, ax.x);
    const r0 = 0.4;
    const width = (x) => W * Math.max(0.18, x);   // (aerial photo: wedges, widest at the cut end, narrowing into the dish)
    const yBot = (x, s) => yb + (H - T - yb) * (1 - Math.sqrt(Math.max(0, 1 - x * x))) + width(x) * 0.5 * 0.55 * (1 - 0.55 * x ** 6) * (1 - Math.sqrt(1 - s * s));   // rounded across below, squarer at the cut end
    const yTop = (r) => r <= Rh ? rimY - 0.9 + 0.85 * (r / Rh) ** 2 : rimY + (H - rimY) * ((r - Rh) / (R - Rh)) ** 1.7;
    const at = (t, s, y) => { const r = r0 + (R - r0) * t, x = r / R, w = width(x) / 2; return new THREE.Vector3(centre.x + ax.x * r + pr.x * s * w, y, centre.y + ax.y * r + pr.y * s * w); };
    const rOf = (t) => r0 + (R - r0) * t;
    under.push(grid((t, s) => at(t, s, yBot(rOf(t) / R, s)), true));
    top.push(grid((t, s) => at(t, s, yTop(rOf(t))), false));
    for (const sg of [-1, 1]) {
      const lo = [], hi = [];
      for (let i = 0; i <= N; i++) { const t = i / N; lo.push(at(t, sg, yBot(rOf(t) / R, sg))); hi.push(at(t, sg, yTop(rOf(t)))); }
      sides.push(strip(lo, hi, sg > 0));
    }
    // the square-cut end, as in photos from the water: a thick white frame (a deep lintel across the top, a sill
    // and a jamb each side) round the skylight, the glass set well back inside it so the opening reads as a box
    // cut into the petal's tip, the lintel shading the glass
    {
      const tp = yTop(R), D = 0.75 * (tall ? 0.75 : 1), tR = 1 - D / (R - r0), SO = 6 / 7, LIN = tall ? 0.16 : 0.22;
      const gb = (gs) => Math.max(yBot(1, gs), tp - (tp - yBot(1, 0)) * 0.62) + 0.06;
      const span = (a, b, n) => Array.from({ length: n + 1 }, (_, j) => a + (b - a) * j / n);
      const wall = (ss, lo, hi) => ends.push(strip(ss.map(lo), ss.map(hi), false));
      // the jambs' faces, full height, outside the opening
      for (const ss of [span(-1, -SO, 3), span(SO, 1, 3)]) wall(ss, (q) => at(1, q, yBot(1, q)), (q) => at(1, q, tp));
      const mid = span(-SO, SO, 12);
      wall(mid, (q) => at(1, q, yBot(1, q)), (q) => at(1, q, gb(q)));          // below the opening
      wall(mid, (q) => at(1, q, tp - LIN), (q) => at(1, q, tp));               // the lintel's face
      // the reveals, running back from the face to the glass
      reveals.push(strip(mid.map((q) => at(1, q, gb(q))), mid.map((q) => at(tR, q, gb(q))), true));            // sill
      reveals.push(strip(mid.map((q) => at(1, q, tp - LIN)), mid.map((q) => at(tR, q, tp - LIN)), false));                               // soffit under the lintel
      for (const q of [-SO, SO]) {
        const ys = span(0, 1, 6), y = (k, q2) => gb(q2) + (tp - LIN - gb(q2)) * k;
        reveals.push(strip(ys.map((k) => at(1, q, y(k, q))), ys.map((k) => at(tR, q, y(k, q))), q > 0));                               // jambs
      }
      // the glass, deep in the box, its mullions dark against the light inside
      const gl = mid.map((q) => at(tR, q, gb(q))), gh = mid.map((q) => at(tR, q, tp - LIN));
      glassG.push(strip(gl, gh, false));
    }
  });
  // the central rainwater dish, sloping down to the oculus
  const dishPts = [];
  for (let k = 0; k <= 12; k++) { const r = 0.45 + (Rh + 0.05 - 0.45) * k / 12; dishPts.push(new THREE.Vector2(r, rimY - 0.9 + 0.85 * (r / Rh) ** 2 + 0.03)); }
  const dish = new THREE.LatheGeometry(dishPts, 72).translate(centre.x, 0, centre.y); dish.deleteAttribute('uv');
  const oculus = new THREE.CylinderGeometry(0.45, 0.45, 2.2, 40, 1, true).translate(centre.x, rimY - 0.9 - 1.1 + 0.03 + 0.17, centre.y);
  return { under: mergeGeometries(under), top: mergeGeometries([...top, dish]), sides: mergeGeometries([...sides]), ends: mergeGeometries(ends), glass: mergeGeometries(glassG), reveals: mergeGeometries(reveals), oculus };
}

export function artScienceMuseum() {
  const group = new THREE.Group();
  group.name = 'ArtScience Museum';
  const skin = washed(
    new THREE.MeshStandardMaterial({ color: '#f1efea', roughness: 0.34, metalness: 0.04 }),
  );
  const roof = washed(
    new THREE.MeshStandardMaterial({ color: '#c9cdcf', roughness: 0.5, metalness: 0.1, emissive: '#c8d0dc', emissiveIntensity: 0.1 }),
  );   // the petals' inner faces: lit too, a little dimmer than the outside
  // At night the petals glow: lit white from below and within, brightest towards the fingertips
  skin.emissive = new THREE.Color('#e9eef6'); skin.emissiveIntensity = 0.07;   // low: the uplights' shading must show the cups' form
  const washSkin = skin.onBeforeCompile;
  skin.onBeforeCompile = (sh) => {
    washSkin(sh);
    sh.uniforms.hub = { value: new THREE.Vector2(centre.x, centre.y) };
    // (photos at night: the whole flower glows, undersides included, a little brighter towards the fingertips; and
    // the cladding's joints show faintly, running up each petal)
    sh.fragmentShader = sh.fragmentShader
      .replace('uniform float power[6];', 'uniform float power[6]; uniform vec2 hub;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 rel = sitePos.xz - hub;
        vec2 pan = vec2(atan(rel.y, rel.x) * 38.2, sitePos.y * 3.2 + length(rel) * 1.1);
        vec2 pw = max(fwidth(pan), vec2(1e-4)), pl = abs(fract(pan) - .5) / pw;
        float seam = mix(.94, 1., smoothstep(.3, 1.2, pl.x));   // only the joints running up the petals, and faint
        seam = mix(seam, .985, smoothstep(.2, .5, pw.x));   // too fine to resolve: their average
        diffuseColor.rgb *= seam;`)
      .replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= (.6 + .75 * smoothstep(2.2, 11., sitePos.y)) * seam;');
  };
  skin.customProgramCacheKey = () => 'lotusSkin';
  // the skylights at the fingertips, lit from the galleries inside
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#1c2630',
    metalness: 0.2,
    roughness: 0.35,
    clearcoat: 0.1,
    emissive: '#7f9cb8',
    emissiveIntensity: 0.07,
  });
  const part = (geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    mat.side = THREE.DoubleSide;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const petals = museumPetals();
  part(petals.under, skin, 'Petal undersides (the bowl)');
  part(petals.ends, skin, 'Square-cut fingertips');
  part(petals.top, roof, 'Rainwater collection roof and dish');
  part(petals.sides, washed(new THREE.MeshStandardMaterial({ color: '#c3c7c9', roughness: 0.42, metalness: 0.45, emissive: '#c8d0dc', emissiveIntensity: 0.09 })), 'Stainless steel petal sides');
  part(petals.glass, glass, 'Ten fingertip skylights');
  // the reveals round each skylight: the same white cladding, but in the frame's own shadow
  part(petals.reveals, new THREE.MeshStandardMaterial({ color: '#7d848b', roughness: 0.5, metalness: 0.2, emissive: '#5a6470', emissiveIntensity: 0.25 }), 'Skylight reveals');
  part(petals.oculus, roof, 'Oculus');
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
    // (photos: ten dark raking legs, leaning outward as they rise to the bowl, around a white diagrid core)
    column(point(a + 0.1, 2.5, 0.78), point(a, 3.35, 3.2), 0.13);
  }
  part(
    mergeGeometries(legs),
    washed(new THREE.MeshStandardMaterial({ color: '#3b3f44', metalness: 0.3, roughness: 0.5 })),
    'Ten raking columns',
  );
  legs.length = 0;
  for (let i = 0; i < 10; i++) {
    const a = profiles[i].bearing;
    column(point(a, 1.12, 0.8), point(a + 0.6, 1.4, 2.53), 0.044);
    column(point(a, 1.12, 0.8), point(a - 0.6, 1.4, 2.53), 0.044);
  }
  part(
    mergeGeometries(legs),
    washed(new THREE.MeshStandardMaterial({ color: '#e4e2dc', metalness: 0.2, roughness: 0.45, emissive: '#d8d0c0', emissiveIntensity: 0.25 })),
    'Central diagrid',
  );
  // the glass lobby under the flower, lit warm from inside as in photos
  const lobbyMat = new THREE.MeshStandardMaterial({ color: '#58717a', metalness: 0.42, roughness: 0.19, emissive: '#ffd6a0', emissiveIntensity: 0.55 });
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
  part(canopy, new THREE.MeshStandardMaterial({ color: '#2a3a44', metalness: 0.5, roughness: 0.2, emissive: '#6a7a86', emissiveIntensity: 0.12, transparent: true, opacity: 0.75 }), 'Mapped entrance canopy (glass)');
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
    // lily pads (and a few flowers) scattered on the pond, as in photos of the museum's lotus pond
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let j = 0; j < ring.length; j += 2) { minX = Math.min(minX, ring[j]); maxX = Math.max(maxX, ring[j]); minZ = Math.min(minZ, ring[j + 1]); maxZ = Math.max(maxZ, ring[j + 1]); }
    const inside = (x, z) => { let c = false; for (let j = 0, k = ring.length - 2; j < ring.length; k = j, j += 2) { const xi = ring[j], zi = ring[j + 1], xk = ring[k], zk = ring[k + 1]; if ((zi > z) !== (zk > z) && x < (xk - xi) * (z - zi) / (zk - zi) + xi) c = !c; } return c; };
    let seed = ring.length * 7919 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = Math.min(260, Math.round((maxX - minX) * (maxZ - minZ) * 6));
    const padGeo = new THREE.CircleGeometry(0.11, 14, 0.35, tau - 0.35).rotateX(-Math.PI / 2);
    const pads = new THREE.InstancedMesh(padGeo, new THREE.MeshStandardMaterial({ color: '#2f5a2a', roughness: 0.55, emissive: '#0b1a09' }), n);
    const flowers = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let placed = 0;
    for (let t = 0; t < n * 6 && placed < n; t++) {
      const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
      if (!inside(x, z)) continue;
      const k = 0.6 + rnd() * 0.9; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * tau); sc.set(k, 1, k);
      m4.compose(new THREE.Vector3(x, 0.79, z), q, sc); pads.setMatrixAt(placed++, m4);
      if (rnd() < 0.12) flowers.push(x + 0.03, 0.83, z);
    }
    pads.count = placed; pads.receiveShadow = true; group.add(pads);
    if (flowers.length) {
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(flowers, 3));
      group.add(new THREE.Points(fg, new THREE.PointsMaterial({ color: '#f4a8c4', size: 0.07 })));
    }
  }
  return group;
}
