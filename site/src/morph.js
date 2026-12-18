// Pixel morph between two panel pages. The old and the new content are each redrawn onto a canvas (text from the
// browser's own line boxes, images, coloured boxes), every lit pixel becomes a particle, and each particle of the old
// page flies to one of the new page's, blending its colour on the way. Pixels are paired in reading order, so lines
// flow into lines. Text moves as single pixels; images and boxes move as coarser blocks to keep the count down.
// While it runs the real content is hidden under a WebGL canvas; at the end the canvas goes and the real page shows.

export const MORPH_DUR = 0.9, DUR = MORPH_DUR;   // seconds; main.js runs the planets' dissolve and the spectrum's rise to the same clock
const SPREAD = 0.35;      // share of DUR over which particles set off
const BLOCK = 4;          // CSS px: images and boxes move as blocks this size
const BUDGET = 220000;    // most text particles; past this text is sampled more sparsely

const VS = `#version 300 es
in vec2 a0, a1; in vec3 m; in vec4 c0, c1;
uniform vec2 res; uniform float t;
out vec4 vc;
float ease(float k) { return k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0; }
void main() {
  float k = ease(clamp((t - m.z) / (1.0 - ${SPREAD.toFixed(2)}), 0.0, 1.0));
  vec2 d = a1 - a0, p = mix(a0, a1, k);
  // a slight sideways bow, alternating in direction, so the paths don't all lie on top of each other
  float l = length(d);
  if (l > 0.5) p += vec2(-d.y, d.x) / l * sin(3.14159 * k) * min(l * 0.18, 40.0) * (fract(m.z * 97.0) - 0.5) * 2.0;
  float s = mix(m.x, m.y, k);
  gl_Position = vec4((p + s * 0.5) / res * 2.0 - 1.0, 0.0, 1.0); gl_Position.y = -gl_Position.y;
  gl_PointSize = s;
  vc = mix(c0, c1, k);
}`;
const FS = `#version 300 es
precision mediump float; in vec4 vc; out vec4 o; void main() { o = vc; }`;

/** Draw what's visible of `root` (clipped to `clip`, a viewport rect) into two canvases covering `area`: the text at full
 * resolution, and the rest (images, coloured boxes) at one pixel per block, since it only ever moves as blocks. */
