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
  const silver = metal('#b9c5cc', '#838ca6', 0.24);
  const blue = metal('#ccd1ee', '#9f8bff', 1.65);
  const rail = metal('#a5aeba', '#737f9f', 0.4);
  const mullion = metal('#678092', '#61778a', 0.42);
  const deck = metal('#999389', '#413e37', 0.28, .82);
  const glass = metal('#2b464e', '#324852', 0.27, 0.12);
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
  batch(rotor, rim, silver);
  batch(rotor, lamps, blue);
  rotor.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(cables),
      new THREE.LineBasicMaterial({
        color: '#556072',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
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
  batch(g, columns, silver);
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
  batch(g,storefronts,metal('#454648','#968466',.31,.27));
  batch(g,planting,metal('#465f3a','#273b23',.49,.9));
  batch(g,fascia,metal('#aa9e88','#705d42',.31));
  batch(g,fixtures,metal('#f2c38e','#ffe0a4',1.2));
  const transform = new THREE.Matrix4();
  g.userData.update = (t) => {
    const angle = (t * tau) / 1800;
    rotor.rotation.z = angle;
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
