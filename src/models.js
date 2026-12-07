// Loads the real 3D models and dresses them for night.
// Models: Marina Bay Sands towers, Supertree Grove and ArtScience Museum (3D Warehouse),
// Helix Bridge (Sengchor on Sketchfab, CC BY 4.0). All were converted and compressed for phones.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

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

  // ── Marina Bay Sands towers (the SkyPark is drawn separately, on top)
  jobs.push(load('models/mbs-towers.glb').then(m => {
    const [a, , c] = MBS_TOWERS;
    const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const angle = Math.atan2(-(c[1] - a[1]), c[0] - a[0]);     // turn the row of towers to run left → right
    const pivot = new THREE.Group();
    m.position.set(-mid[0], 0, -mid[1]);
    pivot.add(m);
    pivot.rotation.y = -angle;
    pivot.scale.setScalar(0.2);                                 // metres → scene units
    const mat = windowMaterial(mbsFacade, { cellW: 30 * 0.34 * windowScale, cellH: 110 * 0.64 * windowScale, intensity: 1.15 });
    m.traverse(o => { if (o.isMesh) o.material = mat; });
    onMBS && onMBS(pivot);
  }).catch(e => console.warn('MBS model', e)));

  // ── ArtScience Museum
  jobs.push(load('models/artscience.glb').then(m => {
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3());
    const white = new THREE.MeshStandardMaterial({ color: '#d6d2ca', roughness: 0.55, metalness: 0.1, emissive: '#3b3128', emissiveIntensity: 0.6, envMapIntensity: 0.8, side: THREE.DoubleSide });
    const glass = new THREE.MeshStandardMaterial({ color: '#202a33', roughness: 0.15, metalness: 0.8, emissive: '#ffd9a8', emissiveIntensity: 0.55, envMapIntensity: 1.2 });
    m.traverse(o => { if (o.isMesh) o.material = /Glass|Metal/i.test(o.material?.name || '') ? glass : white; });
    m.position.set(-c.x, 0, -c.z);   // model y = 0 is ground level; the pool sits below it
    const holder = new THREE.Group(); holder.add(m); holder.scale.setScalar(0.2);
    onLotus && onLotus(holder);
  }).catch(e => console.warn('ArtScience model', e)));

  // ── Supertree Grove: the model is built at about a quarter of real height, so it's stretched up
  jobs.push(load('models/supertrees.glb').then(m => {
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3());
    const trunk = new THREE.MeshStandardMaterial({ color: '#1e2621', roughness: 0.8, emissive: '#5a2f7a', emissiveIntensity: 0.35, side: THREE.DoubleSide });
    const canopy = new THREE.MeshStandardMaterial({ color: '#2a2030', roughness: 0.6, emissive: '#c45cd6', emissiveIntensity: 1.1, side: THREE.DoubleSide });
    m.traverse(o => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); o.material = b.min.y > 4.5 ? canopy : trunk; } });   // canopies start ~5 m up
    m.position.set(-c.x, -box.min.y, -c.z);
    const holder = new THREE.Group(); holder.add(m); holder.scale.set(0.3, 0.62, 0.3);
    onTrees && onTrees(holder, { trunk, canopy });
  }).catch(e => console.warn('Supertree model', e)));

  // ── Helix Bridge
  jobs.push(load('models/helix-bridge.glb').then(m => {
    m.scale.setScalar(0.2);
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3());
    m.position.set(-c.x, -box.min.y - 2.2, -c.z);
    const steel = new THREE.MeshStandardMaterial({ color: '#9ba6b6', metalness: 0.9, roughness: 0.32, emissive: '#b9d2ff', emissiveIntensity: 0.32, envMapIntensity: 1.2 });
    m.traverse(o => { if (o.isMesh) o.material = steel; });
    const holder = new THREE.Group(); holder.add(m);
    holder.position.set(-77, 0, 22);
    holder.rotation.y = Math.atan2(-50, 27);
    scene.add(holder);
  }).catch(e => console.warn('Helix model', e)));

  return Promise.all(jobs);
}
