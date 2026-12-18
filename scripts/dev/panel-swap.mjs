// Dev check: the panel's pixel dissolve from one page to another, shot at a few points.
// node scripts/dev/panel-swap.mjs <outdir> [from page] [to page] [WxH]
import puppeteer from 'puppeteer-core';
const [out, from = 'bio', to = 'photography', size = '1600x900'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number), mob = Math.min(w, h) < 600;
const b = await puppeteer.launch({ executablePath: '/opt/helium/helium', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars'] });
const p = await b.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob });
const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(`http://localhost:5173/${from}/`, { waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, 3000));
await p.evaluate(to => document.querySelector(`.menu a[data-route="${to}"]`).click(), to);
const t0 = Date.now();
for (const ms of [120, 300, 480, 1200]) {
  await new Promise(r => setTimeout(r, Math.max(0, t0 + ms - Date.now())));
  await p.screenshot({ path: `${out}/p-${ms}.png` });
}
console.log('ghosts left', await p.evaluate(() => document.querySelectorAll('.ghost').length), 'errors', errors);
await b.close();
