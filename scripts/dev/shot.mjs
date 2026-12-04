// Dev helper: screenshot a page in headless Helium and print console errors. node scripts/dev/shot.mjs <url> <w>x<h> <out.png> [waitMs] [light]
import puppeteer from 'puppeteer-core';
const [url, size = '1600x900', out = 'shot.png', wait = '4000', light, js] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const b = await puppeteer.launch({ executablePath: '/opt/helium/helium', headless: 'new',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars'] });
const p = await b.newPage();
const mob = Math.min(w, h) < 600;
await p.setViewport({ width: w, height: h, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob });
await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: light ? 'light' : 'dark' }]);
p.on('console', m => { if (['error', 'warn'].includes(m.type())) console.log('console', m.type(), m.text()); });
p.on('pageerror', e => console.log('pageerror', e.message));
await p.goto(url, { waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, +wait / 2));
if (js) { await p.evaluate(js); }
await new Promise(r => setTimeout(r, +wait / 2));
const lost = await p.evaluate(() => document.getElementById('sky')?.getContext('webgl')?.isContextLost?.());
if (lost) console.log('webgl context lost');
await p.screenshot({ path: out });
await b.close();
