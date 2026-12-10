import * as THREE from 'three';

// Packed linear data from Poly Haven surface scans. Ground RGB = asphalt, granite paving,
// turf luminance. Asphalt RG = tangent normal XY, B = roughness. The tiles are 1.8–3 m wide.
const cache = new Map(), pending = [];
let arrived = 0;
// how many of the scans asked for so far have arrived, for the loading bar
export const surfaceCount = () => [arrived, pending.length];
// settles once every surface scan asked for so far has arrived (or failed)
export const surfacesLoaded = () => Promise.all(pending);
export function surfaceTexture(name) {
  if (!cache.has(name)) {
    let done; pending.push(new Promise(r => { done = () => { arrived++; r(); }; }));
    const tex = new THREE.TextureLoader().load('models/surfaces/' + name + '.webp', done, undefined, done);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    cache.set(name, tex);
  }
  return cache.get(name);
}

// Custom road and terrain shaders receive the same inverse-square point lights
// as the standard facade materials, including a shell bursting over the bay.
export const pointIrradiance = `
  vec3 pointIrradiance(vec3 world, vec3 worldNormal) {
    vec3 sum=vec3(0.);
    #if NUM_POINT_LIGHTS > 0
      vec3 eye=(viewMatrix*vec4(world,1.)).xyz;
      vec3 n=mat3(viewMatrix)*worldNormal;
      vec3 l; float d;
      #pragma unroll_loop_start
      for(int i=0;i<NUM_POINT_LIGHTS;i++){
        l=pointLights[i].position-eye;
        d=max(length(l),.001);
        sum+=pointLights[i].color*getDistanceAttenuation(d,pointLights[i].distance,pointLights[i].decay)*max(dot(n,l/d),0.);
      }
      #pragma unroll_loop_end
    #endif
    return sum;
  }`;
