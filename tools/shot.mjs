import { chromium } from '/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core/index.mjs';
const base = process.argv[2] || 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));
const st = () => page.evaluate(() => window.__aim.state);
await page.goto(base + (base.includes('?') ? '&' : '?') + 'test=1&round=12');
await page.waitForTimeout(1500);
console.log('state', await st());
await page.screenshot({ path: 'screens/01_title.png' });
await page.mouse.click(960, 540);
await page.waitForTimeout(1200);
console.log('state', await st(), await page.evaluate(() => document.getElementById('countdown').textContent));
await page.screenshot({ path: 'screens/02_countdown.png' });
await page.waitForFunction(() => window.__aim.state === 'play', null, { timeout: 8000 });
await page.waitForTimeout(300);
// aim at targets via test hook and click; add a few misses
for (let i = 0; i < 14; i++) {
  await page.evaluate((i) => window.__aim.lookAt(i % 3), i);
  await page.waitForTimeout(60);
  if (i === 0) await page.screenshot({ path: 'screens/03_gameplay.png' });
  await page.mouse.down(); await page.mouse.up();
  if (i % 4 === 3) { await page.evaluate(() => { window.__aim.lookAt(0); }); await page.mouse.move(5, 5); }
  if (i % 4 === 3) { // force a miss: look far away
    await page.evaluate(() => window.__aim.lookAt(0));
  }
  await page.waitForTimeout(120);
  if (i === 5) await page.screenshot({ path: 'screens/03b_gameplay_hit.png' });
  console.log('rot', i, await page.evaluate(() => { const c = window.__aim.cam(); return c; }));
}
// deliberate misses
for (let k = 0; k < 3; k++) {
  await page.evaluate(() => { const ps = window.__aim.targetScreenPositions(); });
  await page.mouse.down(); await page.mouse.up();
}
console.log('stats', await page.evaluate(() => window.__aim.stats));
await page.screenshot({ path: 'screens/03c_gameplay_late.png' });
await page.waitForFunction(() => window.__aim.state === 'result', null, { timeout: 20000 });
await page.waitForTimeout(600);
console.log('result', await page.evaluate(() => window.__aim.lastResult));
await page.screenshot({ path: 'screens/04_result.png' });
await page.waitForFunction(() => window.__aim.state === 'title', null, { timeout: 15000 });
await page.waitForTimeout(800);
await page.screenshot({ path: 'screens/05_title_after.png' });
console.log('scores', await page.evaluate(() => localStorage.getItem('aimdemo.highscores.v1')));
console.log('errors', JSON.stringify(errors, null, 1));
await browser.close();
