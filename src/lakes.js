// The lakes of Gardens by the Bay: Dragonfly Lake beside the Supertree Grove, Kingfisher Lake to its south, the
// Water Lily Pond and the smaller ponds, traced from OpenStreetMap. Still, dark water that mirrors the lit
// Supertrees, the conservatories and Marina Bay Sands (a real reflection, drawn only while the camera is close and
// low enough to see them), with a low granite edge and a few warm lights along the banks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import data from './data/garden-lakes.json';

const LAND_Y = 0.75;
const KEEP = [171981655, 171981661, 171981657, 171981659, 172288974, 172299382, 172299378, 172299381];

export function gardenLakes() {
  const root = new THREE.Group();
  const lakes = data.lakes.filter(l => KEEP.includes(l.id));
  const geos = [], edge = [], lamps = [];
  for (const { ring } of lakes) {
    const pts = ring.map(([x, z]) => new THREE.Vector2(x, -z));
    geos.push(new THREE.ShapeGeometry(new THREE.Shape(pts)).toNonIndexed());
    // the granite edge, and lights every few metres along the bank
    let run = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1], l = Math.hypot(bx - ax, bz - az);
      edge.push(ax, LAND_Y + 0.05, az, bx, LAND_Y + 0.05, bz);
      for (let d = (2.2 - run % 2.2); d < l; d += 2.2) lamps.push(ax + (bx - ax) * d / l, LAND_Y + 0.12, az + (bz - az) * d / l);
      run += l;
    }
  }
  const shader = {
    name: 'GardenLake',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main(){ vUv = textureMatrix*vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec4 vUv; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vW.xz * 1.5;
        vec2 rip = vec2(n(p + vec2(time*.25, time*.4)) - .5, n(p*1.4 - vec2(time*.3, time*.15)) - .5);
        vec4 uv = vUv; uv.x += rip.x * .012 * uv.w; uv.y += rip.y * .004 * uv.w;   // lights stretch into vertical streaks
        vec3 refl = texture2DProj(tDiffuse, uv).rgb;
        vec3 V = normalize(cameraPosition - vW);
        float fres = .35 + .65 * pow(1. - clamp(V.y, 0., 1.), 3.);
        vec3 c = vec3(.016, .03, .05) * (1. - fres * .5) + refl * fres;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const geo = mergeGeometries(geos);
  const water = new Reflector(geo, { textureWidth: 512, textureHeight: 512, clipBias: 0.003, shader, multisample: 0 });
  water.rotation.x = -Math.PI / 2; water.position.y = LAND_Y + 0.02;
  geo.computeBoundingSphere();
  const centre = new THREE.Vector3(geo.boundingSphere.center.x, LAND_Y, -geo.boundingSphere.center.y);
  const draw = water.onBeforeRender;
  water.onBeforeRender = (r, sc, cam) => { if (cam.position.y < 40 && cam.position.distanceTo(centre) < 160) draw.call(water, r, sc, cam); };
  root.add(water);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
  root.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#6c6a66' })));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  root.add(new THREE.Points(lg, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.12 })));
  const time = water.material.uniforms.time;
  return { root, update(t) { time.value = t; } };
}
