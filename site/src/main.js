import '@fontsource/jetbrains-mono/400.css';
import { createStage } from './engine/stage.js';
import { morphPanel, finishMorph, primeMorph, primeNext, MORPH_DUR } from './morph.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = () => innerWidth <= 760;
const $ = (s, el = document) => el.querySelector(s);

// where the camera goes for each page. frac: body radius as a share of the short screen side.
const VIEWS = {
  home: { target: -1, zoom: 0.5, el: 0.52, speed: 8 },
  bio: { target: 2, frac: 0.2, el: 0.32, face: 'lit', phase: 70, persp: 12, speed: 7 },
  photography: { target: 200, frac: 0.16, el: 0.3, face: 'lit', phase: 70, persp: 12, speed: 7 },
  music: { target: 5, frac: 0.085, el: 0.42, face: 'lit', phase: 55, persp: 12, speed: 7 },
  projects: { target: 3, frac: 0.2, el: 0.3, face: 'lit', phase: 70, persp: 12, speed: 7 },
  experience: { target: 4, frac: 0.16, el: 0.28, face: 'lit', phase: 65, persp: 12, speed: 7 },
  contact: { target: 300, zoom: 0.085, phoneZoom: 0.28, el: 0.3, face: 'sunLeft', turn: -70, speed: 7 },   // wide: Voyager looking back at the whole system
};
const BODY_ROUTE = { 2: 'bio', 200: 'photography', 5: 'music', 3: 'projects', 4: 'experience', 300: 'contact' };

let stage = null, eng = null, route = document.body.dataset.route, roam = false;
const rootURL = new URL($('.menu .home').getAttribute('href'), location.href);   // the site root, whatever the base path

function offsets(r) {
  if (r === 'home') return { ox: 0, oy: 0 };
  if (phone()) return { ox: 0, oy: -0.27 };
  return { ox: -(panelWidth() / 2) / innerWidth, oy: 0 };
}
// the width the panel is heading for: while it eases from one page's width to the next, its own box is in between
function panelWidth() {
  const probe = document.createElement('div');
  probe.className = $('#panel').className.replace(/\b(out|full)\b/g, '');
  probe.style.cssText = 'visibility:hidden;transition:none';
  document.body.append(probe);
  const w = probe.getBoundingClientRect().width; probe.remove();
  return w;
}
// how: 'glide' flies the camera there, 'dissolve' jumps and dissolves the old picture into the new, 'instant' just jumps
function fly(r, how = 'glide') {
  if (!eng) return;
  const v = VIEWS[r] ?? VIEWS.home, o = roam ? { ox: 0, oy: 0 } : offsets(r);
  if (how === 'dissolve' && !reduced) stage.dissolve(MORPH_DUR);   // as fast as the panel's morph
  eng.fly({ ...v, ...o, zoom: phone() && v.phoneZoom ? v.phoneZoom : v.zoom, dur: how !== 'glide' || reduced ? 0 : undefined });
}

