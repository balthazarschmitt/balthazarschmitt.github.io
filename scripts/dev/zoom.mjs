// Dev check: wheel and trackpad pinch over the solar system zoom it, on a normal page, and never the page.
import puppeteer from 'puppeteer-core';
const out = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/opt/helium/helium', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
await p.goto('http://localhost:5173/bio/', { waitUntil: 'networkidle0' }); await wait(3000);
await p.evaluate(() => { window.__prevented = []; document.addEventListener('wheel', e => window.__prevented.push(e.defaultPrevented)); });
const lit = () => p.evaluate(() => { const g = window.__stage.eng.grid(); let n = 0; for (const c of g.ch) if (c !== 32 && c !== 46) n++; return n; });
const before = await lit();
await p.screenshot({ path: `${out}/z0.png` });
await p.mouse.move(450, 450);
for (let i = 0; i < 3; i++) { await p.mouse.wheel({ deltaY: -100 }); await wait(80); }
await wait(600); const afterWheel = await lit();
await p.screenshot({ path: `${out}/z1.png` });
await p.keyboard.down('Control');
for (let i = 0; i < 6; i++) { await p.mouse.wheel({ deltaY: 30 }); await wait(60); }
await p.keyboard.up('Control'); await wait(600);
const afterPinch = await lit();
console.log('glyph cells: start', before, 'after wheel in', afterWheel, 'after pinch out', afterPinch);
console.log('every wheel event blocked from the page:', (await p.evaluate(() => window.__prevented)).every(Boolean), 'page zoom', await p.evaluate(() => visualViewport.scale));
await b.close();
