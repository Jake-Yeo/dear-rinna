import * as THREE from 'three';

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
          vec3 L = fP[i] - vFW; float d = length(L); L /= max(d, 0.0001);
          float wrap = max(dot(fn, L) * 0.8 + 0.2, 0.);
          flood += fC[i] * wrap / (1. + (d * d) / (fK[i] * fK[i]));
        }
        totalEmissiveRadiance += diffuseColor.rgb * flood;`);
  };
  mat.customProgramCacheKey = () => 'flood' + lamps.length + lamps.flat().join(',');
  mat.userData.lampP = P;   // move these if the model is placed after (they are world positions)
  return mat;
}
