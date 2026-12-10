// Builds the site into dist/.
//  1. Every photo in photos/<year>/ is turned into a small and a large web image
//     (HEIC from iPhones included). Location data and all other metadata are removed.
//  2. photos.json lists them by year, with captions from photos/captions.txt.
//  3. The site's code is bundled into one file.
// Run locally with:  npm run build   (then  npm run preview  to look at it)

import { build } from 'esbuild';
import sharp from 'sharp';
import exifr from 'exifr';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const PHOTOS = path.join(ROOT, 'photos');
const CACHE = path.join(ROOT, '.photo-cache');
const SMALL = 512, LARGE = 1800;
const IMG = /\.(jpe?g|png|webp|heic|heif|tiff?|avif)$/i;

await fs.rm(DIST, { recursive: true, force: true });
await fs.mkdir(path.join(DIST, 'p'), { recursive: true });
await fs.mkdir(CACHE, { recursive: true });

// ---------- captions ----------
// photos/captions.txt, one per line:
//   2005                    | The year we moved
//   2005/IMG_1234.jpg       | First day of school
const captions = new Map(), yearTitles = new Map();
if (existsSync(path.join(PHOTOS, 'captions.txt'))) {
  for (const raw of (await fs.readFile(path.join(PHOTOS, 'captions.txt'), 'utf8')).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('|')) continue;
    const [key, ...rest] = line.split('|');
    const k = key.trim().replace(/\\/g, '/'), text = rest.join('|').trim();
    if (/^\d{4}$/.test(k)) yearTitles.set(k, text); else captions.set(k.toLowerCase(), text);
  }
}

// ---------- HEIC → readable ----------
async function readable(file) {
  if (!/\.hei[cf]$/i.test(file)) return file;
  try { await sharp(file).metadata(); return file; } catch {}
  const out = path.join(os.tmpdir(), createHash('md5').update(file).digest('hex') + '.jpg');
  if (process.platform === 'darwin') execFileSync('sips', ['-s', 'format', 'jpeg', file, '--out', out], { stdio: 'ignore' });
  else execFileSync('heif-convert', ['-q', '92', file, out], { stdio: 'ignore' });
  return out;
}