// ---- routing: real pages, upgraded to a camera flight + panel swap ----
const cache = new Map();
function pageURL(r) { return new URL(r === 'home' ? './' : `${r}/`, rootURL).href; }
function fetchPage(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).catch(e => { cache.delete(url); throw e; }));
  return cache.get(url);
}
async function go(r, push = true) {
  if (roam) setRoam(false, false);
  if (r === route && push) { fly(r); return; }
  const url = pageURL(r);
  let html;
  try { html = await fetchPage(url); } catch { location.href = url; return; }
  const doc = new DOMParser().parseFromString(html, 'text/html'), next = $('#panel', doc), panel = $('#panel');
  if (push) history.pushState({ r }, '', url);
  route = r; document.title = doc.title; document.body.dataset.route = r;
  for (const a of document.querySelectorAll('.menu a[data-route]')) {
    if (a.dataset.route === r && r !== 'home') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  finishMorph();
  // page to page: the panel stays and eases to the new width while the old page's pixels fly into the new one's
  if (r !== 'home' && !panel.classList.contains('panel-home') && !reduced) {
    const swap = () => { panel.className = next.className; panel.innerHTML = next.innerHTML; panel.scrollTop = 0; pageInit(); };
    if (!morphPanel(panel, swap)) dissolvePanel(panel, swap);   // no WebGL2: the square dissolve
    fly(r, 'dissolve'); panel.focus({ preventScroll: true });
    return;
  }
  panel.classList.add('out');
  setTimeout(() => {
    panel.className = next.className + ' out'; panel.innerHTML = next.innerHTML; panel.scrollTop = 0;
    requestAnimationFrame(() => { panel.classList.remove('out'); if (r !== 'home') fly(r, 'dissolve'); pageInit(); });
    if (r !== 'home') panel.focus({ preventScroll: true });
  }, reduced ? 0 : 260);
  if (r === 'home') fly(r, 'dissolve');   // don't wait: the panel on home has no width
}

// Fallback pixel dissolve: a frozen copy of the old panel sits on top of the new one, masked by a coarse grid. Each cell of the
// grid crossfades from old to new at its own moment, roughly top to bottom, so the old page breaks up into the new.
const CELL = 6, DISSOLVE_MS = 650, FADE = 0.18;
let ghost = null;
function dissolvePanel(panel, swap) {
  ghost?.remove();
  const g = ghost = panel.cloneNode(true), scroll = panel.scrollTop;
  g.removeAttribute('id'); g.removeAttribute('tabindex'); g.classList.add('ghost');
  g.setAttribute('aria-hidden', 'true'); g.inert = true;
  swap();
  panel.after(g); g.scrollTop = scroll;
  const r0 = panel.getBoundingClientRect(), cols = Math.ceil(Math.max(r0.width, panelWidth()) / CELL), rows = Math.ceil(r0.height / CELL);
  const at = new Float32Array(cols * rows);   // when each cell turns over, 0..1
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) at[y * cols + x] = 0.7 * Math.random() + 0.3 * y / rows;
  const c = document.createElement('canvas'); c.width = cols; c.height = rows;
  const ctx = c.getContext('2d'), img = ctx.createImageData(cols, rows);
  const t0 = performance.now();
  const step = now => {
    if (ghost !== g) return;
    const t = Math.min(1, (now - t0) / DISSOLVE_MS) * (1 + FADE);
    const r = panel.getBoundingClientRect();   // follow the panel as it changes width
    Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    // the mask is as wide as the wider of the two pages and anchored right, so cells stay put while the panel's left edge moves
    for (let i = 0; i < at.length; i++) img.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (at[i] + FADE - t) / FADE));
    ctx.putImageData(img, 0, 0);
    const m = `url(${c.toDataURL()})`, size = `${cols * CELL}px ${rows * CELL}px`;
    Object.assign(g.style, { maskImage: m, webkitMaskImage: m, maskSize: size, webkitMaskSize: size });
    if (t < 1 + FADE) requestAnimationFrame(step); else { g.remove(); ghost = null; }
  };
  step(t0);   // place and mask it before the next paint
}

