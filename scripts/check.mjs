// Visual check before every deploy: renders every tour stop and the close-ups that have gone wrong before, at a
// desktop and a phone size, into checks/, with one contact sheet (checks/sheet.png) to look over as a whole.
// It also hunts for flicker (z-fighting): each view is rendered twice with the camera nudged a few centimetres;
// a steady scene barely changes, while two surfaces fighting for the same pixels flip in patches. Views whose
// difference is patchy are listed at the end, with a diff image beside them.
//
//   npm run build && npm run check            (all views)
//   npm run check -- padang pool              (only views whose name contains one of these words)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const ROOT = path.resolve('dist'), OUT = path.resolve('checks');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// [name, camera [x,y,z, lookX,lookY,lookZ]]: the finale's stops first, then the problem spots
const VIEWS = [
  ['merlion', [-8.4, 1.25, 141.6, -19, 2.2, 119]],
  ['city-skypark-behind', [0, 52, -35, -30, 15, 80]],
  ['city-over-lotus', [-55, 46, -20, -30, 8, 50]],
  ['city-across-bay', [-20, 8, 60, 60, 25, 160]],
  ['city-fullerton-water', [20, 1.5, 115, 80, 15, 170]],
  ['city-fullerton-bridge', [-30, 5, 150, 60, 20, 150]],
  ['city-marina-south', [40, 6, 40, 90, 20, 150]],
  ['city-boat-quay-river', [10, 2, 232, 40, 4, 250]],
  ['city-raffles-place', [104, 10, 154, 64, 3, 176]],
  ['merlion-steps', [-17, 1.8, 128, 14, 7, 152]],
  ['esplanade-jubilee', [-16, 1.1, 133, -66, 6.5, 152]],
  ['helix-photo', [-90, 2.1, 41, -28, 15, -10, 74]],
  ['elgin-rainbow', [-11.5, 4, 293, -7, 3.2, 240, 24]],
  ['cbd-colours', [-22, 1.3, 80, 42, 12, 170, 38]],
  ['grove-lake', [14,0.82,-112,6.5,3.6,-93,58]],
  ['victoria-river', [34,1.0,190,-14,4.8,210,36]],
  ['fireworks-spot', [2,2.5,128,-12,22,0,60]],
  ['skypark-pool', [31, 44.6, -9.5, -30, 40, -3]],
  ['skyway', [-10, 8.5, -106, 8, 8, -75]],
  ['gardens-domes', [-16, 1.2, -58, -45, 4.5, -76]],
  ['mbs-over-domes', [-92, 3, -165, -5, 18, -12]],
  ['mbs-tower-ends', [-45, 20, -75, 0, 40, -12]],
  ['city-lotus-aerial', [-85, 65, 100, -38, 2, 32]],
  ['city-helix', [-105, 8, 52, -60, 8, 12]],
  ['helix-walk', [-62, 2.6, 18, -85, 1.8, 32]],
  ['raffles-place-park', [80, 2.4, 165, 66, 3, 190]],
  ['cbd-plaza', [60, 4, 150, 110, 6, 190]],
  ['supertrees', [-1.3, 6.3, -103, 5.7, 12, -64]],
  ['supertrees-close', [3, 2.5, -98, 4, 5, -90]],
  ['artscience-lotus', [-52.5, 5, 60, 0, 22, -12]],
  ['lotus-above', [-18, 20, 62, -55, 0, 28]],
  ['flyer-mbs', [-174.4, 14, -11.7, -10, 30, -14]],
  ['flyer', [-90, 12, -5, -140, 20, -12]],
  ['durians', [-102.7, 14, 162, 0, 24, -12]],
  ['durians-close', [-40, 9, 168, -65, 3, 146]],
  ['clifford-pier', [34.6, 6, 106.8, 55.2, 4, 131.3]],
  ['clifford-pier-close', [44, 3.2, 120, 56, 1.4, 133]],
  ['boat-quay', [-4.6, 10, 225, 30, 5, 245]],
  ['lau-pa-sat', [165.4, 11, 173.8, 146.3, 4, 162.8]],
  ['lau-pa-sat-side', [162, 6, 168, 170, 3, 152]],
  ['padang', [-54.3, 7, 190.5, -48, 6, 226]],
  ['padang-supreme-court', [-50, 3, 208, -42, 3.2, 222]],
  ['padang-left', [-62, 6, 205, -88, 4, 228]],
  ['skypark-island', [-35.5, 42.9, -11.8, -200, 22, 400]],
  ['skypark-above', [-60, 70, 40, -10, 40, -12]],
  ['mbs-towers', [-4, 6, 20, -6, 22, -20]],
  ['offices', [140, 5, 150, 160, 12, 175]],
  // eye-level close-ups, where missing texture and lighting show first
  ['lau-pa-sat-gable', [158.3, 2.4, 162.8, 146.3, 2.2, 162.8]],
  ['clifford-pier-arcade', [50, 1.6, 127, 57, 1.3, 134]],
  ['boat-quay-walk', [8, 3.5, 238, 20, 0.8, 251]],
  ['padang-lawn', [-62, 1.5, 200, -80, 2, 222]],
  ['bay-above', [-30, 64, 200, 0, 30, -12]],
  ['sky-up', [0, 5, 100, 10, 60, 40]],
];
const SIZES = [['desk', 900, 600, 1], ['phone', 390, 844, 2]];

