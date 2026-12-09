import * as THREE from 'three';
import landscape from './data/landscape.json';
import { inRing } from './streets.js';

export function groveLandscape(grove, terrain, canPlant, trees) {
  const root = new THREE.Group();
  const [cx, cz] = grove;
  const paths = [], triangles = [], lamps = [];
  for (const [,width,flat] of landscape.paths) {
    let length = 0;
    const first = paths.length/3;
    if (!flat.some((x,i) => i%2===0 && Math.hypot(x-cx,flat[i+1]-cz)<44)) continue;
    for (let i=0; i<flat.length; i+=2) {
      const x = flat[i], z = flat[i+1], prev = Math.max(0,i-2), next=Math.min(flat.length-2,i+2);
      const dx=flat[next]-flat[prev], dz=flat[next+1]-flat[prev+1], d=Math.hypot(dx,dz)||1;
      const y=terrain.height(x,z)+.018;
      for (const side of [-1,1]) paths.push(x+side*dz/d*width/2,y,z-side*dx/d*width/2);
      if (i) {
        const j=first+i;
        triangles.push(j-2,j-1,j,j-1,j+1,j);
        const seg=Math.hypot(x-flat[i-2],z-flat[i-1]);
        for(let at=5.5-length%5.5; at<=seg; at+=5.5) {
          const t=at/seg, px=flat[i-2]+t*(x-flat[i-2])+dz/d*(width*.5+.09);
          const pz=flat[i-1]+t*(z-flat[i-1])-dx/d*(width*.5+.09);
          if(Math.hypot(px-cx,pz-cz)<35 && lamps.every(p=>Math.hypot(p[0]-px,p[2]-pz)>2.8))
            lamps.push([px,terrain.height(px,pz),pz]);
        }
        length+=seg;
      }
    }
  }
  const ribbon=new THREE.BufferGeometry();
  ribbon.setAttribute('position',new THREE.Float32BufferAttribute(paths,3));
  ribbon.setIndex(triangles); ribbon.computeVertexNormals();
  const paving=new THREE.MeshStandardMaterial({color:'#a59888',emissive:'#2a2727',roughness:.89,side:THREE.DoubleSide});
  root.add(new THREE.Mesh(ribbon,paving));
  function batch(geometry,material,items){
    const mesh = new THREE.InstancedMesh(geometry,material,items.length);
    const pose = new THREE.Object3D();
    items.forEach(([x,y,z,r=1,h=1,angle=0],i)=>{
      pose.position.set(x,y,z);pose.scale.set(r,h,r);pose.rotation.y=angle;
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    });
    root.add(mesh);return mesh;
  }
  batch(new THREE.CylinderGeometry(.024,.036,.17,7).translate(0,.085,0),new THREE.MeshStandardMaterial({color:'#47514a'}),lamps);
  batch(new THREE.CylinderGeometry(.026,.026,.022,7).translate(0,.16,0),new THREE.MeshStandardMaterial({emissive:'#ffc48d',emissiveIntensity:1.5}),lamps);

  let state=19571;
  const rnd=()=>((state=state*16807%2147483647)/2147483647);
  const greens=landscape.parks.filter(([kind,...rings])=>kind!==1 && rings.some(r=>r.some((x,i)=>i%2===0 && Math.hypot(x-cx,r[i+1]-cz)<65)));
  const beds=[];
  for(let j=0;j<3500;j++){
    const x=cx+(rnd()-.5)*116,z=cz+(rnd()-.5)*96;
    if(!greens.some(([,outer,...holes])=>inRing(outer,x,z)&&!holes.some(h=>inRing(h,x,z))))continue;
    if(!canPlant(x,z)||trees.some(([tx,tz])=>Math.hypot(x-tx,z-tz)<1.9))continue;
    const height=terrain.height(x,z), radius=.25+rnd()*.53;
    beds.push([x,height,z,radius,.36+rnd()*.67,rnd()*6.28]);
  }
  // Curving blades with raised midribs give the beds volume from above and from
  // the paths. The folded leaf planes catch a different amount of the canopy light.
  const verts=[], colors=[];
  for(let j=0;j<29;j++){
    const a=j*2.39996, l=.41+rnd()*.67,h=.35+rnd()*.64,w=.07+rnd()*.075;
    const dx=Math.cos(a), dz=Math.sin(a);
    const pt=(r,y,offset=0)=>[r*dx+offset*dz,y,r*dz-offset*dx];
    const root=pt(.04,0), mid=pt(l*.52,h), left=pt(l*.52,h*.89,w), right=pt(l*.52,h*.89,-w), tip=pt(l,h*.59);
    const c=new THREE.Color().setHSL(.22+rnd()*.12,.31+rnd()*.13,.20+rnd()*.15);
    for(const t of [root,mid,left,root,right,mid,mid,tip,left,mid,right,tip]) {
      verts.push(...t);const k=t===mid?1.3:t===root?.49:.89; colors.push(c.r*k,c.g*k,c.b*k);
    }
  }
  const leaves=new THREE.BufferGeometry();
  leaves.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  leaves.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));leaves.computeVertexNormals();
  batch(leaves,new THREE.MeshLambertMaterial({vertexColors:true,emissive:'#132218',side:THREE.DoubleSide}),beds);
  root.name='Mapped grove paths and planting beds';
  return root;
}
