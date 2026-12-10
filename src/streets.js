// Shared carriageway dimensions keep the painted lanes, kerb and planting setbacks aligned.
import * as THREE from 'three';
import landscape from './data/landscape.json';
import { surfaceTexture, pointIrradiance } from './surfaces.js';
import MAP from './data/marina.json';

export const roadWidth = (kind, lanes) => Math.max(kind===5?.66:1.1, lanes * 0.62) + (kind === 0 ? 0.4 : 0);

// Only installed fixtures should contribute to the geometry, baked light or live lights.
export const promenadeLamps = [];
for(let i=0;i<MAP.lamps.length;i+=2){
  const x=MAP.lamps[i],z=MAP.lamps[i+1];
  if(Math.hypot(x-landscape.merlion[0],z-landscape.merlion[1])<9)continue;
  promenadeLamps.push([x,z]);
}

// Raffles Place: the long park at the heart of the CBD, between the towers. In night photos its granite walks
// run the length of both sides under rows of rain trees, lit by tall park lamps every 20 m or so.
// (Its outline is the map's; the map has no trees or lamps mapped in it.)
const RP = landscape.parks.find(([, r]) => r && inRing(r, 71, 176))?.[1];
export const rafflesPlace = { trees: [], lamps: [] };
if (RP) {
  // the two long sides, north and south, each from the bay end to the far end
  const N = [[96.55, 160.19], [49.91, 175.6]], S = [[98.53, 165.8], [56.54, 181.24]];
  const side = ([a, b], treeIn, lampIn) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    // inward: whichever normal points into the park
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, sgn = inRing(RP, mx - uz * 2, mz + ux * 2) ? 1 : -1;
    const nx = -uz * sgn, nz = ux * sgn;
    for (let d = 2.2; d < L - 2; d += 3.3) {
      const x = a[0] + ux * d + nx * treeIn, z = a[1] + uz * d + nz * treeIn;
      if (inRing(RP, x, z)) rafflesPlace.trees.push([x, z]);
    }
    for (let d = 4; d < L - 2; d += 4.2) {
      const x = a[0] + ux * d + nx * lampIn, z = a[1] + uz * d + nz * lampIn;
      if (inRing(RP, x, z)) { rafflesPlace.lamps.push([x, z]); promenadeLamps.push([x, z]); }
    }
  };
  side(N, 1.5, 0.55);
  side(S, 1.5, 0.55);
}

const block = 12;
const nearby = new Map();
function key(x, z) {
  return x + ',' + z;
}
function indexSegment(ax, az, bx, bz, radius) {
  const segment = { ax, az, dx: bx - ax, dz: bz - az, radius };
  segment.length2 = segment.dx ** 2 + segment.dz ** 2;
  for (
    let x = Math.floor((Math.min(ax, bx) - radius) / block);
    x <= Math.floor((Math.max(ax, bx) + radius) / block);
    x++
  )
    for (
      let z = Math.floor((Math.min(az, bz) - radius) / block);
      z <= Math.floor((Math.max(az, bz) + radius) / block);
      z++
    ) {
      const id = key(x, z);
      if (!nearby.has(id)) nearby.set(id, []);
      nearby.get(id).push(segment);
    }
}
function canPlant(x, z) {
  for (const s of nearby.get(key(Math.floor(x / block), Math.floor(z / block))) || []) {
    const t = THREE.MathUtils.clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / (s.length2 || 1), 0, 1);
    if (Math.hypot(x - s.ax - t * s.dx, z - s.az - t * s.dz) < s.radius) return false;
  }
  return true;
}

