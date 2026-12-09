// The Supertree Grove, at the trees' real spots and heights (from OpenStreetMap): steel-latticed trunks
// planted as vertical gardens and uplit purple at night, flared canopies of ribs and rings strung with lights
// that slowly change colour, and the OCBC Skyway hung from the trunks 22 m up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAP } from './osmcity.js';

const LAND_Y = 0.75;

// The trunk, drawn in the shader so it stays crisp at any distance: the rusty steel frame in a diamond lattice,
// planted panels between its members (dark leaves, patches of bromeliads and orchids), and the magenta uplights
// at its foot washing up it at night.
function trunkMaterial(y0) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { y0: { value: y0 }, tint: { value: new THREE.Color('#d24bd6') } }]),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      varying vec3 vL; varying vec3 vN; varying vec3 vW;
      void main() {
        vL = position; vN = normalize(mat3(modelMatrix) * normal);
        vW = (modelMatrix * vec4(position, 1.)).xyz;
        vec4 mvPosition = viewMatrix * vec4(vW, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float y0; uniform vec3 tint;
      varying vec3 vL; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main() {
        float a = atan(vL.z, vL.x) / 6.2831853 + 0.5;
        float y = vL.y / y0;
        // the frame: members spiralling both ways, and a ring at every node
        vec2 g = vec2(a * 10., y * 9.);
        float m1 = abs(fract(g.x + g.y) - 0.5), m2 = abs(fract(g.x - g.y) - 0.5);
        float steel = 0.0;   // (the steel frame is real geometry now, standing off the planting)
        // panels: leaves in clumps, flowers here and there
        vec2 cell = floor(vec2(a * 90., y * 110.));
        float r = h(cell), r2 = h(cell + 17.);
        vec3 leaf = mix(vec3(0.02, 0.05, 0.03), vec3(0.04, 0.09, 0.05), r);
        vec3 flower = r2 < 0.5 ? vec3(0.55, 0.12, 0.35) : r2 < 0.8 ? vec3(0.6, 0.38, 0.08) : vec3(0.3, 0.2, 0.55);
        vec3 panel = mix(leaf, flower, step(0.96, r) * 0.40);
        // uplight from the foot, strongest low down and on the side its spotlights face
        float up = exp(-y * 2.6) * (0.75 + 0.25 * cos(a * 6.2831853 * 3.));
        vec3 light = tint * up;
        vec3 col = panel * (0.5 + 1.8 * up) + light * 0.09;
        vec3 frameC = vec3(0.32, 0.17, 0.1) * (0.45 + 1.4 * up) + light * 0.5;
        col = mix(col, frameC, steel);
        col *= 0.8 + 0.2 * clamp(dot(vN, normalize(vec3(0.3, 0.2, 1.))), 0., 1.);
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

// One Supertree, from photos: a planted concrete core wrapped in a steel frame of thick members spiralling both
// ways and standing clear of the planting, flaring at the top into a canopy of curved steel branches that rise
// steeply then flatten into a wide rim, tied by rings and a web of thinner members, with LEDs among them.
function supertree(H, R, mats) {
  const g = new THREE.Group();
  const y0 = 0.8 * H, ri = 0.62;                 // where the canopy starts, and its inner ring
  const prof = [[0.46, 0], [0.38, 0.12 * H], [0.29, 0.42 * H], [0.32, 0.62 * H], [0.44, 0.74 * H], [ri * 0.9, y0]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 32), trunkMaterial(y0)));
  const rAt = y => { for (let i = 1; i < prof.length; i++) if (y <= prof[i].y) { const a = prof[i - 1], b = prof[i]; return a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); } return ri; };
  const steel = [], web = [];
  const tube = (pts, r, seg = 24) => steel.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 5, false));
  // Bromeliad rosettes break through the trellis at staggered heights. Each leaf
  // has a raised midrib and a drooping point that catches the low spotlights.
  const leaves = [], foliage = [], shade = new THREE.Color();
  let seed = Math.round(H * 2753);
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  function rosette(x,y,z,spread,rotation) {
    for (let j=0;j<7;j++) {
      const a=rotation+j*2.39996, len=spread*(.67+.45*random()), w=len*.16;
      const dx=Math.cos(a),dz=Math.sin(a);
      const root=[x,y,z],mid=[x+dx*len*.48,y+len*.63,z+dz*len*.48];
      const l=[mid[0]-dz*w,mid[1]-w,mid[2]+dx*w],r=[mid[0]+dz*w,mid[1]-w,mid[2]-dx*w];
      const tip=[x+dx*len,y+len*(.19+.27*random()),z+dz*len];
      shade.setHSL(.22+random()*.12,.27+random()*.24,.22+random()*.15);
      for (const pt of [root,l,mid,root,mid,r,mid,l,tip,mid,tip,r]) {
        leaves.push(...pt);
        const brightness=pt===root?.52:pt===mid?1.18:.92;
        foliage.push(shade.r*brightness,shade.g*brightness,shade.b*brightness);
      }
    }
  }
  for(let i=0;i<168;i++){
    const y=.06+random()*y0*.92, angle=i*2.39996+Math.sin(y*1.6)*.5;
    const rad=rAt(y)+.045;
    rosette(Math.cos(angle)*rad,y,Math.sin(angle)*rad,.18+random()*.19,angle);
  }
  const bedRadius=1.20+H*.037;
  for(let i=0;i<68;i++){
    const a=i*2.39996,r=Math.sqrt(random())*bedRadius*.9;
    rosette(Math.cos(a)*r,.10,Math.sin(a)*r,.22+random()*.20,a);
  }
  const leafGeo=new THREE.BufferGeometry();
  leafGeo.setAttribute('position',new THREE.Float32BufferAttribute(leaves,3));
  leafGeo.setAttribute('color',new THREE.Float32BufferAttribute(foliage,3));leafGeo.computeVertexNormals();
  g.add(new THREE.Mesh(leafGeo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,emissive:'#243523'})));
  const bed = new THREE.CylinderGeometry(bedRadius,bedRadius+.025,.11,48);
  bed.translate(0,.055,0);
  g.add(new THREE.Mesh(bed,new THREE.MeshStandardMaterial({color:'#4c4538',roughness:.86,emissive:'#27231b'})));
  const stone = new THREE.TorusGeometry(bedRadius,.052,6,64).rotateX(Math.PI/2).translate(0,.1,0);
  g.add(new THREE.Mesh(stone,new THREE.MeshStandardMaterial({color:'#a49a8a',roughness:.69,emissive:'#463d39'})));
  // the trunk's frame: members spiralling up both ways (they cross in diamonds), and a ring every so often
  const NM = 12, turn = 0.55, rm = 0.016 + H * 0.0015;
  for (const dir of [1, -1]) for (let i = 0; i < NM; i++) {
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const y = (k / 16) * y0, a = (i / NM) * Math.PI * 2 + dir * (k / 16) * turn * Math.PI * 2, r = rAt(y) + 0.09;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    tube(pts, rm, 32);
  }
  for (let k = 1; k < 6; k++) {
    const y = (k / 6) * y0, r = rAt(y) + 0.09, pts = [];
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    tube(pts, rm * 0.7, 24);
  }
  // the canopy: branches rising steeply from the top of the trunk then flattening out to the rim
  const NB = 24;
  const branch = (a, u) => {
    const r = ri + (R - ri) * Math.pow(u, 0.9);
    const y = y0 + (H - y0) * (1 - Math.pow(1 - u, 2.2));
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  };
  const lights = [];
  for (let i = 0; i < NB; i++) {
    const a = (i / NB) * Math.PI * 2, pts = [];
    for (let k = 0; k <= 12; k++) pts.push(branch(a, k / 12));
    tube(pts, rm * 1.1, 16);
    for (let k = 2; k <= 11; k += 3) { const q = branch(a + 0.06, k / 12); lights.push(q.x, q.y + 0.04, q.z); }
    // the web: thinner members zigzagging between neighbouring branches
    const b2 = ((i + 1) / NB) * Math.PI * 2;
    for (let k = 1; k < 8; k++) { const p0 = branch(a, k / 8), p1 = branch(b2, (k + 0.5) / 8), p2 = branch(a, (k + 1) / 8); web.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z); }
  }
  // rings tying the branches: two through the canopy and a heavier one at the rim
  for (const [u, rr] of [[0.35, 0.6], [0.7, 0.7], [1.0, 1.0]]) {
    const pts = []; for (let i = 0; i <= 48; i++) pts.push(branch((i / 48) * Math.PI * 2, u));
    tube(pts, rm * rr, 48);
  }
  const sg = mergeGeometries(steel);
  // bake the uplight into the steel: magenta-lit near the ground and in the canopy, darker in between
  const pa = sg.attributes.position, col = new Float32Array(pa.count * 3), c = new THREE.Color();
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i) / H;
    const up = Math.exp(-y * 3.2) + 0.85 * Math.max(0, (y - 0.78) / 0.22);
    c.setRGB(0.16 + 0.42 * up, 0.09 + 0.1 * up, 0.08 + 0.38 * up);   // dark rusty steel, purple where the LEDs reach
    col.set([c.r, c.g, c.b], i * 3);
  }
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Mesh(sg, mats.steel));
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(web, 3));
  g.add(new THREE.LineSegments(wg, mats.rib));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  g.add(new THREE.Points(lg, mats.lights));
  // the glow inside the canopy at night: light filling the bowl of branches, not a solid surface
  const glow = new THREE.LatheGeometry([0, 0.2, 0.45, 0.7, 0.9, 1].map(u => { const q = branch(0, u); return new THREE.Vector2(Math.hypot(q.x, q.z) * 0.97, q.y - 0.05); }), 40);
  g.add(new THREE.Mesh(glow, mats.membrane));
  return g;
}