function rasterize(root, area, clip, dpr) {
  const mk = scale => {
    const w = Math.ceil(area.width * scale), h = Math.ceil(area.height * scale);
    const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    x.scale(scale, scale); x.translate(-area.left, -area.top);
    x.beginPath(); x.rect(clip.left, clip.top, clip.width, clip.height); x.clip();
    return x;
  };
  const tx = mk(dpr), ix = mk(1 / BLOCK);
  const seen = r => r.width > 0 && r.height > 0 && r.bottom > clip.top && r.top < clip.bottom && r.right > clip.left && r.left < clip.right;

  // boxes with a colour of their own (photo placeholders, inputs) and images
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible') continue;
    const r = el.getBoundingClientRect();
    if (!seen(r)) continue;
    if (cs.backgroundColor && !/^rgba\(.*,\s*0\)$|transparent/.test(cs.backgroundColor)) { ix.fillStyle = cs.backgroundColor; ix.fillRect(r.left, r.top, r.width, r.height); }
    // borders (inputs, buttons, track rules) are thin, so they go with the text at full resolution
    const side = (w, c, x, y, bw, bh) => { if (parseFloat(w) > 0 && !/^rgba\(.*,\s*0\)$|transparent/.test(c)) { tx.fillStyle = c; tx.fillRect(x, y, bw, bh); } };
    const bt = parseFloat(cs.borderTopWidth), bb = parseFloat(cs.borderBottomWidth), bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth);
    side(bt, cs.borderTopColor, r.left, r.top, r.width, bt);
    side(bb, cs.borderBottomColor, r.left, r.bottom - bb, r.width, bb);
    side(bl, cs.borderLeftColor, r.left, r.top + bt, bl, r.height - bt - bb);
    side(br, cs.borderRightColor, r.right - br, r.top + bt, br, r.height - bt - bb);
    if (el.tagName === 'IMG') {
      // the element itself if it has loaded, else a copy fetched ahead for this morph
      const im = el.complete && el.naturalWidth ? el : images.get(el.currentSrc || el.src || el.dataset.src);
      if (im?.naturalWidth) {   // object-fit: cover
        const s = Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight), sw = r.width / s, sh = r.height / s;
        ix.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, r.left, r.top, r.width, r.height);
      }
    }
  }

  // text, word by word where the browser laid it out
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n; (n = walk.nextNode());) {
    const el = n.parentElement;
    if (!el || !/\S/.test(n.data)) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible' || cs.display === 'none') continue;
    tx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    tx.fillStyle = cs.color;
    if ('letterSpacing' in tx) tx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    const fm = tx.measureText('Mg'), asc = fm.fontBoundingBoxAscent, desc = fm.fontBoundingBoxDescent;
    // cut the text where an element around it hides its overflow (the spectrum)
    tx.save();
    for (let e = el; e && e !== root; e = e.parentElement) {
      if (getComputedStyle(e).overflowX !== 'visible') { const b = e.getBoundingClientRect(); tx.beginPath(); tx.rect(b.left, b.top, b.width, b.height); tx.clip(); }
    }
    const put = (str, r) => { if (seen(r)) tx.fillText(str, r.left, r.top + (r.height - asc - desc) / 2 + asc); };
    for (const w of n.data.matchAll(/\S+/g)) {
      range.setStart(n, w.index); range.setEnd(n, w.index + w[0].length);
      const rs = range.getClientRects();
      if (rs.length === 1) { put(w[0], rs[0]); continue; }
      for (let i = 0; i < w[0].length; i++) {   // the word wraps: place each character
        range.setStart(n, w.index + i); range.setEnd(n, w.index + i + 1);
        const r = range.getClientRects()[0]; if (r) put(w[0][i], r);
      }
    }
    if (cs.textDecorationLine.includes('underline')) {
      range.selectNodeContents(n);
      const off = parseFloat(cs.textUnderlineOffset) || 2;
      tx.fillStyle = cs.textDecorationColor;
      for (const r of range.getClientRects()) if (seen(r)) tx.fillRect(r.left, r.top + (r.height - asc - desc) / 2 + asc + off, r.width, 1);
    }
    tx.restore();
  }
  const { width: W, height: H } = tx.canvas, { width: bw, height: bh } = ix.canvas;
  return { text: tx.getImageData(0, 0, W, H).data, rest: ix.getImageData(0, 0, bw, bh).data, W, H, bw, bh };
}

/** Lit pixels as particles in reading order: x, y (device px from the panel's top left), size (device px), premultiplied colour. */
function sample({ text, rest, W, H, bw, bh }, dpr) {
  const B = BLOCK * dpr;
  let lit = 0, blocks = 0;
  for (let i = 3; i < text.length; i += 4) if (text[i] > 24) lit++;
  for (let i = 3; i < rest.length; i += 4) if (rest[i] > 24) blocks++;
  const step = Math.max(1, Math.ceil(Math.sqrt(lit / BUDGET)));
  if (step > 1) { lit = 0; for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (text[(y * W + x) * 4 + 3] > 24) lit++; }
  const n = lit + blocks;
  const xy = new Float32Array(n * 2), sz = new Float32Array(n), col = new Uint8Array(n * 4);
  let k = 0;
  const add = (d, i, x, y, size) => {
    const a = d[i + 3] / 255;
    xy[2 * k] = x; xy[2 * k + 1] = y; sz[k] = size;
    col[4 * k] = d[i] * a; col[4 * k + 1] = d[i + 1] * a; col[4 * k + 2] = d[i + 2] * a; col[4 * k + 3] = d[i + 3];
    k++;
  };
  // walk text rows and block rows together so the list stays in reading order
  let by = 0;
  for (let y = 0; y < H; y += step) {
    for (; by < bh && by * B <= y; by++) for (let bx = 0; bx < bw; bx++) {
      const i = (by * bw + bx) * 4; if (rest[i + 3] > 24) add(rest, i, bx * B, by * B, B);
    }
    for (let x = 0; x < W; x += step) { const i = (y * W + x) * 4; if (text[i + 3] > 24) add(text, i, x, y, step); }
  }
  for (; by < bh; by++) for (let bx = 0; bx < bw; bx++) { const i = (by * bw + bx) * 4; if (rest[i + 3] > 24) add(rest, i, bx * B, by * B, B); }
  return { xy, sz, col, n: k };
}

