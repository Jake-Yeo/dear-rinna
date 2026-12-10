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
    float x=2.*(c.x-.5), y=c.y;
    float radius=.36+.34*sin(3.14159*pow(clamp(y,.0,1.),.78));
    float crown=.91-.17*x*x, base=.13+.10*x*x;
    float edge=min(min(crown-y,y-base),radius-abs(x));
    float aa=max(fwidth(edge),.013);
    float coverage=smoothstep(-aa,aa,edge);
    if(coverage*vAlpha<.012) discard;
    float flame=exp(-11.*abs(x)-10.*abs(y-.25));
    float fold=.85+.15*cos(26.*x+y);
    float rim=smoothstep(.025,.08,y-base);
    vec3 paper=mix(vec3(.54,.09,.025),vec3(1.15,.52,.14),exp(-3.*length(vec2(x*1.1,y-.30))))*fold;
    gl_FragColor=vec4((paper*mix(.38,1.,rim)+vec3(1.9,1.32,.48)*flame)*vFlick,coverage*vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  scene.add(pts);

  let next = 0, count = 0, now = 0, rate = 0, acc = 0, batching = false;
  const bufferSize = new THREE.Vector2();
  const area = { x0: -40, x1: 60, z0: 14, z1: 110 };
  function release(x, z, delay = 0) {
    const i = next; next = (next + 1) % N;
    if (count < N) geo.setDrawRange(0, ++count);
    origin[i * 3] = x; origin[i * 3 + 1] = 0; origin[i * 3 + 2] = z;
    seed[i * 4] = now + delay;
    seed[i * 4 + 1] = 0.95 + Math.random() * 0.8;
    seed[i * 4 + 2] = Math.random() * 6.283;
    seed[i * 4 + 3] = 0.55 + Math.random() * 0.35;
    if (!batching) { geo.attributes.position.addUpdateRange(i * 3, 3); geo.attributes.aSeed.addUpdateRange(i * 4, 4); }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSeed.needsUpdate = true;
  }
  return {
    points: pts,
    release,
    // a little cluster where she taps, so it feels like her own
    releaseAt(p, onWater) {
      // three lanterns from the water around the tap (any that would start on the bank start at the tap itself)
      for (let k = 0; k < 3; k++) {
        let x = p.x + (Math.random() - 0.5) * 2, z = p.z + (Math.random() - 0.5) * 2;
        if (onWater && !onWater(x, z)) { x = p.x; z = p.z; }
        release(x, z, k * 0.35);
      }
    },
    // n lanterns at once; past > 0 back-dates them so the sky is already full at every height
    // (all at once: one upload of the whole buffer, not hundreds of little ones, which stalled a frame on phones)
    burst(n, past = 0) {
      batching = true;
      for (let k = 0; k < n; k++) release(area.x0 + Math.random() * (area.x1 - area.x0), area.z0 + Math.random() * (area.z1 - area.z0), past ? -Math.random() * past : Math.random() * 6);
      batching = false;
      geo.attributes.position.clearUpdateRanges(); geo.attributes.aSeed.clearUpdateRanges();
    },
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

// ── The lantern field: hundreds of lanterns floating on the bay around the camera. They light up
// one by one as the camera glides in (uLit), then lift off as she scrolls (uRise), so she rises
// through them up the face of Marina Bay Sands. Scroll back and they settle back onto the water.
const LANTERN_FRAG = `
  varying float vAlpha, vFlick, vGlow;
  void main(){
    vec2 c = gl_PointCoord; c.y = 1.0 - c.y;
    float x=2.*(c.x-.5), y=c.y;
    float radius=.36+.34*sin(3.14159*pow(clamp(y,.0,1.),.78));
    float crown=.91-.17*x*x, base=.13+.10*x*x;
    float edge=min(min(crown-y,y-base),radius-abs(x));
    float aa=max(fwidth(edge),.013);
    float coverage=smoothstep(-aa,aa,edge);
    if(coverage*vAlpha<.012) discard;
    float flame=exp(-11.*abs(x)-10.*abs(y-.25));
    float fold=.85+.15*cos(26.*x+y);
    float rim=smoothstep(.025,.08,y-base);
    vec3 paper=mix(vec3(.54,.09,.025),vec3(1.15,.52,.14),exp(-3.*length(vec2(x*1.1,y-.30))))*fold;
    gl_FragColor=vec4((paper*mix(.38,1.,rim)+vec3(1.9,1.32,.48)*flame)*vFlick,coverage*vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function inside(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function createLanternField(scene, bay, { n = 700, camX = -30, camZ = 68 } = {}) {
  const pos = [], a = [], b = [];
  let k = 0, guard = 0;
  while (k < n && guard++ < n * 20) {
    // dense around where the camera sits, thinning out across the bay towards Marina Bay Sands
    // spread out in front of the camera towards Marina Bay Sands, densest close by, a few beside and behind
    const d = Math.pow(Math.random(), 1.5) * 62 - 6;                  // distance ahead of the camera
    const z = camZ - 2 - d, x = camX + (Math.random() - 0.5) * 2 * (8 + Math.max(0, d) * 0.75);
    if (z < 13 || !inside(bay, x, z)) continue;
    if (Math.hypot(x - camX, z - camZ) < 2.5) continue;                 // none sitting in the lens
    pos.push(x, 0, z);
    const lit = Math.min(1, Math.abs(d) / 60) * 0.75 + Math.random() * 0.25;   // the near ones light first
    a.push(Math.pow(Math.random(), 1.4) * 0.8, 0.7 + Math.random() * 0.6, Math.random() * 6.283, lit);   // release, speed, phase, lit order
    b.push(0.42 + Math.random() * 0.3);
    k++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aA', new THREE.Float32BufferAttribute(a, 4));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(b, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 400 }, uLit: { value: 0 }, uRise: { value: 0 }, uDrift: { value: 0 } },
    vertexShader: `
      attribute vec4 aA; attribute float aSize;
      uniform float uTime, uScale, uLit, uRise, uDrift;
      varying float vAlpha, vFlick, vGlow;
      void main(){
        float lit = smoothstep(aA.w, aA.w + 0.06, uLit);
        if (lit <= 0.0) { vAlpha = 0.0; vFlick = 0.0; vGlow = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
        float up = max(0.0, uRise - aA.x);
        float h = up * aA.y * 150.0;
        h = h * smoothstep(0.0, 0.03, up);                                  // ease off the water
        h += uDrift * aA.y * smoothstep(0.0, 0.04, up);                     // and once free they keep rising on their own
        vec3 p = position;
        float ph = aA.z;
        p.y = 0.12 + sin(uTime * 1.3 + ph) * 0.04 + h;                     // bobbing on the water, then rising
        float sway = smoothstep(0.0, 8.0, h);
        p.x += sin(uTime * 0.31 + ph + h * 0.05) * 1.1 * sway + h * 0.04;
        p.z += cos(uTime * 0.27 + ph * 1.7 + h * 0.04) * 1.1 * sway - h * 0.12;   // the breeze carries them towards MBS
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vAlpha = lit * smoothstep(1.2, 4.0, -mv.z) * (1.0 - smoothstep(150.0, 190.0, p.y));
        vGlow = (1.0 - smoothstep(0.0, 0.25, uLit - aA.w)) * 0.8;          // a little flare as each one is lit
        vFlick = 0.85 + 0.15 * sin(uTime * 9.0 + ph * 20.0) * sin(uTime * 3.1 + ph * 7.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / -mv.z, 0.0, 48.0);
      }`,
    fragmentShader: LANTERN_FRAG,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  scene.add(pts);
  const size = new THREE.Vector2();
  return {
    set(lit, rise, dt = 0) {
      mat.uniforms.uLit.value = lit; mat.uniforms.uRise.value = rise;
      // released lanterns drift upwards with time too, so they never hang still if she pauses
      const d = mat.uniforms.uDrift;
      d.value = rise < 0.02 ? Math.max(0, d.value - dt * 20) : Math.min(70, d.value + dt * 1.1);
    },
    update(t, camera, renderer) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uScale.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    },
  };
}
