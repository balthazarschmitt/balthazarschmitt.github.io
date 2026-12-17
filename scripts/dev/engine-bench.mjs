// node scripts/dev/engine-bench.mjs [cell px] [gpu] : ms per engine frame for a few page views at 1600x900
import { createSolar } from '../../site/src/engine/solar.js';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
const ROOT = new URL('../../', import.meta.url).pathname, cell = +(process.argv[2] || 7);
const e = createSolar(); e.gpu = process.argv[3] === 'gpu'; const b = readFileSync(`${ROOT}public/data/stars.bin`);
e.init(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); e.resize(1600, 900, cell);
for (const n of e.mapNames) { try { const { data, info } = await sharp(`${ROOT}public/tex/${n}-1024.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); e.addMap(n, { data, w: info.width, h: info.height }); } catch { console.log('nomap', n); } }
const views = { home: { target: -1, zoom: 0.5, el: 0.52 }, earth: { target: 2, frac: 0.3, face: 'lit', persp: 12 }, jupiter: { target: 4, frac: 0.3, face: 'lit', persp: 12 },
  saturn: { target: 5, frac: 0.22, face: 'lit', persp: 12 }, voyager: { target: 300, zoom: 0.085, el: 0.3, face: 'sunLeft', turn: -70 } };
for (const [k, v] of Object.entries(views).filter(([k]) => !process.env.VIEW || k === process.env.VIEW)) {
  e.fly({ ...v, dur: 0 }); for (let i = 0; i < 5; i++) e.step(1 / 30);
  const t0 = performance.now(); for (let i = 0; i < (process.env.VIEW ? 300 : 30); i++) e.step(1 / 30);
  console.log(k.padEnd(8), ((performance.now() - t0) / (process.env.VIEW ? 300 : 30)).toFixed(2), 'ms');
}