document.addEventListener('click', e => {
  const a = e.target.closest('a[data-route]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault(); go(a.dataset.route);
});
// hovering a link fetches its page and draws it ahead for the pixel morph; once the site is idle, every page is
// drawn ahead anyway (phones have no hover)
const drawnAhead = new Set();
function drawAhead(r) {
  const p = fetchPage(pageURL(r));
  if (r === 'home' || reduced || drawnAhead.has(r)) { p.catch(() => {}); return; }
  drawnAhead.add(r);
  p.then(html => { const next = $('#panel', new DOMParser().parseFromString(html, 'text/html')); primeNext($('#panel'), next.className, next.innerHTML, pageURL(r)); })
    .catch(() => drawnAhead.delete(r));
}
addEventListener('resize', () => drawnAhead.clear());
document.addEventListener('pointerover', e => { const a = e.target.closest('a[data-route]'); if (a) drawAhead(a.dataset.route); });
setTimeout(() => { for (const r of Object.keys(VIEWS)) drawAhead(r); }, 3000);
addEventListener('popstate', () => {
  if (location.hash === '#roam') { setRoam(true, false); return; }
  if (roam) setRoam(false, false);
  const p = new URL(location.href).pathname.replace(rootURL.pathname, '').replace(/\/.*$/, '');
  go(VIEWS[p] ? p : 'home', false);
});

// phones: scrolling the bottom sheet slides it up to the menu; back at the top it drops down again
const panelEl = $('#panel');
primeMorph(panelEl);
panelEl.addEventListener('scroll', () => {
  if (phone() && panelEl.scrollTop > 8) panelEl.classList.add('full');
  else if (panelEl.scrollTop === 0) panelEl.classList.remove('full');
}, { passive: true });
const menuHeight = () => document.documentElement.style.setProperty('--menu-h', `${$('.menu').offsetHeight}px`);
menuHeight(); addEventListener('resize', menuHeight);

// ---- free roam ----
function liftStatus() {   // keep the status line clear of the touch buttons
  if (!eng) return;
  const k = $('.roam-keys'); eng.statusAbove(k.offsetParent ? (innerHeight - k.getBoundingClientRect().top + 4) * stage.dpr() : 0);
}
const roamBtn = $('.roam-btn'), roamUI = $('.roam-ui');
function setRoam(on, push = true) {
  if (on === roam) return;
  roam = on; document.body.classList.toggle('roam', on); roamBtn.setAttribute('aria-pressed', on); roamUI.hidden = !on;
  if (eng) { eng.showStatus = on; if (!on && eng.flatEarth) eng.toggleFlatEarth(); }
  if (on) requestAnimationFrame(liftStatus);
  if (on) {
    if (push) history.pushState({ roam: 1 }, '', '#roam');
    if (eng) { eng.fly({ target: eng.target, ox: 0, oy: 0, dur: reduced ? 0 : 0.8 }); }
    const h = $('.roam-hint'); h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 5000);
  } else {
    if (push && location.hash === '#roam') history.back();
    fly(route);
  }
}
roamBtn.addEventListener('click', () => setRoam(!roam));
roamUI.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !eng) return;
  const act = b.dataset.act;
  if (act === 'slower') eng.speed(-1); else if (act === 'faster') eng.speed(1); else if (act === 'today') eng.today();
  else if (act === 'orbit') { eng.toggleOrbit(); b.setAttribute('aria-pressed', eng.orbiting); } else if (act === 'exit') setRoam(false);
});
addEventListener('keydown', e => {
  if (e.target.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if ($('.viewer').open) return;
  if (e.key === 'Escape' && roam) { setRoam(false); return; }
  if (!roam || !eng) return;
  const k = e.key;
  if (k === '-' || k === '_') eng.speed(-1);
  else if (k === '+' || k === '=') eng.speed(1);
  else if (k === '~' || k === '`') eng.toggleOrbit();
  else if (k === 's' || k === 'S') eng.toggleShadows();
  else if (k === 'f' || k === 'F') eng.toggleFlatEarth();
  else if (k === 't' || k === 'T') eng.today();
  else if (k >= '0' && k <= '9') eng.lock(+k === 0 ? 10 : +k);
  else return;
  e.preventDefault();
});

function onPick(tg) {
  if (!eng) return;
  if (tg === 'status') { eng.today(); return; }
  if (roam) { eng.focus(tg ?? -1); return; }
  if (tg != null && BODY_ROUTE[tg]) go(BODY_ROUTE[tg]);
}
function onLongPick(tg) { if (roam && tg === 2) eng.toggleFlatEarth(); }

let pageTimer = null;
function pageInit() {
  clearInterval(pageTimer); pageTimer = null;
  if (eng) { eng.transmit = 0; eng.ringSpin = 0; }
  stopAudio();
  if (route === 'contact') {
    if (eng) eng.transmit = 1;
    const tick = () => {
      if (!eng) return;
      const v = eng.voyager(), s = Math.round(v.light), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
      const au = $('[data-voy="au"]'), lt = $('[data-voy="light"]');
      if (au) au.textContent = v.au.toFixed(4);
      if (lt) lt.textContent = `${h} h ${String(m).padStart(2, '0')} min ${String(s % 60).padStart(2, '0')} s`;
    };
    tick(); pageTimer = setInterval(tick, 1000);
  }
  if (route === 'music') initMusic();
  if (route === 'photography') initPhotos();
}

// music: braille spectrum. Idle it breathes; with a track playing it shows the real spectrum and Saturn's rings turn.
let audio = null, analyser = null, actx = null;
function stopAudio() { if (audio) { audio.pause(); audio = null; } if (eng) eng.ringSpin = 0; }
const DOTL = [0x40, 0x04, 0x02, 0x01], DOTR = [0x80, 0x20, 0x10, 0x08];   // bottom-to-top dot bits per column
function braille(levels, rows) {   // levels 0..1 per dot column (2 per char)
  const H = rows * 4, cols = levels.length >> 1, out = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      let b = 0; const hl = Math.max(1, Math.round(levels[2 * c] * H)), hr = Math.max(1, Math.round(levels[2 * c + 1] * H));   // never below the baseline
      for (let k = 0; k < 4; k++) { const y = (rows - 1 - r) * 4 + k; if (y < hl) b |= DOTL[k]; if (y < hr) b |= DOTR[k]; }
      line += String.fromCharCode(0x2800 + b);
    }
    out.push(line);
  }
  return out.join('\n');
}
function initMusic() {
  const pre = $('.spectrum'); if (!pre) return;
  const cw = 13 * 0.6, cols = Math.max(16, Math.floor(pre.clientWidth / cw)), N = cols * 2, lv = new Float32Array(N), bins = new Uint8Array(1024);
  // Idle, the bars start flat (that's what the page switch morphs into), then once the switch is over they rise to
  // random heights that drift to new ones every few hundred ms. A placeholder until the tracks are real.
  const t0 = performance.now(), goal = new Float32Array(N);
  let nextGoal = 0;
  const draw = () => {
    const t = (performance.now() - t0) / 1000;
    if (analyser) {
      analyser.getByteFrequencyData(bins);
      for (let i = 0; i < N; i++) { const a = Math.floor(Math.pow(i / N, 1.8) * 600), b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / N, 1.8) * 600)); let m = 0; for (let k = a; k < b; k++) m = Math.max(m, bins[k]); lv[i] = lv[i] * 0.5 + 0.5 * m / 255; }
    } else {
      if (t >= nextGoal) { for (let i = 0; i < N; i++) goal[i] = Math.random() * 0.75 * (1 - 0.5 * i / N); nextGoal = t + 0.35; }
      const rise = reduced ? 1 : Math.min(1, Math.max(0, (t - MORPH_DUR) / 0.6));
      for (let i = 0; i < N; i++) lv[i] += (goal[i] * rise - lv[i]) * (reduced ? 1 : 0.25);
    }
    pre.textContent = braille(lv, 4);
  };
  draw(); pageTimer = setInterval(draw, reduced ? 1000 : 60);   // draw now: a page switch captures the page right after this
  for (const b of document.querySelectorAll('.track[data-src]:not([data-bound])')) b.dataset.bound = 1, b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') === 'true';
    for (const x of document.querySelectorAll('.track')) x.setAttribute('aria-pressed', 'false');
    stopAudio(); if (on) return;
    actx ??= new AudioContext();
    audio = new Audio(new URL(b.dataset.src, rootURL).href); audio.crossOrigin = 'anonymous';
    const src = actx.createMediaElementSource(audio); analyser = actx.createAnalyser(); analyser.fftSize = 2048;
    src.connect(analyser); analyser.connect(actx.destination);
    audio.play(); b.setAttribute('aria-pressed', 'true'); if (eng) eng.ringSpin = 1;
    audio.onended = () => { b.setAttribute('aria-pressed', 'false'); stopAudio(); analyser = null; };
  });
}