const only = process.argv.slice(2);
const views = only.length ? VIEWS.filter(([n]) => only.some(w => n.includes(w))) : VIEWS;

// a tiny static server for dist/
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const errors = [], flicker = [], shots = [];

const settle = async (page, cam) => {
  for (let i = 0; i < 3; i++) { await page.evaluate(c => window.__cam(c), cam); await page.waitForTimeout(700); }
};
// fraction of the frame that changed a lot between two renders, and how clumped that change is
async function compare(a, b, diffFile) {
  const A = await sharp(a).greyscale().raw().toBuffer({ resolveWithObject: true });
  const B = await sharp(b).greyscale().raw().toBuffer();
  const { width: w, height: h } = A.info, d = Buffer.alloc(w * h);
  let big = 0;
  for (let i = 0; i < w * h; i++) { const v = Math.abs(A.data[i] - B[i]); d[i] = v > 45 ? 255 : 0; if (v > 45) big++; }
  // patches: 16px blocks where over a third of the pixels flipped (edges moving by a pixel never fill a block)
  let patches = 0;
  for (let by = 0; by + 16 <= h; by += 16) for (let bx = 0; bx + 16 <= w; bx += 16) {
    let c = 0; for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) if (d[y * w + x]) c++;
    if (c > 85) patches++;
  }
  await sharp(d, { raw: { width: w, height: h, channels: 1 } }).png().toFile(diffFile);
  return { big: big / (w * h), patches };
}

for (const [size, W, H, dpr] of SIZES) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
  page.on('pageerror', e => errors.push(`${size}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${size}: ${m.text().slice(0, 300)}`); });
  await page.goto(`${base}?skip=1&clean=1&snap=1&cam=${views[0][1].join(',')}`);
  await page.waitForFunction(() => window.__cam && window.__bay, null, { timeout: 120000 });
  await page.waitForTimeout(15000);   // models, photos and textures finish streaming in
  // the scene's clock must be running (cars, the Merlion's water, the light shows all move on it)
  const t0 = await page.evaluate(() => window.__bay.clock());
  await page.waitForTimeout(1500);
  const t1 = await page.evaluate(() => window.__bay.clock());
  if (!(t1 - t0 > 0.3)) errors.push(`${size}: animation clock is not advancing (${t0} -> ${t1}): cars and water would be frozen`);
  await page.evaluate(() => { window.__freeze = true; });   // time stands still: water, traffic and lanterns hold, so only real flicker differs
  for (const [name, cam] of views) {
    await settle(page, cam);
    const file = path.join(OUT, `${name}-${size}.png`);
    await page.screenshot({ path: file });
    shots.push([`${name} (${size})`, file]);
    if (size === 'desk') {   // the flicker test: the same view, nudged 4 cm sideways and up
      // (eye-level views are a few metres from what they show: there a 4 cm nudge shifts every edge a few pixels,
      // which isn't flicker, so they move 1 cm)
      const k = cam[1] < 4 ? 0.25 : 1;
      const nudged = cam.slice(); nudged[0] += 0.008 * k; nudged[1] += 0.004 * k;
      await settle(page, nudged);
      const f2 = path.join(OUT, `${name}-nudged.png`);
      await page.screenshot({ path: f2 });
      const r = await compare(file, f2, path.join(OUT, `${name}-flicker.png`));
      if (r.patches >= 3) flicker.push(`${name}: ${r.patches} patches flipped (${(r.big * 100).toFixed(2)}% of pixels) → checks/${name}-flicker.png`);
      fs.rmSync(f2);
    }
    process.stdout.write('.');
  }
  await page.close();
}
await browser.close(); server.close();

// contact sheet: every shot as a labelled thumbnail
const TW = 300, cells = [];
for (const [label, file] of shots) {
  const img = sharp(file).resize({ width: TW, height: 300, fit: 'contain', background: '#000' });
  const svg = Buffer.from(`<svg width="${TW}" height="300"><rect width="${TW}" height="20" fill="#000a"/><text x="6" y="14" font-family="Helvetica" font-size="12" fill="#fff">${label}</text></svg>`);
  cells.push(await img.composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer());
}
const cols = 6, rows = Math.ceil(cells.length / cols);
await sharp({ create: { width: cols * TW, height: rows * 300, channels: 3, background: '#111' } })
  .composite(cells.map((input, i) => ({ input, left: (i % cols) * TW, top: Math.floor(i / cols) * 300 })))
  .png().toFile(path.join(OUT, 'sheet.png'));

console.log(`\n${shots.length} shots in checks/ (contact sheet: checks/sheet.png)`);
console.log(errors.length ? `\nERRORS:\n${[...new Set(errors)].join('\n')}` : '\nno console errors');
console.log(flicker.length ? `\nPOSSIBLE FLICKER:\n${flicker.join('\n')}` : 'no flicker found');
process.exit(errors.length || flicker.length ? 1 : 0);
