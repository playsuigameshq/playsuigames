const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const file = process.argv[2], out = process.argv[3];
  for (const v of ['depan', 'belakang', 'dalam', 'tangga', 'dak']) {
    await p.goto('file://' + file + '#depan-still');
    await p.waitForFunction(() => window.__ready);
    await p.evaluate(v => window.setView(v), v);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/3d-${v}.png` });
  }
  console.log('errors:', errs);
  await b.close();
})();
