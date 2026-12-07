// Memory Bay: a glowing spiral of photos rising over the water, one turn per year.
import * as THREE from 'three';

export const HELIX = { x: 0, z: 16, radius: 8, perYear: 6.5, baseY: 5, frameH: 2.9, maxPerYear: 14 };

const SAMPLE_COLORS = [['#3b4a6b', '#8a6d5a'], ['#2f4858', '#6f8f8a'], ['#4a3f5c', '#9a7a6a'], ['#3d5466', '#a08a6a'], ['#52455e', '#7d8aa0']];

function sampleTexture(year, i) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240;
  const g = c.getContext('2d');
  const [a, b] = SAMPLE_COLORS[(year + i) % SAMPLE_COLORS.length];
  const grd = g.createLinearGradient(0, 0, 320, 240); grd.addColorStop(0, a); grd.addColorStop(1, b);
  g.fillStyle = grd; g.fillRect(0, 0, 320, 240);
  g.fillStyle = 'rgba(255,255,255,.18)';
  for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(40 + k * 55, 180 - (k % 2) * 40, 30 + k * 4, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(10,8,30,.55)'; g.fillRect(0, 168, 320, 72);
  g.fillStyle = '#fff'; g.font = '600 34px Manrope, sans-serif'; g.textAlign = 'center';
  g.fillText(String(year), 160, 205);
  g.font = '500 15px Manrope, sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)';
  g.fillText('your photo goes here', 160, 228);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function sampleManifest() {
  const now = new Date().getFullYear();
  const years = [];
  for (let y = 2002; y <= now; y++) years.push({ year: y, title: '', sample: true, photos: Array.from({ length: 5 }, (_, i) => ({ sample: true, i, w: 4, h: 3, caption: '' })) });
  return { years, sample: true };
}

function labelTexture(year, title) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 18;
  g.fillStyle = 'rgba(245,232,210,.92)'; g.font = 'italic 500 120px "Cormorant Garamond", Georgia, serif';
  g.fillText(String(year), 256, 130);
  if (title) {
    g.shadowBlur = 10; g.font = '500 30px Manrope, sans-serif'; g.fillStyle = 'rgba(255,240,220,.9)';
    let t = title; while (g.measureText(t).width > 480 && t.length > 4) t = t.slice(0, -2);
    g.fillText(t === title ? t : t + '…', 256, 190);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const frameVS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const frameFS = `uniform sampler2D map; uniform float opacity; uniform float hasMap; varying vec2 vUv;
  void main(){
    vec2 uv = vUv;
    float edge = min(min(uv.x, 1.-uv.x), min(uv.y, 1.-uv.y));
    vec3 c = hasMap > 0.5 ? texture2D(map, uv).rgb : vec3(0.12,0.1,0.2);
    c *= 0.9;
    float frame = smoothstep(0.0, 0.022, edge);
    c = mix(vec3(0.78,0.7,0.58), c, frame);
    if (!gl_FrontFacing) c = vec3(0.05,0.045,0.06) + c*0.03;
    gl_FragColor = vec4(c, opacity);
    #include <colorspace_fragment>
  }`;

export function createMemories(scene, manifest) {
  const group = new THREE.Group();
  group.position.set(HELIX.x, 0, HELIX.z);
  group.visible = false;
  scene.add(group);
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const grd = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,214,160,.35)'); grd.addColorStop(1, 'rgba(255,200,150,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  const loader = new THREE.TextureLoader();
  const frames = [];       // all frame meshes, for raycasting
  const years = manifest.years;
  const yearsData = years.map((y, yi) => {
    const shown = y.photos.slice(0, HELIX.maxPerYear);
    const n = Math.max(shown.length, 4);
    const items = shown.map((p, i) => {
      const t = (yi + i / n);
      const ang = t * Math.PI * 2;
      const yPos = HELIX.baseY + t * HELIX.perYear;
      const aspect = Math.min(1.6, Math.max(0.62, (p.w || 4) / (p.h || 3)));
      const h = HELIX.frameH, w = h * aspect;
      const mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: null }, opacity: { value: 1 }, hasMap: { value: 0 } },
        vertexShader: frameVS, fragmentShader: frameFS, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(Math.sin(ang) * HELIX.radius, yPos, Math.cos(ang) * HELIX.radius);
      mesh.rotation.y = ang;            // faces outward
      mesh.userData = { yearIndex: yi, photoIndex: i, photo: p, ang, baseY: yPos, loaded: false };
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 }));
      glow.scale.set(w * 1.5, h * 1.5, 1); glow.position.set(Math.sin(ang) * HELIX.radius * 0.9, yPos, Math.cos(ang) * HELIX.radius * 0.9);
      group.add(glow, mesh);
      frames.push(mesh);
      return mesh;
    });
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(y.year, y.title), transparent: true, depthWrite: false, opacity: 0.95 }));
    label.scale.set(7, 3.5, 1);
    label.position.set(0, HELIX.baseY + yi * HELIX.perYear + 1.6, 0);
    group.add(label);
    return { ...y, items, label };
  });

  // the glowing thread the photos hang on
  const thread = [];
  const total = years.length;
  for (let i = 0; i <= total * 80; i++) {
    const t = i / 80, a = t * Math.PI * 2;
    thread.push(new THREE.Vector3(Math.sin(a) * (HELIX.radius - 0.05), HELIX.baseY + t * HELIX.perYear - HELIX.frameH * 0.62, Math.cos(a) * (HELIX.radius - 0.05)));
  }
  group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(thread), new THREE.LineBasicMaterial({ color: '#d9bd8c', transparent: true, opacity: 0.35 })));

  // drifting lantern-like motes inside the spiral
  const motes = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) motes.set([(Math.random() - 0.5) * 14, HELIX.baseY + Math.random() * total * HELIX.perYear, (Math.random() - 0.5) * 14], i * 3);
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(motes, 3));
  const motePts = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: '#ffd9a8', size: 0.08, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  group.add(motePts);

  function ensureTextures(center) {
    yearsData.forEach((y, yi) => {
      const near = Math.abs(yi - center) <= 2;
      y.items.forEach(m => {
        const u = m.userData;
        if (near && !u.loaded) {
          u.loaded = true;
          if (u.photo.sample) { m.material.uniforms.map.value = sampleTexture(y.year, u.photoIndex); m.material.uniforms.hasMap.value = 1; }
          else loader.load(u.photo.sm, tex => { tex.colorSpace = THREE.SRGBColorSpace; m.material.uniforms.map.value = tex; m.material.uniforms.hasMap.value = 1; });
        } else if (!near && u.loaded && Math.abs(yi - center) > 4) {
          u.loaded = false; m.material.uniforms.map.value?.dispose(); m.material.uniforms.map.value = null; m.material.uniforms.hasMap.value = 0;
        }
      });
    });
  }

  return {
    group, frames, yearsData,
    yearY: yi => HELIX.baseY + yi * HELIX.perYear,
    update(t, focus) {
      motePts.position.y = Math.sin(t * 0.2) * 0.4;
      frames.forEach((m, k) => { m.position.y = m.userData.baseY + Math.sin(t * 0.8 + k) * 0.12; });
      yearsData.forEach((y, yi) => { y.label.material.opacity = Math.max(0.12, 1 - Math.abs(yi - focus) * 0.55); });
      ensureTextures(Math.round(focus));
    },
  };
}
