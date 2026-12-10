// Procedural night-time facades. Every window is decided in the shader from world position,
// so detail stays crisp at any distance and every building, floor and room is different.
import * as THREE from 'three';
import { curtainWall } from './glass.js';

const COMMON = `
  float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }
`;

/**
 * cell: window grid in scene units [width, height] (1 unit = 5 m)
 * lit: share of rooms lit, warm: share of warm (vs cool white) light
 * kind: 'office' | 'hotel' | 'home' | 'mall'
 */
// city: true for the real-map buildings (osmcity.js), which also carry each building's base and roof height, so
// every one gets its own glass, lit shopfronts along the street, and on some towers a lit crown
export function facadeMaterial({ cell = [0.62, 0.8], lit = 0.45, warm = 0.4, kind = 'office', color = '#10151f', intensity = 1, hMax = 60, metal = 0.75, rough = 0.25, glow = null, city = false, maps = null } = {}) {
  if (!glow && (kind === 'office' || kind === 'hotel')) {
    return curtainWall({ kind, cell, lit, warm, intensity, city, maps });
  }
  const mat = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive: '#ffffff', emissiveIntensity: intensity, envMapIntensity: 0.7 });
  const K = { office: 0, hotel: 1, home: 2, mall: 3 }[kind] ?? 0;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uCell = { value: new THREE.Vector2(cell[0], cell[1]) };
    sh.uniforms.uLit = { value: lit };
    sh.uniforms.uWarm = { value: warm };
    sh.uniforms.uHMax = { value: hMax };
    sh.uniforms.uKind = { value: K };
    sh.uniforms.uTime = mat.userData.time = { value: 0 };
    sh.uniforms.uGlow = { value: new THREE.Color(glow || '#000000') };
    if (maps) { sh.uniforms.uStreet = { value: maps.light }; sh.uniforms.uDense = { value: maps.density }; sh.uniforms.uRegion = { value: maps.region }; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bseed;\nvarying vec3 vWPos; varying vec3 vWNrm; flat varying float vSeed;' + (city ? '\nattribute float btop; attribute float bbase; flat varying float vTop; flat varying float vBase;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal); vSeed = bseed;' + (city ? ' vTop = btop; vBase = bbase;' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = mix(mix(0.85, 0.07, pane * side), 0.55, aa);   // glass glossy, walls matt')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n        // each pane sits a fraction off true, so reflections break up panel by panel as on a real curtain wall\n        normal = normalize(normal + (viewMatrix * vec4(vec3(tdir.x, 0.0, tdir.y) * (fh(id + s) - 0.5) * 0.05 + vec3(0.0, (fh(id * 1.7 + s) - 0.5) * 0.05, 0.0), 0.0)).xyz * pane * side * (1.0 - aa));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n        metalnessFactor = mix(0.05, 0.95, pane * side * (1.0 - aa * 0.7));')
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm; flat varying float vSeed;${city ? ' flat varying float vTop; flat varying float vBase;' : ''}
        uniform vec2 uCell; uniform float uLit, uWarm, uHMax, uKind, uTime; uniform vec3 uGlow;${maps ? '\n        uniform sampler2D uStreet, uDense; uniform vec3 uRegion;' : ''}
        ${COMMON}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 wn = normalize(vWNrm);
        float side = 1.0 - smoothstep(0.72, 0.9, abs(wn.y));
        vec2 tdir = normalize(vec2(-wn.z, wn.x) + vec2(1e-4));
        float s = vSeed * 13.7 + floor(dot(wn.xz, vec2(3.1, 7.7)) + 0.5) * 1.3;   // each face its own pattern
        vec2 cellB = uCell${city ? ' * vec2(0.75 + 0.6 * fh(vec2(vSeed, 11.0)), 0.85 + 0.35 * fh(vec2(vSeed, 13.0)))' : ''};   // (each real building its own window size)
        vec2 g = vec2(dot(vWPos.xz, tdir) / cellB.x, vWPos.y / cellB.y);
        vec2 id = floor(g), f = fract(g);
        // anti-aliasing: how many window bays fall in one screen pixel. Once a bay is under ~3 pixels the pattern
        // can't be drawn without shimmering, so it fades to its average (lit fraction, glass, frame) instead
        vec2 fw = fwidth(g);
        float aa = smoothstep(0.18, 0.5, max(fw.x, fw.y));
        float p = clamp(uLit + 0.13 * (fn(vec2(id.x / 6.0, id.y / 3.0) + s) - 0.5), 0.05, 0.95);
        // offices light up in blocks of bays; hotel rooms one by one
        vec2 rid = uKind < 0.5 ? vec2(floor(id.x / 3.0), id.y) : id;
        float on = step(fh(rid + s), p);
        // window shape: frame and slab around a glass pane
        float wx = uKind > 2.5 ? step(0.04, f.x) * step(f.x, 0.96) : step(0.13, f.x) * step(f.x, 0.87);
        float wy = uKind > 2.5 ? step(0.12, f.y) * step(f.y, 0.9) : step(0.2, f.y) * step(f.y, 0.8);
        // each real building its own facade: punched windows, ribbon windows, or a full glass curtain wall,
        // with a structural pier every few bays
        float style = ${city ? 'fh(vec2(vSeed, 21.0))' : '0.0'};
        // Singapore's towers are mostly glass: offices are nearly all curtain wall, hotels sometimes, homes rarely
        float curtain = ${city ? 'uGlow.r > 0.01 ? 0.0 : (vTop - vBase > 10.0) ? (uKind < 0.5 ? step(0.12, style) : step(0.45, style)) : (uKind < 0.5 ? step(0.4, style) : step(0.85, style))' : '0.0'};
        if (curtain < 0.5 && style > 0.06 && style < 0.18 && uKind < 0.5) { wx = step(0.02, f.x) * step(f.x, 0.98); wy = step(0.34, f.y) * step(f.y, 0.86); }
        if (curtain > 0.5) { wx = step(0.012, f.x) * step(f.x, 0.988); wy = step(0.035, f.y) * step(f.y, 0.985); rid = vec2(floor(id.x / 4.0), id.y); on = step(fh(rid + s), p); }
        float bays = 3.0 + floor(fh(vec2(vSeed, 23.0)) * 4.0);
        float pier = ${city ? 'step(0.35, fh(vec2(vSeed, 24.0))) * step(mod(id.x, bays), 0.5) * step(f.x, 0.42) * (1.0 - curtain)' : '0.0'};
        float pane = wx * wy * (1.0 - pier);
        // ── the wall itself: each building clad in one material, with its panel joints, sills and rain streaks
        float clad = fh(vec2(vSeed, 31.0));
        float alongW = dot(vWPos.xz, tdir);
        vec3 wallC;
        if (uGlow.r > 0.01) wallC = vec3(0.8, 0.72, 0.6);                        // the heritage buildings: limestone, floodlit
        else if (style >= 0.72) wallC = vec3(0.30, 0.32, 0.35);                         // aluminium mullions and transoms
        else if (clad < 0.34) wallC = vec3(0.56, 0.55, 0.52);                     // precast concrete
        else if (clad < 0.62) wallC = vec3(0.62, 0.56, 0.47);                     // sandstone / granite cladding
        else if (clad < 0.82) wallC = vec3(0.44, 0.47, 0.52);                     // metal composite panels
        else wallC = vec3(0.72, 0.71, 0.68);                                      // white render (HDB-style blocks)
        wallC *= 0.85 + 0.3 * fh(vec2(vSeed, 33.0));${city ? '' : `
        wallC = diffuse * 1.4;   // the hand-built towers (MBS and co.) keep their own dark glass and steel`}
        // joints: a panel per bay, split again halfway up the storey
        vec2 jf = fract(vec2(g.x, g.y * 2.0));
        float joint = 1.0 - 0.32 * (step(jf.x, 0.025) + step(0.975, jf.x) + step(jf.y, 0.03));
        // rain streaks run down from every sill and corner (Singapore's monsoon rain on concrete)
        float streak = fn(vec2(alongW * 7.0, vWPos.y * 0.6)) * fn(vec2(alongW * 19.0, vWPos.y * 0.25));
        float underSill = step(f.y, 0.2) * step(0.12, f.x) * step(f.x, 0.88);
        float weather = 1.0 - (0.25 + 0.35 * underSill) * smoothstep(0.25, 0.65, streak) * (1.0 - curtain);
        // grime and patches, larger scale
        weather *= 0.82 + 0.3 * fn(vec2(alongW, vWPos.y) * 0.35);
        // the window reveal: a shadow inside the top of each opening, a lit sill under it
        float reveal = smoothstep(0.08, 0.0, abs(f.y - 0.82)) * wx;
        float sill = smoothstep(0.06, 0.0, abs(f.y - 0.18)) * wx;
        vec3 wall = wallC * joint * weather * (1.0 - 0.45 * reveal) * (1.0 + 0.35 * sill);${city ? `
        // the old colonial buildings: a giant order of columns across the middle storeys (rounded by their shading,
        // the windows recessed behind), a heavy cornice above and a rusticated base below
        if (uGlow.r > 0.01) {
          float hh = max(vTop - vBase, 0.5), yr = (vWPos.y - vBase) / hh;
          float zone = step(0.2, yr) * step(yr, 0.82);
          float u = (f.x < 0.5 ? f.x : f.x - 1.0) / 0.16;
          float colM = step(abs(u), 1.0) * zone;
          float shade = sqrt(max(0.0, 1.0 - u * u));
          wall = mix(wall, wallC * (0.5 + 0.75 * shade) * (1.0 - 0.25 * step(0.9, fract(vWPos.y * 2.0))), colM);
          pane *= 1.0 - colM;
          float cornice = smoothstep(0.03, 0.0, abs(yr - 0.84)) + 0.6 * smoothstep(0.02, 0.0, abs(yr - 0.2));
          wall = wall * (1.0 + 0.6 * cornice) * (1.0 - 0.5 * smoothstep(0.03, 0.0, abs(yr - 0.8)));
          wall *= mix(1.0, 0.75 + 0.25 * step(0.08, fract(vWPos.y * 3.0)), step(yr, 0.2));   // rusticated courses at the base
        }` : ''}
        // the glass: tinted, mirror-like; its tint colours what it reflects
        float gk = fh(vec2(vSeed, 3.0));
        vec3 tint = gk < 0.35 ? vec3(0.32, 0.55, 0.56) : gk < 0.65 ? vec3(0.32, 0.44, 0.62) : gk < 0.85 ? vec3(0.45, 0.48, 0.52) : vec3(0.55, 0.45, 0.35);
        diffuseColor.rgb = mix(mix(wall, tint, pane), tint * 0.35, aa * 0.8);   // far off: mostly dark glass
        vec3 Vv = normalize(cameraPosition - vWPos);
        float fres = pow(1.0 - clamp(dot(wn, Vv), 0.0, 1.0), 4.0);
        float warmRoom = step(fh(rid * 1.7 + s), ${city ? 'clamp(uWarm + (fh(vec2(vSeed, 12.0)) - 0.5) * 0.9, 0.0, 1.0)' : 'uWarm'});
        // cool rooms aren't all one white: daylight fluorescent, neutral LED, the green-tinged tube, blue-white panels
        float lk = fh(rid * 2.9 + s + 5.0);
        vec3 coolC = lk < 0.34 ? vec3(0.74, 0.86, 1.0) : lk < 0.58 ? vec3(1.0, 0.95, 0.84) : lk < 0.7 ? vec3(0.7, 1.0, 0.78) : lk < 0.76 ? vec3(0.86, 1.0, 0.6) : lk < 0.83 ? vec3(0.58, 0.95, 1.0) : lk < 0.9 ? vec3(0.64, 0.78, 1.0) : lk < 0.95 ? vec3(1.0, 0.55, 0.85) : vec3(0.76, 0.58, 1.0);
        ${city ? `// a few towers lit through in one colour, as on the real skyline: a green-lit tower, a pink one, an icy-blue one
        float bk = vTop - vBase > 14.0 ? fh(vec2(vSeed, 44.0)) : 1.0;   // towers only, not the low blocks
        if (bk < 0.09) { coolC = vec3(0.4, 1.0, 0.6); warmRoom *= 0.15; }            // green
        else if (bk < 0.16) { coolC = vec3(1.0, 0.5, 0.82); warmRoom *= 0.2; }      // pink
        else if (bk < 0.24) { coolC = vec3(0.55, 0.85, 1.0); warmRoom *= 0.25; }    // icy blue
        else if (bk < 0.31) { warmRoom = 1.0; }                                     // all gold, like UOB Plaza
        else if (bk < 0.36) { coolC = vec3(0.72, 0.55, 1.0); warmRoom *= 0.2; }     // violet` : ''}
        vec3 c = mix(coolC, vec3(1.0, 0.74, 0.42), warmRoom) * 1.3;
        c *= 0.55 + 0.5 * fh(id * 3.1 + s);
        vec3 cRoom = c;
        // a lit room: brightest at the ceiling lights, desks and furniture dark along the bottom
        c *= (0.72 + 0.4 * f.y) * mix(0.5, 1.0, step(0.3, f.y + 0.12 * fh(id * 4.1 + s)));
        // drawn curtains: a soft glow that falls off across the window
        float cur = step(0.78, fh(id * 5.3 + s));
        c *= mix(1.0, 0.35 + 0.65 * f.x, cur);
        // the odd TV
        float tv = step(0.985, fh(id * 9.7 + s));
        c = mix(c, vec3(0.35, 0.55, 1.0) * (0.75 + 0.25 * sin(uTime * 3.0 + id.x)), tv);
        // up close, a real room behind the glass (interior mapping): a ray from the eye into a box the size of
        // the window bay, hitting ceiling, floor, side walls or back wall, so the room shifts in perspective
        float camD = length(cameraPosition - vWPos);
        if (camD < 110.0 && aa < 0.99) {
          vec3 rgt = vec3(tdir.x, 0.0, tdir.y);
          vec3 rd = normalize(vWPos - cameraPosition);
          vec3 r = vec3(dot(rd, rgt) / cellB.x, rd.y / cellB.y, max(dot(rd, -wn), 0.02) / (cellB.x * 1.4));
          vec3 o = vec3(f, 0.0);
          vec3 tb = (step(0.0, r) - o) / r;
          float t = min(min(tb.x, tb.y), tb.z);
          vec3 hit = o + r * t;
          float rs = fh(id * 7.7 + s);
          vec3 room;
          if (t == tb.z) {                 // back wall: a band of furniture, a picture or a shelf above it
            room = cRoom * (0.32 + 0.3 * hit.y);
            room *= 1.0 - 0.55 * step(hit.y, 0.3 + 0.12 * rs) * step(0.2, fract(hit.x * (1.0 + floor(rs * 3.0)) + rs));
            room += cRoom * 0.25 * step(abs(hit.x - 0.3 - rs * 0.4), 0.12) * step(abs(hit.y - 0.62), 0.1);
          } else if (t == tb.y) {
            if (r.y > 0.0) room = cRoom * (0.9 + 1.2 * step(abs(hit.x - 0.5), 0.16) * step(abs(hit.z - 0.45), 0.18));   // ceiling, a light panel
            else room = cRoom * 0.16 * (0.8 + 0.4 * step(0.5, fract(hit.x * 2.0 + hit.z * 2.0)));                          // floor
          } else room = cRoom * (0.24 + 0.32 * hit.y) * (0.85 + 0.15 * rs) * (1.0 - 0.5 * step(hit.y, 0.28) * step(0.3, fract(hit.z * 3.0 + rs)));                                               // side wall
          room *= 1.0 - 0.45 * hit.z;
          // curtains half drawn in some rooms
          room *= mix(1.0, 0.4 + 0.6 * f.x, cur);
          c = mix(c, room, 1.0 - smoothstep(60.0, 110.0, camD));
        }
        // dark panes still catch a little sky
        vec3 glass = vec3(0.018, 0.024, 0.04) + vec3(0.03, 0.025, 0.02) * fh(id * 2.3 + s);
