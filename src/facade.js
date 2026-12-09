// Procedural night-time facades. Every window is decided in the shader from world position,
// so detail stays crisp at any distance and every building, floor and room is different.
import * as THREE from 'three';

const COMMON = `
  float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

/**
 * cell: window grid in scene units [width, height] (1 unit = 5 m)
 * lit: share of rooms lit, warm: share of warm (vs cool white) light
 * kind: 'office' | 'hotel' | 'home' | 'mall'
 */
// city: true for the real-map buildings (osmcity.js), which also carry each building's base and roof height, so
// every one gets its own glass, lit shopfronts along the street, and on some towers a lit crown
export function facadeMaterial({ cell = [0.62, 0.8], lit = 0.45, warm = 0.4, kind = 'office', color = '#10151f', intensity = 1, hMax = 60, metal = 0.75, rough = 0.25, glow = null, city = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive: '#ffffff', emissiveIntensity: intensity, envMapIntensity: 1.1 });
  const K = { office: 0, hotel: 1, home: 2, mall: 3 }[kind] ?? 0;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uCell = { value: new THREE.Vector2(cell[0], cell[1]) };
    sh.uniforms.uLit = { value: lit };
    sh.uniforms.uWarm = { value: warm };
    sh.uniforms.uHMax = { value: hMax };
    sh.uniforms.uKind = { value: K };
    sh.uniforms.uTime = mat.userData.time = { value: 0 };
    sh.uniforms.uGlow = { value: new THREE.Color(glow || '#000000') };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bseed;\nvarying vec3 vWPos; varying vec3 vWNrm; varying float vSeed;' + (city ? '\nattribute float btop; attribute float bbase; varying float vTop; varying float vBase;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal); vSeed = bseed;' + (city ? ' vTop = btop; vBase = bbase;' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm; varying float vSeed;${city ? ' varying float vTop; varying float vBase;' : ''}
        uniform vec2 uCell; uniform float uLit, uWarm, uHMax, uKind, uTime; uniform vec3 uGlow;
        ${COMMON}`)
      .replace('#include <emissivemap_fragment>', `
        vec3 wn = normalize(vWNrm);
        float side = 1.0 - smoothstep(0.72, 0.9, abs(wn.y));
        vec2 tdir = normalize(vec2(-wn.z, wn.x) + vec2(1e-4));
        float s = vSeed * 13.7 + floor(dot(wn.xz, vec2(3.1, 7.7)) + 0.5) * 1.3;   // each face its own pattern
        vec2 cellB = uCell${city ? ' * vec2(0.75 + 0.6 * fh(vec2(vSeed, 11.0)), 0.85 + 0.35 * fh(vec2(vSeed, 13.0)))' : ''};   // (each real building its own window size)
        vec2 g = vec2(dot(vWPos.xz, tdir) / cellB.x, vWPos.y / cellB.y);
        vec2 id = floor(g), f = fract(g);
        // floor by floor: some fully lit, some dark, most mixed
        float fr = fh(vec2(id.y, s));
        float p = uLit * (fr < 0.14 ? 1.9 : fr > 0.82 ? 0.12 : 1.0);${city ? '\n        p *= 0.5 + 0.95 * fh(vec2(vSeed, 7.0));   // some buildings busy, some nearly dark' : ''}
        // offices light up in blocks of bays; hotel rooms one by one
        vec2 rid = uKind < 0.5 ? vec2(floor(id.x / 3.0), id.y) : id;
        float on = step(fh(rid + s), p);
        // window shape: frame and slab around a glass pane
        float wx = uKind > 2.5 ? step(0.04, f.x) * step(f.x, 0.96) : step(0.13, f.x) * step(f.x, 0.87);
        float wy = uKind > 2.5 ? step(0.12, f.y) * step(f.y, 0.9) : step(0.2, f.y) * step(f.y, 0.8);
        // each real building its own facade: punched windows, ribbon windows, or a full glass curtain wall,
        // with a structural pier every few bays
        float style = ${city ? 'fh(vec2(vSeed, 21.0))' : '0.0'};
        if (style > 0.45 && style < 0.72 && uKind < 0.5) { wx = step(0.02, f.x) * step(f.x, 0.98); wy = step(0.34, f.y) * step(f.y, 0.86); }
        else if (style >= 0.72 && uKind < 2.5) { wx = step(0.03, f.x) * step(f.x, 0.97); wy = step(0.05, f.y) * step(f.y, 0.95); rid = vec2(floor(id.x / 4.0), id.y); on = step(fh(rid + s), p); }
        float bays = 3.0 + floor(fh(vec2(vSeed, 23.0)) * 4.0);
        float pier = ${city ? 'step(0.35, fh(vec2(vSeed, 24.0))) * step(mod(id.x, bays), 0.5) * step(f.x, 0.42)' : '0.0'};
        float pane = wx * wy * (1.0 - pier);
        float warmRoom = step(fh(rid * 1.7 + s), ${city ? 'clamp(uWarm + (fh(vec2(vSeed, 12.0)) - 0.5) * 0.9, 0.0, 1.0)' : 'uWarm'});
        vec3 c = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.76, 0.45), warmRoom);
        c *= 0.5 + 0.5 * fh(id * 3.1 + s);
        // a lit room: brightest at the ceiling lights, desks and furniture dark along the bottom
        c *= (0.72 + 0.4 * f.y) * mix(0.5, 1.0, step(0.3, f.y + 0.12 * fh(id * 4.1 + s)));
        // drawn curtains: a soft glow that falls off across the window
        float cur = step(0.78, fh(id * 5.3 + s));
        c *= mix(1.0, 0.35 + 0.65 * f.x, cur);
        // the odd TV
        float tv = step(0.985, fh(id * 9.7 + s));
        c = mix(c, vec3(0.35, 0.55, 1.0) * (0.75 + 0.25 * sin(uTime * 3.0 + id.x)), tv);
        // dark panes still catch a little sky
        vec3 glass = vec3(0.018, 0.024, 0.04) + vec3(0.03, 0.025, 0.02) * fh(id * 2.3 + s);
${city ? `
        // every building its own glass: teal, blue, bronze or grey
        float tk = fh(vec2(vSeed, 3.0));
        glass = (tk < 0.3 ? vec3(0.02, 0.055, 0.07) : tk < 0.55 ? vec3(0.02, 0.035, 0.085) : tk < 0.75 ? vec3(0.07, 0.045, 0.025) : vec3(0.045, 0.05, 0.055)) + vec3(0.025) * fh(id * 2.3 + s);` : ''}
        // dark glass still mirrors the sky a little, more so higher up, with a faint sheen across it
        float hs = clamp(vWPos.y / uHMax, 0.0, 1.0);
        glass += vec3(0.012, 0.016, 0.034) * (0.4 + 0.9 * hs) + vec3(0.02, 0.018, 0.03) * smoothstep(0.85, 1.0, fract((dot(vWPos.xz, tdir) + vWPos.y) * 0.08 + vSeed));
        vec3 e = mix(glass, c, on) * pane;
        e += vec3(0.05, 0.045, 0.04) * pier;${city ? `
        // shopfronts and lobbies along the street: tall, warm, mostly lit
        float yb = vWPos.y - vBase, along = dot(vWPos.xz, tdir) / 1.15;
        float shopBay = step(0.07, fract(along)) * step(fract(along), 0.93) * step(0.12, yb) * step(yb, 1.2);
        vec3 shop = mix(vec3(1.0, 0.8, 0.52), vec3(0.85, 0.92, 1.0), step(0.75, fh(vec2(floor(along), vSeed)))) * (0.7 + 0.6 * fh(vec2(floor(along) * 1.3, vSeed)));
        e = mix(e, shop * shopBay * step(0.3, fh(vec2(floor(along), vSeed * 2.0))), step(yb, 1.35) * step(0.2, fh(vec2(vSeed, 9.0))));
        // a lit crown on some of the towers: white, gold or teal
        float yt = vTop - vWPos.y, crown = step(16.0, vTop - vBase) * step(0.55, fh(vec2(vSeed, 5.0)));
        float ck = fh(vec2(vSeed, 6.0));
        vec3 crownC = ck < 0.45 ? vec3(0.95, 0.96, 1.0) : ck < 0.75 ? vec3(1.0, 0.76, 0.4) : vec3(0.4, 0.9, 1.0);
        e = mix(e, crownC * 1.7, crown * smoothstep(1.7, 1.3, yt) * smoothstep(0.12, 0.3, yt));` : ''}
        // floor slabs and mullions pick up a little light, and the lower floors catch the street lights
        e += vec3(0.045, 0.04, 0.035) * (1.0 - pane);${city ? `
        e += vec3(0.16, 0.1, 0.05) * exp(-max(vWPos.y - vBase, 0.0) / 1.6) * (1.0 - pane * 0.6);` : ''}
        // depth: darker base, brighter crown, sides facing away from the bay in shadow
        float h01 = clamp(vWPos.y / uHMax, 0.0, 1.0);
        e *= 0.6 + 0.55 * h01;
        float facing = dot(normalize(wn.xz + vec2(1e-4)), normalize(vec2(0.3, 1.0)));
        e *= 0.62 + 0.38 * clamp(facing * 0.5 + 0.5, 0.0, 1.0);
        totalEmissiveRadiance = e * side * emissive + uGlow * (0.55 + 0.45 * (1.0 - pane)) * side;
        // a faint crown wash on the top floors
        totalEmissiveRadiance += vec3(0.08, 0.07, 0.06) * smoothstep(0.86, 1.0, h01) * side;`);
  };
  return mat;
}

// Box with a per-building seed, an optional slanted roof (like the MBFC towers) and a footprint offset.
export function towerGeo({ x, z, w, d, h, y0 = 0, slant = 0, seed = Math.random(), round = false }) {
  const g = round ? new THREE.CylinderGeometry(w / 2, w / 2, h, 14, 1) : new THREE.BoxGeometry(w, h, d);
  if (slant && !round) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) - (p.getX(i) / w + 0.5) * slant);
    g.computeVertexNormals();
  }
  g.translate(x, y0 + h / 2, z);
  const n = g.attributes.position.count;
  g.setAttribute('bseed', new THREE.Float32BufferAttribute(new Float32Array(n).fill(seed * 100), 1));
  return g;
}
