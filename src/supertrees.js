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
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { y0: { value: y0 }, tintA: { value: new THREE.Color('#d24bd6') }, tint2: { value: new THREE.Color('#d24bd6') }, rise: { value: 0 } }]),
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
    // The planting on the trunk: thousands of overlapping leaves (ferns, philodendrons, bromeliads) in clumps.
    // Each leaf is a soft lit blob from a jittered grid, so the surface reads as foliage, not tiles; colour
    // drifts in large patches (dark greens, yellow-green ferns, the red and plum of bromeliads, a few orchids).
    // The uplights at the foot wash it magenta, fading with height; detail fades out smoothly with distance.
    fragmentShader: /* glsl */`
      uniform float y0; uniform vec3 tintA, tint2; uniform float rise;
      varying vec3 vL; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        float a=h2(i).x,b=h2(i+vec2(1,0)).x,c=h2(i+vec2(0,1)).x,d=h2(i+vec2(1,1)).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
      // leaves: nearest jittered point, giving each leaf a dome of light and a dark gap round it
      vec3 leaves(vec2 p){
        vec2 i=floor(p), f=fract(p); float d1=8., id=0.; vec2 dir=vec2(0);
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=h2(i+g); vec2 r=g+o-f; r.y*=1.35; float d=dot(r,r);
          if(d<d1){ d1=d; id=h2(i+g+3.1).x; dir=r; } }
        return vec3(sqrt(d1), id, dir.y);
      }
      void main() {
        float ang = atan(vL.z, vL.x);
        float rad = length(vL.xz);
        float y = vL.y / y0;
        // the light show: a new colour climbs the trunk from the uplights at its foot
        vec3 tint = mix(tintA, tint2, 1. - smoothstep(rise - .06, rise + .02, y)) * (1. + 1.4 * exp(-pow((y - rise) / .05, 2.)) * step(rise, 1.05));
        vec2 p = vec2(ang * rad, vL.y);                 // unrolled trunk surface, in world units
        float px = length(fwidth(p));
        vec3 L1 = leaves(p * 11.), L2 = leaves(p * 26. + 4.);
        float detail = 1. - smoothstep(.02, .09, px);
        // colour patches across the trunk
        float pa = vn(p * 2.3), pb = vn(p * 5.1 + 9.);
        vec3 green = mix(vec3(.018,.045,.022), vec3(.05,.095,.035), pa);
        vec3 col = green;
        col = mix(col, vec3(.085,.11,.03), smoothstep(.62,.8,pb) * .8);              // yellow-green ferns
        col = mix(col, vec3(.13,.025,.05), smoothstep(.72,.86,vn(p*3.7+21.)) * .9); // red bromeliads
        col = mix(col, vec3(.09,.04,.11), smoothstep(.75,.9,vn(p*4.3+40.)) * .7);  // plum leaves
        col *= .8 + .4 * L1.y;
        // the leaf shapes: a lit dome per leaf, dark in the gaps, small leaves within the big ones
        float shape = (1. - smoothstep(.25, .62, L1.x)) * (.65 + .35 * (1. - smoothstep(.2, .6, L2.x)));
        float lit = mix(.72, .35 + 1.0 * shape + .25 * clamp(-L1.z * 1.6, 0., 1.), detail);
        col *= lit;
        // flowers: small bright points on a few leaves
        float fl = step(.965, L2.y) * (1. - smoothstep(.08, .22, L2.x)) * detail;
        col = mix(col, mix(vec3(.6,.16,.38), vec3(.65,.5,.12), step(.985, L2.y)), fl);
        // the uplights: magenta from the spots at the foot, strongest on their side and low down; a little
        // spill back down from the lit canopy above; cool moonlight on everything
        // (from photos: the whole trunk is washed in the tree's colour, brightest at the foot, never dark up top)
        float up = (.45 + exp(-y * 1.8)) * (.75 + .25 * cos(ang * 3.)) + .35 * smoothstep(.75, 1., y);
        col = col * (.35 + 2.6 * up * tint) + tint * .05 * up * (.4 + shape) + vec3(.004,.006,.012);
        // the small lights threaded through the planting: sharp points, fading out (not to grey) with distance
        float fairy = step(.982, fract(L1.y * 91.7)) * (1. - smoothstep(.05, .13, L1.x)) * detail;
        fairy *= mix(.3, 1.5, 1. - smoothstep(rise - .02, rise + .02, y));   // switched on from the foot up, behind the climbing colour
        col += fairy * mix(vec3(1.4, 1.3, 1.1), tint * 1.6, .4);
        col *= .85 + .15 * clamp(dot(vN, normalize(vec3(.3, .2, 1.))), 0., 1.);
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
  mats.trunk = trunkMaterial(y0);
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 32), mats.trunk));
  const rAt = y => { for (let i = 1; i < prof.length; i++) if (y <= prof[i].y) { const a = prof[i - 1], b = prof[i]; return a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); } return ri; };
  const steel = [], web = [], fine = [];
  // a thin straight member between two points
  const thin = (a, b) => { const d = b.clone().sub(a), l = d.length(); const c = new THREE.CylinderGeometry(rm * 0.32, rm * 0.32, l, 4, 1, true); c.translate(0, l / 2, 0); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate(a.x, a.y, a.z); fine.push(c.toNonIndexed()); };
  const tube = (pts, r, seg = 24) => steel.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 5, false));
  // Bromeliad rosettes break through the trellis at staggered heights. Each leaf
  // has a raised midrib and a drooping point that catches the low spotlights.
  const leaves = [], foliage = [], leafIdx = [], shade = new THREE.Color();
  let seed = Math.round(H * 2753);
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  // the light a leaf gets: the magenta uplights at the foot of the trunk, fading with height, and moonlight
  // (white here: the tree's colour is the leaf material's colour, so the light show can change it)
  const uplit = (y, out) => out.multiplyScalar(0.4 + 1.3 * (0.45 + Math.exp(-(y / y0) * 1.8)));
  function leaf(root, dir, len, w, droop, hue, sat, lum) {
    // a leaf in four segments along its midrib: narrow at the stalk, widest past the middle, drooping to a point
    const [x, y, z] = root, [dx, dy, dz] = dir, sx = -dz, sz = dx;
    const P = t => [x + dx * len * t, y + dy * len * t - droop * len * t * t, z + dz * len * t];
    const W = t => w * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (t < 1 ? 1 : 0);
    const ts = [0, 0.3, 0.6, 0.85, 1];
    shade.setHSL(hue, sat, lum);
    for (let k = 0; k < 4; k++) {
      const t0 = ts[k], t1 = ts[k + 1], a = P(t0), b = P(t1), wa = W(t0), wb = W(t1);
      const la = [a[0] + sx * wa, a[1], a[2] + sz * wa], ra = [a[0] - sx * wa, a[1], a[2] - sz * wa];
      const lb = [b[0] + sx * wb, b[1] - wb * 0.25, b[2] + sz * wb], rb = [b[0] - sx * wb, b[1] - wb * 0.25, b[2] - sz * wb];
      // the midrib catches the light, the edges fall away from it. Two triangles each side of the midrib, built
      // indexed straight away: the corners they share (same place, same shade) are stored once
      const v0 = leaves.length / 3;
      for (const [pt, br] of [[a, 1.15], [la, .7], [b, 1.15], [lb, .7], [a, 1.0], [b, 1.0], [ra, .6], [rb, .6]]) {
        leaves.push(pt[0], pt[1], pt[2]);
        c2.copy(shade).multiplyScalar(br * (0.75 + 0.35 * t1)); uplit(pt[1], c2);
        foliage.push(c2.r, c2.g, c2.b);
      }
      leafIdx.push(v0, v0 + 1, v0 + 2, v0 + 2, v0 + 1, v0 + 3, v0 + 4, v0 + 5, v0 + 6, v0 + 5, v0 + 7, v0 + 6);
    }
  }
  const c2 = new THREE.Color();
  function rosette(x,y,z,spread,rotation,kind) {
    const n = kind === 2 ? 5 : 8;
    for (let j=0;j<n;j++) {
      const a=rotation+j*2.39996+random()*.4, len=spread*(.7+.5*random());
      const out=kind===2?.5:.32+.25*random(), lift=kind===2?-.3:.5+.4*random();
      const d=[Math.cos(a)*out,lift,Math.sin(a)*out], l=Math.hypot(...d); d[0]/=l; d[1]/=l; d[2]/=l;
      if (kind === 0) leaf([x,y,z], d, len*.8, len*.24, .45+.3*random(), .25+random()*.1, .4+random()*.25, .06+random()*.07);        // fern-like greens
      else if (kind === 1) leaf([x,y,z], d, len*.7, len*.22, .3, random()<.5?.97:.9, .45+random()*.3, .08+random()*.06);       // bromeliad reds and plums
      else leaf([x,y,z], d, len*1.1, len*.12, 1.2, .24+random()*.08, .45, .05+random()*.05);                                  // trailing creepers
    }
  }
  for(let i=0;i<420;i++){
    const y=.06+random()*y0*.95, angle=i*2.39996+Math.sin(y*1.6)*.5;
    const rad=rAt(y)+.03;
    const r=random(), kind=r<.7?0:r<.86?1:2;
    // rosettes sit on the trunk and lean out from it
    const ox=Math.cos(angle), oz=Math.sin(angle);
    rosette(ox*rad,y,oz*rad,.16+random()*.2,angle+Math.PI*.5*random(),kind);
  }
  const bedRadius=1.20+H*.037;
  for(let i=0;i<110;i++){
    const a=i*2.39996,r=Math.sqrt(random())*bedRadius*.92;
    rosette(Math.cos(a)*r,.10,Math.sin(a)*r,.2+random()*.22,a,random()<.8?0:1);
  }
  const leafGeo=new THREE.BufferGeometry();
  leafGeo.setAttribute('position',new THREE.Float32BufferAttribute(leaves,3));
  leafGeo.setAttribute('color',new THREE.Float32BufferAttribute(foliage,3));
  // shared corners indexed: the same leaves and colours, a third fewer vertices for the GPU to transform (twice a frame, with the bay's reflection)
  leafGeo.setIndex(leafIdx);
  g.add(new THREE.Mesh(leafGeo,mats.leaf));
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
  const trunkSteel = steel.length;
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
    tube(pts, rm * 0.85, 16);
    for (let k = 2; k <= 11; k += 3) { const q = branch(a + 0.06, k / 12); lights.push(q.x, q.y + 0.04, q.z); }
    // the web: thinner members zigzagging between neighbouring branches
    const b2 = ((i + 1) / NB) * Math.PI * 2;
    for (let k = 1; k < 8; k++) { const p0 = branch(a, k / 8), p1 = branch(b2, (k + 0.5) / 8), p2 = branch(a, (k + 1) / 8); thin(p0, p1); thin(p1, p2); if (k % 2 === 0) lights.push(p1.x, p1.y, p1.z); }
  }
  // rings tying the branches: two through the canopy and a heavier one at the rim
  for (const [u, rr] of [[0.35, 0.6], [0.7, 0.7], [1.0, 1.0]]) {
    const pts = []; for (let i = 0; i <= 48; i++) pts.push(branch((i / 48) * Math.PI * 2, u));
    tube(pts, rm * rr, 48);
  }
  const flat = q => (q.index ? q.toNonIndexed() : q);
  for (const [list, mat] of [[steel.slice(0, trunkSteel), mats.steel], [[...steel.slice(trunkSteel), ...fine], mats.canopy]]) {
  const sg = mergeGeometries(list.map(flat));
  // bake the uplight into the steel: magenta-lit near the ground and in the canopy, darker in between
  const pa = sg.attributes.position, col = new Float32Array(pa.count * 3), c = new THREE.Color();
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i) / H;
    const up = Math.exp(-y * 3.2) + 0.85 * Math.max(0, (y - 0.78) / 0.22);
    c.setRGB(0.07 + 0.05 * up, 0.06 + 0.04 * up, 0.065 + 0.05 * up);   // dark steel: in photos the frame is a silhouette against the lit bowl
    col.set([c.r, c.g, c.b], i * 3);
  }
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Mesh(sg, mat));
  }
  for (let i = 0; i < 144; i++) { const q = branch((i / 144) * Math.PI * 2, 0.97 + 0.03 * Math.sin(i * 1.7)); lights.push(q.x, q.y + 0.02, q.z); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  g.add(new THREE.Points(lg, mats.lights));
  // the glow inside the canopy at night: light filling the bowl of branches, not a solid surface
  const glow = new THREE.LatheGeometry([0, 0.2, 0.45, 0.7, 0.9, 1].map(u => { const q = branch(0, u); return new THREE.Vector2(Math.hypot(q.x, q.z) * 0.97, q.y - 0.05); }), 40);
  g.add(new THREE.Mesh(glow, mats.membrane));
  return g;
}

// Each tree keeps its own colour, as in photos of the grove at night: blue, violet, green, pink, cyan.
const HUES = [0.62, 0.77, 0.37, 0.9, 0.53, 0.7, 0.42];
const WHITE = new THREE.Color(1, 1, 1);
// the show's palette (hues), from photos of Garden Rhapsody: magenta, violet, blue, cyan, teal, green, pink, amber
const SHOW = [0.87, 0.77, 0.62, 0.53, 0.47, 0.37, 0.93, 0.09];
// The light inside the canopy, seen from below: near white over the hub, the tree's colour further out, fading
// before the rim, with the branches' rays in it (the lathe's v runs from the hub to the rim).
function bowlMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tintA: { value: new THREE.Color('#8060ff') }, tint2: { value: new THREE.Color('#8060ff') }, wave: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 tintA, tint2; uniform float wave; varying vec2 vUv; varying vec3 vN, vV;
      void main(){
        float v = vUv.y, core = exp(-v * 3.2);
        // the light show: the new colour radiates out from the hub across the canopy, a brighter ring at its edge
        float front = wave * 1.15;
        vec3 tint = mix(tintA, tint2, 1. - smoothstep(front - .08, front, v)) * (1. + .9 * exp(-pow((v - front) / .07, 2.)) * step(.001, wave) * step(wave, .999));
        vec3 c = mix(tint, vec3(1.), core * .6) * (.3 + .55 * core) * (1. - .85 * smoothstep(.45, 1., v));
        c *= .55 + .45 * pow(abs(cos(vUv.x * 3.14159 * 24.)), 4.);   // brighter streaks along each branch
        // seen edge-on the bowl's layers would stack into one blinding spot (a flash as the camera passes): it
        // fades out at grazing angles, and never gets bright enough on its own to bloom
        c *= smoothstep(.08, .45, abs(dot(normalize(vN), normalize(vV))));
        gl_FragColor = vec4(min(c * .45, vec3(.42)), 1.);
      }`,
  });
}

