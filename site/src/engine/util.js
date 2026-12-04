// Small helpers shared by the engine (ports of the macros and helpers in sway-livebg.c / solar.c).
export const D2R = Math.PI / 180;
export const TAU = 2 * Math.PI;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** C remainder(): x - y * round(x / y), result in [-y/2, y/2] */
export const rem = (x, y) => x - y * Math.round(x / y);

let rs = (Date.now() ^ 0x9e3779b9) >>> 0 || 1;
export function rnd() { rs ^= rs << 13; rs >>>= 0; rs ^= rs >>> 17; rs ^= rs << 5; rs >>>= 0; return rs; }
export const frand = () => (rnd() & 0xffffff) / 0x1000000;
export function gauss() { const u = frand() + 1e-9, v = frand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }

// colours are 0xRRGGBB ints
export const CR = c => (c >> 16) & 255, CG = c => (c >> 8) & 255, CB = c => c & 255;
export const RGB = (r, g, b) => ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
export function lerpc(a, b, t) {
  t = clamp(t, 0, 1);
  const ar = CR(a), ag = CG(a), ab = CB(a);
  return RGB((ar + (CR(b) - ar) * t) | 0, (ag + (CG(b) - ag) * t) | 0, (ab + (CB(b) - ab) * t) | 0);
}
export function ramp(stops, t) {
  t = clamp(t, 0, 1) * (stops.length - 1);
  const i = t | 0;
  return i >= stops.length - 1 ? stops[stops.length - 1] : lerpc(stops[i], stops[i + 1], t - i);
}

export function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2246822519 | 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967295;
}
export function noise(x, y, z) {   // value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const v000 = hash3(xi, yi, zi), v001 = hash3(xi + 1, yi, zi), v010 = hash3(xi, yi + 1, zi), v011 = hash3(xi + 1, yi + 1, zi);
  const v100 = hash3(xi, yi, zi + 1), v101 = hash3(xi + 1, yi, zi + 1), v110 = hash3(xi, yi + 1, zi + 1), v111 = hash3(xi + 1, yi + 1, zi + 1);
  const a = v000 + (v001 - v000) * fx, b = v010 + (v011 - v010) * fx;
  const c = v100 + (v101 - v100) * fx, d = v110 + (v111 - v110) * fx;
  const e = a + (b - a) * fy, f = c + (d - c) * fy;
  return e + (f - e) * fz;
}
export const fbm = (x, y, z) => 0.6 * noise(x, y, z) + 0.4 * noise(2.1 * x + 7, 2.1 * y, 2.1 * z);

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function norm(a) { const l = Math.sqrt(dot(a, a)) + 1e-12; a[0] /= l; a[1] /= l; a[2] /= l; return a; }
export function cross(a, b, o = [0, 0, 0]) {
  o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; return o;
}
