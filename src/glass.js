// An office suite shares a ceiling, lighting temperature and blinds across several glass bays.
// Baking the elevation once gives the GPU real mipmaps as the moving camera recedes.
import * as THREE from 'three';

const BAYS = 48,
  FLOORS = 48,
  W = 16,
  H = 16;
const textures = new Map();

function elevation(kind, occupancy, warmth) {
  const key = [kind, occupancy, warmth].join('/');
  if (textures.has(key)) return textures.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = BAYS * W;
  canvas.height = FLOORS * H;
  const ctx = canvas.getContext('2d');
  let state = 3127;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const hotel = kind === 'hotel';
  // All colors here describe light emitted from inside. Reflections are applied once to the
  // continuous glass surface by the material, including across unoccupied offices.
  ctx.fillStyle = '#04080e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < FLOORS; y++) {
    const floorY = y * H;
    for (let x = 0; x < BAYS;) {
      const count = Math.min(BAYS - x, hotel ? 1 + Math.floor(random() * 2) : 2 + Math.floor(random() * 5));
      const occupied = random() < occupancy;
      const warm = random() < warmth;
      const palette = warm ? [238, 205, 158] : [207, 222, 231];
      const strength = occupied ? 0.47 + 0.47 * random() : 0.095 + 0.2 * random();
      const rgb = (k) => 'rgb(' + palette.map((v) => Math.round(v * strength * k)).join(',') + ')';
      const ceiling = ctx.createLinearGradient(0, floorY + 2, 0, floorY + H - 1);
      ceiling.addColorStop(0, rgb(0.95));
      ceiling.addColorStop(0.25, rgb(0.77));
      ceiling.addColorStop(0.72, rgb(0.54));
      ceiling.addColorStop(1, rgb(0.38));
      ctx.fillStyle = ceiling;
      ctx.fillRect(x * W, floorY + 2, count * W, H - 3);
      if (occupied && !hotel) {
        ctx.fillStyle = rgb(1.09);
        ctx.fillRect(x * W + 3, floorY + 4, count * W - 7, 1.4);
      }
      for (let i = x; i < x + count; i++) {
        if (occupied) {
          // Desk silhouettes against the lower glass, ceiling fixtures set back from the
          // mullions and side partitions visible through a few of the bays.
          const desk = 2 + Math.floor(random() * 4);
          ctx.fillStyle = rgb(0.25 + 0.12 * random());
          ctx.fillRect(i * W + 2, floorY + H - desk - 1, W - 2, desk);
          if (!hotel && random() < 0.58) {
            ctx.fillRect(i * W + 4 + random() * 3, floorY + H - desk - 3, 4, 2);
          }
          ctx.fillStyle = rgb(0.4);
          ctx.fillRect(i * W + 1, floorY + 2, 1 + Math.floor(random() * 3), H - 6);
          if (hotel) {
            ctx.fillStyle = rgb(0.58);
            ctx.fillRect(i * W + W - 4, floorY + 2, 3, H - 4);
          }
        }
        if (occupied && random() < 0.23) {
          ctx.fillStyle = rgb(0.49);
          ctx.fillRect(i * W, floorY + 2, W, 2 + Math.floor(random() * 6));
        }
        ctx.fillStyle = '#101820';
        ctx.fillRect(i * W, floorY + 1, hotel ? 2 : 1, H - 1);
      }
      x += count;
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textures.set(key, tex);
  return tex;
}

export function curtainWall({ kind, cell, lit, warm, intensity, city, maps }) {
  const mat = new THREE.MeshStandardMaterial({
    color: '#294353',
    roughness: 0.19,
    metalness: 0.52,
    emissive: '#ffffff',
    emissiveIntensity: intensity,
    envMapIntensity: 0.55,
  });
  const texture = elevation(kind, lit, warm);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.suites = { value: texture };
    sh.uniforms.baySize = { value: new THREE.Vector2(...cell) };
    if (maps) {
      sh.uniforms.street = { value: maps.light };
      sh.uniforms.region = { value: maps.region };
    }
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
      attribute float bseed;
      varying vec2 vBays; varying vec3 vFace; varying vec3 vGlassWorld;
      flat varying float vTint;
      ${city ? 'attribute float bbase; varying float vStreetHeight;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vGlassWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
      vFace = normalize(mat3(modelMatrix) * objectNormal);
      vec2 along = normalize(vec2(-vFace.z, vFace.x) + vec2(0.00001));
      vTint = fract(bseed * 0.618034);
      vBays = vec2(dot(vGlassWorld.xz, along), vGlassWorld.y);
      ${city ? 'vStreetHeight = vGlassWorld.y - bbase;' : ''}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      varying vec2 vBays; varying vec3 vFace; varying vec3 vGlassWorld; flat varying float vTint;
      uniform sampler2D suites; uniform vec2 baySize;
      ${maps ? 'uniform sampler2D street; uniform vec3 region;' : ''}
      ${city ? 'varying float vStreetHeight;' : ''}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      float side = 1. - smoothstep(0.66, 0.94, abs(normalize(vFace).y));
      vec2 scale = baySize * vec2(0.87 + 0.24 * vTint, 1.);
      vec2 uv = vBays / scale / vec2(${BAYS}., ${FLOORS}.) + vec2(vTint, fract(vTint * 37.));
      vec3 interior = texture2D(suites, uv).rgb;
      diffuseColor.rgb *= mix(vec3(0.69, 0.86, 1.0), vec3(0.95, 1.0, 0.88), vTint);
      vec3 n = normalize(vFace), viewDir = normalize(cameraPosition - vGlassWorld);
      float distanceToGlass = length(cameraPosition-vGlassWorld);
      vec2 wallRight = normalize(vec2(-n.z,n.x)+vec2(.00001));
      vec2 shift = clamp(vec2(dot(viewDir.xz,wallRight),viewDir.y)/max(dot(viewDir,n),.26),-1.5,1.5);
      vec2 behind = uv - shift * vec2(.16/${BAYS}.,.12/${FLOORS}.);
      interior = mix(interior,texture2D(suites,behind).rgb,.43*(1.-smoothstep(8.,45.,distanceToGlass)));
      float facing = max(dot(n, normalize(vec3(-0.3, 0.33, 0.82))), 0.);
      float grazing = pow(1. - clamp(dot(n, viewDir), 0., 1.), 3.);
      // A broad sky reflection continues through adjacent rooms. Higher glass sees more
      // open sky; the lower glass picks up warm light from the neighbouring street.
      float horizon = smoothstep(0., 25., vGlassWorld.y);
      vec3 sky = mix(vec3(.014,.018,.023), vec3(.025,.043,.061), horizon);
      ${
        city
          ? `float lobby = (1.-smoothstep(0.91,1.06,vStreetHeight))*smoothstep(.04,.14,vStreetHeight);
      vec3 entrance=texture2D(suites,vec2(uv.x*1.30+.21, vStreetHeight/1.1/${FLOORS}. + floor(vTint*${FLOORS}.)/${FLOORS}.)).rgb;
      interior=mix(interior,entrance*vec3(1.26,1.03,.81)+vec3(.052,.040,.030),lobby);`
          : ''
      }
      totalEmissiveRadiance *= side * (interior * (0.75 + 0.29 * vTint) * (1. - 0.35 * grazing)
        + sky * (0.42 + 0.56 * facing + grazing));
      ${maps ? 'totalEmissiveRadiance += texture2D(street, (vGlassWorld.xz - region.xy) / region.z).rgb * exp(-max(vStreetHeight, 0.) / 1.8) * side * 0.4;' : ''}`,
      );
  };
  mat.customProgramCacheKey = () => 'curtain-wall-' + city + '-' + Boolean(maps);
  return mat;
}
