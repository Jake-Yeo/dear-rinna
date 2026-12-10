// Fireworks over the bay, and particles that gather into the birthday message.
import * as THREE from 'three';

const PALETTES = [
  ['#ffd36b', '#fff1c4', '#ffb347'],        // gold
  ['#ff3b5c', '#ff8aa0', '#ffd36b'],        // red & gold, for luck
  ['#ff5fc8', '#ffb3e6', '#ffffff'],        // pink
  ['#46e6ff', '#b8f6ff', '#ffffff'],        // teal
  ['#a77bff', '#d9c4ff', '#ff9ad5'],        // violet
];

function pointMaterial(hot = 1.5) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { px: { value: 1 }, hot: { value: hot } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float px;
      void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix*vec4(position,1.);
        gl_PointSize = size * px * (300.0 / -mv.z); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; uniform float hot;
      void main(){ float d = length(gl_PointCoord-0.5); float core = smoothstep(0.5,0.0,d); float hotC = smoothstep(0.18,0.0,d);
        if (vA <= 0.001) discard;
        gl_FragColor = vec4(vC*(1.0+hotC*hot), vA*core); }`,
  });
}

export function createFireworks(scene, { max = 16000 } = {}) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  const vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max), kind = new Uint8Array(max), popped = new Uint8Array(max);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const mat = pointMaterial();
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  let cursor = 0, first = max, end = 0;
  const shells = [];
  // Light from a burst reaches nearby materials immediately. Keep the same two
  // light slots between launches so the renderer never recompiles during a volley.
  const flashes=Array.from({length:2},()=>{
    const lamp=new THREE.PointLight(0xffffff,0,130,2);
    lamp.name='Firework illumination';scene.add(lamp);return lamp;
  });
  const tmpC = new THREE.Color();
  // kinds: 0 = spark, 1 = rising trail, 2 = glitter (twinkles), 3 = crackle star (pops into white flecks late in life), 4 = hanging gold (kamuro: falls slowly, little drag)
  function spawn(x, y, z, vx, vy, vz, c, s, l, k = 0) {
    const i = cursor; cursor = (cursor + 1) % max;
    first = Math.min(first, i);
    end = Math.max(end, i + 1);
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    tmpC.set(c); col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b;
    size[i] = s; life[i] = l; maxLife[i] = l; alpha[i] = 1; kind[i] = k; popped[i] = 0;
  }

  const whiteFlash = new THREE.Color(1,1,.95);
  function explode(p, style, palette, scale = 1) {
    const flash=flashes[0].intensity < flashes[1].intensity ? flashes[0] : flashes[1];
    flash.position.copy(p);flash.color.set(palette[0]).lerp(whiteFlash,.28);
    flash.intensity=style==='kamuro'?380:style==='willow'?690:980;
    if (style === 'comet') {
      // a comet: no shell at the top, only its glittering head fizzing out
      for (let k = 0; k < 24; k++) spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 3, (Math.random() - 0.3) * 3, (Math.random() - 0.5) * 3, palette[k % 2], 1.4, 0.6 + Math.random() * 0.6, 2);
      return;
    }
    if (style === 'palm') {
      // a palm: a few thick comets thrown out and drooping, each leaving a glittering tail
      for (let a = 0; a < 9; a++) {
        const th = a / 9 * Math.PI * 2 + Math.random() * 0.3, el = 0.25 + Math.random() * 0.5, sp = 13;
        const vx = Math.cos(th) * Math.cos(el) * sp, vy = Math.sin(el) * sp + 3, vz = Math.sin(th) * Math.cos(el) * sp;
        for (let k = 0; k < 26; k++) { const f = 1 - k * 0.022; spawn(p.x, p.y, p.z, vx * f, vy * f, vz * f, palette[0], 2.6 - k * 0.05, 1.8 + Math.random() * 0.6, 2); }
      }
      spawn(p.x, p.y, p.z, 0, 0, 0, '#ffffff', 14, 0.18, 0);
      return;
    }
    const n0 = style === 'willow' ? 260 : style === 'kamuro' ? 220 : style === 'heart' ? 220 : style === 'crackle' ? 240 : 200 + (Math.random() * 120 | 0);
    const n = Math.round(n0 * (0.35 + 0.65 * scale));
    const speed = (style === 'willow' || style === 'kamuro' ? 9.5 : 14 + Math.random() * 6) * scale;
    for (let i = 0; i < n; i++) {
      let vx, vy, vz;
      if (style === 'heart') {
        const t = (i / n) * Math.PI * 2;
        vx = 16 * Math.sin(t) ** 3; vy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        vx *= 0.95; vy *= 0.95; vz = (Math.random() - 0.5) * 2;
      } else if (style === 'ring') {
        const t = (i / n) * Math.PI * 2; vx = Math.cos(t) * speed; vy = Math.sin(t) * speed; vz = (Math.random() - 0.5) * 2;
      } else {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        const sp = speed * (0.75 + Math.random() * 0.35);
        vx = r * Math.cos(th) * sp; vy = u * sp; vz = r * Math.sin(th) * sp;
      }
      const c = style === 'kamuro' ? (Math.random() < 0.8 ? '#ffc35a' : '#fff0c0') : palette[i % palette.length];
      if (style === 'kamuro') { spawn(p.x, p.y, p.z, vx, vy, vz, c, 1.4, 3.6 + Math.random() * 1.4, 4); continue; }
      if (style === 'crackle') { spawn(p.x, p.y, p.z, vx, vy, vz, c, 2.0, 1.3 + Math.random() * 0.5, 3); continue; }
      const l = style === 'willow' ? 2.6 + Math.random() * 0.8 : 1.4 + Math.random() * 0.9;
      spawn(p.x, p.y, p.z, vx, vy, vz, c, style === 'willow' ? 1.6 : 2.2, l, Math.random() < 0.25 ? 2 : 0);
    }
    // bright flash at the centre
    spawn(p.x, p.y, p.z, 0, 0, 0, '#ffffff', (style === 'kamuro' ? 6 : 14) * scale, 0.18, 0);
  }

  function launch(target, { style, palette, delay = 0, onBurst, from, rise, scale = 1 } = {}) {
    const st = style || (Math.random() < 0.18 ? 'heart' : ['peony', 'peony', 'ring', 'willow'][Math.random() * 4 | 0]);
    const pal = palette || PALETTES[Math.random() * PALETTES.length | 0];
    shells.push({
      x: from ? from.x : target.x + (Math.random() - 0.5) * 6, y: from ? from.y : 0.5, z: from ? from.z : target.z,
      tx: target.x, ty: target.y, tz: target.z, t: -delay, dur: rise || 1.1 + Math.random() * 0.3, style: st, pal, onBurst, scale, comet: !!from,
    });
  }

  function update(dt, px) {
    for(const light of flashes) light.intensity=light.intensity>.1 ? light.intensity*Math.exp(-4.9*dt) : 0;
    mat.uniforms.px.value = px;
    for (let s = shells.length - 1; s >= 0; s--) {
      const sh = shells[s];
      sh.t += dt;
      if (sh.t < 0) continue;
      const k = Math.min(1, sh.t / sh.dur);
      const e = 1 - (1 - k) ** 2.2;
      const x = sh.x + (sh.tx - sh.x) * e, y = sh.y + (sh.ty - sh.y) * e, z = sh.z + (sh.tz - sh.z) * e;
      spawn(x, y, z, (Math.random() - 0.5) * 0.6, -1.5, (Math.random() - 0.5) * 0.6, sh.comet ? sh.pal[1] : '#ffd9a0', sh.comet ? 1.8 : 1.3, sh.comet ? 0.8 : 0.45, sh.comet ? 2 : 1);   // fanned comets leave long glittering tails
      if (k >= 1) {
        const p = new THREE.Vector3(sh.tx, sh.ty, sh.tz);
        explode(p, sh.style, sh.pal, sh.scale);
        sh.onBurst && sh.onBurst(p);
        shells.splice(s, 1);
      }
    }
    const drag = Math.exp(-1.6 * dt), hang = Math.exp(-2.4 * dt);
    let nextFirst = max, nextEnd = 0;
    for (let i = first; i < end; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const kd = kind[i];
      const kdrag = kd === 1 ? 1 : kd === 4 ? hang : drag;
      vel[i * 3] *= kdrag; vel[i * 3 + 1] = vel[i * 3 + 1] * kdrag - (kd === 1 ? 0 : kd === 4 ? 1.6 : 4.2) * dt; vel[i * 3 + 2] *= kdrag;
      if (kd === 4 && Math.random() < 1.2 * dt) spawn(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], 0, -0.6, 0, '#ffb04a', 1.0, 0.9, 2);   // the gold drips a trail as it hangs
      if (kd === 3 && !popped[i] && life[i] < maxLife[i] * 0.5) {
        // the crackle: each star bursts into a few white flecks with a snap of light
        popped[i] = 1; life[i] = Math.min(life[i], 0.12); size[i] = 3.2; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1;
        for (let q = 0; q < 3; q++) spawn(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, '#fffbe8', 1.2, 0.25 + Math.random() * 0.2, 0);
      }
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const f = Math.max(0, life[i] / maxLife[i]);
      alpha[i] = f * f * (kind[i] === 2 ? (Math.random() < 0.5 ? 1 : 0.15) : 1);
      if (life[i] > 0) {
        nextFirst = Math.min(nextFirst, i);
        nextEnd = i + 1;
      }
    }
    first = nextFirst;
    end = nextEnd;
    const count = Math.max(0, end - first);
    geo.setDrawRange(count ? first : 0, count);
    if (count) {
      // Upload only the range that can be drawn in the scene and its reflection.
      for (const attr of Object.values(geo.attributes)) {
        attr.addUpdateRange(first * attr.itemSize, count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  return { launch, update, palettes: PALETTES };
}

// An orchestrated show for the birthday ending, in the manner of the Marina Bay countdown and Chinese New Year
// displays: four chapters, each building on the last, with the big sweeping fans across the sky that those shows
// are known for, a red-and-gold chapter with crackle, and a finale of rapid salvos under a hanging gold curtain.
// `at(nx, ny)` places a burst in the sky of the current view (nx -1 left .. 1 right, ny 0 horizon .. 1 top) and
// `ground(nx)` the barge it is fired from; the show loops, with a short breath between rounds.
export function createShow(fw, at, ground) {
  const P = fw.palettes, cues = [];
  const cue = (t, nx, ny, o = {}) => cues.push({ t, nx, ny, o });
  const sweep = (t0, n, dt, x0, x1, ny, o) => { for (let i = 0; i < n; i++) cue(t0 + i * dt, x0 + (x1 - x0) * i / (n - 1), ny, o); };
  // a fan: shells fired at spreading angles from one barge, so they climb in a V and open along an arc, the middle highest
  const fan = (t0, site, n, spread, ny, o) => {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5;
      cue(t0 + i * 0.06, site + spread * 1.6 * u, ny - 0.1 + 0.4 * Math.cos(Math.PI * u), { ...o, site, rise: 1.1 + 0.5 * Math.abs(u), scale: o.style === 'palm' ? 0.8 : 0.55 });
    }
  };
  // I. overture: single gold shells walking across the bay, answered from the other side, then a pair of rings
  sweep(0.5, 5, 0.55, -0.7, 0.7, 0.45, { style: 'peony', palette: P[0] });
  sweep(3.6, 5, 0.55, 0.7, -0.7, 0.6, { style: 'peony', palette: P[0] });
  cue(6.9, -0.35, 0.55, { style: 'ring', palette: P[3] }); cue(6.9, 0.35, 0.55, { style: 'ring', palette: P[3] });
  cue(8.4, 0, 0.7, { style: 'willow', palette: P[0] });
  // II. fans: comets thrown out in fans from three barges in turn, in teal and violet, crossing in the middle
  fan(11, -0.55, 7, 0.7, 0.45, { style: 'comet', palette: P[3] });
  fan(12.6, 0.55, 7, 0.7, 0.45, { style: 'comet', palette: P[4] });
  fan(14.2, 0, 9, 1.1, 0.5, { style: 'palm', palette: P[2] });
  fan(16.2, -0.55, 7, 0.7, 0.6, { style: 'ring', palette: P[4] }); fan(16.2, 0.55, 7, 0.7, 0.6, { style: 'ring', palette: P[3] });
  // III. red and gold, for luck: peonies and crackle, and hearts for her birthday
  sweep(19.5, 4, 0.4, -0.6, 0.6, 0.5, { style: 'peony', palette: P[1] });
  cue(21.4, -0.3, 0.6, { style: 'crackle', palette: P[1] }); cue(21.9, 0.3, 0.6, { style: 'crackle', palette: P[0] });
  cue(23.2, 0, 0.62, { style: 'heart', palette: P[1] });
  cue(24.6, -0.5, 0.55, { style: 'heart', palette: P[2] }); cue(24.6, 0.5, 0.55, { style: 'heart', palette: P[2] });
  sweep(26, 6, 0.22, -0.75, 0.75, 0.4, { style: 'crackle', palette: P[1] });
  // IV. finale: the pace quickens, colours from every barge at once, a gold curtain hanging over it all, and the last salvo
  for (let k = 0; k < 14; k++) cue(29 + k * 0.32, Math.sin(k * 2.3) * 0.7, 0.4 + 0.25 * ((k * 0.37) % 1), { palette: P[k % P.length], style: ['peony', 'ring', 'crackle', 'peony'][k % 4] });
  sweep(33.8, 7, 0.12, -0.8, 0.8, 0.72, { style: 'kamuro' });
  fan(35.2, -0.6, 7, 0.6, 0.45, { style: 'peony', palette: P[2] }); fan(35.2, 0.6, 7, 0.6, 0.45, { style: 'peony', palette: P[3] });
  fan(36.4, 0, 9, 1.4, 0.5, { style: 'crackle', palette: P[0] });
  sweep(37.8, 7, 0.09, -0.8, 0.8, 0.62, { style: 'kamuro' });
  for (const nx of [-0.6, -0.2, 0.2, 0.6]) cue(38.4, nx, 0.45, { style: 'crackle', palette: P[0] });
  const LOOP = 46;
  cues.sort((a, b) => a.t - b.t);
  let t = 0, next = 0;
  return {
    reset() { t = 0; next = 0; },
    update(dt) {
      t += dt;
      while (next < cues.length && cues[next].t <= t) {
        const { nx, ny, o } = cues[next++];
        const opt = { ...o, delay: 0 };
        if (o.site != null) opt.from = ground(o.site);
        fw.launch(at(nx, ny), opt);
      }
      if (t >= LOOP) { t = 0; next = 0; }
    },
  };
}

// ---------- particles that form the message ----------
export function sampleText(lines, { width = 1400, height = 620 } = {}) {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const gap = height / (lines.length + 0.3);
  lines.forEach((l, i) => {
    let size = l.size;
    g.font = `${l.weight || 600} ${size}px ${l.font}`;
    while (g.measureText(l.text).width > width * 0.94 && size > 20) { size -= 4; g.font = `${l.weight || 600} ${size}px ${l.font}`; }
    g.fillText(l.text, width / 2, gap * (i + 0.65));
  });
  const data = g.getImageData(0, 0, width, height).data;
  const pts = [];
  const step = 4;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    if (data[(y * width + x) * 4 + 3] > 140) pts.push([(x / width - 0.5), -(y / height - 0.5) * (height / width)]);
  }
  return pts; // normalised: x in [-0.5, 0.5]
}

export function createSkyText(scene) {
  const group = new THREE.Group();
  scene.add(group);
  let points = null, data = null;
  const mat = pointMaterial(0.25);

  function build(norm, from, worldWidth) {
    if (points) { group.remove(points); points.geometry.dispose(); }
    const n = norm.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    const start = new Float32Array(n * 3), target = new Float32Array(n * 3), seed = new Float32Array(n);
    const gold = new THREE.Color('#ffcf7a').multiplyScalar(0.85), pink = new THREE.Color('#ff8fb8').multiplyScalar(0.85), white = new THREE.Color('#fff2dc').multiplyScalar(0.85);
    for (let i = 0; i < n; i++) {
      const [x, y] = norm[i];
      target.set([x * worldWidth, y * worldWidth, 0], i * 3);
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), d = 2 + Math.random() * 10;
      start.set([from.x - group.position.x + r * Math.cos(th) * d, from.y - group.position.y + u * d, r * Math.sin(th) * d], i * 3);
      pos.set(start.subarray(i * 3, i * 3 + 3), i * 3);
      const c = Math.random() < 0.7 ? gold : Math.random() < 0.6 ? white : pink;
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = 0.3 + Math.random() * 0.25; alpha[i] = 0; seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    points = new THREE.Points(geo, mat); points.frustumCulled = false;
    group.add(points);
    data = { n, start, target, seed, t: 0, state: 'gather', scatter: null };
  }

  function update(dt, time, px) {
    mat.uniforms.px.value = px;
    if (!data) return;
    const a = points.geometry.attributes;
    data.t += dt;
    for (let i = 0; i < data.n; i++) {
      const s = data.seed[i];
      let k;
      if (data.state === 'gather') {
        k = Math.min(1, Math.max(0, (data.t - s * 0.6) / 1.9));
        const e = 1 - (1 - k) ** 3;
        for (let j = 0; j < 3; j++) a.position.array[i * 3 + j] = data.start[i * 3 + j] + (data.target[i * 3 + j] - data.start[i * 3 + j]) * e;
        a.position.array[i * 3 + 1] += Math.sin(time * 1.4 + s * 30) * 0.04 * e;
        a.alpha.array[i] = Math.min(1, k * 3) * (0.62 + 0.3 * Math.sin(time * 3 + s * 50));
      } else {
        k = Math.min(1, data.t / 1.6);
        a.position.array[i * 3 + 1] += (Math.sin(s * 99) * 2 - 0.5) * dt * 3;
        a.position.array[i * 3] += Math.cos(s * 77) * dt * 4;
        a.alpha.array[i] = (1 - k) * (0.75 + 0.25 * Math.sin(time * 3 + s * 50));
      }
    }
    a.position.needsUpdate = true; a.alpha.needsUpdate = true;
    if (data.state === 'scatter' && data.t > 1.7) { group.remove(points); points.geometry.dispose(); points = null; data = null; }
  }

  return {
    group,
    show(norm, from, worldWidth) { build(norm, from, worldWidth); },
    scatter() { if (data && data.state === 'gather') { data.state = 'scatter'; data.t = 0; } },
    get visible() { return !!data; },
    update,
  };
}
