// Dev check: a slowed-down dissolve (10 s) from one page's view to another's, shot at a few points.
// node scripts/dev/dissolve.mjs <outdir> [from page] [to: target id, or home]
import puppeteer from 'puppeteer-core';
const [out, from = 'bio', to = '4'] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/opt/helium/helium', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars'] });
const p = await b.newPage(); await p.setViewport({ width: 1600, height: 900 });
const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(`http://localhost:5173/${from}/`, { waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, 5000));
await p.evaluate(to => { window.__stage.dissolve(10); window.__stage.eng.fly(to === 'home' ? { target: -1, zoom: 0.5, el: 0.52, ox: 0, dur: 0 } : { target: +to, frac: 0.3, face: 'lit', persp: 12, ox: -0.14, dur: 0 }); }, to);
const t0 = Date.now();
for (const s of [1.5, 3, 4.5, 6, 7.5, 11]) {
  await new Promise(r => setTimeout(r, Math.max(0, t0 + s * 1000 - Date.now())));
  await p.screenshot({ path: `${out}/d-${s}.png` });
}
console.log('errors', errors);
await b.close();