${city ? `
        // every building its own glass: teal, blue, bronze or grey
        float tk = fh(vec2(vSeed, 3.0));
        glass = (tk < 0.3 ? vec3(0.02, 0.055, 0.07) : tk < 0.55 ? vec3(0.02, 0.035, 0.085) : tk < 0.75 ? vec3(0.07, 0.045, 0.025) : vec3(0.045, 0.05, 0.055)) + vec3(0.025) * fh(id * 2.3 + s);` : ''}
        // dark glass still mirrors the sky a little, more so higher up, with a faint sheen across it
        float hs = clamp(vWPos.y / uHMax, 0.0, 1.0);
        glass += vec3(0.012, 0.016, 0.034) * (0.4 + 0.9 * hs) + vec3(0.02, 0.018, 0.03) * smoothstep(0.85, 1.0, fract((dot(vWPos.xz, tdir) + vWPos.y) * 0.08 + vSeed));
        vec3 e = mix(glass * 0.4, c * (1.0 - 0.65 * fres), on) * pane;
        e += vec3(0.05, 0.045, 0.04) * pier;${city ? `
        // shopfronts and lobbies along the street: tall, warm, mostly lit
        float yb = vWPos.y - vBase, along = dot(vWPos.xz, tdir) / 1.15;
        float shopBay = step(0.07, fract(along)) * step(fract(along), 0.93) * step(0.12, yb) * step(yb, 1.2);
        float sk = fh(vec2(floor(along), vSeed));
        vec3 shop = (sk < 0.45 ? vec3(1.0, 0.8, 0.52) : sk < 0.62 ? vec3(0.85, 0.92, 1.0) : sk < 0.7 ? vec3(0.5, 0.95, 1.0) : sk < 0.78 ? vec3(1.0, 0.45, 0.8) : sk < 0.85 ? vec3(0.6, 1.0, 0.55) : sk < 0.92 ? vec3(1.0, 0.45, 0.3) : vec3(0.65, 0.6, 1.0)) * (0.7 + 0.6 * fh(vec2(floor(along) * 1.3, vSeed)));
        e = mix(e, 0.6 * shop * shopBay * step(0.3, fh(vec2(floor(along), vSeed * 2.0))), step(yb, 1.35) * step(0.2, fh(vec2(vSeed, 9.0))));
        // a lit crown on some of the towers: white, gold or teal
        float yt = vTop - vWPos.y, crown = step(16.0, vTop - vBase) * step(0.42, fh(vec2(vSeed, 5.0)));
        float ck = fh(vec2(vSeed, 6.0));
        // crowns in the skyline's own colours: white and gold mostly, then teal, green, red, magenta, blue
        vec3 crownC = ck < 0.32 ? vec3(0.95, 0.96, 1.0) : ck < 0.52 ? vec3(1.0, 0.76, 0.4) : ck < 0.64 ? vec3(0.4, 0.9, 1.0)
          : ck < 0.76 ? vec3(0.35, 1.0, 0.55) : ck < 0.85 ? vec3(1.0, 0.25, 0.22) : ck < 0.93 ? vec3(1.0, 0.35, 0.85) : vec3(0.45, 0.55, 1.0);
        e = mix(e, crownC * 0.9, crown * smoothstep(1.7, 1.3, yt) * smoothstep(0.12, 0.3, yt));
        // a few towers with a bright white line along every floor (as on OUE Bayfront)
        float bands = step(fh(vec2(vSeed, 41.0)), 0.1) * step(8.0, vTop - vBase);
        e += vec3(0.8, 0.88, 1.0) * 1.2 * bands * (1.0 - smoothstep(0.03, 0.09, f.y));` : ''}
        // floor slabs and mullions pick up a little light, and the lower floors catch the street lights
        // the wall catches the city's glow, more at the bottom from the street, and is floodlit on some buildings
        float flood = max(step(${city ? "0.55" : "0.7"}, fh(vec2(vSeed, 35.0))), step(0.01, uGlow.r) * 1.2);
        ${city ? `float fk = fh(vec2(vSeed, 36.0));
        vec3 floodC = uGlow.r > 0.01 || fk < 0.45 ? vec3(0.1, 0.075, 0.05) : fk < 0.6 ? vec3(0.2, 0.04, 0.14) : fk < 0.74 ? vec3(0.1, 0.05, 0.22) : fk < 0.87 ? vec3(0.03, 0.14, 0.18) : vec3(0.05, 0.18, 0.08);`
          : 'vec3 floodC = vec3(0.1, 0.075, 0.05);'}
        vec3 wallLight = vec3(0.022, 0.022, 0.028) + floodC * flood * (0.4 + 0.6 * smoothstep(0.0, 0.3, f.y));
        e += wall * wallLight * (1.0 - pane);${maps ? `
        // the street lights wash the lower floors: read the light on the street just in front of this wall, and let
        // it fade with height; built-up spots (narrow streets between big blocks) get less sky and city glow
        {
          vec2 suv = (vWPos.xz + wn.xz * 2.0 - uRegion.xy) / uRegion.z;
          float inMap = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
          vec3 street = texture2D(uStreet, suv).rgb * inMap;
          float yb2 = max(vWPos.y - vBase, 0.0);
          vec3 wash = street * (1.6 * exp(-yb2 / 1.6) + 0.35 * exp(-yb2 / 6.0));
          e += wash * (wall * (1.0 - pane) * 1.3 + tint * pane * 0.25);
          float dense = texture2D(uDense, suv).r * inMap;
          float ao = mix(1.0, 0.45, dense * (1.0 - smoothstep(2.0, 14.0, yb2))) * mix(0.55, 1.0, smoothstep(0.0, 1.8, yb2));
          e *= mix(1.0, ao, 1.0 - pane * on);
        }` : ''}${city ? `
        e += vec3(0.16, 0.1, 0.05) * exp(-max(vWPos.y - vBase, 0.0) / 1.6) * (1.0 - pane * 0.6);` : ''}
        // depth: darker base, brighter crown, sides facing away from the bay in shadow
        float h01 = clamp(vWPos.y / uHMax, 0.0, 1.0);
        e *= 0.6 + 0.55 * h01;
        float facing = dot(normalize(wn.xz + vec2(1e-4)), normalize(vec2(0.3, 1.0)));
        e *= 0.62 + 0.38 * clamp(facing * 0.5 + 0.5, 0.0, 1.0);
        // the average of a whole storey of bays, for when they are too small to draw one by one
        vec3 litAvg = mix(vec3(0.6, 0.72, 0.9), vec3(1.0, 0.72, 0.4), uWarm) * 0.62;
        float paneAvg = curtain > 0.5 ? 0.93 : 0.62;
        vec3 eAvg = mix(vec3(0.012, 0.016, 0.03), litAvg, clamp(p, 0.0, 1.0)) * paneAvg + wall * wallLight * (1.0 - paneAvg);
        eAvg *= (0.6 + 0.55 * h01) * (0.62 + 0.38 * clamp(facing * 0.5 + 0.5, 0.0, 1.0));
        e = mix(e, eAvg, aa);
        totalEmissiveRadiance = e * side * emissive + uGlow * 0.3 * (1.0 - pane) * side;

        // a faint crown wash on the top floors
        totalEmissiveRadiance += vec3(0.08, 0.07, 0.06) * smoothstep(0.86, 1.0, h01) * side;`);
  };
  // city and hand-built facades compile different code: they must not share a cached program
  mat.customProgramCacheKey = () => 'facade' + (city ? 'city' : 'plain') + (maps ? 'maps' : '');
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
