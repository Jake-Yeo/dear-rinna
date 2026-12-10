// The Jubilee Bridge at night, after photos from the bay: a low, gently arched concrete footbridge whose fascia
// glows a warm white washed with yellow-green from below, curved lamp posts along its rail, and blue lights in
// the arches at the water. The deck itself is drawn with the other bridges (traffic.js) on the surveyed line;
// this adds the lighting along that same line.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAP } from './osmcity.js';

const softDot = (() => {
  let t;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (t = new THREE.CanvasTexture(c));
  };
})();

export function jubileeBridge() {
  const g = new THREE.Group(); g.name = 'jubilee';
  // the record whose line starts at the Merlion Park end, (-12, 140)
  const rec = (MAP.bridges || []).find(([, , f]) => Math.hypot(f[0] + 12, f[2] - 140.2) < 0.6 && f.length > 30);
  if (!rec) return g;
  const [, width, flat] = rec;
  const P = []; for (let i = 0; i < flat.length; i += 3) P.push(new THREE.Vector3(flat[i], flat[i + 1], flat[i + 2]));
  const curve = new THREE.CatmullRomCurve3(P), L = curve.getLength(), w = width / 2 + 0.03, T = 0.24;
  const N = Math.ceil(L / 0.25);
  // the fascia: a lit band down both sides of the deck, brightest at its foot where the uplights are
  const pos = [], col = [], idx = [];
  const top = new THREE.Color('#f6f0c8'), foot = new THREE.Color('#e4f07a');
  for (const s of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = curve.getPointAt(t), tg = curve.getTangentAt(t), sd = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
      const q = p.clone().addScaledVector(sd, s * w);
      // a deeper fascia mid-span, where the arch is: the underside curves down towards the piers
      const drop = T + 0.12 * Math.sin(Math.PI * ((t * 3) % 1));
      pos.push(q.x, q.y + 0.02, q.z, q.x, q.y - drop, q.z);
      col.push(top.r * 1.1, top.g * 1.1, top.b * 1.1, foot.r * 1.6, foot.g * 1.6, foot.b * 1.6);
      if (i < N) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); fg.setIndex(idx);
  g.add(new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })));
  // the underside washed in the same light
  {
    const up = [], ui = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = curve.getPointAt(t), tg = curve.getTangentAt(t), sd = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
      const a = p.clone().addScaledVector(sd, w), b = p.clone().addScaledVector(sd, -w);
      up.push(a.x, a.y - T - 0.01, a.z, b.x, b.y - T - 0.01, b.z);
      if (i < N) { const k = i * 2; ui.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const ug = new THREE.BufferGeometry(); ug.setAttribute('position', new THREE.Float32BufferAttribute(up, 3)); ug.setIndex(ui);
    g.add(new THREE.Mesh(ug, new THREE.MeshBasicMaterial({ color: new THREE.Color('#b8c060').multiplyScalar(0.7), side: THREE.DoubleSide })));
  }
  // curved lamp posts along both rails, their heads hanging out over the deck, and the white rail lights
  const posts = [], heads = [], rail = [];
  const STEP = 1.9;
  for (let d = 0.6, k = 0; d < L - 0.4; d += STEP, k++) {
    const t = d / L, p = curve.getPointAt(t), tg = curve.getTangentAt(t), sd = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
    for (const s of [1, -1]) {
      if ((k + (s > 0 ? 0 : 1)) % 2) continue;   // staggered, as on the real bridge
      const b = p.clone().addScaledVector(sd, s * (w - 0.05));
      const pts = [];
      for (let j = 0; j <= 6; j++) { const a = j / 6; pts.push(b.clone().addScaledVector(sd, -s * 0.28 * Math.pow(a, 3)).add(new THREE.Vector3(0, a * 1.05, 0))); }
      posts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.022, 4, false));
      const h = pts[6]; heads.push(h.x, h.y - 0.03, h.z);
    }
  }
  for (let d = 0; d < L; d += 0.35) {
    const t = d / L, p = curve.getPointAt(t), tg = curve.getTangentAt(t), sd = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
    for (const s of [1, -1]) { const q = p.clone().addScaledVector(sd, s * (w - 0.03)); rail.push(q.x, q.y + 0.2, q.z); }
  }
  g.add(new THREE.Mesh(mergeGeometries(posts), new THREE.MeshStandardMaterial({ color: '#cfd0c8', roughness: 0.5, metalness: 0.4, emissive: '#6a6450', emissiveIntensity: 0.8 })));
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(heads, 3));
  g.add(new THREE.Points(hg, new THREE.PointsMaterial({ color: '#ffd27a', size: 0.14 })));
  g.add(new THREE.Points(hg, new THREE.PointsMaterial({ color: '#ffb24a', size: 1.1, map: softDot(), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })));
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rail, 3));
  g.add(new THREE.Points(rg, new THREE.PointsMaterial({ color: '#fff1c4', size: 0.05 })));
  // blue lights in the arches, low at the water by each pier
  const blue = [];
  for (const t of [0.17, 0.34, 0.5, 0.66, 0.83]) {
    const p = curve.getPointAt(t), tg = curve.getTangentAt(t), sd = new THREE.Vector3(tg.z, 0, -tg.x).normalize();
    for (const s of [1, -1]) { const q = p.clone().addScaledVector(sd, s * (w + 0.05)); blue.push(q.x, 0.35, q.z); }
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(blue, 3));
  g.add(new THREE.Points(bg, new THREE.PointsMaterial({ color: '#3a52ff', size: 0.22 })));
  g.add(new THREE.Points(bg, new THREE.PointsMaterial({ color: '#2a40ff', size: 1.4, map: softDot(), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })));
  return g;
}
