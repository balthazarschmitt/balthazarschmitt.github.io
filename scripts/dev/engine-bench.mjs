import { createSolar } from '/home/balthazar/Projects/Website/site/src/engine/solar.js';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
const e = createSolar(); const b = readFileSync('/home/balthazar/Projects/Website/public/data/stars.bin');
e.init(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); e.resize(1600, 900, 7);
for (const n of e.mapNames) { try { const { data, info } = await sharp(`/home/balthazar/Projects/Website/public/tex/${n}-1024.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); e.addMap(n, { data, w: info.width, h: info.height }); } catch (x) { console.log('nomap', n); } }
for (let i = 0; i < 5; i++) e.step(1/30);
e.fly({ target: 300, face: 'sunRight', el: 0.25, ox: -0.2, dur: 0 });
const t0 = performance.now();
for (let i = 0; i < 30; i++) { const a = performance.now(); e.step(1 / 30); const dt = performance.now() - a; if (dt > 50) console.log('slow frame', i, dt.toFixed(0)); }
console.log('ms/frame', ((performance.now() - t0) / 30).toFixed(2));