let current = null;

/** Finish any morph still running, at once. */
export function finishMorph() { current?.(); }

// The page on screen is drawn and sampled ahead of time, while the browser is idle, so a click only has to draw the
// new one. Scrolling, resizing, an image loading or new content throws the copy away and draws it again.
const dprNow = () => Math.min(devicePixelRatio || 1, 2);
const keyOf = (panel, r) => `${panel.className}|${panel.scrollTop}|${r.left},${r.top},${r.width},${r.height}|${dprNow()}`;
const idle = window.requestIdleCallback ?? (f => setTimeout(f, 50));
let ahead = null, primeTimer = 0, watched = null;
// Other pages are drawn ahead too (main.js asks when a link is hovered, and for every page once the site is idle): laid
// out in an invisible copy of the panel and kept by class name. The images that copy shows on screen are fetched and
// decoded first, and kept, so the morph flies the real photos even before the page's own images have loaded.
// Pages with live content (data-live: the music spectrum, Voyager's distance) are always drawn at the switch instead.
const LIVE = '[data-live]';
const nextAhead = new Map(), images = new Map();
const loadImage = src => {
  if (!images.has(src)) {
    const im = new Image(); im.src = src;
    images.set(src, im);
    im.decode().catch(() => images.delete(src));
  }
  const im = images.get(src);
  return im.complete && im.naturalWidth ? Promise.resolve() : im.decode().catch(() => {});
};
/** Draw the page `html` (fetched from `base`) with panel class `className` ahead of a morph into it. */
export function primeNext(panel, className, html, base) {
  idle(async () => {
    const t = document.createElement('template'); t.innerHTML = html;
    if (t.content.querySelector(LIVE)) return;
    for (const img of t.content.querySelectorAll('img')) { img.dataset.src = new URL(img.getAttribute('src'), base).href; img.removeAttribute('src'); img.removeAttribute('srcset'); }
    const probe = document.createElement(panel.tagName);
    probe.className = className; probe.setAttribute('aria-hidden', 'true'); probe.inert = true;
    probe.style.cssText = 'opacity:0;pointer-events:none;z-index:-1;transition:none';
    probe.append(t.content); document.body.append(probe);
    let r = probe.getBoundingClientRect();
    const shown = [...probe.querySelectorAll('img')].filter(img => { const b = img.getBoundingClientRect(); return b.bottom > r.top && b.top < r.bottom; });
    await Promise.race([Promise.all(shown.map(img => loadImage(img.dataset.src))), new Promise(f => setTimeout(f, 4000))]);
    await new Promise(f => idle(f));
    if (!current) {
      r = probe.getBoundingClientRect();
      nextAhead.set(className, { key: keyOf(probe, r), A: sample(rasterize(probe, r, r, dprNow()), dprNow()) });
    }
    probe.remove();
  });
}

/** Keep a drawn copy of `panel` ready for the next morph. */
export function primeMorph(panel, delay = 700) {
  if (watched !== panel) {
    watched = panel;
    const stale = () => primeMorph(panel);
    panel.addEventListener('scroll', stale, { passive: true });
    panel.addEventListener('load', stale, true);   // images inside it
    addEventListener('resize', stale);
    new MutationObserver(stale).observe(panel, { childList: true });
  }
  ahead = null; clearTimeout(primeTimer);
  primeTimer = setTimeout(() => idle(() => {
    if (current || panel.classList.contains('panel-home') || panel.classList.contains('out') || panel.querySelector(LIVE)) return;
    const r = panel.getBoundingClientRect();
    ahead = { key: keyOf(panel, r), A: sample(rasterize(panel, r, r, dprNow()), dprNow()) };
  }), delay);
}

/**
 * Morph `panel` into new content. `swap()` puts the new content in place; the panel's own CSS transitions (width, top)
 * are held back while the new page is measured at its final size, then let run.
 * Returns false (and does nothing) if WebGL2 is unavailable, so the caller can fall back.
 */
