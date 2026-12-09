// Memories: her photos, hung in the night sky over the bay among the risen lanterns, in order
// from the oldest. The camera drifts past them one at a time.
// They're drawn in a pass of their own after the pixel-art grade, so they keep their true
// colours (still at the scene's low resolution, so they sit in the pixel world). Tap one to see it full size.
import * as THREE from 'three';

export function createGallery(renderer, manifest, path, { spacingBack = 10 } = {}) {
  const scene = new THREE.Scene();
  const list = [];
  manifest.years.forEach((y, yi) => y.photos.forEach((p, pi) => { if (!p.sample) list.push({ ...p, year: y.year, title: y.title, yi, pi }); }));
  const N = list.length;
  const L = path.getLength();
  const back = spacingBack / L;                  // how far before a photo the camera stands to look at it
  const at = i => (i + 2) / (N + 2.6);           // where along the path each photo hangs
  const loader = new THREE.TextureLoader();
  const warmCam = new THREE.PerspectiveCamera(); let photoShaderReady = false;
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,200,130,0.55)'); r.addColorStop(0.5, 'rgba(255,150,80,0.18)'); r.addColorStop(1, 'rgba(255,150,80,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const frames = [], anchors = [];
  list.forEach((p, i) => {
    const u = at(i);
    const side = new THREE.Vector3().crossVectors(path.getTangentAt(u), new THREE.Vector3(0, 1, 0)).normalize();
    const pos = path.getPointAt(u).addScaledVector(side, (i % 2 ? 1 : -1) * 1.3).add(new THREE.Vector3(0, 0.6 + ((i * 37) % 5) * 0.12, 0));
    const viewFrom = path.getPointAt(Math.max(0, u - back));
    const aspect = p.w && p.h ? p.w / p.h : 4 / 3;
    const M = 2.6, w = aspect >= 1 ? M : M * aspect, h = aspect >= 1 ? M / aspect : M;
    const g = new THREE.Group();
    // a cream polaroid border, deeper at the bottom
    const border = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.24, h + 0.52), new THREE.MeshBasicMaterial({ color: '#f3ead8', transparent: true, toneMapped: false }));
    border.position.y = -0.14;
    const photoMat = new THREE.MeshBasicMaterial({ color: '#2a2440', transparent: true, toneMapped: false });
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), photoMat);
    photo.position.z = 0.01;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry((w + 1.6) * 1.6, (h + 1.6) * 1.6), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow.position.z = -0.05;
    g.add(glow, border, photo);
    g.position.copy(pos);
    g.lookAt(viewFrom);
    g.rotateZ(((i * 53) % 7 - 3) * 0.012);                   // hung a little crooked, by hand
    photo.userData = { yi: p.yi, pi: p.pi };
    scene.add(g);
    frames.push({ g, photo, border, glow, photoMat, src: p.sm, loaded: false, phase: i * 1.7 });
    anchors.push(pos);
  });
  function load(i) {
    const f = frames[i];
    if (!f || f.loaded) return;
    f.loaded = true;
    loader.load(f.src, t => {
      // decode the picture off the main thread first, then send it to the GPU straight away, so showing it
      // later costs nothing (otherwise the decode and upload land in the middle of a frame as a hitch)
      const img = t.image;
      Promise.resolve(img && img.decode ? img.decode() : null).catch(() => {}).then(() => {
        t.colorSpace = THREE.SRGBColorSpace; f.photoMat.map = t; f.photoMat.color.set('#ffffff'); f.photoMat.needsUpdate = true;
        try { renderer.initTexture(t); if (!photoShaderReady) { photoShaderReady = true; (renderer.compileAsync ? renderer.compileAsync(f.g, warmCam) : Promise.resolve(renderer.compile(f.g, warmCam))).catch(() => {}); } } catch (e) {}
      });
    });
  }
  for (let i = 0; i < Math.min(4, N); i++) load(i);
  try { (renderer.compileAsync ? renderer.compileAsync(scene, warmCam) : Promise.resolve(renderer.compile(scene, warmCam))).catch(() => {}); renderer.initTexture(glowTex); } catch (e) {}

  const tmp = new THREE.Vector3();
  return {
    scene, count: N, list, anchors,
    // continuous "which photo are we looking at" for a position u along the path
    focus: u => (u + back) * (N + 2.6) - 2,
    meshes: frames.map(f => f.photo),
    visible: false,
    update(t, camera, focusIdx) {
      const near = Math.round(focusIdx);
      for (let k = near - 1; k <= near + 3; k++) load(k);
      frames.forEach((f, i) => {
        const d = tmp.copy(f.g.position).distanceTo(camera.position);
        const a = THREE.MathUtils.smoothstep(d, 2.5, 5.5) * (1 - THREE.MathUtils.smoothstep(d, 45, 70));
        f.border.material.opacity = f.photoMat.opacity = a;
        f.glow.material.opacity = a * (0.85 + 0.15 * Math.sin(t * 2.3 + f.phase));
        f.g.position.y = anchors[i].y + Math.sin(t * 0.6 + f.phase) * 0.08;   // drifting gently
      });
    },
    render(camera) {
      if (!this.visible || !N) return;
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = ac;
    },
  };
}
