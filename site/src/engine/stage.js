// The live background: a fixed full-screen canvas, the engine, its assets, the frame loop and input.
import { createSolar } from './solar.js';
import { createRenderer } from './render-gl.js';

const BASE = import.meta.env.BASE_URL;
// nearest-first, so what the first page shows sharpens first
const ORDER = ['earth_daymap', 'moon', 'mars', 'jupiter', 'saturn', 'earth_clouds', 'earth_night', 'venus', 'mercury', 'uranus',
  'neptune', 'io', 'europa', 'ganymede', 'callisto', 'pluto', 'charon', 'ceres', 'rhea', 'iapetus', 'titan', 'phobos', 'triton'];

const bitmap = async url => createImageBitmap(await (await fetch(url)).blob());
// pixels for the engine's own (CPU) copy of a map
async function decode(url) {
  const bmp = await bitmap(url);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
  const img = x.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { data: img.data, w: img.width, h: img.height };
}

export async function createStage(canvas, { reducedMotion = false, onPick, onLongPick } = {}) {
  const renderer = createRenderer(canvas);
  if (!renderer) return null;
  const eng = createSolar();
  eng.gpu = true;
  const stars = await fetch(`${BASE}data/stars.bin`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  eng.init(stars);
  fetch(`${BASE}data/saturn_ring.bin`).then(r => r.arrayBuffer()).then(b => eng.setRing(b)).catch(() => {});

  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);   // 3x phones: same look, half the pixels
    const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w; canvas.height = h;
    const cell = (window.innerWidth < 600 ? 6 : 7) * dpr;
    renderer.layout(eng.resize(w, h, cell));
  }
  await document.fonts.load('16px "JetBrains Mono"').catch(() => {});
  resize();
  window.addEventListener('resize', resize);

  // maps: small ones on small screens (they'd never need more than ~1 texel per cell there). The browser decodes
  // them off the main thread and they go straight to the GPU. Only the flat Earth joke draws on the CPU, so
  // Earth's two maps get a CPU copy too, once everything else is in and the page is idle.
  const size = Math.min(window.innerWidth, window.innerHeight) < 700 ? 512 : 1024;
  const idle = () => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 2000 }) : setTimeout(r, 200)));
  (async () => {
    for (const name of ORDER) {
      if (!eng.mapNames.includes(name)) continue;
      try {
        const bmp = await bitmap(`${BASE}tex/${name}-${size}.webp`), layer = eng.mapLayer(name);
        if (renderer.addMap(layer, bmp)) eng.gpuMap(layer);
        bmp.close();
      } catch { /* that body keeps its plain look */ }
    }
    for (const name of ['earth_daymap', 'earth_night']) {
      await idle();
      try { eng.addMap(name, await decode(`${BASE}tex/${name}-${size}.webp`)); } catch { /* flat Earth stays plain */ }
    }
  })();

  // ---- loop: 60 fps, or 30 when a frame costs too much; stops while the tab is hidden (requestAnimationFrame does) ----
  let last = performance.now(), acc = 0, cost = 0, every = 1 / 61;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
    if (acc >= every) {
      const t0 = performance.now();
      eng.step(Math.min(acc, 0.1)); acc = 0;
      renderer.draw(eng.grid());
      cost += (performance.now() - t0 - cost) * 0.05;
      every = cost > 11 ? 1 / 31 : cost < 7 ? 1 / 61 : every;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(t => { last = t; loop(t); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) last = performance.now(); });
  if (reducedMotion) eng.idle = false;

  // ---- input: drag turns/tilts, pinch zooms (twist turns), tap picks, long-press on Earth = flat earth ----
  const pts = new Map(); let moved = 0, pinch = null, lp = null, gs = 1;
  const at = e => [e.clientX * dpr, e.clientY * dpr];
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) {
      moved = 0; eng.idle = false;
      const [x, y] = at(e);
      clearTimeout(lp);
      lp = setTimeout(() => { if (moved < 8) { const tg = eng.pick(x, y); onLongPick?.(tg); moved = 1e9; } }, 650);
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      clearTimeout(lp); moved = 1e9;
    }
  });
  canvas.addEventListener('pointermove', e => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const cur = [e.clientX, e.clientY]; pts.set(e.pointerId, cur);
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]), an = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (pinch.d > 0) eng.zoomBy(Math.pow(dd / pinch.d, 1.8));
      let da = an - pinch.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      eng.twist(-da);
      pinch = { d: dd, a: an }; return;
    }
    const dx = cur[0] - prev[0], dy = cur[1] - prev[1];
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) { clearTimeout(lp); eng.drag(dx * dpr, dy * dpr); }
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId); clearTimeout(lp);
    if (pts.size < 2) pinch = null;
    if (pts.size === 0) {
      eng.idle = !reducedMotion;
      if (moved <= 6 && e.type === 'pointerup') {
        const [x, y] = at(e);
        onPick?.(eng.onStatus(x, y) ? 'status' : eng.pick(x, y));
      }
    }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  // wheel and trackpad zoom the solar system on every page, never the page itself. A trackpad pinch arrives as a
  // wheel event with ctrlKey and small deltas; Firefox can report the wheel in lines rather than pixels.
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    eng.zoomBy(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.004)));
  }, { passive: false });
  // Safari sends trackpad pinches as gesture events. On iPhone the same pinch also arrives as touches, which the
  // pointer handlers already zoom with, so only zoom here when no touch is down.
  canvas.addEventListener('gesturestart', e => { e.preventDefault(); gs = 1; });
  canvas.addEventListener('gesturechange', e => { e.preventDefault(); if (!pts.size) eng.zoomBy(e.scale / gs); gs = e.scale; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  return {
    eng, dpr: () => dpr,
    /** the next frames dissolve out of the one on screen now */
    dissolve: dur => renderer.dissolve(dur),
  };
}