export function createGrove(scene) {
  const trees = MAP.marks.supertrees || [];
  const root = new THREE.Group(); scene.add(root);
  const all = [];
  trees.forEach(([x, z, H, r], i) => {
    const R = Math.max(r * 1.05, H * 0.21);
    const mats = {
      steel: new THREE.MeshStandardMaterial({ vertexColors: true, color: '#7a5a5a', roughness: 0.55, metalness: 0.55, emissive: '#c060c0', emissiveIntensity: 0.05, envMapIntensity: 0.6 }),
      rib: new THREE.LineBasicMaterial({ color: '#d77ad6', transparent: true, opacity: 0.6 }),
      membrane: new THREE.MeshBasicMaterial({ color: '#5a2066', transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
      lights: new THREE.PointsMaterial({ color: '#e070d0', size: 0.07 }),
    };
    const t = supertree(H, R, mats);
    t.position.set(x, LAND_Y, z); root.add(t);
    all.push({ mats, phase: i * 0.83, H, x, z });
  });
  // the 50 m tree has a restaurant in its canopy: a warm lit drum at the top
  const tallest = all.reduce((a, b) => (b.H > a.H ? b : a), all[0]);
  if (tallest) {
    // glass all round, lit warm from inside, between a dark roof and floor
    const wc = document.createElement('canvas'); wc.width = 64; wc.height = 8;
    const wx = wc.getContext('2d'); wx.fillStyle = '#120c08'; wx.fillRect(0, 0, 64, 8);
    for (let i = 0; i < 16; i++) { wx.fillStyle = i % 5 ? '#c98a4e' : '#7a5230'; wx.fillRect(i * 4 + 1, 2, 3, 5); }
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.magFilter = THREE.NearestFilter; wt.wrapS = THREE.RepeatWrapping; wt.repeat.set(2, 1);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.75, 0.55, 24, 1, true), new THREE.MeshBasicMaterial({ map: wt }));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.9, 0.08, 24), new THREE.MeshBasicMaterial({ color: '#1c1a22' }));
    lid.position.y = 0.3; drum.add(lid);
    drum.position.set(tallest.x, LAND_Y + tallest.H - 0.15, tallest.z); root.add(drum);
  }
  // the OCBC Skyway: 22 m up, a curving walkway fixed to the trunks of the trees it passes, with brackets
  const pick = (x, z) => trees.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
  const via = [pick(12.7, -88.9), pick(4, -89.8), pick(-0.5, -96.9), pick(-5.6, -98.3)];
  const Y = LAND_Y + 22 / MAP.S;
  // the walkway runs past each trunk, just beside it, curving between them
  const side = via.map(([x, z], i) => {
    const n = via[Math.min(i + 1, via.length - 1)], p = via[Math.max(i - 1, 0)];
    let dx = n[0] - p[0], dz = n[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return new THREE.Vector3(x - dz * 0.75, Y, z + dx * 0.75);
  });
  const arc = new THREE.CatmullRomCurve3(side, false, 'centripetal');
  const pts = arc.getSpacedPoints(120), deck = [], rail = [], led = [];
  for (let i = 0; i < pts.length; i++) {
    const tng = arc.getTangentAt(i / (pts.length - 1)), n = new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(0.3);
    const a = pts[i].clone().add(n), b = pts[i].clone().sub(n);
    deck.push(a, b);
    if (i % 2 === 0) rail.push(a.x, a.y, a.z, a.x, a.y + 0.22, a.z, b.x, b.y, b.z, b.x, b.y + 0.22, b.z);
    led.push(pts[i].x, Y - 0.06, pts[i].z);
  }
  const idx = []; for (let i = 0; i < pts.length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const dg = new THREE.BufferGeometry().setFromPoints(deck); dg.setIndex(idx); dg.computeVertexNormals();
  root.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#3b3428', roughness: 0.7, emissive: '#5c4020', emissiveIntensity: 0.6, side: THREE.DoubleSide })));
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.Float32BufferAttribute(rail, 3));
  // balusters: thin steel posts (real geometry), and tube handrails along both edges
  {
    const ps = [];
    for (let i = 0; i < rail.length; i += 6) {
      const b = new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5); b.translate(rail[i], rail[i + 1] + 0.11, rail[i + 2]); ps.push(b.toNonIndexed());
    }
    const steelM = new THREE.MeshStandardMaterial({ color: '#d8cfbd', metalness: 0.6, roughness: 0.35, emissive: '#3a2c1c', emissiveIntensity: 0.4 });
    root.add(new THREE.Mesh(mergeGeometries(ps), steelM));
    for (const off of [0.3, -0.3]) {
      const hp = pts.map((p, i) => { const tng = arc.getTangentAt(i / (pts.length - 1)); return p.clone().add(new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(off)).setY(Y + 0.22); });
      root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 200, 0.018, 6, false), steelM));
    }
  }
  // top rails and the warm LED strip under the deck

  const ledG = new THREE.BufferGeometry(); ledG.setAttribute('position', new THREE.Float32BufferAttribute(led, 3));
  root.add(new THREE.Points(ledG, new THREE.PointsMaterial({ color: '#d99a4a', size: 0.09 })));
  // brackets from each trunk out to the walkway
  const br = [];
  via.forEach(([x, z], i) => {
    const s = side[i], dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz);
    const b = new THREE.BoxGeometry(l, 0.14, 0.22); b.rotateY(-Math.atan2(dz, dx)); b.translate(x + dx / 2, Y - 0.1, z + dz / 2); br.push(b);
    const strut = new THREE.BoxGeometry(0.08, 0.9, 0.08); strut.translate(0, -0.45, 0); strut.rotateZ(0.6); strut.rotateY(-Math.atan2(dz, dx)); strut.translate(x + dx * 0.55, Y - 0.1, z + dz * 0.55); br.push(strut);
  });
  root.add(new THREE.Mesh(mergeBoxes(br), new THREE.MeshStandardMaterial({ color: '#4d4a52', roughness: 0.6, emissive: '#2a2630' })));

  return {
    root,
    update(t) {
      // a slow light show: each canopy drifting between magenta, violet and blue, out of step with its neighbours
      for (const { mats, phase } of all) {
        const h = (0.83 + 0.09 * Math.sin(t * 0.11 + phase) + 1) % 1, l = 0.6 + 0.08 * Math.sin(t * 0.5 + phase * 2);
        mats.rib.color.setHSL(h, 0.61, l * 0.63);
        mats.steel.emissive.setHSL(h, 0.8, 0.5);
        mats.lights.color.setHSL(h, 0.9, 0.62);
        mats.membrane.color.setHSL(h, 0.8, 0.2);
      }
    },
  };
}

function mergeBoxes(list) {
  const pos = [], nrm = [];
  for (const g of list) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); nrm.push(...n.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}