export function morphPanel(panel, swap) {
  finishMorph();
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return false;
  const dpr = dprNow();

  // the old page as it is, then the new one measured at its final size (transitions held back; nothing paints in between)
  const r0 = panel.getBoundingClientRect();
  const A = ahead?.key === keyOf(panel, r0) ? ahead.A : sample(rasterize(panel, r0, r0, dpr), dpr);
  panel.style.transition = 'none';
  swap();
  const r1 = panel.getBoundingClientRect(), nb = nextAhead.get(panel.className);
  const Bn = nb?.key === keyOf(panel, r1) ? nb.A : sample(rasterize(panel, r1, r1, dpr), dpr);
  const left = Math.min(r0.left, r1.left), top = Math.min(r0.top, r1.top);
  const area = { left, top, width: Math.max(r0.right, r1.right) - left, height: Math.max(r0.bottom, r1.bottom) - top };
  const ax = Math.round((r0.left - left) * dpr), ay = Math.round((r0.top - top) * dpr);
  const bx = Math.round((r1.left - left) * dpr), by = Math.round((r1.top - top) * dpr);

  // let the panel ease from the old size to the new
  panel.style.width = `${r0.width}px`; panel.style.top = `${r0.top}px`;
  void panel.offsetWidth;
  panel.style.transition = ''; panel.style.width = ''; panel.style.top = '';

  if (!A.n || !Bn.n) { primeMorph(panel); return true; }   // nothing to fly: the plain swap is done
  const M = Math.max(A.n, Bn.n);
  const pos = new Float32Array(M * 4), meta = new Float32Array(M * 3), cols = new Uint8Array(M * 8);
  for (let k = 0; k < M; k++) {
    const i = Math.floor(k * A.n / M), j = Math.floor(k * Bn.n / M);
    pos[4 * k] = A.xy[2 * i] + ax; pos[4 * k + 1] = A.xy[2 * i + 1] + ay; pos[4 * k + 2] = Bn.xy[2 * j] + bx; pos[4 * k + 3] = Bn.xy[2 * j + 1] + by;
    meta[3 * k] = A.sz[i]; meta[3 * k + 1] = Bn.sz[j]; meta[3 * k + 2] = SPREAD * (0.75 * Math.random() + 0.25 * k / M);
    for (let c = 0; c < 4; c++) { cols[8 * k + c] = A.col[4 * i + c]; cols[8 * k + 4 + c] = Bn.col[4 * j + c]; }
  }

  // GL
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return true; }
  gl.useProgram(prog);
  const attr = (name, buf, size, type, stride, off, norm = false) => {
    const loc = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, stride, off);
  };
  const buf = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const bp = buf(pos), bm = buf(meta), bc = buf(cols);
  attr('a0', bp, 2, gl.FLOAT, 16, 0); attr('a1', bp, 2, gl.FLOAT, 16, 8);
  attr('m', bm, 3, gl.FLOAT, 12, 0);
  attr('c0', bc, 4, gl.UNSIGNED_BYTE, 8, 0, true); attr('c1', bc, 4, gl.UNSIGNED_BYTE, 8, 4, true);
  canvas.width = Math.ceil(area.width * dpr); canvas.height = Math.ceil(area.height * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(gl.getUniformLocation(prog, 'res'), canvas.width, canvas.height);
  const uT = gl.getUniformLocation(prog, 't');
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  canvas.className = 'morph';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
  panel.after(canvas);
  panel.classList.add('morphing');

  let done = false, raf = 0;
  const end = () => {
    if (done) return; done = true; current = null;
    cancelAnimationFrame(raf); canvas.remove(); panel.classList.remove('morphing');
    primeMorph(panel);   // once the width has settled
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  current = end;
  const t0 = performance.now(), dur = (import.meta.env.DEV && window.__morphDur) || DUR;   // scripts/dev slow it down
  const frame = now => {
    const t = (now - t0) / 1000 / dur;
    if (t >= 1) { end(); return; }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(uT, t); gl.drawArrays(gl.POINTS, 0, M);
    raf = requestAnimationFrame(frame);
  };
  frame(t0);
  return true;
}
