// An office suite shares a ceiling, lighting temperature and blinds across several glass bays.
// Baking the elevation once gives the GPU real mipmaps as the moving camera recedes.
import * as THREE from 'three';
import { surfaceTexture } from './surfaces.js';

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
  tex.anisotropy = 16;   // (clamped to what the GPU offers) crisp windows on faces seen at a slant
  textures.set(key, tex);
  return tex;
}

export function curtainWall({ kind, cell, lit, warm, intensity, city, maps }) {
  const mat = new THREE.MeshStandardMaterial({
    color: kind === 'hotel' ? '#74818a' : '#647b87',
    roughness: 0.15,
    metalness: 0.46,
    emissive: '#ffffff',
    emissiveIntensity: intensity,
    envMapIntensity: 1.15,
  });
  const texture = elevation(kind, lit, warm);
  const sands = kind === 'hotel' && !city;
  const photo = surfaceTexture(kind === 'hotel' ? 'hotel-elevations' : 'financial-elevations');
  photo.colorSpace = THREE.SRGBColorSpace;
  photo.anisotropy = 16;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.elevations = {value:photo};
    sh.uniforms.suites = { value: texture };
    sh.uniforms.baySize = { value: new THREE.Vector2(...cell) };
    if (maps) {
      sh.uniforms.street = { value: maps.light };
      sh.uniforms.buildingField = { value: maps.heights };
      sh.uniforms.region = { value: maps.region };
    }
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
      attribute float bseed;
      ${sands ? 'attribute vec2 hotelUV; varying vec2 vHotelUV;' : ''}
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
      ${sands ? 'vHotelUV=hotelUV;' : ''}
      vBays = vec2(dot(vGlassWorld.xz, along), vGlassWorld.y);
      ${city ? 'vStreetHeight = vGlassWorld.y - bbase;' : ''}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      varying vec2 vBays; varying vec3 vFace; varying vec3 vGlassWorld; flat varying float vTint;
      ${sands ? 'varying vec2 vHotelUV;' : ''}
      uniform sampler2D suites, elevations; uniform vec2 baySize;
      ${maps ? 'uniform sampler2D street, buildingField; uniform vec3 region;' : ''}
      ${city ? 'varying float vStreetHeight;' : ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec2 bays=vBays/(baySize*vec2(.87+.24*vTint,1.))+vec2(vTint*${BAYS}.,fract(vTint*37.)*${FLOORS}.);
        vec2 seams=abs(fract(bays+.5)-.5);
        vec2 fw=max(fwidth(bays),vec2(.002));
        vec2 pane=smoothstep(vec2(.018,.055)-fw*.4,vec2(.018,.055)+fw*.4,seams);
        float frame=mix(1.-pane.x*pane.y,.12,smoothstep(.23,.8,max(fw.x,fw.y)));
        roughnessFactor=mix(.095+.07*vTint,.50,frame);
        diffuseColor.rgb*=mix(vec3(.84,.96,1.),vec3(.64,.62,.58),frame);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // the moon is a small, hazy source: on glass it is a glint, not a floodlit sheet across a whole face
        reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.05));`,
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
      // Sample a rectified real elevation in physical floor units. Orthogonal
      // faces have different tenant exposures while stacked parts share their alignment.
      float faceFamily = step(.52,abs(n.x));
      vec2 sheet = ${kind==='hotel' ? 'vec2(3.,1.)' : 'vec2(4.,2.)'};
      float index = floor(fract(vTint*7.13+faceFamily*.438)*sheet.x*sheet.y);
      // Each rectified photograph contains a different number of storeys.
      float rows[8]=float[8](46.,45.,43.,10.,24.,24.,26.,16.);
      // Read the photograph once per pane, at the pane's centre: some source photos are oblique, and sampled
      // continuously their floors run diagonally across the real window grid (a crawling hatch as you move).
      vec2 bayOffset=vec2(vTint*${BAYS}.,fract(vTint*37.)*${FLOORS}.), bayScale=baySize*vec2(.87+.24*vTint,1.);
      vec2 paneCentre=(vec2((floor(bays.x*2.)+.5)*.5,floor(bays.y)+.5)-bayOffset)*bayScale;
      float storeys=baySize.y*${kind==='hotel'?'44.':'rows[int(index)]'};
      // the continuous position sets the filter footprint (full sharpness, as before); the pane centre sets what is read
      vec2 smoothPos=vec2(dot(vGlassWorld.xz,wallRight)/(7.+vTint*5.),vBays.y/storeys)+vTint;
      vec2 samplePos=vec2(paneCentre.x/(7.+vTint*5.),paneCentre.y/storeys)+vTint;
      ${sands ? 'index=floor(vHotelUV.x); samplePos=smoothPos=vec2(fract(vHotelUV.x),vHotelUV.y);' : ''}
      vec2 cellUV=vec2(mod(index,sheet.x),floor(index/sheet.x));
      vec2 photoUV=(cellUV+.008+.984*fract(samplePos))/sheet;
      vec3 facade=textureGrad(elevations,photoUV,dFdx(smoothPos)/sheet,dFdy(smoothPos)/sheet).rgb;
      // Measured storey spacing governs every pane even when a source photo is
      // oblique or soft. The photograph assigns tenant occupancy and lamp chromaticity.
      float photoLum=dot(facade,vec3(.2126,.7152,.0722));
      vec3 chroma=clamp(facade/max(.02,photoLum),.35,1.8);
      float floorPos=fract(bays.y);
      float filterY=clamp(fwidth(bays.y),.005,1.);
      float aperture=smoothstep(.16-filterY*.35,.16+filterY*.35,floorPos)
                    *(1.-smoothstep(.925-filterY*.35,.925+filterY*.35,floorPos));
      float ceiling=1.-smoothstep(.07,.50,abs(floorPos-.77));
      float section=fract(bays.x*2.);
      float fwX=clamp(fwidth(bays.x*2.),.005,1.);
      float paneX=smoothstep(.029-fwX*.35,.029+fwX*.35,min(section,1.-section));
      float distant=smoothstep(.36,.96,max(filterY,fwX*.65));
      float glassArea=mix(aperture*paneX*(.49+.51*ceiling),.48,distant);
      float suite=dot(interior,vec3(.25,.65,.1));
      vec2 tenantUV=vec2(uv.x+floor(fract(vTint*11.)*7.)/48.+faceFamily*.37,uv.y+faceFamily*.31);
      float tenant=dot(texture2D(suites,tenantUV).rgb,vec3(.25,.65,.10));
      float sharedLight=mix(.34,1.24,smoothstep(.009,.18,tenant));
      float occupancy=smoothstep(.008,.48,photoLum);
      float facing=mix(.38,1.,smoothstep(.14,.85,abs(dot(n.xz,normalize(vec2(.6+vTint,-.87+vTint*.48))))));
      float locality=1.-.69*smoothstep(330.,1350.,length(vGlassWorld.xz));
      // Each tenant's own lamps, as in night photos of Singapore's towers: mostly cool-white and neutral office
      // lighting, warm downlit floors, the odd green-tinged fluorescent floor, blue-white LED and amber lobby glow.
      float groupW=3.+floor(fract(vTint*17.3+faceFamily*.3)*4.);
      vec2 suiteId=vec2(floor(bays.x/groupW),floor(bays.y))+vec2(vTint*91.,faceFamily*17.);
      float lk=fract(sin(dot(suiteId,vec2(12.9898,78.233)))*43758.5453);
      vec3 lamp=lk<.25?vec3(.76,.9,1.)          // cool-white office panels (the commonest)
               :lk<.42?vec3(1.,.95,.84)         // neutral LED
               :lk<.56?vec3(1.,.74,.44)         // warm downlights
               :lk<.66?vec3(.68,1.,.78)         // fluorescent tubes, green on camera
               :lk<.72?vec3(.86,1.,.58)         // older tubes, yellow-green
               :lk<.78?vec3(.55,.95,1.)         // teal-cyan
               :lk<.84?vec3(.6,.76,1.)          // blue-white LED
               :lk<.88?vec3(1.,.6,.3)           // amber
               :lk<.92?vec3(1.,.52,.86)         // magenta / pink accent lighting
               :lk<.95?vec3(.74,.56,1.)         // violet
               :lk<.98?vec3(1.,.66,.62)         // salmon
               :vec3(1.,.42,.32);               // red-orange
      ${city ? `// as on the real skyline, many towers have a colour of their own: lit through green, pink, icy blue,
      // all gold, or violet; others are floodlit in a colour, or carry a bright line along every floor
      float theme=fract(vTint*91.7+.13);
      vec3 themeC=theme<.10?vec3(.35,1.,.55):theme<.17?vec3(1.,.42,.8):theme<.25?vec3(.5,.85,1.):theme<.32?vec3(1.,.7,.36):theme<.37?vec3(.68,.48,1.):vec3(0.);
      if(theme<.37) lamp=mix(lamp,themeC,.85);` : ''}
      float lampK=.82+.4*fract(lk*57.31);
      vec3 fixtures=mix(lamp,lamp*chroma,.18)*lampK*1.12;
      fixtures=mix(fixtures,vec3(.95,.93,.9)*mix(vec3(.82,.89,1.),chroma,.74),distant*.5);   // far off the colours blend
      interior=fixtures*(.03+1.38*occupancy)*(.42+1.3*sqrt(suite))*sharedLight*glassArea*facing*locality;
      interior+=vec3(.003,.006,.009)*(.45+facing)+facade*.029;
      ${sands ? `// the hotel's rooms: the lit ones from the photo, and behind every other pane the warm glow of a room
      // with its curtains drawn (on the real towers almost no window is truly dark at night)
      float roomVar=fract(sin(dot(floor(vec2(vHotelUV.x*40.,vHotelUV.y*55.)),vec2(12.9898,78.233)))*43758.5453);
      vec3 curtained=vec3(.075,.048,.024)*(.45+.9*roomVar)*(.5+.5*glassArea);
      interior=mix(interior*.29,facade*1.05*(.6+.55*glassArea)+curtained,smoothstep(.45,.8,abs(n.z)));` : ''}
      float grazing = pow(1. - clamp(dot(n, viewDir), 0., 1.), 3.);
      ${
        city
          ? `float lobby = (1.-smoothstep(0.91,1.06,vStreetHeight))*smoothstep(.04,.14,vStreetHeight);
      vec3 entrance=texture2D(suites,vec2(uv.x*1.30+.21, vStreetHeight/1.1/${FLOORS}. + floor(vTint*${FLOORS}.)/${FLOORS}.)).rgb;
      // the street level is the most colourful part of a tower: lobbies, shops, cafes and their signs
      float rk=fract(sin(dot(vec2(floor(uv.x*${BAYS}./3.),vTint*53.),vec2(12.9898,78.233)))*43758.5453);
      vec3 retail=rk<.4?vec3(1.26,1.03,.81):rk<.58?vec3(1.05,1.1,1.15):rk<.68?vec3(.7,1.15,1.25):rk<.76?vec3(1.3,.7,1.05):rk<.83?vec3(.85,1.25,.8):rk<.9?vec3(1.35,.62,.45):rk<.95?vec3(.75,.8,1.35):vec3(1.35,1.15,.55);
      interior=mix(interior,entrance*retail+vec3(.027,.021,.015),lobby);`
          : ''
      }
      totalEmissiveRadiance *= side * interior * (.68+.28*vTint)*(1.-.40*grazing);
      ${city ? `{
        float wk=fract(vTint*37.9+.41);
        vec3 washC=wk<.07?vec3(1.,.25,.7):wk<.13?vec3(.45,.3,1.):wk<.19?vec3(.2,.85,1.):wk<.24?vec3(.3,1.,.45):vec3(0.);
        totalEmissiveRadiance+=side*washC*(.02+.12*frame)*locality*smoothstep(.5,4.,vStreetHeight);
        float bands=step(fract(vTint*53.1+.27),.09)*step(5.,vStreetHeight);
        totalEmissiveRadiance+=side*vec3(.85,.92,1.)*1.5*bands*(1.-smoothstep(.02,.07,abs(floorPos-.08)))*(1.-.6*distant)*locality;
      }` : ''}
      `,
      );
    if (maps)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      // The mapped roof field gives a glass pane a different reflected scene
      // at street level, above a neighbouring roof, and on the bay-facing side.
      vec2 outward=normalize(vFace.xz+vec2(.0001));
      vec2 surfaceUV=(vGlassWorld.xz-region.xy)/region.z;
      if(side>.01 && all(greaterThan(surfaceUV,vec2(.01))) && all(lessThan(surfaceUV,vec2(.99)))){
        // The lit street mirrored in the glass: the reflected ray meets the ground plane exactly, so the
        // reflection stays smooth and steady as the camera moves (the towers come from the city environment map).
        vec3 ray=reflect(-viewDir,n);
        vec3 nearRadiance=vec3(0.); float hit=0.;
        if(ray.y<-.02){
          float d=(vGlassWorld.y-.8)/(-ray.y);
          vec3 q=vGlassWorld+ray*d; vec2 uv=(q.xz-region.xy)/region.z;
          nearRadiance=vec3(.010,.012,.014)+texture2D(street,uv).rgb*1.7;
          hit=(1.-smoothstep(30.,60.,d))*(1.-smoothstep(85.,220.,distanceToGlass))*smoothstep(-.02,-.12,ray.y);
        }
        float fres=.10+.67*grazing;
        reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,nearRadiance*fres,hit*(1.-frame*.73));
        // Warm pavement and cooler glass lobbies return light onto the lower
        // floors. Sample in front of the wall, where the fixtures actually shine.
        vec3 spill=texture2D(street,surfaceUV+outward*1.65/region.z).rgb;
        float baseHeight=max(vStreetHeight,0.);
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*spill*exp(-baseHeight/2.8)*(1.3+frame);
      }`,
      );
  };
  mat.customProgramCacheKey = () => 'photo-curtain-wall-' + kind + '-' + city + '-' + Boolean(maps);
  return mat;
}
