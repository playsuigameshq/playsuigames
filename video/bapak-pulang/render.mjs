// Render frames of the Bapak Pulang scene with headless Chromium.
// Usage:
//   node render.mjs --stills 5,40,92.5        -> out/stills/still_<t>.jpg (quick checks)
//   node render.mjs --from 0 --to 133.5        -> out/frames/%05d.jpg (full film)
//   options: --scale 0.5 (preview size), --fps 30
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/node22/lib/node_modules/playwright'); }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const scale = parseFloat(args.scale || '1');
const fps = parseFloat(args.fps || '30');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(HERE, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(HERE) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Math.round(1080 * scale), height: Math.round(1920 * scale) } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${port}/scene/index.html?scale=${scale}`);
await page.waitForFunction(() => window.ready === true, null, { timeout: 120000 });

async function shoot(t, file) {
  await page.evaluate((t) => window.renderFrame(t), t);
  await page.screenshot({ path: file, type: 'jpeg', quality: 93 });
}

if (args.stills) {
  const dir = path.join(HERE, 'out', 'stills'); fs.mkdirSync(dir, { recursive: true });
  for (const t of args.stills.split(',').map(Number)) {
    const t0 = Date.now();
    await shoot(t, path.join(dir, `still_${t.toFixed(2)}.jpg`));
    console.log(`still ${t}s in ${Date.now() - t0} ms`);
  }
} else {
  const dir = path.join(HERE, 'out', 'frames'); fs.mkdirSync(dir, { recursive: true });
  const from = parseFloat(args.from || '0');
  const tl = JSON.parse(fs.readFileSync(path.join(HERE, 'timeline.json')));
  const to = parseFloat(args.to || tl.duration);
  const first = Math.round(from * fps), last = Math.round(to * fps);
  const t0 = Date.now();
  for (let i = first; i < last; i++) {
    const file = path.join(dir, `${String(i).padStart(5, '0')}.jpg`);
    if (args.resume && fs.existsSync(file)) continue;
    await shoot(i / fps, file);
    if (i % 60 === 0) {
      const done = i - first + 1, rate = (Date.now() - t0) / done;
      console.log(`frame ${i}/${last} ${(rate).toFixed(0)} ms/frame, eta ${((last - i) * rate / 60000).toFixed(1)} min`);
    }
  }
}
await browser.close();
server.close();