export function createGrove(scene) {
  const trees = MAP.marks.supertrees || [];
  const root = new THREE.Group(); scene.add(root);
  const all = [];
  trees.forEach(([x, z, H, r], i) => {
    const R = Math.max(r * 1.05, H * 0.21);
    const mats = {
      steel: new THREE.MeshStandardMaterial({ vertexColors: true, color: '#5a5052', roughness: 0.55, metalness: 0.55, emissive: '#c060c0', emissiveIntensity: 0.025, envMapIntensity: 0.5 }),
      // the canopy's branches: dark against the light inside the bowl, catching only a rim of its colour
      canopy: new THREE.MeshStandardMaterial({ vertexColors: true, color: '#5a5052', roughness: 0.5, metalness: 0.4, emissive: '#c060c0', emissiveIntensity: 0.04 }),
      membrane: bowlMaterial(),
      leaf: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      lights: new THREE.PointsMaterial({ color: '#e070d0', size: 0.11, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
    const t = supertree(H, R, mats);
    t.position.set(x, LAND_Y, z); root.add(t);
    all.push({ mats, phase: i * 0.83, hue: HUES[i % HUES.length], H, x, z });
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
  root.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#2a251e', roughness: 0.7, emissive: '#3a2814', emissiveIntensity: 0.35, side: THREE.DoubleSide })));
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

  // the deck's fascia and underside, lit as in night photos: a continuous band of light along both edges, thin
  // warm gold line of LEDs along both edges of a dark deck, the underside faintly warm
  {
    const P = [], C = [], I = [], U = [], CU = [], IU = [], cBlue = new THREE.Color('#ffb860'), cGold = new THREE.Color('#ffc66a'), cc = new THREE.Color();
    const N = pts.length - 1;
    for (const sgn of [1, -1]) {
      const base = P.length / 3;
      for (let i = 0; i <= N; i++) {
        const u = i / N, tng = arc.getTangentAt(u), n = new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(0.31 * sgn), q = pts[i].clone().add(n);
        P.push(q.x, Y - 0.07, q.z, q.x, Y - 0.12, q.z);
        cc.copy(cBlue).lerp(cGold, THREE.MathUtils.smoothstep(u, 0.25, 0.75)).multiplyScalar(1.1);
        C.push(cc.r, cc.g, cc.b, cc.r * 0.8, cc.g * 0.8, cc.b * 0.8);
        if (i < N) { const k = base + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    for (let i = 0; i <= N; i++) {
      const u = i / N, tng = arc.getTangentAt(u), n = new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(0.3), a = pts[i].clone().add(n), b = pts[i].clone().sub(n);
      U.push(a.x, Y - 0.125, a.z, b.x, Y - 0.125, b.z);
      cc.copy(cBlue).lerp(cGold, THREE.MathUtils.smoothstep(u, 0.25, 0.75)).multiplyScalar(0.07);
      CU.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
      if (i < N) { const k = i * 2; IU.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const mk = (pos, col, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g; };
    root.add(new THREE.Mesh(mk(P, C, I), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    root.add(new THREE.Mesh(mk(U, CU, IU), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    // people strolling along the walkway, dark against the sky, some by the rail
    const ppl = []; let sd = 7;
    const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 34; k++) {
      const u = 0.03 + 0.94 * r(), q = arc.getPointAt(u), tng = arc.getTangentAt(u), off = (r() - 0.5) * 0.4;
      const h = 0.3 + 0.05 * r();
      const body = new THREE.CylinderGeometry(0.035, 0.045, h * 0.78, 5); body.translate(q.x - tng.z * off, Y + h * 0.39, q.z + tng.x * off); ppl.push(body);
      const head = new THREE.SphereGeometry(0.035, 5, 4); head.translate(q.x - tng.z * off, Y + h * 0.9, q.z + tng.x * off); ppl.push(head);
    }
    root.add(new THREE.Mesh(mergeGeometries(ppl.map(g => g.toNonIndexed())), new THREE.MeshBasicMaterial({ color: '#141018' })));
  }
  // the warm LED strip along the foot of each balustrade, as in photos of the Skyway at dusk: it lights the
  // deck's edges and the glass panels, a thin golden line curving away between the trees
  {
    const foot = [], glowP = [];
    for (const off of [0.27, -0.27]) for (let i = 0; i < pts.length; i++) {
      const tng = arc.getTangentAt(i / (pts.length - 1)), q = pts[i].clone().add(new THREE.Vector3(-tng.z, 0, tng.x).multiplyScalar(off));
      foot.push(q.x, Y + 0.025, q.z); if (i % 3 === 0) glowP.push(q.x, Y + 0.05, q.z);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(foot, 3));
    root.add(new THREE.Points(fg, new THREE.PointsMaterial({ color: '#ffcf7a', size: 0.05 })));
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowP, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    const rg = x.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.fillRect(0, 0, 32, 32);
    root.add(new THREE.Points(gg, new THREE.PointsMaterial({ color: '#ffb257', size: 0.28, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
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
      // Garden Rhapsody, tamed: every so often each tree takes a new colour, which climbs the trunk from the
      // uplights at its foot and then radiates out across the canopy from the hub; the trees run out of step
      const C = 5, A = new THREE.Color(), B = new THREE.Color();
      all.forEach(({ mats, phase }, i) => {
        const s = t + (phase % 1.7) + 1000, k = Math.floor(s / C), prog = Math.min(1, (s - k * C) / 3);
        const hA = SHOW[(k + i) % SHOW.length], hB = SHOW[(k + i + 1) % SHOW.length];
        const rise = Math.min(1.08, prog / 0.6 * 1.08), wave = Math.max(0, Math.min(1, (prog - 0.6) / 0.4));
        const l = 0.94 + 0.06 * Math.sin(t * 0.5 + phase * 2);
        mats.trunk.uniforms.tintA.value.setHSL(hA, 0.8, 0.55); mats.trunk.uniforms.tint2.value.setHSL(hB, 0.8, 0.55); mats.trunk.uniforms.rise.value = rise;
        mats.membrane.uniforms.tintA.value.setHSL(hA, 0.85, 0.5).multiplyScalar(l); mats.membrane.uniforms.tint2.value.setHSL(hB, 0.85, 0.5).multiplyScalar(l); mats.membrane.uniforms.wave.value = wave;
        A.setHSL(hA, 0.8, 0.5); B.setHSL(hB, 0.8, 0.5); const now = A.lerp(B, wave);
        mats.canopy.emissive.copy(now); mats.steel.emissive.copy(now);
        mats.lights.color.copy(now).lerp(WHITE, 0.45);
        mats.leaf.color.copy(now).lerp(WHITE, 0.25).multiplyScalar(1.7);
      });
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