// ---------- photos ----------
const years = [];
const yearDirs = existsSync(PHOTOS) ? (await fs.readdir(PHOTOS, { withFileTypes: true })).filter(d => d.isDirectory() && /^\d{4}/.test(d.name)).map(d => d.name).sort() : [];
let done = 0, failed = 0;
for (const dir of yearDirs) {
  const year = dir.slice(0, 4);
  const files = (await fs.readdir(path.join(PHOTOS, dir))).filter(f => IMG.test(f)).sort();
  const photos = [];
  for (const f of files) {
    const src = path.join(PHOTOS, dir, f);
    try {
      const buf = await fs.readFile(src);
      const id = createHash('sha1').update(buf).digest('hex').slice(0, 16);
      const sm = `p/${id}-s.webp`, lg = `p/${id}-l.webp`;
      const cacheMeta = path.join(CACHE, id + '.json');
      let meta;
      if (existsSync(cacheMeta) && existsSync(path.join(CACHE, id + '-s.webp')) && existsSync(path.join(CACHE, id + '-l.webp'))) {
        meta = JSON.parse(await fs.readFile(cacheMeta, 'utf8'));
      } else {
        const input = await readable(src);
        let date = null;
        try { const ex = await exifr.parse(input, ['DateTimeOriginal', 'CreateDate']); const d = ex?.DateTimeOriginal || ex?.CreateDate; if (d instanceof Date && !isNaN(d)) date = d.toISOString(); } catch {}
        const base = sharp(input, { failOn: 'none' }).rotate(); // apply camera rotation; metadata is dropped on output
        const large = await base.clone().resize({ width: LARGE, height: LARGE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
        await base.clone().resize({ width: SMALL, height: SMALL, fit: 'inside', withoutEnlargement: true }).webp({ quality: 74 }).toFile(path.join(CACHE, id + '-s.webp'));
        await fs.writeFile(path.join(CACHE, id + '-l.webp'), large.data);
        meta = { w: large.info.width, h: large.info.height, date };
        await fs.writeFile(cacheMeta, JSON.stringify(meta));
      }
      await fs.copyFile(path.join(CACHE, id + '-s.webp'), path.join(DIST, sm));
      await fs.copyFile(path.join(CACHE, id + '-l.webp'), path.join(DIST, lg));
      photos.push({ sm, lg, w: meta.w, h: meta.h, date: meta.date, caption: captions.get(`${dir}/${f}`.toLowerCase()) || captions.get(f.toLowerCase()) || '' });
      done++;
    } catch (e) {
      failed++;
      console.warn(`  ! skipped ${dir}/${f}: ${e.message}`);
    }
  }
  photos.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
  if (photos.length) years.push({ year: Number(year), title: yearTitles.get(year) || '', photos });
}
await fs.writeFile(path.join(DIST, 'photos.json'), JSON.stringify({ years }));
console.log(`photos: ${done} ready across ${years.length} years${failed ? `, ${failed} skipped` : ''}`);

// ---------- code ----------
// One patch to three.js, for phones. The bay's reflection draws the scene a second time, and three.js keeps a
// separate lighting state for it whose version number never matches the main view's, so every frame it looked
// up every lit material's shader again, twice (about 250 lookups a frame: the largest single cost on a phone's
// CPU). When the lights are laid out the same (same number of each kind: always so here, it's one scene) the
// shader is the same one, and all that lookup did was point the material at that view's light values. The patch
// does just that, and the full lookup still runs whenever the lights really change. Same pictures, pixel for pixel.
const threeLightsPatch = {
  name: 'three-lights-rewire',
  setup(b) {
    b.onLoad({ filter: /three[\\/]build[\\/]three\.module\.js$/ }, async (args) => {
      let src = await fs.readFile(args.path, 'utf8');
      const swap = (from, to) => {
        if (src.split(from).length !== 2) throw new Error('three.js lights patch: the code it patches has changed (three.js updated?); check it: ' + from.slice(0, 60));
        src = src.replace(from, to);
      };
      // remember the layout of lights each material's shader was made for
      swap(`			materialProperties.lightsStateVersion = lightsStateVersion;
`, `			materialProperties.lightsStateVersion = lightsStateVersion;
			materialProperties.__lightsKey = __lightsKey( lights.state );
`);
      // a new lighting state with the same layout: re-point the uniforms, no new lookup
      swap(`				if ( materialProperties.needsLights && ( materialProperties.lightsStateVersion !== lights.state.version ) ) {`,
           `				if ( materialProperties.needsLights && ( materialProperties.lightsStateVersion !== lights.state.version ) && ! __rewireLights( materialProperties, lights.state ) ) {`);
      swap(`
class WebGLRenderer {`, `
function __lightsKey( state ) {

	if ( state.__keyVersion !== state.version ) {

		const h = state.hash;
		state.__key = [ h.sunLength, h.directionalLength, h.pointLength, h.spotLength, h.rectAreaLength, h.hemiLength, h.numSunShadows, h.numDirectionalShadows, h.numPointShadows, h.numSpotShadows, h.numSpotMaps, h.numLightProbes ].join( ',' );
		state.__keyVersion = state.version;

	}

	return state.__key;

}

function __rewireLights( materialProperties, state ) {

	const uniforms = materialProperties.uniforms;
	if ( uniforms === undefined || materialProperties.__lightsKey === undefined || materialProperties.__lightsKey !== __lightsKey( state ) ) return false;
	uniforms.ambientLightColor.value = state.ambient;
	uniforms.lightProbe.value = state.probe;
	uniforms.sunLights.value = state.sun;
	uniforms.sunLightShadows.value = state.sunShadow;
	uniforms.directionalLights.value = state.directional;
	uniforms.directionalLightShadows.value = state.directionalShadow;
	uniforms.spotLights.value = state.spot;
	uniforms.spotLightShadows.value = state.spotShadow;
	uniforms.rectAreaLights.value = state.rectArea;
	uniforms.ltc_1.value = state.rectAreaLTC1;
	uniforms.ltc_2.value = state.rectAreaLTC2;
	uniforms.pointLights.value = state.point;
	uniforms.pointLightShadows.value = state.pointShadow;
	uniforms.hemisphereLights.value = state.hemi;
	uniforms.sunShadowMatrix.value = state.sunShadowMatrix;
	uniforms.sunShadowCascade.value = state.sunShadowCascade;
	uniforms.directionalShadowMatrix.value = state.directionalShadowMatrix;
	uniforms.spotLightMatrix.value = state.spotLightMatrix;
	uniforms.spotLightMap.value = state.spotLightMap;
	uniforms.pointShadowMatrix.value = state.pointShadowMatrix;
	materialProperties.lightsStateVersion = state.version;
	return true;

}

class WebGLRenderer {`);
      return { contents: src, loader: 'js' };
    });
  },
};
await build({
  entryPoints: [path.join(ROOT, 'src/main.js')],
  bundle: true, minify: !process.env.NOMINIFY, format: 'esm', target: ['safari15', 'chrome100'],
  outfile: path.join(DIST, 'app.js'), legalComments: 'none', logLevel: 'warning', plugins: [threeLightsPatch],
});
for (const f of ['index.html', 'style.css']) await fs.copyFile(path.join(ROOT, f), path.join(DIST, f));
// the family's private note-editing page, pointed at the notes service named in content.js
{
  const { pathToFileURL } = await import('node:url');
  const content = (await import(pathToFileURL(path.join(ROOT, 'content.js')).href)).default;
  await fs.mkdir(path.join(DIST, 'edit'), { recursive: true });
  const clean = t => String(t || '').replace(/^✏️\s*/, '');
  const L = content.letter || {};
  const draft = { greeting: clean(L.greeting), body: (L.paragraphs || []).map(clean).join('\n\n'), signoff: clean(L.signoff), signature: clean(L.signature) };
  const page = (await fs.readFile(path.join(ROOT, 'edit', 'index.html'), 'utf8'))
    .replace('__NOTES_API__', (content.notesApi || '').replace(/\/+$/, ''))
    .replace('__DEFAULT_LETTER__', JSON.stringify(draft).replace(/</g, '\\u003c'));
  await fs.writeFile(path.join(DIST, 'edit', 'index.html'), page);
}
// Stamp the page's code and styles with a fingerprint of their contents, so a phone that still has the
// previous version cached can never pair a new page with old code (or the other way round).
{
  const stamp = async f => createHash('sha1').update(await fs.readFile(path.join(DIST, f))).digest('hex').slice(0, 10);
  const html = (await fs.readFile(path.join(DIST, 'index.html'), 'utf8'))
    .replace('src="app.js"', `src="app.js?v=${await stamp('app.js')}"`)
    .replace('href="style.css"', `href="style.css?v=${await stamp('style.css')}"`);
  await fs.writeFile(path.join(DIST, 'index.html'), html);
}
await fs.cp(path.join(ROOT, 'fonts'), path.join(DIST, 'fonts'), { recursive: true });
if (existsSync(path.join(ROOT, 'models'))) await fs.cp(path.join(ROOT, 'models'), path.join(DIST, 'models'), { recursive: true, filter: s => !s.includes(`${path.sep}raw`) && !/mbs-towers|helix-bridge|supertrees/.test(s) });   // MBS is drawn by hand now; the Helix is out for now
await fs.writeFile(path.join(DIST, '.nojekyll'), '');

// ---------- the family's notes, as they stand at build time ----------
// The page fetches the notes live, but networks and phones vary: this copy ships with the site so the real
// messages show even when the notes service can't be reached (it never falls back to the samples in content.js).
{
  const api = ((await import(path.join(ROOT, 'content.js'))).default.notesApi || '').replace(/\/+$/, '');
  const get = async (p) => { try { const r = await fetch(api + p, { signal: AbortSignal.timeout(10000) }); return r.ok ? await r.json() : null; } catch { return null; } };
  if (api) {
    const [notes, letter] = await Promise.all([get('/notes'), get('/letter')]);
    if (notes?.notes?.length) {
      await fs.writeFile(path.join(DIST, 'notes.json'), JSON.stringify({ notes: notes.notes, letter }));
      console.log(`notes: ${notes.notes.length} saved with the site`);
    } else console.log('notes: the notes service could not be reached; the site will rely on fetching them live');
  }
}
console.log('site built into dist/');
