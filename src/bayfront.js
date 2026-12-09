// The three rounded roof footprints, Crystal Pavilion North and the glass dome
// are traced from the supplied building export in the same projection as the shore.
import * as THREE from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import data from './data/landscape.json';
import map from './data/marina.json';

function points(ring) {
  const p = [];
  for (let i = 0; i < ring.length; i += 2) p.push(new THREE.Vector2(ring[i], -ring[i + 1]));
  return p;
}

export function bayfront() {
  const root = new THREE.Group();
  root.name = 'Bayfront waterfront buildings';
  const metal = new THREE.MeshStandardMaterial({ color: '#96a1a6', roughness: 0.38, metalness: 0.54 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#687987', metalness: 0.57, roughness: 0.36 });
  const windowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: '#cbd7db',
    metalness: 0.36,
    roughness: 0.17,
    emissive: '#ffffff',
  });
  // Keep the reflected exterior continuous across the glazing, with the warm
  // ceiling and display fittings set back from the cooler transoms and columns.
  windowMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 shopUV; varying vec3 shopPos, shopN;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nshopUV=uv;shopPos=position;shopN=objectNormal;',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 shopUV; varying vec3 shopPos, shopN;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 view=normalize(cameraPosition-shopPos);
        vec2 surface=shopUV;
        vec2 interior=surface-.14*vec2(dot(view.xz,vec2(-shopN.z,shopN.x)),view.y);
        float floorY=fract(interior.y*2.);
        float ceiling=smoothstep(.65,.95,floorY);
        float fixture=smoothstep(.79,.85,floorY)*(1.-smoothstep(.89,.95,floorY));
        float display=smoothstep(.12,.20,floorY)*(1.-smoothstep(.46,.51,floorY))*smoothstep(.18,.26,interior.x)*(1.-smoothstep(.73,.81,interior.x));
        float transom=smoothstep(.016,.036,abs(surface.y-.5));
        float room=.10+.37*ceiling+.30*display+1.3*fixture;
        totalEmissiveRadiance*=vColor.rgb*vec3(.91,.82,.62)*room*transom;`,
      );
  };
  roofMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 canopyPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncanopyPos=position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 canopyPos;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float along=canopyPos.x+.29*canopyPos.z;
        float rib=abs(fract(along*1.85)-.5);
        float seam=1.-smoothstep(.018,.018+max(.015,fwidth(along)*1.85),rib);
        float wash=exp(-.52*max(canopyPos.y-3.18,0.))*(.2+.8*pow(.5+.5*cos(along*.95),2.));
        reflectedLight.directDiffuse+=vec3(.035,.073,.20)*wash*(1.-.4*seam);
        reflectedLight.indirectSpecular*=1.-.30*seam;`,
      );
  };
  function mesh(g, m, name) {
    const o = new THREE.Mesh(g, m);
    o.name = name;
    o.castShadow = o.receiveShadow = true;
    root.add(o);
    return o;
  }
  const bars = [],
    glazing = [],
    uvs = [],
    colors = [];
  function rod(a, b, r) {
    const axis = b.clone().sub(a),
      g = new THREE.CylinderGeometry(r, r, axis.length(), 6);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()),
    );
    const mid = a.clone().lerp(b, 0.5);
    g.translate(mid.x, mid.y, mid.z);
    bars.push(g);
  }
  function pane(p0, p1, p2, p3, interior) {
    for (const j of [0, 1, 2, 0, 2, 3]) {
      const p = [p0, p1, p2, p3][j];
      glazing.push(p.x, p.y, p.z);
      uvs.push(j === 1 || j === 2 ? 1 : 0, j >= 2 ? 1 : 0);
      const brightness = j < 2 ? 0.63 : 1;
      colors.push(interior.r * brightness, interior.g * brightness, interior.b * brightness);
    }
  }
  windowMat.side = THREE.DoubleSide;
  for (const [part, ring] of data.bayfront.shoppes.entries()) {
    const outline = points(ring),
      shape = new THREE.Shape(outline);
    const axis = outline.map((p) => p.x - 0.29 * p.y);
    const low = Math.min(...axis),
      wide = Math.max(...axis) - low;
    const elevation = (x, z) =>
      3.18 + 2.37 * Math.sin(Math.PI * THREE.MathUtils.clamp((x + 0.29 * z - low) / wide, 0, 1));
    const roof = new TessellateModifier(1.65, 9).modify(new THREE.ShapeGeometry(shape));
    roof.rotateX(-Math.PI / 2);
    const pos = roof.attributes.position;
    for (let j = 0; j < pos.count; j++) pos.setY(j, elevation(pos.getX(j), pos.getZ(j)));
    roof.computeVertexNormals();
    mesh(roof, roofMat, 'Mapped Shoppes roof ' + (part + 1));
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j],
        b = outline[(j + 1) % outline.length],
        len = a.distanceTo(b);
      const n = Math.max(1, Math.ceil(len / 0.82));
      for (let k = 0; k < n; k++) {
        const at = (t, y) =>
          new THREE.Vector3(THREE.MathUtils.lerp(a.x, b.x, t), y, -THREE.MathUtils.lerp(a.y, b.y, t));
        const p = at(k / n, 0.76),
          q = at((k + 1) / n, 0.76),
          h = elevation(p.x, p.z),
          hh = elevation(q.x, q.z);
        const base = 2.62,
          pt = p.clone().setY(base),
          qt = q.clone().setY(base);
        const shade = 0.13 + 0.63 * (0.5 + 0.5 * Math.sin((Math.floor(k / 3) + j * 3 + part) * 2.74));
        const tint = new THREE.Color().setRGB(shade, shade * (0.78 + 0.13 * Math.cos(j + k)), shade * 0.61);
        pane(p, q, qt, pt, tint);
        pane(pt, qt, q.clone().setY(hh), p.clone().setY(h), new THREE.Color(0.07, 0.105, 0.14));
        rod(p, p.clone().setY(h), 0.024);
        rod(pt, qt, 0.041);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(glazing, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  mesh(geo, windowMat, 'Shoppes waterfront glazing');
  const nx = points(data.bayfront.crystalNorth[0]);
  const shell = new THREE.ExtrudeGeometry(new THREE.Shape(nx), { depth: 1, bevelEnabled: false });
  shell.rotateX(-Math.PI / 2);
  const p = shell.attributes.position,
    material = new THREE.MeshPhysicalMaterial({
      color: '#4b626e',
      roughness: 0.16,
      metalness: 0.37,
      clearcoat: 0.6,
    });
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i),
      x = p.getX(i),
      z = p.getZ(i);
    p.setXYZ(
      i,
      x + t * (0.23 + (-12 - x) * 0.1),
      0.22 + t * (14 / map.S + (x + 12) * 0.12),
      z + t * (43.1 - z) * 0.14,
    );
  }
  shell.computeVertexNormals();
  mesh(shell, material, 'Crystal Pavilion North');
  for (let i = 0; i < nx.length; i++) {
    const a = nx[i],
      b = nx[(i + 1) % nx.length],
      n = Math.ceil(a.distanceTo(b) / 0.78);
    for (let j = 0; j < n; j++) {
      const v = a.clone().lerp(b, j / n),
        x = v.x,
        z = -v.y;
      rod(
        new THREE.Vector3(x, 0.22, z),
        new THREE.Vector3(
          x + 0.23 + (-12 - x) * 0.1,
          0.22 + 14 / map.S + (x + 12) * 0.12,
          z + (43.1 - z) * 0.14,
        ),
        0.015,
      );
    }
  }
  const bounds = new THREE.Box2().setFromPoints(points(data.bayfront.apple[0]));
  const c = bounds.getCenter(new THREE.Vector2()),
    r = bounds.getSize(new THREE.Vector2()).x / 2;
  const dome = new THREE.SphereGeometry(r, 64, 28, 0, Math.PI * 2, 0, Math.PI * 0.51);
  dome.translate(c.x, 0.82, -c.y);
  const domeMat = new THREE.MeshPhysicalMaterial({
    color: '#436571',
    roughness: 0.13,
    metalness: 0.3,
    transparent: true,
    opacity: 0.39,
    depthWrite: false,
    clearcoat: 0.7,
  });
  mesh(dome, domeMat, 'Apple Marina Bay Sands glass dome').castShadow = false;
  const base = new THREE.CylinderGeometry(r * 0.995, r * 0.98, 0.77, 64);
  base.translate(c.x, 0.42, -c.y);
  mesh(base, metal, 'Dome plinth');
  const baffles = [];
  for (let k = 1; k <= 10; k++) {
    const a = 0.09 + k * 0.134,
      h = 0.82 + r * Math.cos(a),
      rad = (r - 0.06) * Math.sin(a);
    const g = new THREE.RingGeometry(Math.max(0.02, rad - 0.12), rad, 64);
    g.rotateX(-Math.PI / 2);
    g.translate(c.x, h, -c.y);
    baffles.push(g);
  }
  mesh(
    mergeGeometries(baffles),
    new THREE.MeshStandardMaterial({
      color: '#e6d8b4',
      emissive: '#ebcca6',
      emissiveIntensity: 0.62,
      side: THREE.DoubleSide,
    }),
    'Illuminated interior sunshades',
  );
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const v = (t) =>
      new THREE.Vector3(
        c.x + r * Math.sin(t) * Math.cos(a),
        0.82 + r * Math.cos(t),
        -c.y + r * Math.sin(t) * Math.sin(a),
      );
    for (let j = 0; j < 12; j++) rod(v(0.09 + j * 0.125), v(0.09 + (j + 1) * 0.125), 0.012);
  }
  mesh(mergeGeometries(bars), metal, 'Waterfront window mullions');
  return root;
}
