import * as THREE from 'three';
import landscape from './data/landscape.json';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Allsop, Dallard & McNiven, "The Singapore Flyer and Design of Giant Observation Wheels",
// figs. 1 and 3. Scene scale is 5.19 m/unit. Pods are approx. 4 m across and 7 m long.
export function singaporeFlyer(scale) {
  const g = new THREE.Group(),
    rotor = new THREE.Group();
  g.name = 'Singapore Flyer';
  const radius = 75 / scale,
    top = 165 / scale,
    podRadius = 2 / scale;
  const offset = radius + 0.57,
    hubY = top - offset - podRadius;
  const depth = 0.46,
    tau = Math.PI * 2;
  const point = (a, r, z) => new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z);
  const metal = (color, emissive, strength, roughness = 0.38) =>
    new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: strength,
      roughness,
      metalness: 0.46,
    });
  const silver = metal('#9aa6ae', '#5c6478', 0.1);
  // The rim's LED strings: at night the whole rim is traced in light that slowly changes colour (white, ice
  // blue, violet, back to white), dots close enough to read as a line from across the bay
  const blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.9, 1.1) });
  // (night photos: the whole rim truss glows, LEDs along every chord and lacing member, a broad band of
  // white-lavender light, not a thin line on a dark wheel)
  const rimLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.05, 1.4) });
  const ledMat = new THREE.PointsMaterial({ color: new THREE.Color(2.2, 2.2, 2.6), size: 0.16, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  // the columns are floodlit from their feet, brightest low down
  const column = metal('#a4adb8', '#9fb2d6', 0.55);
  column.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= .15 + 1.6 * exp(-vH / 5.);');
  };
  const rail = metal('#a5aeba', '#737f9f', 0.4);
  const mullion = metal('#678092', '#61778a', 0.42);
  const deck = metal('#999389', '#413e37', 0.28, .82);
  // the cabins are lit inside: cool white light through the glass all round
  const glass = metal('#3a5866', '#cfe6ff', 0.95, 0.12);
  function rod(a, b, r1, r2 = r1, sides = 8) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const geom = new THREE.CylinderGeometry(r2, r1, dir.length(), sides);
    geom.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
    );
    return geom.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  function batch(parent, parts, mat) {
    parent.add(new THREE.Mesh(mergeGeometries(parts), mat));
  }
  const spokeU = { uTime: { value: 0 }, uCol: { value: new THREE.Color('#b4bce8') }, uR: { value: radius } };
  const spokeMat = new THREE.ShaderMaterial({
    uniforms: spokeU, transparent: true, depthWrite: false,
    vertexShader: 'varying float vR; void main(){ vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uTime, uR; uniform vec3 uCol; varying float vR;
      void main(){
        float front = fract(uTime / 2.5) * 1.3 - .15, r = vR / uR;
        float pulse = exp(-pow((r - front) / .07, 2.));
        gl_FragColor = vec4(mix(mix(vec3(.71, .74, .91), uCol, .6), uCol * 1.6, pulse), .4 + .5 * pulse);
      }`,
  });
  const rim = [],
    lamps = [],
    cables = [];
  for (const z of [-depth, depth]) {
    rim.push(new THREE.TorusGeometry(radius, 0.083, 8, 168).translate(0, 0, z));
    lamps.push(new THREE.TorusGeometry(radius + 0.075, 0.023, 5, 168).translate(0, 0, z));
  }
  for (let i = 0; i < 112; i++) {
    const a = (i / 112) * tau;
    rim.push(rod(point(a, radius, -depth), point(a, radius, depth), 0.043));
    if (i % 4 === 0)
      for (const z of [-depth, depth]) {
        rim.push(rod(point(a - 0.023, radius, z), point(a, offset, z), 0.048));
        rim.push(rod(point(a + 0.023, radius, z), point(a, offset, z), 0.048));
      }
    if (i % 2 === 0)
      for (const sign of [-1, 1]) {
        cables.push(point(a + sign * 0.08, 0.63, sign * 1.93), point(a, radius - 0.08, -sign * depth));
      }
  }
  batch(rotor, rim, rimLit);
  batch(rotor, lamps, blue);
  const leds = [];
  for (let i = 0; i < 420; i++) { const a = (i / 420) * tau; for (const z of [-depth, depth]) { const q = point(a, radius + 0.1, z); leds.push(q.x, q.y, q.z); } }
  for (let i = 0; i < 112; i += 2) { const q = point((i / 112) * tau, offset - 0.08, 0); leds.push(q.x, q.y, q.z); }
  const ledGeo = new THREE.BufferGeometry(); ledGeo.setAttribute('position', new THREE.Float32BufferAttribute(leds, 3));
  rotor.add(new THREE.Points(ledGeo, ledMat));
  rotor.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(cables),
      // the spokes catch the rim's light: a fine fan, visible in photos; their LEDs carry a soft pulse of the
      // rim's colour out from the hub to the rim every few seconds (the light show)
      spokeMat,
    ),
  );
  const hub = new THREE.CylinderGeometry(0.56, 0.56, 4.8, 32).rotateX(Math.PI / 2);
  batch(
    rotor,
    [
      hub,
      ...[-1.93, 1.93].map((z) =>
        new THREE.CylinderGeometry(0.76, 0.76, 0.2, 32).rotateX(Math.PI / 2).translate(0, 0, z),
      ),
    ],
    silver,
  );
  rotor.position.y = hubY;
  g.add(rotor);

  // Two massive columns and four fine cable stays. The former four solid legs visually
  // overwhelmed the spokes, particularly from the opposite side of the bay.
  const columns = [],
    stays = [];
  for (const sign of [-1, 1]) {
    const bearing = new THREE.Vector3(0, hubY, sign * 2.48);
    columns.push(rod(new THREE.Vector3(0, 0.72, sign * 3.65), bearing, 0.31, 0.27, 18));
    for (const x of [-10.8, 10.8])
      for (const d of [-0.052, 0.052]) {
        stays.push(
          rod(
            new THREE.Vector3(x + d, 1.35, sign * 7.75),
            bearing.clone().add(new THREE.Vector3(d, -0.27, 0)),
            0.025,
          ),
        );
      }
  }
  batch(g, columns, column);
  batch(g, stays, rail);

  // The cabin shell has glazed curved sides and circular end windows. Roof, sill, hoops,
  // window posts and ceiling strip read at different distances. All 28 cabins stay level.
  const length = 7 / scale;
  const tube = (r, start, span) =>
    new THREE.CylinderGeometry(r, r, length, 28, 1, true, start, span).rotateX(Math.PI / 2);
  const parts = [
    {
      mat: glass,
      geo: mergeGeometries([
        tube(podRadius, 0, tau),
        ...[-1, 1].map((s) =>
          new THREE.CircleGeometry(podRadius - 0.04, 28)
            .rotateY(s < 0 ? Math.PI : 0)
            .translate(0, 0, (s * length) / 2),
        ),
      ]),
    },
    {
      mat: silver,
      geo: mergeGeometries([
        tube(podRadius + 0.01, Math.PI * 0.76, Math.PI * 0.48),
        tube(podRadius + 0.008, -0.62, 1.24),
        ...[-0.5, -0.22, 0.22, 0.5].map((v) =>
          new THREE.TorusGeometry(podRadius, 0.025, 6, 28).translate(0, 0, v * length),
        ),
      ]),
    },
    {
      mat: metal('#f0dbc2', '#ffdeb2', 1.05),
      geo: mergeGeometries(
        [-1, 1].map((s) =>
          new THREE.BoxGeometry(0.035, 0.035, length * 0.94).translate(
            s * podRadius * 0.78,
            podRadius * 0.64,
            0,
          ),
        ),
      ),
    },
  ];
  const pods = parts.map(({ geo, mat }) => {
    const m = new THREE.InstancedMesh(geo, mat, 28);
    m.frustumCulled = false;
    g.add(m);
    return m;
  });
  const rings=landscape.flyer.slabs.map(flat=>{
    const r=[];for(let i=0;i<flat.length;i+=2)r.push(new THREE.Vector2(flat[i],-flat[i+1]));
    return r;
  });
  const courtyard=new THREE.Path();
  courtyard.absellipse(0,0,4.25,2.15,0,tau,true);
  function slab(outer,inner,y,thickness){
    const shape=new THREE.Shape(outer);shape.holes.push(inner);
    return new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:32})
      .rotateX(-Math.PI/2).translate(0,y,0);
  }
  const floors=[], posts=[], storefronts=[], fascia=[], planting=[], fixtures=[];
  for(let floor=0;floor<3;floor++){
    const outline=rings[floor], y=.76+floor*.73;
    floors.push(slab(outline,courtyard,y+.62,.12));
    const inset=new THREE.Path(rings[floor+1]);
    planting.push(slab(outline,inset,y+.741,.025));
    for(let i=0;i<outline.length;i++){
      const a=outline[i], b=outline[(i+1)%outline.length];
      const dx=b.x-a.x, dz=a.y-b.y, len=a.distanceTo(b);
      if(len<.05)continue;
      const n=Math.max(1,Math.round(len/.76));
      const cs=new THREE.Vector2(a.x+b.x,-a.y-b.y).normalize();
      for(let j=0;j<n;j++){
        const t=(j+.5)/n, x=a.x+dx*t,z=-a.y+dz*t,angle=-Math.atan2(dz,dx);
        posts.push(new THREE.BoxGeometry(.056,.63,.075).rotateY(angle).translate(x-cs.x*.14,y+.31,z-cs.y*.14));
        storefronts.push(new THREE.BoxGeometry(len/n*.91,.47,.045).rotateY(angle).translate(x-cs.x*.49,y+.27,z-cs.y*.49));
        if(j%3===1)fixtures.push(new THREE.BoxGeometry(len/n*.48,.018,.04).rotateY(angle).translate(x-cs.x*.34,y+.57,z-cs.y*.34));
      }
      fascia.push(new THREE.BoxGeometry(len,.064,.048).rotateY(-Math.atan2(dz,dx)).translate((a.x+b.x)/2,y+.68,-(a.y+b.y)/2));
    }
  }
  const roofBed=[];
  for(let i=0;i<landscape.flyer.planting.length;i+=2)roofBed.push(new THREE.Vector2(landscape.flyer.planting[i],-landscape.flyer.planting[i+1]));
  const innerGarden=new THREE.Path();innerGarden.absellipse(0,0,5.6,3.45,0,tau,true);
  planting.push(slab(roofBed,innerGarden,2.98,.09));
  batch(g,floors,deck);batch(g,posts,mullion);
  batch(g,storefronts,metal('#6a5a48','#ffc27e',.85,.27));   // the terminal's glazed shopfronts, warm-lit (photos)
  batch(g,planting,metal('#465f3a','#273b23',.49,.9));
  batch(g,fascia,metal('#aa9e88','#705d42',.31));
  batch(g,fixtures,metal('#f2c38e','#ffe0a4',1.2));
  const transform = new THREE.Matrix4();
  const RIM = ['#dcd8ff', '#ff4ad0', '#7a5aff', '#2ad8ff', '#a07aff', '#e4f0ff'].map(c => new THREE.Color(c)), _c = new THREE.Color();
  g.userData.update = (t) => {
    const angle = (t * tau) / 1800;
    rotor.rotation.z = angle;
    // the colour show: the rim's light strips fade slowly from one soft colour to the next (white-lavender,
    // magenta, cyan, violet, ice blue), as described by photographers of the wheel at night
    const q = (t / 2.5) % RIM.length, i0 = Math.floor(q), f = q - i0, ff = f * f * (3 - 2 * f);
    _c.copy(RIM[i0]).lerp(RIM[(i0 + 1) % RIM.length], ff);
    blue.color.copy(_c).multiplyScalar(0.8);
    ledMat.color.copy(_c).multiplyScalar(1.25);
    rimLit.color.copy(_c).multiplyScalar(0.85);
    spokeU.uTime.value = t; spokeU.uCol.value.copy(_c);
    for (let i = 0; i < 28; i++) {
      const a = (i * tau) / 28 + angle;
      transform.makeTranslation(offset * Math.cos(a), hubY + offset * Math.sin(a), 0);
      for (const m of pods) m.setMatrixAt(i, transform);
    }
    for (const m of pods) m.instanceMatrix.needsUpdate = true;
  };
  g.userData.update(0);
  return g;
}
