// Loads the real 3D models and dresses them for night.
// Models: Marina Bay Sands towers, Supertree Grove and ArtScience Museum (3D Warehouse),
// Helix Bridge (Sengchor on Sketchfab, CC BY 4.0). All were converted and compressed for phones.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const load = url => new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej));

// Lit windows projected in world space, so any imported facade gets floors and rooms
// at true scale without needing UVs from the original model.
export function windowMaterial(tex, { cellW, cellH, color = '#141a26', intensity = 1.1, metal = 0.7, rough = 0.28 }) {
  const mat = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive: '#ffffff', emissiveIntensity: intensity, envMapIntensity: 1, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.tWin = { value: tex };
    sh.uniforms.winScale = { value: new THREE.Vector2(cellW, cellH) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm; uniform sampler2D tWin; uniform vec2 winScale;')
      .replace('#include <emissivemap_fragment>', `
        vec3 wn = normalize(vWNrm);
        float side = 1.0 - smoothstep(0.3, 0.55, abs(wn.y));
        vec2 tdir = normalize(vec2(-wn.z, wn.x) + vec2(1e-4));
        vec2 wuv = vec2(dot(vWPos.xz, tdir) / winScale.x, vWPos.y / winScale.y);
        totalEmissiveRadiance *= texture2D(tWin, wuv).rgb * side;`);
  };
  return mat;
}

// Tower centres in the MBS model's own coordinates (metres), measured from the file.
const MBS_TOWERS = [[167, -132.5], [224, -223.5], [261, -326.5]];

export async function loadModels(scene, { mbsFacade, onMBS, onLotus, onTrees, windowScale = 1 } = {}) {
  const jobs = [];

  // ── ArtScience Museum
  if (onLotus) jobs.push(load('models/artscience.glb').then(m => {
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3());
    // white fibre-reinforced skin, floodlit plain warm-white from round its pool (purple only during light shows)
    const white = floodlit(new THREE.MeshStandardMaterial({ color: '#ece7de', roughness: 0.42, metalness: 0.0, emissive: '#141312', envMapIntensity: 0.9, side: THREE.DoubleSide }),
      [[-36.2, 0.4, 26.5, 0.5, 0.46, 0.4, 7.5], [-25.2, 0.4, 37.5, 0.48, 0.45, 0.4, 7.5], [-47.2, 0.4, 37.5, 0.5, 0.46, 0.4, 7.5], [-36.2, 0.4, 48.5, 0.48, 0.45, 0.4, 7.5], [-36.2, 18, 37.5, 0.02, 0.02, 0.03, 18]]);
    const glass = new THREE.MeshStandardMaterial({ color: '#344853', roughness: 0.17, metalness: 0.48, emissive: '#596a78', emissiveIntensity: 0.2, envMapIntensity: 1.2 });
    m.traverse(o => {
      if (!o.isMesh) return;
      const original = o.material;
      const geom = o.geometry;
      // The SketchUp exporter stores cladding, metalwork and glazing in a shared
      // palette texture. Keep those UVs when smoothing the curved skin.
      o.geometry = toCreasedNormals(geom, Math.PI * 0.31);
      const material = (original.transparent ? glass : white).clone();
      material.map = original.map;
      if (!original.transparent) {
        material.onBeforeCompile = white.onBeforeCompile;
        material.customProgramCacheKey = white.customProgramCacheKey;
      }
      o.material = material;
      o.castShadow = o.receiveShadow = true;
    });
    m.position.set(-c.x, 0, -c.z);   // model y = 0 is ground level; the pool sits below it
    const holder = new THREE.Group(); holder.add(m); holder.scale.setScalar(0.2);
    onLotus && onLotus(holder);
  }).catch(e => console.warn('ArtScience model', e)));

  // (the Supertree Grove is built in code now, at the real trees' spots: see supertrees.js)

  return Promise.all(jobs);
}

// Floodlighting for a landmark: lamps at fixed spots (usually round its base) light it per pixel, so curved
// surfaces shade smoothly instead of glowing flat. lamps: [[x, y, z, r, g, b, reach], ...] in world units.
export function floodlit(mat, lamps) {
  const P = lamps.map(l => new THREE.Vector3(l[0], l[1], l[2])), C = lamps.map(l => new THREE.Vector3(l[3], l[4], l[5])), K = lamps.map(l => l[6]);
  mat.onBeforeCompile = sh => {
    sh.uniforms.fP = { value: P }; sh.uniforms.fC = { value: C }; sh.uniforms.fK = { value: K };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFW; varying vec3 vFN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vFN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFW; varying vec3 vFN; uniform vec3 fP[${lamps.length}]; uniform vec3 fC[${lamps.length}]; uniform float fK[${lamps.length}];`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 fn = normalize(vFN); if (!gl_FrontFacing) fn = -fn;
        vec3 flood = vec3(0.);
        for (int i = 0; i < ${lamps.length}; i++) {
          vec3 L = fP[i] - vFW; float d = length(L); L /= d;
          float wrap = max(dot(fn, L) * 0.8 + 0.2, 0.);
          flood += fC[i] * wrap / (1. + (d * d) / (fK[i] * fK[i]));
        }
        totalEmissiveRadiance += diffuseColor.rgb * flood;`);
  };
  mat.customProgramCacheKey = () => 'flood' + lamps.length + lamps.flat().join(',');
  mat.userData.lampP = P;   // move these if the model is placed after (they are world positions)
  return mat;
}
