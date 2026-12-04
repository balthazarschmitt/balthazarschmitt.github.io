// The live background: a fixed full-screen canvas, the engine, its assets, the frame loop and input.
import { createSolar } from './solar.js';
import { createRenderer } from './render-gl.js';

const BASE = import.meta.env.BASE_URL;
// nearest-first, so what the first page shows sharpens first
const ORDER = ['earth_daymap', 'moon', 'mars', 'jupiter', 'saturn', 'earth_clouds', 'earth_night', 'venus', 'mercury', 'uranus',
  'neptune', 'io', 'europa', 'ganymede', 'callisto', 'pluto', 'charon', 'ceres', 'rhea', 'iapetus', 'titan', 'phobos', 'triton'];

async function decode(url) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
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
  const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
  eng.setTheme(lightQuery.matches);
  const stars = await fetch(`${BASE}data/stars.bin`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  eng.init(stars);
  fetch(`${BASE}data/saturn_ring.bin`).then(r => r.arrayBuffer()).then(b => eng.setRing(b)).catch(() => {});

  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
    if (canvas.width === w && canvas.height === h && canvas.dataset.light === String(eng.light)) return;
    canvas.width = w; canvas.height = h; canvas.dataset.light = String(eng.light);
    const cell = (window.innerWidth < 600 ? 6 : 7) * dpr;
    renderer.layout(eng.resize(w, h, cell), eng.light);
  }
  await document.fonts.load('16px "JetBrains Mono"').catch(() => {});
  resize();
  window.addEventListener('resize', resize);
  lightQuery.addEventListener('change', e => { eng.setTheme(e.matches); renderer.theme(e.matches); canvas.dataset.light = ''; resize(); });

  // maps: small ones on small screens (they'd never need more than ~1 texel per cell there)
  const size = Math.min(window.innerWidth, window.innerHeight) < 700 ? 512 : 1024;
  (async () => {
    for (const name of ORDER) {
      if (!eng.mapNames.includes(name)) continue;
      try { eng.addMap(name, await decode(`${BASE}tex/${name}-${size}.webp`)); } catch { /* that body keeps its plain look */ }
      await new Promise(r => setTimeout(r, 0));
    }
  })();

  // ---- loop: 30 fps, stops while the tab is hidden (requestAnimationFrame does) ----
  let last = performance.now(), acc = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
    if (acc >= 1 / 31) {
      eng.step(Math.min(acc, 0.1)); acc = 0;
      renderer.draw(eng.grid());
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(t => { last = t; loop(t); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) last = performance.now(); });
  if (reducedMotion) eng.idle = false;

  // ---- input: drag turns/tilts, pinch zooms (twist turns), tap picks, long-press on Earth = flat earth ----
  const pts = new Map(); let moved = 0, pinch = null, lp = null, wheelOK = false;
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
  canvas.addEventListener('wheel', e => { if (!wheelOK) return; e.preventDefault(); eng.zoomBy(Math.exp(-e.deltaY * 0.004)); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  return {
    eng, dpr: () => dpr,
    set wheelZoom(v) { wheelOK = v; },
  };
}
