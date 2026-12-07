// Paper sky lanterns that lift off the bay, sway, and drift up past the SkyPark.
// Everything moves on the GPU: each lantern only stores where and when it was released.
import * as THREE from 'three';

const N = 520;

export function createLanterns(scene) {
  const origin = new Float32Array(N * 3);
  const seed = new Float32Array(N * 4);       // birth time, rise speed, phase, size
  for (let i = 0; i < N; i++) seed[i * 4] = -1e6;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(origin, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 400 } },
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime, uScale;
      varying float vAlpha, vFlick;
      void main(){
        float age = uTime - aSeed.x;
        if (age < 0.0 || age > 260.0) {
          vAlpha = 0.0; vFlick = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0;
          return;
        }
        vec3 p = position;
        float lift = smoothstep(0.0, 5.0, age);                        // it sits on the water while the flame catches
        p.y += 0.35 + (age - 2.5 * lift) * aSeed.y * lift;
        float sway = min(1.0, age * 0.15);
        p.x += sin(age * 0.33 + aSeed.z) * 0.9 * sway + age * 0.05;
        p.z += cos(age * 0.27 + aSeed.z * 1.7) * 0.9 * sway - age * 0.16;   // the sea breeze carries them east, towards MBS
        vAlpha = smoothstep(0.0, 1.2, age) * (1.0 - smoothstep(120.0, 170.0, p.y));
        vec4 mv0 = modelViewMatrix * vec4(p, 1.0);
        vAlpha *= smoothstep(3.0, 9.0, -mv0.z);                         // don't let one fill the screen as we pass
        vFlick = 0.85 + 0.15 * sin(uTime * 9.0 + aSeed.z * 20.0) * sin(uTime * 3.1 + aSeed.z * 7.0);
        gl_Position = projectionMatrix * mv0;
        gl_PointSize = clamp(aSeed.w * uScale / -mv0.z, 0.0, 40.0);
      }`,
    fragmentShader: `
      varying float vAlpha, vFlick;
      void main(){
        vec2 c = gl_PointCoord; c.y = 1.0 - c.y;
        float x = abs(c.x - 0.5) * 2.0;
        float w = mix(0.56, 0.74, smoothstep(0.1, 0.8, c.y));      // a paper bag, wider at the top
        float top = 0.94 - 0.28 * x * x;                            // rounded crown
        if (c.y < 0.08 || c.y > top || x > w || vAlpha < 0.01) discard;
        vec3 lo = vec3(1.0, 0.95, 0.7), mid = vec3(1.0, 0.66, 0.26), hi = vec3(0.86, 0.3, 0.14);
        vec3 col = mix(lo, mid, smoothstep(0.08, 0.42, c.y));
        col = mix(col, hi, smoothstep(0.5, 0.95, c.y));
        col *= 1.0 - 0.4 * smoothstep(0.45, 1.0, x / w);            // rounder: darker at the sides
        col *= 1.0 - 0.15 * step(0.9, fract(c.y * 5.0));            // bamboo ribs
        gl_FragColor = vec4(col * vFlick * 1.5, vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  scene.add(pts);

  let next = 0, count = 0, now = 0, rate = 0, acc = 0;
  const bufferSize = new THREE.Vector2();
  const area = { x0: -40, x1: 60, z0: 14, z1: 110 };
  function release(x, z, delay = 0) {
    const i = next; next = (next + 1) % N;
    if (count < N) geo.setDrawRange(0, ++count);
    origin[i * 3] = x; origin[i * 3 + 1] = 0; origin[i * 3 + 2] = z;
    seed[i * 4] = now + delay;
    seed[i * 4 + 1] = 0.55 + Math.random() * 0.6;
    seed[i * 4 + 2] = Math.random() * 6.283;
    seed[i * 4 + 3] = 0.55 + Math.random() * 0.35;
    geo.attributes.position.addUpdateRange(i * 3, 3);
    geo.attributes.aSeed.addUpdateRange(i * 4, 4);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSeed.needsUpdate = true;
  }
  return {
    points: pts,
    release,
    // a little cluster where she taps, so it feels like her own
    releaseAt(p) { for (let k = 0; k < 3; k++) release(p.x + (Math.random() - 0.5) * 2, p.z + (Math.random() - 0.5) * 2, k * 0.35); },
    // n lanterns at once; past > 0 back-dates them so the sky is already full at every height
    burst(n, past = 0) { for (let k = 0; k < n; k++) release(area.x0 + Math.random() * (area.x1 - area.x0), area.z0 + Math.random() * (area.z1 - area.z0), past ? -Math.random() * past : Math.random() * 6); },
    setRate(r) { rate = r; },          // lanterns per second, released on their own across the bay
    update(t, dt, camera, renderer) {
      now = t;
      mat.uniforms.uTime.value = t;
      const h = renderer.getDrawingBufferSize(bufferSize).y;
      mat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      acc += rate * dt;
      while (acc >= 1) { acc -= 1; release(area.x0 + Math.random() * (area.x1 - area.x0), area.z0 + Math.random() * (area.z1 - area.z0)); }
    },
  };
}