export function inRing(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[i + 1],
      b = ring[j + 1];
    if (a > z !== b > z && x < ring[i] + ((ring[j] - ring[i]) * (z - a)) / (b - a)) inside = !inside;
  }
  return inside;
}
export function plantingSpace() {
  nearby.clear();
  for (const [cls, lanes, , line] of MAP.traffic) {
    for (let i = 3; i < line.length; i += 3)
      indexSegment(line[i - 3], line[i - 1], line[i], line[i + 2], roadWidth(cls, lanes) / 2 + 4.6);
  }
  for (const [, width, line] of MAP.bridges)
    for (let i = 3; i < line.length; i += 3)
      indexSegment(line[i - 3], line[i - 1], line[i], line[i + 2], width / 2 + 4.6);
  for (const [, width, line] of landscape.paths)
    for (let i = 2; i < line.length; i += 2)
      indexSegment(line[i - 2], line[i - 1], line[i], line[i + 1], width / 2 + 1.1);
  const footprints = MAP.b.map((b) => {
    const ring = b[4];
    const xs = ring.filter((_, i) => !(i % 2)),
      zs = ring.filter((_, i) => i % 2);
    return { ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  return (x, z) =>
    canPlant(x, z) &&
    MAP.land.some(([outer, ...holes]) => inRing(outer, x, z) && !holes.some((h) => inRing(h, x, z))) &&
    !footprints.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inRing(b.ring, x, z));
}

// Junction clearance uses the union of road directions at each map node. Straight joins
// between OSM ways keep their markings, while a T or four-way junction clears them.
let network;
export function streetNetwork() {
  if (network) return network;
  const grid = new Map(),
    nodes = new Map(),
    segments = [];
  const cell = (x, z) => key(Math.floor(x / block), Math.floor(z / block));
  for (const [cls, lanes, one, line] of MAP.traffic) {
    const width = roadWidth(cls, lanes);
    let run = 0;
    for (let i = 3; i < line.length; i += 3) {
      const ax = line[i - 3],
        az = line[i - 1],
        bx = line[i],
        bz = line[i + 2];
      const dx = bx - ax,
        dz = bz - az,
        len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const s = { ax, az, dx, dz, len, width, cls, run, one, ay: line[i - 2], by: line[i + 1] };
      segments.push(s);
      run += len;
      for (const [x, z, otherX, otherZ] of [
        [ax, az, bx, bz],
        [bx, bz, ax, az],
      ]) {
        const id = key(x, z);
        if (!nodes.has(id)) nodes.set(id, { x, z, width, adj: new Set() });
        const node = nodes.get(id);
        node.width = Math.max(node.width, width);
        node.adj.add(key(otherX, otherZ));
      }
      for (
        let x = Math.floor((Math.min(ax, bx) - width) / block);
        x <= Math.floor((Math.max(ax, bx) + width) / block);
        x++
      )
        for (
          let z = Math.floor((Math.min(az, bz) - width) / block);
          z <= Math.floor((Math.max(az, bz) + width) / block);
          z++
        ) {
          const id = key(x, z);
          if (!grid.has(id)) grid.set(id, []);
          grid.get(id).push(s);
        }
    }
  }
  const distance = (s, x, z) => {
    const t = THREE.MathUtils.clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / (s.len * s.len), 0, 1);
    return Math.hypot(x - s.ax - t * s.dx, z - s.az - t * s.dz);
  };
  const lamps = [],
    used = new Map();
  for (const s of segments) {
    // (minor roads have none, except St Andrew's Road along the Padang, lit in front of City Hall and the Supreme Court)
    const civicFront = s.cls === 3 && Math.min(s.ax, s.ax + s.dx) > -82 && Math.max(s.ax, s.ax + s.dx) < -26 && Math.min(s.az, s.az + s.dz) > 211 && Math.max(s.az, s.az + s.dz) < 218;
    if ((s.cls > 2 && !civicFront) || Math.max(s.ay, s.by) > 0.9) continue;
    const spacing = s.cls === 0 ? 7.2 : 5.8;
    for (let at = Math.ceil((s.run + 0.005) / spacing) * spacing - s.run; at < s.len; at += spacing) {
      const t = at / s.len,
        side = Math.round((s.run + at) / spacing) % 2 ? 1 : -1;
      const dx = (side * s.dz) / s.len,
        dz = (-side * s.dx) / s.len;
      const x = s.ax + t * s.dx + dx * (s.width / 2 + 0.32),
        z = s.az + t * s.dz + dz * (s.width / 2 + 0.32);
      const near = grid.get(cell(x, z)) || [];
      if (near.some((o) => o !== s && distance(o, x, z) < o.width / 2 + 0.18)) continue;
      const id = key(Math.round(x / 2.5), Math.round(z / 2.5));
      if (used.has(id)) continue;
      used.set(id, true);
      lamps.push({ x, z, angle: Math.atan2(dz, -dx), cls: s.cls });
    }
  }
  const crossings = [];
  for (const [x, z, zebra] of landscape.crossings) {
    let best,
      d = 0.38;
    for (const s of grid.get(cell(x, z)) || []) {
      const candidate = distance(s, x, z);
      if (candidate < d && Math.max(s.ay, s.by) < 0.9) {
        best = s;
        d = candidate;
      }
    }
    if (best) crossings.push({ x, z, zebra, angle: Math.atan2(best.dz, best.dx), width: best.width });
  }
  network = { lamps, crossings, junctions: [...nodes.values()].filter((n) => n.adj.size >= 3) };
  return network;
}

function intersectionMask(region) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d'),
    scale = c.width / region.z,
    data = streetNetwork();
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = 'black';
  for (const j of [...data.junctions, ...data.crossings]) {
    ctx.beginPath();
    ctx.arc(
      (j.x - region.x) * scale,
      (j.z - region.y) * scale,
      (j.width * 0.55 + 0.34) * scale,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
}

export function crossingPaint() {
  const pos = [];
  function paint(c, u, v, length, width) {
    const co = Math.cos(c.angle),
      si = Math.sin(c.angle);
    for (const [a, b] of [
      [-1, -1],
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const x = u + (a * length) / 2,
        z = v + (b * width) / 2;
      pos.push(c.x + x * co - z * si, 0.785, c.z + x * si + z * co);
    }
  }
  for (const c of streetNetwork().crossings) {
    const count = Math.max(2, Math.floor(c.width / (c.zebra ? 0.19 : 0.22)));
    for (let i = 0; i < count; i++) {
      const v = ((i + 0.5 - count / 2) * c.width) / count;
      if (c.zebra) paint(c, 0, v, 0.57, 0.09);
      else for (const sign of [-1, 1]) paint(c, sign * 0.36, v, 0.052, 0.075);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#98978e', side: THREE.DoubleSide }));
  mesh.name = 'Mapped pedestrian crossings';
  return mesh;
}

export function roadSurface(lightMap, region) {
  const kerbPositions=[], kerbColors=[], kerbIndices=[];
  const pos = [],
    section = [],
    indices = [];
  for (const [cls, lanes, one, line] of MAP.traffic) {
    const width = roadWidth(cls, lanes);
    let at = 0;
    const first = pos.length / 3;
    const streetKerb=cls>0 && cls<5 && Math.hypot(line[0],line[2]-100)<260 && line.every((v,k)=>k%3!==1 || v<.9);

    for (let i = 0; i < line.length; i += 3) {
      const x = line[i],
        z = line[i + 2],
        last = line.length - 3;
      const a = Math.max(0, i - 3),
        b = Math.min(last, i + 3);
      const dx = line[b] - line[a],
        dz = line[b + 2] - line[a + 2],
        l = Math.hypot(dx, dz) || 1;
      if (i) at += Math.hypot(x - line[a], z - line[a + 2]);
      const y = line[i + 1] > 0.88 ? line[i + 1] + 0.016 : 0.77;
      for (const side of [-1, 1]) {
        pos.push(x + (((side * dz) / l) * width) / 2, y, z - (((side * dx) / l) * width) / 2);
        section.push(
          (side * width) / 2,
          at,
          width,
          cls === 3 && lanes < 2 ? 1 : lanes,
          one && cls < 2 ? 1 : 0,
        );
      }
      if(streetKerb){
        for(const side of [-1,1]){
          const start=kerbPositions.length/3;
          for(const [offset,height,brightness] of [[0,.005,.44],[.012,.029,.79],[.044,.031,1.],[.082,.031,.93]]){
            const r=side*(width*.5+offset);
            kerbPositions.push(x+dz/l*r,y+height,z-dx/l*r);
            kerbColors.push(.105*brightness,.098*brightness,.087*brightness);
          }
          if(i)for(let j=0;j<3;j++){
            const k=start+j;
            kerbIndices.push(k-8,k,k+1,k-8,k+1,k-7);
          }
        }
      }
      if (i) {
        const j = first + (i / 3) * 2;
        indices.push(j - 2, j, j - 1, j - 1, j, j + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const data = new THREE.InterleavedBuffer(new Float32Array(section), 5);
  geo.setAttribute('profile', new THREE.InterleavedBufferAttribute(data, 4, 0));
  geo.setAttribute('yellow', new THREE.InterleavedBufferAttribute(data, 1, 4));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: true, lights: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      lightMap: { value: lightMap },
      junctionMap: { value: intersectionMask(region) },
      region: { value: region },
      scans: { value: surfaceTexture('ground-scans') },
      asphaltDetail: { value: surfaceTexture('asphalt-surface') },
    },
    vertexShader: `#include <fog_pars_vertex>
      attribute vec4 profile; attribute float yellow;
      varying vec4 v; varying float vYellow; varying vec2 vXZ; varying float roadY;
      void main(){ v=profile; vYellow=yellow; vXZ=position.xz; roadY=position.y;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <fog_pars_fragment>
      ${pointIrradiance}
      uniform sampler2D lightMap, junctionMap, scans, asphaltDetail; uniform vec3 region;
      varying vec4 v; varying float vYellow; varying vec2 vXZ; varying float roadY;
      float stripe(float distanceToLine,float halfWidth,float footprint){
        return clamp((halfWidth + footprint*.5 - distanceToLine)/footprint,0.,1.) * min(1.,2.*halfWidth/footprint);
      }
      void main(){
        float fw=max(fwidth(v.x),0.003), gutter=v.z*.5-abs(v.x), pitch=v.z/v.w;
        float divider=abs(fract((v.x+v.z*.5)/pitch+.5)-.5)*pitch;
        float dash=abs(fract(v.y/1.85+.5)-.5)*1.85;
        float ink=stripe(divider,.0135,fw)*stripe(dash,.36,max(fwidth(v.y),.005))*smoothstep(.1,.22,gutter);
        float edge=stripe(abs(gutter-.065),.012,fw)*vYellow;
        float keepPaint = texture2D(junctionMap,(vXZ-region.xy)/region.z).r; ink *= keepPaint; edge *= keepPaint;
        vec3 lamps=texture2D(lightMap,(vXZ-region.xy)/region.z).rgb;
        vec2 uv = vXZ / .578;
        float aggregate = texture2D(scans,uv).r;
        vec3 surface = texture2D(asphaltDetail,uv).rgb;
        vec3 viewDir = normalize(cameraPosition - vec3(vXZ.x,.77,vXZ.y));
        vec3 normal = normalize(vec3((surface.r-.5)*.23,1.,(surface.g-.5)*.23));
        float sheen = pow(1.-max(dot(viewDir,normal),0.),4.)*(1.-surface.b);
        vec3 asphalt=(vec3(.014,.016,.020)+lamps*.67)*(.73+.52*aggregate)
          + (vec3(.025,.035,.047)+lamps*.85)*sheen;
        vec3 paint=vec3(.21,.22,.23)+lamps*1.6;
        vec3 col=mix(asphalt,paint,ink);
        col=mix(col,vec3(.31,.19,.042)+lamps,edge);
        col += pointIrradiance(vec3(vXZ.x,roadY,vXZ.y),normal)*mix(vec3(.035,.034,.032),vec3(.32),max(ink,edge));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Mapped carriageways and lane paint';
  const kerbGeometry=new THREE.BufferGeometry();
  kerbGeometry.setAttribute('position',new THREE.Float32BufferAttribute(kerbPositions,3));
  kerbGeometry.setAttribute('color',new THREE.Float32BufferAttribute(kerbColors,3));
  kerbGeometry.setIndex(kerbIndices);
  const concrete=new THREE.ShaderMaterial({vertexColors:true,side:THREE.DoubleSide,
    uniforms:{lightMap:{value:lightMap},junctionMap:mat.uniforms.junctionMap,region:{value:region}},
    vertexShader:`varying vec3 tint; varying vec2 xz; void main(){tint=color; xz=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 tint; varying vec2 xz; uniform vec3 region; uniform sampler2D junctionMap, lightMap;
    void main(){vec2 uv=(xz-region.xy)/region.z; if(texture2D(junctionMap,uv).r<.92)discard;
    vec3 spill=texture2D(lightMap,uv).rgb; gl_FragColor=vec4(tint*(.22+spill*2.1),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`});
  const kerbs=new THREE.Mesh(kerbGeometry,concrete);
  kerbs.name='Raised kerbs along surface streets'; mesh.add(kerbs);
  return mesh;
}