// photos: full-screen viewer with arrows, swipe and Esc
const viewer = $('.viewer');
let vi = 0, items = [];
function show(i) {
  vi = (i + items.length) % items.length;
  const a = items[vi], img = $('img', viewer), small = $('img', a);
  img.src = small.currentSrc || small.src; img.alt = small.alt;
  const big = new Image(); big.src = a.href; big.decode().then(() => { if (items[vi] === a) img.src = a.href; }).catch(() => {});
  $('.vcap', viewer).textContent = `${vi + 1} / ${items.length}`;
}
function initPhotos() {
  items = [...document.querySelectorAll('.ph-a')];
  for (const a of items) if (!a.dataset.bound) a.dataset.bound = 1, a.addEventListener('click', e => { e.preventDefault(); show(+a.dataset.i); viewer.showModal(); });
}
$('.vprev').addEventListener('click', () => show(vi - 1));
$('.vnext').addEventListener('click', () => show(vi + 1));
$('.vclose').addEventListener('click', () => viewer.close());
viewer.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(vi - 1); if (e.key === 'ArrowRight') show(vi + 1); });
viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });
{
  let sx = null;
  viewer.addEventListener('pointerdown', e => { sx = e.clientX; });
  viewer.addEventListener('pointerup', e => { if (sx == null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) show(vi + (dx < 0 ? 1 : -1)); });
}

pageInit();
if (location.hash === '#roam') setRoam(true, false);
createStage($('#sky'), { reducedMotion: reduced, onPick, onLongPick }).then(s => {
  if (!s) { document.body.classList.add('nogl'); return; }
  stage = s; eng = s.eng;
  if (import.meta.env.DEV) window.__stage = s;   // for scripts/dev
  fly(route, 'instant');
  if (roam) { eng.showStatus = true; eng.fly({ target: eng.target, ox: 0, oy: 0, dur: 0 }); liftStatus(); }
  pageInit();
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!roam) { const o = offsets(route); eng.setOffset(o.ox, o.oy); } }, 120); });
}).catch(e => { console.error(e); document.body.classList.add('nogl'); });
