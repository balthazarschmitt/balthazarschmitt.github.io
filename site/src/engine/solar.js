// ASCII-art orrery: a JavaScript port of ~/.local/share/sway-livebg/solar.c (the desktop live background).
// Same data and maths: JPL elements for the planets, real poles and rotation, JPL moon elements, the Yale
// Bright Star Catalogue, Solar System Scope / USGS maps. It rasterises into a glyph grid (char, colour, depth);
// render-gl.js draws that grid. Added for the website: page cameras (glide + zoom + screen offset), Voyager 1,
// the radio pulses on the contact page, and Saturn's rings turning while music plays.
import { D2R, TAU, clamp, rem, rnd, frand, gauss, CR, CG, CB, RGB, lerpc, ramp, noise, fbm, dot, norm, cross } from './util.js';

const NPL = 10, NMOON = 17, HM = NPL + 4, VOY = HM + NMOON, NHIT = VOY + 1;
const MERCURY = 0, VENUS = 1, EARTH = 2, MARS = 3, JUPITER = 4, SATURN = 5, URANUS = 6, NEPTUNE = 7, PLUTO = 8;
const ZMIN = 0.04, ZMAX = 300, SOLID = 50;
const SPEEDS = [-365, -30, -7, -1, -1 / 24, 0, 1 / 86400, 1 / 24, 1, 7, 30, 365];
const SPEEDNAME = ['-1 year/s', '-1 month/s', '-1 week/s', '-1 day/s', '-1 hour/s', 'paused', 'real time', '1 hour/s', '1 day/s', '1 week/s', '1 month/s', '1 year/s'];

const ELEM = [
  [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.25032350, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
  [0.72333566, 0.00000390, 0.00677672, -0.00004107, 3.39467605, -0.00078890, 181.97909950, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
  [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0.0, 0.0],
  [1.52371034, 0.00001847, 0.09339410, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
  [5.20288700, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
  [9.53667594, -0.00125060, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
  [19.18916464, -0.00196176, 0.04725744, -0.00004397, 0.77263783, -0.00242939, 313.23810451, 428.48202785, 170.95427630, 0.40805281, 74.01692503, 0.04240589],
  [30.06992276, 0.00026291, 0.00859048, 0.00005105, 1.77004347, 0.00035372, -55.12002969, 218.45945325, 44.96476227, -0.32241464, 131.78422574, -0.00508664],
  [39.48211675, -0.00031596, 0.24882730, 0.00005170, 17.14001206, 0.00004818, 238.92903833, 145.20780515, 224.06891629, -0.04062942, 110.30393684, -0.01183482],
  [2.76555260, 0, 0.07969230, 0, 10.58802780, 0, 158.74556449, 7827.47005993, 153.54284135, 0, 80.24862682, 0],
];
const RAD = [0.075, 0.125, 0.13, 0.095, 0.44, 0.37, 0.25, 0.245, 0.07, 0.05];
const SUNR = 0.42;
const PNAME = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Ceres'];
const PLC = [0xa39a93, 0xd9c7a0, 0x5d84a0, 0xc0603f, 0xcdb59b, 0xd8c493, 0xa3c7c6, 0x86afc9, 0xd9bfa5, 0x9a948d];
const POLE = [[318.2, 83.0], [30.2, 88.8], [90.0, 66.56], [352.9, 63.3], [247.8, 87.8], [79.5, 61.9], [257.6, 7.7], [319.2, 62.0], [137.4, -22.8], [11.2, 81.6]];
const W = [[329.5988, 6.1385108], [160.20, -1.4813688], [280.46061837, 360.98564736629], [176.049863, 350.891982443], [284.95, 870.536],
  [38.90, 810.7939024], [203.81, -501.1600928], [249.978, 541.1397757], [302.695, 56.3625225], [170.65, 952.1532]];
const PKM = [2439.7, 6051.8, 6371.0, 3389.5, 71492, 60268, 25559, 24764, 1188.3, 469.7];
// moons: name, parent, colour, Rkm, akm, e, w, M, i, node, P, Paps, Pnode, epoch, pole RA, pole Dec, frame
const MD = [
  ['moon', EARTH, 0xcfc8c2], ['io', JUPITER, 0xe0c870, 1821.6, 421800, 0.004, 49.1, 330.9, 0.0, 0.0, 1.762732, 1.333, 0, 0, 268.1, 64.5, 1],
  ['europa', JUPITER, 0xd8cfc2, 1560.8, 671100, 0.009, 45.0, 345.4, 0.5, 184.0, 3.525463, 1.394, 30.202, 0, 268.1, 64.5, 1],
  ['ganymede', JUPITER, 0xb3a89c, 2634.1, 1070400, 0.001, 198.3, 324.8, 0.2, 58.5, 7.155588, 68.301, 137.812, 0, 268.2, 64.6, 1],
  ['callisto', JUPITER, 0x8f857c, 2410.3, 1882700, 0.007, 43.8, 87.4, 0.3, 309.1, 16.690440, 277.921, 577.264, 0, 268.7, 64.8, 1],
  ['charon', PLUTO, 0xa8a29c],
  ['phobos', MARS, 0x7a6e64, 11.1, 9375, 0.015, 216.3, 189.7, 1.1, 169.2, 0.3187, 1.1, 2.3, 0, 317.7, 52.9, 1],
  ['deimos', MARS, 0x948a80, 6.2, 23457, 0.000, 0.0, 205.0, 1.8, 54.3, 1.2625, 0, 56.2, 0, 316.6, 53.5, 1],
  ['titan', SATURN, 0xd9a352, 2574.7, 1221900, 0.029, 78.3, 11.7, 0.3, 78.6, 15.945448, 346.680, 687.370, 0, 36.4, 84.0, 1],
  ['rhea', SATURN, 0xcdc8c0, 763.8, 527200, 0.001, 44.3, 31.5, 0.3, 133.7, 4.517503, 33.939, 35.775, 0, 40.6, 83.5, 1],
  ['iapetus', SATURN, 0xc9bfae, 734.5, 3561700, 0.028, 254.5, 74.8, 7.6, 86.5, 79.331002, 1662.900, 3130.302, 0, 288.7, 78.9, 1],
  ['titania', URANUS, 0xbcb0a6, 788.4, 436298, 0.002, 184.0, 68.1, 0.1, 29.5, 8.705869, 579.928, 1644.649, 0, 257.311, -15.175, 1],
  ['oberon', URANUS, 0xab9e94, 761.4, 583511, 0.002, 132.2, 143.6, 0.1, 76.8, 13.463237, 158.604, 192.798, 0, 257.311, -15.175, 1],
  ['umbriel', URANUS, 0x77716c, 584.7, 265986, 0.004, 183.4, 253.0, 0.1, 174.8, 4.144177, 64.126, 129.945, 0, 257.311, -15.175, 1],
  ['triton', NEPTUNE, 0xdccbc2, 1353.4, 354800, 0.000, 0.0, 63.0, 157.3, 177.7, 5.8792, 0, 299.4, 0, 299.36, 43.46, 1],
  ['proteus', NEPTUNE, 0x78716b, 210.0, 117700, 0.001, 357.2, 297.4, 0.6, 355.5, 1.1229, 6.5, 13.1, 0, 299.36, 43.46, 1],
  ['nereid', NEPTUNE, 0xa49d96, 178.0, 5513900, 0.751, 296.8, 318.5, 5.1, 319.5, 360.133039, 7990.433, 9426.334, 7304.5, 0, 0, 0],
].map(([name, par, col, Rkm, akm, e, w, M, i, node, P, Paps, Pnode, ep, pra, pdec, frame]) =>
  ({ name: name[0].toUpperCase() + name.slice(1), par, col, Rkm, akm, e, w, M, i, node, P, Paps, Pnode, ep, pra, pdec, frame }));
const MOONMAP = ['moon', 'io', 'europa', 'ganymede', 'callisto', 'charon', 'phobos', null, null, 'rhea', 'iapetus', null, null, null, 'triton', null, null];
const PLMAP = ['mercury', 'venus', 'earth_daymap', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'ceres'];
const TMOON = NPL;
const RAMP = ' .:-=+*#%@';
// Voyager 1 as a 3D model, in metres. +z is the dish axis, which points at Earth. Surfaces are clouds of points
// with normals, shaded like the planets; booms and struts are lines drawn with / - | \ by their slope on screen.
const VOY_PTS = [], VOY_LINES = [];   // points: [x, y, z, nx, ny, nz, colour]; lines: [ax, ay, az, bx, by, bz, colour, brightness]
{
  const H = 0.1, pt = (p, n, c) => { const l = Math.hypot(n[0], n[1], n[2]); VOY_PTS.push(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, c); };
  const DISH = 0xe8dfd0, BUS = 0xc2a46a, RTG = 0x8f8780, PLAT = 0xb8afa6;
  const f = 1.8;   // dish: a paraboloid 3.7 m across, z = r^2 / 4f
  for (let r = H / 2; r < 1.85; r += H) for (let n = Math.ceil(TAU * r / H), k = 0; k < n; k++) {
    const a = TAU * k / n, x = r * Math.cos(a), y = r * Math.sin(a);
    pt([x, y, r * r / (4 * f)], [-x / (2 * f), -y / (2 * f), 1], DISH);
  }
  for (let r = H / 2; r < 0.2; r += H) for (let n = Math.ceil(TAU * r / H), k = 0; k < n; k++)   // subreflector
    pt([r * Math.cos(TAU * k / n), r * Math.sin(TAU * k / n), 1.05], [0, 0, -1], DISH);
  for (let k = 0; k < 40; k++) {   // the rim, as an outline
    const a0 = TAU * k / 40, a1 = TAU * (k + 1) / 40, z = 1.85 * 1.85 / (4 * f);
    VOY_LINES.push(1.85 * Math.cos(a0), 1.85 * Math.sin(a0), z, 1.85 * Math.cos(a1), 1.85 * Math.sin(a1), z, 0xf2ebe0, 0.9);
  }
  for (const a of [90, 210, 330]) { const c = Math.cos(a * D2R), sn = Math.sin(a * D2R); VOY_LINES.push(1.7 * c, 1.7 * sn, 0.4, 0, 0, 1.05, 0xb8ab9c, 0.6); }
  for (let i = 0; i < 10; i++) {   // the ten-sided bus behind the dish
    const a0 = TAU * i / 10, a1 = TAU * (i + 1) / 10, am = (a0 + a1) / 2;
    const p0 = [0.9 * Math.cos(a0), 0.9 * Math.sin(a0)], p1 = [0.9 * Math.cos(a1), 0.9 * Math.sin(a1)], w = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    for (let u = H / 2; u < w; u += H) for (let z = -0.55; z < -0.05; z += H)
      pt([p0[0] + (p1[0] - p0[0]) * u / w, p0[1] + (p1[1] - p0[1]) * u / w, z], [Math.cos(am), Math.sin(am), 0], BUS);
  }
  for (let r = H / 2; r < 0.85; r += H) for (let n = Math.ceil(TAU * r / H), k = 0; k < n; k++)
    pt([r * Math.cos(TAU * k / n), r * Math.sin(TAU * k / n), -0.55], [0, 0, -1], BUS);
  const cyl = (cx, cy, cz, len, rad, c) => {   // along x
    for (let x = -len / 2; x < len / 2; x += H) for (let n = Math.ceil(TAU * rad / H), k = 0; k < n; k++) {
      const a = TAU * k / n; pt([cx + x, cy + rad * Math.cos(a), cz + rad * Math.sin(a)], [0, Math.cos(a), Math.sin(a)], c);
    }
  };
  VOY_LINES.push(-0.9, 0, -0.3, -3.7, 0, -0.3, 0x8f877f, 0.55);   // RTG boom and the three generators
  for (const x of [-1.9, -2.6, -3.3]) cyl(x, 0, -0.3, 0.55, 0.2, RTG);
  VOY_LINES.push(0.9, 0, -0.3, 3.3, 0, -0.3, 0x8f877f, 0.55);   // science boom and the scan platform
  const dims = [[3.35, 3.85], [-0.2, 0.2], [-0.75, -0.15]];   // scan platform: a box, x/y/z extents
  for (let ax = 0; ax < 3; ax++) {
    for (const side of [0, 1]) {
      const fixed = dims[ax][side], o = [0, 1, 2].filter(i => i !== ax), n = [0, 0, 0]; n[ax] = side ? 1 : -1;
      for (let u = dims[o[0]][0]; u < dims[o[0]][1]; u += H) for (let v = dims[o[1]][0]; v < dims[o[1]][1]; v += H) {
        const p = [0, 0, 0]; p[ax] = fixed; p[o[0]] = u; p[o[1]] = v; pt(p, n, PLAT);
      }
    }
  }
  VOY_LINES.push(0, -0.9, -0.3, 0, -6, -0.3, 0x8f877f, 0.35);   // the magnetometer boom (13 m in reality; shortened)
}

// Voyager 1: heading (RA 17h13m, Dec +12.0, J2000; it hardly changes) and distance: one light-day (173.1 AU)
// around 2026-11-15, moving out at ~3.57 AU/year (NASA/JPL mission status figures, rounded).
const VOY_RA = 258.3 * D2R, VOY_DEC = 12.0 * D2R, VOY_D0 = Date.UTC(2026, 10, 15) / 86400000 + 2440587.5 - 2451545.0, VOY_R0 = 173.1, VOY_V = 3.57;

export function createSolar() {
  // ---- state ----
  const LIGHT = false, mono = false;   // the site is always dark; the light and mono looks stay as in solar.c
  let SCW = 7, SCH = 7, SCOLS = 0, SROWS = 0, SOX = 0, SOY = 0, bw = 0, bh = 0;
  // text (names, the status line) lives on its own grid of character cells, two dot rows tall, drawn over the dots
  let TCH = 14, TROWS = 0, tch = new Uint8Array(0), tcol = new Int32Array(0);
  let gch, gcol, gz;
  let d = 0, t = 0;                       // sim days since J2000; real seconds running
  let az = 0.6, el = 0.52, S = 1, cx = 0, cy = 0, Dcam = 1, zoom = 1, dmin = 2.5;   // dmin: nearest camera distance (bigger = flatter view)
  const cam = [0, 0, 0], from = [0, 0, 0], sunv = [0, 0, 0]; let fb = 1, glideDur = 0.9;
  let tgt = -1, spd = 8, anc = -1, flat = false, orbit = false, fe = false, msgT = 0, ancMsg = 0, idle = true;
  let sunr = SUNR;
  const hx = new Float64Array(NHIT), hy = new Float64Array(NHIT), hr = new Float64Array(NHIT), hz = new Float64Array(NHIT);
  const A = [], P = [], Mm = new Float64Array(NPL), aa = new Float64Array(NPL), spa = new Float64Array(NPL), woff = new Float64Array(NPL);
  for (let p = 0; p < NPL; p++) { A.push([0, 0, 0]); P.push([0, 0, 0]); }
  let spinit = false, dlast = 0, vcl = 0;
  let showStatus = false, statusLift = 0, ringSpin = 0, ringPhase = 0, transmit = 0;
  // page camera glide (added for the site)
  let ox = 0, oy = 0, g0 = null, g1 = null, ge = 1;
  let stc0 = 0, stc1 = 0;

  // distances are squeezed so the outer planets fit: r -> 0.45 + r^0.75 (the desktop version uses sqrt;
  // 0.75 sits halfway between that and true scale)
  const fa = a => (0.45 + Math.pow(a, 0.75)) / a;
  function mapSq(a, o) { const r = Math.sqrt(dot(a, a)), f = r > 1e-9 ? fa(r) : 0; o[0] = a[0] * f; o[1] = a[1] * f; o[2] = a[2] * f; return o; }
  function polev(p, o = [0, 0, 0]) { const l = POLE[p][0] * D2R, b = POLE[p][1] * D2R; o[0] = Math.cos(b) * Math.cos(l); o[1] = Math.cos(b) * Math.sin(l); o[2] = Math.sin(b); return o; }

  // ---- colours ----
  const BGC = () => (LIGHT ? 0xfff5ef : 0x0f0c0b);
  function cc(c) {
    const l = (0.3 * CR(c) + 0.59 * CG(c) + 0.11 * CB(c)) / 255;
    if (mono) return LIGHT ? lerpc(0x8a7d75, 0x2b211c, clamp(l * 1.1, 0, 1)) : lerpc(0x3a3330, 0xefe6df, clamp(l * 1.15, 0, 1));
    if (LIGHT) {
      const L = l * 255, r = L + (CR(c) - L) * 1.4, g = L + (CG(c) - L) * 1.4, b = L + (CB(c) - L) * 1.4;
      const k = (0.30 + 0.25 * l) * 255 / (L + 1);
      return RGB(clamp(r * k, 0, 255) | 0, clamp(g * k, 0, 255) | 0, clamp(b * k, 0, 255) | 0);
    }
    return c;
  }
  const fin = (c, v) => lerpc(BGC(), cc(c), clamp(0.25 + 0.75 * v, 0, 1));

  // ---- grid ----
  function put(c, r, ch, col, z) {
    if (c < 0 || c >= SCOLS || r < 0 || r >= SROWS) return;
    const i = r * SCOLS + c;
    if (z < gz[i]) return;
    gz[i] = z; gch[i] = ch; gcol[i] = col;
  }
  const cellx = sx => Math.floor((sx - SOX) / SCW), celly = sy => Math.floor((sy - SOY) / SCH);
  function text(c, r, s, col) {
    if (r < 0 || r >= TROWS) return;
    for (let k = 0; k < s.length; k++) if (c + k >= 0 && c + k < SCOLS) { tch[r * SCOLS + c + k] = s.charCodeAt(k); tcol[r * SCOLS + c + k] = col; }
  }
  const solidAt = (r, c) => gz[2 * r * SCOLS + c] >= SOLID / 2 || gz[(2 * r + 1) * SCOLS + c] >= SOLID / 2;

  // ---- camera ----
  function rot(w, v) {
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const x1 = w[0] * ca + w[1] * sa, y1 = -w[0] * sa + w[1] * ca;
    v[0] = x1; v[1] = y1 * se + w[2] * ce; v[2] = -y1 * ce + w[2] * se; return v;
  }
  function unrot(v, w) {
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const x1 = v[0], y1 = v[1] * se - v[2] * ce, z = v[1] * ce + v[2] * se;
    w[0] = x1 * ca - y1 * sa; w[1] = x1 * sa + y1 * ca; w[2] = z; return w;
  }
  const tmpd = [0, 0, 0];
  function view(w, v) { tmpd[0] = w[0] - cam[0]; tmpd[1] = w[1] - cam[1]; tmpd[2] = w[2] - cam[2]; return rot(tmpd, v); }
  let psx = 0, psy = 0;   // last projection
  function proj(v) {
    if (Dcam - v[2] < Dcam * 0.05) { psx = psy = -1e9; return 0; }
    const k = Dcam / (Dcam - v[2]);
    psx = cx + v[0] * S * k; psy = cy - v[1] * S * k; return k;
  }

  // ---- orbits ----
  function solveE(M, e) {
    M = rem(M, TAU);
    let E = e < 0.8 ? M + e * Math.sin(M) : M + 0.85 * e * (M >= 0 ? 1 : -1);
    for (let i = 0; i < 40; i++) { const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= dE; if (Math.abs(dE) < 1e-10) break; }
    return E;
  }
  function pos(a, e, I, w, O, E, o) {
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
    o[0] = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
    o[1] = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
    o[2] = (sw * sI) * xp + (cw * sI) * yp; return o;
  }
  function planet(p, dd, out) {
    const q = ELEM[p], T = dd / 36525;
    const a = q[0] + q[1] * T, e = q[2] + q[3] * T, I = (q[4] + q[5] * T) * D2R, L = (q[6] + q[7] * T) * D2R;
    const wb = (q[8] + q[9] * T) * D2R, O = (q[10] + q[11] * T) * D2R, M = rem(L - wb, TAU);
    pos(a, e, I, wb - O, O, solveE(M, e), out); Mm[p] = M; aa[p] = a;
  }

  // ---- asteroids ----
  const ast = []; let d0 = 0;
  const jupL = dd => (34.39644051 + 3034.74612775 * dd / 36525) * D2R;
  function asteroids() {
    const chs = "...........,'`:";
    ast.length = 0;
    while (ast.length < 480) {
      const a = 2.7 + gauss() * 0.2;
      if (Math.abs(a - 2.50) < 0.035 || Math.abs(a - 2.82) < 0.03 || Math.abs(a - 2.95) < 0.02 || a > 3.25 || a < 2.15) continue;
      ast.push({ a, e: 0.07 * frand(), I: Math.abs(gauss()) * 4 * D2R, O: frand() * TAU, w: frand() * TAU, M0: frand() * TAU, kind: 0 });
    }
    for (let k = 0; k < 240; k++) {
      const side = k & 1 ? 60 : -60, s = { a: 5.2 + gauss() * 0.06, e: 0.07 * frand(), I: Math.abs(gauss()) * 10 * D2R, O: frand() * TAU, w: frand() * TAU, kind: 1 };
      s.M0 = jupL(d) + (side + gauss() * 12) * D2R - s.O - s.w; ast.push(s);
    }
    for (let k = 0; k < 150; k++) {
      const s = { a: 3.97 + gauss() * 0.03, e: 0.14 + 0.1 * frand(), I: Math.abs(gauss()) * 6 * D2R, O: 0, kind: 2 };
      const Pd = TAU / (0.9856076686 * D2R / Math.pow(s.a, 1.5)), ph = frand();
      s.w = jupL(d - ph * Pd) + (120 * (k % 3) + gauss() * 10) * D2R; s.M0 = Math.PI + TAU * ph; ast.push(s);
    }
    for (const s of ast) { s.n = 0.9856076686 * D2R / Math.pow(s.a, 1.5); s.ch = chs.charCodeAt(rnd() % chs.length); s.f = fa(s.a); }
  }

  // ---- comets ----
  const com = [];
  function halley() {
    const c = { q: 0.58597811, e: 0.96714291, I: 162.26269 * D2R, O: 58.42008 * D2R, w: 111.33249 * D2R, Tp: 2446470.95891 - 2451545.0, life: 1e12, halley: true };
    c.a = c.q / (1 - c.e); c.n = 0.9856076686 * D2R / Math.pow(c.a, 1.5); com.length = 0; com.push(c);
  }
  function cometSpawn(dir) {
    if (com.length >= 4) return;
    const c = { q: 0.3 + 1.3 * frand(), e: 0.97 + 0.028 * frand(), I: Math.acos(1 - 2 * frand()), O: frand() * TAU, w: frand() * TAU, halley: false };
    const D = Math.sqrt(7.0 / c.q - 1);
    c.life = 27.4 * Math.pow(c.q, 1.5) * (D + D * D * D / 3);
    c.Tp = d + (dir >= 0 ? 1 : -1) * c.life; c.a = c.q / (1 - c.e); c.n = 0.9856076686 * D2R / Math.pow(c.a, 1.5); com.push(c);
  }
  const cometPos = (c, dd, o) => pos(c.a, c.e, c.I, c.w, c.O, solveE(c.n * (dd - c.Tp), c.e), o);

  // ---- stars ----
  let st = [];
  function starTint(c) {
    const tt = c === 'O' || c === 'B' ? 0xa9c1ff : c === 'A' ? 0xd8e2ff : c === 'F' ? 0xf4f1ea : c === 'G' ? 0xfff0d6 : c === 'K' ? 0xffd2a1 : c === 'M' ? 0xffb07a : 0xd6cdc6;
    return lerpc(0xd6cdc6, tt, 0.55);
  }
  function stars(buf) {
    st = [];
    const nreal = buf ? (buf.byteLength / 20) | 0 : 0, dv = buf ? new DataView(buf) : null;
    const L = [1.0, 0.9, 0.75, 0.5, 0.25, 0.05, -0.1, -0.2];
    for (let i = 0; i < nreal; i++) {
      const o = i * 20, m = dv.getFloat32(o + 12, true), cls = String.fromCharCode(dv.getUint8(o + 16));
      const mm = clamp(m + 1, 0, 6.999), k = mm | 0, l = L[k] + (L[k + 1] - L[k]) * (mm - k);
      st.push({ x: dv.getFloat32(o, true), y: dv.getFloat32(o + 4, true), z: dv.getFloat32(o + 8, true), b: (l + 0.12) / 0.7,
        ch: (m < 1.5 ? '*' : m < 3.0 ? '+' : '.').charCodeAt(0), col: starTint(cls), real: true, w: 0, ph: 0 });
    }
    const nuni = nreal ? 0 : 1100, NMW = 1500;
    const gp = [Math.cos(29.81 * D2R) * Math.cos(180.02 * D2R), Math.cos(29.81 * D2R) * Math.sin(180.02 * D2R), Math.sin(29.81 * D2R)];
    const gc = [Math.cos(-5.54 * D2R) * Math.cos(266.84 * D2R), Math.cos(-5.54 * D2R) * Math.sin(266.84 * D2R), Math.sin(-5.54 * D2R)];
    const k0 = dot(gc, gp), u = norm([gc[0] - k0 * gp[0], gc[1] - k0 * gp[1], gc[2] - k0 * gp[2]]), v = cross(gp, u);
    for (let i = 0; i < nuni + NMW; i++) {
      const s = { col: 0xd6cdc6, real: false, ph: frand() * 6.28, w: nreal ? 0 : 0.5 + 2 * frand() }; let dd;
      if (i < nuni) {
        const zz = 1 - 2 * frand(), th = frand() * TAU, r = Math.sqrt(1 - zz * zz);
        dd = [r * Math.cos(th), r * Math.sin(th), zz]; s.b = Math.pow(frand(), 3);
      } else {
        const l = frand() * TAU, wdt = 0.07 + 0.12 * Math.pow(0.5 + 0.5 * Math.cos(l), 2), b = gauss() * wdt;
        dd = [0, 1, 2].map(k => Math.cos(b) * (Math.cos(l) * u[k] + Math.sin(l) * v[k]) + Math.sin(b) * gp[k]);
        s.b = Math.pow(frand(), 5) * (nreal ? 0.45 : 0.8);
      }
      s.x = dd[0]; s.y = dd[1]; s.z = dd[2];
      s.ch = (s.b > 0.85 ? '*' : s.b > 0.6 ? '+' : rnd() % 5 === 0 ? "'" : '.').charCodeAt(0);
      st.push(s);
    }
  }

  // ---- sun spots ----
  const spot = [];
  function spotNew(i) { spot[i] = [(frand() < 0.5 ? -1 : 1) * (6 + 24 * frand()) * D2R, frand() * TAU, 0.05 + 0.08 * frand(), d + 20 * frand()]; }

  // ---- moons ----
  function eq2ecl(q, o) { const e = 23.4392911 * D2R; o[0] = q[0]; o[1] = q[1] * Math.cos(e) + q[2] * Math.sin(e); o[2] = -q[1] * Math.sin(e) + q[2] * Math.cos(e); return o; }
  function mrad(k) {
    if (k === 0) return RAD[EARTH] * 0.27;
    if (k === 5) return RAD[PLUTO] * 0.51;
    return Math.max(0.0396 * Math.pow(MD[k].Rkm / 2634.1, 0.6), 0.0015);
  }
  const moonFrames = MD.map(m => {
    if (!m.frame) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const pq = [Math.cos(m.pdec * D2R) * Math.cos(m.pra * D2R), Math.cos(m.pdec * D2R) * Math.sin(m.pra * D2R), Math.sin(m.pdec * D2R)];
    const xq = norm([-pq[1], pq[0], 0]), yq = cross(pq, xq);
    return [eq2ecl(xq, [0, 0, 0]), eq2ecl(yq, [0, 0, 0]), eq2ecl(pq, [0, 0, 0])];
  });
  function moonw(k, w, pole) {   // returns spin
    const Pp = P[MD[k].par];
    pole[0] = pole[1] = 0; pole[2] = 1;
    if (k === 0) {
      const M_ = (134.963 + 13.064993 * d) * D2R, F_ = (93.272 + 13.229350 * d) * D2R;
      const lam = (218.316 + 13.176396 * d) * D2R + 6.289 * D2R * Math.sin(M_), bet = 5.128 * D2R * Math.sin(F_), rr = RAD[EARTH] * 2.6;
      w[0] = Pp[0] + rr * Math.cos(bet) * Math.cos(lam); w[1] = Pp[1] + rr * Math.cos(bet) * Math.sin(lam); w[2] = Pp[2] + rr * Math.sin(bet);
      return (218.316 + 13.176396 * d) * D2R + Math.PI;
    }
    if (k === 5) {
      polev(PLUTO, pole);
      const pd = pole[0], e1 = norm([1 - pd * pole[0], -pd * pole[1], -pd * pole[2]]), e2 = cross(pole, e1);
      const sp = spa[PLUTO], r_ = RAD[PLUTO] * 3.2;
      for (let i = 0; i < 3; i++) w[i] = Pp[i] + r_ * (e1[i] * Math.cos(sp) + e2[i] * Math.sin(sp));
      return sp + Math.PI;
    }
    const m = MD[k], [X, Y, Z] = moonFrames[k];
    const tt = d - m.ep, yr = tt / 365.25, ci = Math.cos(m.i * D2R);
    const wp = m.w + (m.Paps > 0 ? 360 * yr / m.Paps : 0);
    const nd = m.node - (m.Pnode > 0 ? 360 * yr / m.Pnode : 0) * (ci >= 0 ? 1 : -1);
    const M = (m.M + 360 * tt / m.P) * D2R, o = pos(1, m.e, m.i * D2R, wp * D2R, nd * D2R, solveE(M, m.e), [0, 0, 0]);
    const rl = Math.sqrt(dot(o, o)), rel = [0, 1, 2].map(i => (o[0] * X[i] + o[1] * Y[i] + o[2] * Z[i]) / rl);
    const dist = RAD[m.par] * (1.3 + 0.35 * Math.sqrt(rl * m.akm / PKM[m.par]));
    for (let i = 0; i < 3; i++) w[i] = Pp[i] + dist * rel[i];
    const hn = [Math.sin(nd * D2R) * Math.sin(m.i * D2R), -Math.cos(nd * D2R) * Math.sin(m.i * D2R), ci];
    for (let i = 0; i < 3; i++) pole[i] = (hn[0] * X[i] + hn[1] * Y[i] + hn[2] * Z[i]) * (ci >= 0 ? 1 : -1);
    norm(pole);
    const pd = pole[0], e1 = norm([1 - pd * pole[0], -pd * pole[1], -pd * pole[2]]), e2 = cross(pole, e1), inn = [-rel[0], -rel[1], -rel[2]];
    return Math.atan2(dot(inn, e2), dot(inn, e1));
  }

  // ---- Voyager 1 ----
  function voyAU(o) {
    const r = VOY_R0 + VOY_V * (d - VOY_D0) / 365.25, q = [Math.cos(VOY_DEC) * Math.cos(VOY_RA), Math.cos(VOY_DEC) * Math.sin(VOY_RA), Math.sin(VOY_DEC)];
    eq2ecl(q, o); o[0] *= r; o[1] *= r; o[2] *= r; return o;
  }
  const voyW = o => mapSq(voyAU([0, 0, 0]), o);

  // ---- textures ----
  const txb = new Array(NPL + NMOON).fill(null);
  let txClouds = null, txNight = null, ringP = null, txwant = 1e9;
  function txFromImage(data, w, h, ch) {   // RGBA ImageData bytes -> ch-channel levels
    const lv0 = new Uint8Array(w * h * ch);
    for (let i = 0, j = 0; i < w * h; i++, j += 4) for (let c = 0; c < ch; c++) lv0[i * ch + c] = data[j + c];
    const m = { w, h, ch, lv: [lv0] };
    while (m.lv.length < 8 && (w >> m.lv.length) >= 8) {
      const n = m.lv.length, pw = w >> (n - 1), lw = w >> n, lh = h >> n, s = m.lv[n - 1], dst = new Uint8Array(lw * lh * ch);
      for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) for (let c = 0; c < ch; c++)
        dst[(y * lw + x) * ch + c] = (s[((2 * y) * pw + 2 * x) * ch + c] + s[((2 * y) * pw + 2 * x + 1) * ch + c] + s[((2 * y + 1) * pw + 2 * x) * ch + c] + s[((2 * y + 1) * pw + 2 * x + 1) * ch + c] + 2) >> 2;
      m.lv.push(dst);
    }
    m.nl = m.lv.length; return m;
  }
  const txo = [0, 0, 0];
  function txGet(m, lon, lat) {   // bilinear, 0..255, into txo
    let l = 0; while (l < m.nl - 1 && (m.w >> (l + 1)) >= txwant) l++;
    const w = m.w >> l, h = m.h >> l, ch = m.ch, dd = m.lv[l];
    const u = (rem(lon, TAU) / TAU + 0.5) * w - 0.5, v = (0.5 - lat / Math.PI) * h - 0.5;
    let x0 = Math.floor(u), y0 = Math.floor(v); const fx = u - x0, fy = v - y0;
    const x1 = ((x0 + 1) % w + w) % w; x0 = (x0 % w + w) % w;
    const y1 = clamp(y0 + 1, 0, h - 1); y0 = clamp(y0, 0, h - 1);
    for (let c = 0; c < ch; c++) {
      const a = dd[(y0 * w + x0) * ch + c] * (1 - fx) + dd[(y0 * w + x1) * ch + c] * fx;
      const b = dd[(y1 * w + x0) * ch + c] * (1 - fx) + dd[(y1 * w + x1) * ch + c] * fx;
      txo[c] = a + (b - a) * fy;
    }
    return txo;
  }
  let scol = 0, salb = 1, sglow = 0;   // surface sample results
  function txSplit(c) {
    const mx = Math.max(c[0], c[1], c[2]) + 1, lum = (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255, k = 240 / mx;
    scol = RGB(clamp(c[0] * k, 0, 255) | 0, clamp(c[1] * k, 0, 255) | 0, clamp(c[2] * k, 0, 255) | 0);
    salb = 0.4 + 0.6 * Math.sqrt(clamp(lum, 0, 1));
  }
  function jupShift() {
    const L2 = 91 + 1.75 / 30.44 * (d - 9647.5), grs = (43.3 - 284.95) + (870.27 - 870.536) * d - L2;
    return (-48 - grs) * D2R;
  }
  function tex(p, qx, qy, qz, lat, lon) {   // in: scol = body colour. out: scol, salb, sglow
    salb = 1; sglow = 0; let n;
    if (p !== EARTH && txb[p]) {
      if (p === JUPITER) lon += jupShift();
      if (p === VENUS) lon -= vcl;
      txSplit(txGet(txb[p], lon, lat));
      if (p === URANUS && lat > 60 * D2R) { const k = clamp((lat - 60 * D2R) / (15 * D2R), 0, 1); scol = lerpc(scol, 0xe6f4f2, 0.5 * k); salb += (1 - salb) * 0.6 * k; }
      return;
    }
    if (p >= NPL) return;
    switch (p) {
      case MERCURY: salb = 0.7 + 0.3 * fbm(qx * 4, qy * 4, qz * 4); break;
      case VENUS: salb = 0.85 + 0.15 * Math.sin(lat * 7 + 2 * noise(qx * 2, qy * 2, qz * 2)); break;
      case EARTH:
        if (txb[EARTH]) {
          txSplit(txGet(txb[EARTH], lon, lat));
          if (txClouds) {
            const cl = clamp((txGet(txClouds, lon + t * 0.01, lat)[0] / 255 - 0.15) * 1.4, 0, 1);
            scol = lerpc(scol, 0xf4f1ee, cl * 0.85); salb += (1 - salb) * cl;
          }
          if (txNight) sglow = txGet(txNight, lon, lat)[0] / 255;
          break;
        }
        n = fbm(qx * 1.7 + 3, qy * 1.7, qz * 1.7);
        if (Math.abs(lat) > 1.15 + 0.15 * n) { scol = 0xe8e2dc; salb = 1; }
        else if (n > 0.56) { scol = n > 0.66 ? 0x9a8a62 : 0x7d8a5a; salb = 0.95; }
        else salb = 0.75;
        break;
      case MARS:
        n = fbm(qx * 2.5, qy * 2.5 + 5, qz * 2.5);
        if (Math.abs(lat) > 1.3) scol = 0xe8e2dc; else if (n > 0.58) { scol = 0x7e3a26; salb = 0.8; }
        break;
      case JUPITER: {
        const b = Math.sin(lat * 11 + 0.7 * noise(qx * 3, qy * 3, qz * 3));
        scol = lerpc(0xd8c3aa, 0x9a7356, 0.5 + 0.5 * b); salb = 0.92 + 0.08 * b;
        if (qx * Math.cos(-22 * D2R) + qz * Math.sin(-22 * D2R) > Math.cos(0.2)) { scol = 0xb5583c; salb = 1; }
        break;
      }
      case SATURN: { const b = Math.sin(lat * 9); scol = lerpc(0xdcc898, 0xb39b6c, 0.5 + 0.5 * b); salb = 0.9 + 0.1 * b; break; }
      case PLUTO: {
        const hl = rem(lon - Math.PI, TAU) / 0.62, hb = (lat - 25 * D2R) / 0.55, hX = hl, hY = -hb + 0.35;
        const hc = Math.pow(hX * hX + hY * hY - 1, 3) - hX * hX * hY * hY * hY;
        n = fbm(qx * 3, qy * 3 + 2, qz * 3);
        const rl = rem(lon, TAU);
        if (hc <= 0) { scol = 0xf4ece2; salb = 1; }
        else if (Math.abs(lat) < 20 * D2R && rl > -1.9 && rl < 1.2 && n > 0.42) { scol = 0x6e3a2a; salb = 0.55; }
        else { scol = lerpc(0xc9a585, 0xe6d3bd, n); salb = 0.75 + 0.2 * n; }
        break;
      }
      case URANUS: salb = 0.92 + 0.08 * Math.sin(lat * 5); break;
      case NEPTUNE:
        salb = 0.9 + 0.1 * Math.sin(lat * 6);
        if (qx * Math.cos(-20 * D2R) + qz * Math.sin(-20 * D2R) > Math.cos(0.22)) salb = 0.55;
        break;
    }
  }

  // ---- drawing ----
  const rampc = v => (v <= 0.02 ? 32 : RAMP.charCodeAt(1 + (clamp(v * 8.99, 0, 8) | 0)));
  const Pv = [0, 0, 0], E1 = [0, 0, 0], E2 = [0, 0, 0], Lv = [0, 0, 0];
  // GPU shading: per sphere SLOT floats (see render-gl.js); the dots it covers get character 1 and the slot number
  const SLOT = 24, MAXSLOT = 64, slots = new Float32Array(SLOT * MAXSLOT);
  let gpu = false, nslot = 0;
  const onGpu = new Uint8Array(NPL + NMOON + 2);   // which map layers the renderer has
  function sphere(v, R, polew, spin, p, col, hit) {
    const k = proj(v); if (k <= 0) return;
    const sx = psx, sy = psy, rp = R * S * k;
    if (hit >= 0) { hx[hit] = sx; hy[hit] = sy; hr[hit] = rp; hz[hit] = v[2]; }
    if (sx + rp < 0 || sx - rp > bw || sy + rp < 0 || sy - rp > bh) return;
    Lv[0] = sunv[0] - v[0]; Lv[1] = sunv[1] - v[1]; Lv[2] = sunv[2] - v[2]; norm(Lv);
    if (rp < SCW * 0.75) {
      const f = flat ? 1 : 0.65 + 0.35 * Lv[2];
      const ch = f > 0.7 ? (rp > SCW * 0.6 ? 'O' : 'o') : f > 0.3 ? 'o' : f > 0.1 ? (Lv[0] > 0 ? ')' : '(') : '.';
      put(cellx(sx), celly(sy), ch.charCodeAt(0), fin(col, 0.6 + 0.4 * f), SOLID + v[2] + R);
      return;
    }
    rot(polew, Pv);
    const pd = polew[0], e1w = norm([1 - pd * polew[0], -pd * polew[1], -pd * polew[2]]);
    rot(e1w, E1); cross(Pv, E1, E2);
    txwant = 4 * rp / SCW;
    const c0 = clamp(cellx(sx - rp), 0, SCOLS - 1), c1 = clamp(cellx(sx + rp), 0, SCOLS - 1);
    const r0 = clamp(celly(sy - rp), 0, SROWS - 1), r1 = clamp(celly(sy + rp), 0, SROWS - 1);
    let any = false;
    if (gpu && nslot < MAXSLOT) {   // the GPU shades it: hand over the sphere, mark its dots with the slot and depth
      const sl = nslot++, o = SLOT * sl, tx = p >= 0 && onGpu[p] ? p : -1;
      const off = p === JUPITER ? jupShift() : p === VENUS ? -vcl : 0;
      slots.set([sx, sy, rp, (flat ? 1 : 0) | (onGpu[NPL + NMOON] ? 2 : 0) | (onGpu[NPL + NMOON + 1] ? 4 : 0),
        Lv[0], Lv[1], Lv[2], tx, Pv[0], Pv[1], Pv[2], spin - off, E1[0], E1[1], E1[2], p,
        E2[0], E2[1], E2[2], txwant, CR(col) / 255, CG(col) / 255, CB(col) / 255, t * 0.01], o);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const dx = (SOX + (c + 0.5) * SCW - sx) / rp, dy = (sy - (SOY + (r + 0.5) * SCH)) / rp, d2 = dx * dx + dy * dy;
        if (d2 > 1) continue;
        put(c, r, 1, sl, SOLID + v[2] + Math.sqrt(1 - d2) * R); any = true;
      }
      if (!any) put(cellx(sx), celly(sy), 111, fin(col, 0.6), SOLID + v[2] + R);
      return;
    }
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const dx = (SOX + (c + 0.5) * SCW - sx) / rp, dy = (sy - (SOY + (r + 0.5) * SCH)) / rp, d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2);
      const b = flat ? 0.9 : dx * Lv[0] + dy * Lv[1] + nz * Lv[2];
      scol = col; salb = 1; sglow = 0;
      if (p >= 0) {
        const lat = Math.asin(clamp(dx * Pv[0] + dy * Pv[1] + nz * Pv[2], -1, 1));
        const lon = Math.atan2(dx * E2[0] + dy * E2[1] + nz * E2[2], dx * E1[0] + dy * E1[1] + nz * E1[2]) - spin;
        const cl = Math.cos(lat);
        tex(p, cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat), lat, lon);
      }
      any = true;
      const z = SOLID + v[2] + nz * R;
      let day = flat ? 1 : clamp((b + 0.15) / 0.3, 0, 1); day = day * day * (3 - 2 * day);
      const lv = Math.pow(clamp(b, 0, 1), 0.6), val = ((1 - day) * 0.4 + day * (0.4 + 0.6 * lv)) * salb;
      if (day < 0.5 && sglow > 0.18) put(c, r, (sglow > 0.55 ? '*' : sglow > 0.32 ? ':' : '.').charCodeAt(0), fin(0xffc27a, 0.25 + 0.75 * sglow), z);
      else put(c, r, rampc(0.15 + 0.85 * val), fin(scol, 0.3 + 0.7 * Math.pow(val, 0.8)), z);
    }
    if (!any) put(cellx(sx), celly(sy), 111, fin(col, 0.6), SOLID + v[2] + R);
  }

  const SUN_DK = [0x4a1407, 0x81210e, 0xa53c27, 0xff775c, 0xffb59a, 0xffe6d6], SUN_LT = [0xf3d2c6, 0xe09a85, 0xa53c27, 0x81210e, 0x5e1708, 0x3d0f05];
  function drawSun() {
    const stp = LIGHT ? SUN_LT : SUN_DK, k = proj(sunv); if (k <= 0) return;
    const sx = psx, sy = psy, Rs = sunr * S * k, Rc = 2.3 * Rs;
    if (sx + Rc < 0 || sx - Rc > bw || sy + Rc < 0 || sy - Rc > bh) return;
    if (Rs < SCW * 0.75) { put(cellx(sx), celly(sy), 64, ramp(stp, 0.8), SOLID + sunv[2] + sunr); return; }
    const spin = d * TAU / 25.4, Ps = rot([0, 0, 1], [0, 0, 0]), E1s = rot([1, 0, 0], [0, 0, 0]), E2s = cross(Ps, E1s);
    for (let i = 0; i < 5; i++) if (Math.abs(d - spot[i][3]) > 30) spotNew(i);
    const sv = spot.map(s => [Math.cos(s[0]) * Math.cos(s[1]), Math.cos(s[0]) * Math.sin(s[1]), Math.sin(s[0]), s[2] * clamp(1 - Math.abs(Math.abs(d - s[3]) - 15) / 15, 0, 1)]);
    const c0 = clamp(cellx(sx - Rc), 0, SCOLS - 1), c1 = clamp(cellx(sx + Rc), 0, SCOLS - 1);
    const r0 = clamp(celly(sy - Rc), 0, SROWS - 1), r1 = clamp(celly(sy + Rc), 0, SROWS - 1);
    const cr = " .`'-:~=*";
    const cfade = clamp(2 - Rs / Math.min(bw, bh), 0, 1);   // zoomed in on a planet, the Sun dwarfs the screen: no corona haze
    if (gpu && nslot < MAXSLOT - 1) {   // the GPU shades it: disk and spots in one slot, the five spots in the next
      const sl = nslot; nslot += 2;
      slots.set([sx, sy, Rs, cfade, 0, 0, 0, -1, Ps[0], Ps[1], Ps[2], spin, E1s[0], E1s[1], E1s[2], -1, E2s[0], E2s[1], E2s[2], t, 0, 0, 0, 0], SLOT * sl);
      slots.set(sv.flat(), SLOT * (sl + 1));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const dx = (SOX + (c + 0.5) * SCW - sx) / Rs, dy = (sy - (SOY + (r + 0.5) * SCH)) / Rs, d2 = dx * dx + dy * dy;
        if (d2 < 1) put(c, r, 1, sl, SOLID + sunv[2] + Math.sqrt(1 - d2) * sunr);
        else if (d2 < 2.3 * 2.3 && cfade > 0) put(c, r, 2, sl, sunv[2] - 2 * sunr);
      }
      return;
    }
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const dx = (SOX + (c + 0.5) * SCW - sx) / Rs, dy = (sy - (SOY + (r + 0.5) * SCH)) / Rs, dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < 1) {
        const nz = Math.sqrt(1 - dd * dd);
        const lat = Math.asin(clamp(dx * Ps[0] + dy * Ps[1] + nz * Ps[2], -1, 1));
        const lon = Math.atan2(dx * E2s[0] + dy * E2s[1] + nz * E2s[2], dx * E1s[0] + dy * E1s[1] + nz * E1s[2]) - spin;
        const q0 = Math.cos(lat) * Math.cos(lon), q1 = Math.cos(lat) * Math.sin(lon), q2 = Math.sin(lat);
        const g = fbm(q0 * 5 + t * 0.15, q1 * 5, q2 * 5 - t * 0.1);
        let v = (0.45 + 0.55 * nz) * (0.75 + 0.35 * g);
        for (const s of sv) {
          if (s[3] <= 0) continue;
          const ang = Math.acos(clamp(q0 * s[0] + q1 * s[1] + q2 * s[2], -1, 1));
          if (ang < s[3]) v *= 0.25 + 0.6 * ang / s[3];
        }
        v = clamp(v, 0, 1);
        put(c, r, RAMP.charCodeAt(3 + (clamp(v * 6.99, 0, 6) | 0)), ramp(stp, 0.25 + 0.75 * v), SOLID + sunv[2] + nz * sunr);
      } else if (dd < 2.3) {
        const th = Math.atan2(dy, dx);
        const s = noise(Math.cos(th) * 2.2 + 11, Math.sin(th) * 2.2, t * 0.06) * 0.7 + noise(Math.cos(th) * 6, Math.sin(th) * 6, t * 0.15 + 4) * 0.3;
        const I = Math.pow(s, 2.2) * Math.exp(-(dd - 1) * 2.4) * 1.6 * cfade;
        if (I < 0.06) continue;
        put(c, r, cr.charCodeAt(clamp(I * 9, 1, 8) | 0), lerpc(BGC(), ramp(stp, 0.1 + 0.5 * I), clamp(0.35 + I, 0, 1)), sunv[2] - 2 * sunr);
      }
    }
  }

  const pv = [0, 0, 0];
  function point(w, ch, col, bias) {
    view(w, pv); if (proj(pv) <= 0) return;
    put(cellx(psx), celly(psy), ch, col, pv[2] + bias);
  }

  let rc = 0;
  function ringb(rr) {
    rc = 0xcdb894;
    if (rr < 1.24 || rr > 2.27) return 0;
    if (!ringP) return rr < 1.53 ? 0.3 : rr < 1.95 ? 1 : rr < 2.03 ? 0 : 0.65;
    const i = clamp((rr - 1.24) / (2.27 - 1.24) * 511, 0, 511) | 0;
    txSplit([ringP[i * 4], ringP[i * 4 + 1], ringP[i * 4 + 2]]); rc = scol;
    return clamp(ringP[i * 4 + 3] / 255 * 1.3, 0, 1);
  }
  function rings() {
    const pw = [Math.cos(61.9 * D2R) * Math.cos(79.5 * D2R), Math.cos(61.9 * D2R) * Math.sin(79.5 * D2R), Math.sin(61.9 * D2R)];
    const u = norm(cross([0, 0, 1], pw)), w = cross(pw, u);
    const Sp = P[SATURN], R = RAD[SATURN], sun = norm([-Sp[0], -Sp[1], -Sp[2]]);
    const camw = unrot([0, 0, 1], [0, 0, 0]);
    const lit = (dot(pw, sun) > 0) === (dot(pw, camw) > 0) ? 1 : 0.4;
    const vs = view(Sp, [0, 0, 0]), k = proj(vs); if (k <= 0) return;
    const sx = psx, sy = psy, pr = S * k, Ro = 2.27 * R * pr;
    if (Ro < SCW || sx + Ro < 0 || sx - Ro > bw || sy + Ro < 0 || sy - Ro > bh) return;
    const N = rot(pw, [0, 0, 0]), o = [0, 0, 0], ow = [0, 0, 0];
    if (Math.abs(N[2]) > 0.12) {
      const c0 = clamp(cellx(sx - Ro), 0, SCOLS - 1), c1 = clamp(cellx(sx + Ro), 0, SCOLS - 1);
      const r0 = clamp(celly(sy - Ro), 0, SROWS - 1), r1 = clamp(celly(sy + Ro), 0, SROWS - 1);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        o[0] = (SOX + (c + 0.5) * SCW - sx) / pr; o[1] = (sy - (SOY + (r + 0.5) * SCH)) / pr;
        o[2] = -(N[0] * o[0] + N[1] * o[1]) / N[2];
        const rr = Math.sqrt(dot(o, o)) / R;
        let b = ringb(rr) * lit; if (b <= 0) continue;
        unrot(o, ow);
        if (ringSpin > 0) {   // music playing: clumps in the rings go round
          const ang = Math.atan2(dot(ow, w), dot(ow, u)) - ringPhase;
          b *= 1 - ringSpin * 0.45 * noise(Math.cos(ang) * 4 + 9, Math.sin(ang) * 4, rr * 14);
        }
        const along = dot(ow, sun);
        const p0 = ow[0] - along * sun[0], p1 = ow[1] - along * sun[1], p2 = ow[2] - along * sun[2];
        if (along < 0 && p0 * p0 + p1 * p1 + p2 * p2 < R * R) b *= 0.4;
        put(c, r, (b < 0.3 ? '.' : b < 0.8 ? '-' : '=').charCodeAt(0), fin(rc, 0.2 + b * 0.8), SOLID + vs[2] + o[2]);
      }
      return;
    }
    const nth = clamp((TAU * Ro / 3) | 0, 120, 3000), off = [0, 0, 0], p = [0, 0, 0];
    for (let ri = 0; ri < 8; ri++) {
      const rr = 1.24 + (2.27 - 1.24) * (ri + 0.5) / 8, br = ringb(rr) * lit; if (br <= 0) continue;
      const rcol = rc;
      for (let tt = 0; tt < nth; tt++) {
        const th = TAU * tt / nth;
        for (let i = 0; i < 3; i++) { off[i] = (u[i] * Math.cos(th) + w[i] * Math.sin(th)) * rr * R; p[i] = Sp[i] + off[i]; }
        let b = br; const along = dot(off, sun);
        const q0 = off[0] - along * sun[0], q1 = off[1] - along * sun[1], q2 = off[2] - along * sun[2];
        if (along < 0 && q0 * q0 + q1 * q1 + q2 * q2 < R * R) b *= 0.12;
        point(p, (b < 0.3 ? '.' : b < 0.8 ? '-' : '=').charCodeAt(0), fin(rcol, 0.2 + b * 0.8), SOLID);
      }
    }
  }

  function cometDraw(ci) {
    const c = com[ci], au = cometPos(c, d, [0, 0, 0]), au2 = cometPos(c, d + 1, [0, 0, 0]);
    const r = Math.sqrt(dot(au, au)); let act = clamp((5.0 - r) / 4.0, 0, 1); act *= act;
    const hd = mapSq(au, [0, 0, 0]), v = view(hd, [0, 0, 0]);
    if (proj(v) > 0) { hx[NPL + ci] = psx; hy[NPL + ci] = psy; hr[NPL + ci] = 0; }
    point(hd, (act > 0.3 ? '@' : act > 0.05 ? '*' : '.').charCodeAt(0), fin(0xf2e6dc, 0.3 + 0.7 * act + (c.halley ? 0.1 : 0)), SOLID + 0.001);
    if (act < 0.02) return;
    const u = [au[0] / r, au[1] / r, au[2] / r], vel = norm([au2[0] - au[0], au2[1] - au[1], au2[2] - au[2]]);
    const L = clamp(4.0 / r, 0.8, 6.0) * act, tr = ' .-~:=#', p = [0, 0, 0], m_ = [0, 0, 0];
    for (let s = 1; s <= 60; s++) {
      const f = s / 60, I = act * Math.pow(1 - f, 0.8);
      for (let i = 0; i < 3; i++) p[i] = au[i] + u[i] * L * f;
      point(mapSq(p, m_), tr.charCodeAt(clamp(I * 6.99, 1, 6) | 0), fin(0x8fb3c9, 0.2 + I), SOLID / 2);
      for (let i = 0; i < 3; i++) p[i] = au[i] + (u[i] * 0.8 - vel[i] * 0.45 * f) * L * f;
      point(mapSq(p, m_), tr.charCodeAt(clamp(I * 0.8 * 6.99, 1, 6) | 0), fin(0xd8c49a, 0.15 + I * 0.8), SOLID / 2);
    }
  }

  function tagAt(sx, sy, up, nm, col, strict) {   // a name one row above (else below, if strict) without touching another tag
    const len = nm.length, c0 = cellx(sx) - (len >> 1), trow = y => Math.floor((y - SOY) / TCH);
    const rows = strict ? [trow(sy - up) - 1, trow(sy + up) + 1] : [trow(sy - up) - 1];
    for (const r of rows) {
      let bad = r < 0 || r >= TROWS - 3;
      for (let c = c0 - 1; c <= c0 + len && !bad; c++) {
        if (c < 0 || c >= SCOLS) { if (strict && c >= c0 && c < c0 + len) bad = true; continue; }
        if (tch[r * SCOLS + c] > 32 || (strict && c >= c0 && c < c0 + len && solidAt(r, c))) bad = true;
      }
      if (bad) continue;
      for (let k = 0; k < len; k++) {
        const c = c0 + k;
        if (c < 0 || c >= SCOLS || solidAt(r, c)) continue;
        tch[r * SCOLS + c] = nm.charCodeAt(k); tcol[r * SCOLS + c] = col;
      }
      return;
    }
  }

  const lineChar = (dx, dy) => {   // the glyph for a line going (dx, dy) px on screen
    const a = rem(Math.atan2(-dy / SCH, dx / SCW), Math.PI), d = Math.abs(a) * 180 / Math.PI;
    return d < 22.5 || d > 157.5 ? 45 : d > 67.5 && d < 112.5 ? 124 : a > 0 ? 47 : 92;
  };
  function drawVoyager() {
    const w = voyW([0, 0, 0]), v = view(w, [0, 0, 0]), k = proj(v); if (k <= 0) return;
    const sx = psx, sy = psy; hx[VOY] = sx; hy[VOY] = sy; hr[VOY] = 0; hz[VOY] = v[2];
    if (!(tgt === 300 && fb > 0.85)) { point(w, 43, fin(0xd9cbb4, 0.75), SOLID); return; }
    // model axes in the ecliptic frame: z toward Earth (the Sun, from here), x along the booms
    const az_ = norm([-w[0], -w[1], -w[2]]), ax_ = norm(cross(az_, [0, 0, 1])), ay_ = cross(az_, ax_);
    const X = rot(ax_, [0, 0, 0]), Y = rot(ay_, [0, 0, 0]), Z = rot(az_, [0, 0, 0]);   // model axes as seen by the camera
    const L = norm([sunv[0] - v[0], sunv[1] - v[1], sunv[2] - v[2]]);
    const m = Math.max(Math.min(bw, bh) * 0.055, 20 * SCW / 3.7);   // px per metre: the dish is at least 20 cells across
    const zb = SOLID + v[2] + 1;
    for (let i = 0; i < VOY_PTS.length; i += 7) {
      const px = VOY_PTS[i], py = VOY_PTS[i + 1], pz = VOY_PTS[i + 2];
      const qx = px * X[0] + py * Y[0] + pz * Z[0], qy = px * X[1] + py * Y[1] + pz * Z[1], qz = px * X[2] + py * Y[2] + pz * Z[2];
      let nx = VOY_PTS[i + 3] * X[0] + VOY_PTS[i + 4] * Y[0] + VOY_PTS[i + 5] * Z[0];
      let ny = VOY_PTS[i + 3] * X[1] + VOY_PTS[i + 4] * Y[1] + VOY_PTS[i + 5] * Z[1];
      let nz = VOY_PTS[i + 3] * X[2] + VOY_PTS[i + 4] * Y[2] + VOY_PTS[i + 5] * Z[2];
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }   // thin surfaces: shade the side we see
      const lit = Math.pow(clamp(nx * L[0] + ny * L[1] + nz * L[2], 0, 1), 0.7);
      // the dish faces the Sun, so light alone leaves it flat: darken toward the rim so the bowl reads
      const val = VOY_PTS[i + 6] === 0xe8dfd0 ? (0.25 + 0.45 * lit) * (1 - 0.55 * Math.hypot(px, py) / 1.85) + 0.1 : 0.25 + 0.6 * lit;
      put(cellx(sx + qx * m), celly(sy - qy * m), rampc(0.1 + 0.8 * val), fin(VOY_PTS[i + 6], 0.3 + 0.7 * val), zb + qz * 0.01);
    }
    for (let i = 0; i < VOY_LINES.length; i += 8) {
      const p0 = [0, 1, 2].map(j => VOY_LINES[i] * X[j] + VOY_LINES[i + 1] * Y[j] + VOY_LINES[i + 2] * Z[j]);
      const p1 = [0, 1, 2].map(j => VOY_LINES[i + 3] * X[j] + VOY_LINES[i + 4] * Y[j] + VOY_LINES[i + 5] * Z[j]);
      const dx = (p1[0] - p0[0]) * m, dy = -(p1[1] - p0[1]) * m, ch = lineChar(dx, dy), col = fin(VOY_LINES[i + 6], VOY_LINES[i + 7]);
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx) / SCW, Math.abs(dy) / SCH)));
      for (let s2 = 0; s2 <= n; s2++) {
        const f = s2 / n;
        put(cellx(sx + p0[0] * m + dx * f), celly(sy - p0[1] * m + dy * f), ch, col, zb + (p0[2] + (p1[2] - p0[2]) * f) * 0.01 - 0.001);
      }
    }
    hr[VOY] = 1.85 * m;
    if (transmit <= 0) return;
    // radio pulses from the dish to the Sun: arcs that widen as they go, like a wavefront
    const ox_ = sx + Z[0] * 0.8 * m, oy_ = sy - Z[1] * 0.8 * m;
    if (proj(sunv) <= 0) return;
    const tx = psx, ty = psy, rs = sunr * S * Dcam / (Dcam - sunv[2]);
    const dx = tx - ox_, dy = ty - oy_, Ld = Math.hypot(dx, dy), start = 2.2 * m, end = Ld - rs - 2 * SCW;
    if (end <= start) return;
    const ux = dx / Ld, uy = dy / Ld, nx = -uy, ny = ux, gap = Math.hypot(nx * SCW, ny * SCH) * 1.05;
    const across = Math.abs(ux) * SCH > Math.abs(uy) * SCW, ch = across ? (ux < 0 ? 40 : 41) : 45;   // ( ) or -
    for (let i = 0; i < 5; i++) {
      const ph = (t / 7 + i / 5) % 1, dist = start + ph * (end - start), wd = 1 + Math.round(ph * 4);
      for (let s2 = -wd; s2 <= wd; s2++) {
        const q = s2 / wd, back = q * q * SCW * 1.6;
        const px = ox_ + ux * (dist - back) + nx * s2 * gap, py = oy_ + uy * (dist - back) + ny * s2 * gap;
        const a = transmit * Math.pow(1 - ph, 0.6) * (1 - 0.5 * Math.abs(q));
        put(cellx(px), celly(py), Math.abs(s2) === wd ? 46 : ch, fin(0x007a68, 0.2 + 0.8 * a), SOLID / 2);
      }
    }
  }

  // ---- flat earth (the F key; long-press Earth on touch) ----
  const FE_R = 4.2, FE_DOME = FE_R * 1.08;
  function feSub(ecl) {
    const e = 23.4392911 * D2R, x = ecl[0], y = ecl[1] * Math.cos(e) - ecl[2] * Math.sin(e), z = ecl[1] * Math.sin(e) + ecl[2] * Math.cos(e);
    const gmst = (280.46061837 + 360.98564736629 * d) * D2R;
    return [Math.atan2(z, Math.hypot(x, y)), rem(Math.atan2(y, x) - gmst, TAU)];
  }
  function feGround(lat, lon, h) { const rho = (Math.PI / 2 - lat) / Math.PI * FE_R; return [rho * Math.cos(lon), rho * Math.sin(lon), h]; }
  function feDome(lat, lon) { const w = feGround(lat, lon, 0); w[2] = Math.sqrt(Math.max(FE_DOME * FE_DOME - w[0] * w[0] - w[1] * w[1], 0)); return w; }
  function fePut(w, ch, col, bias) { view(w, pv); if (proj(pv) <= 0) return; put(cellx(psx), celly(psy), ch, col, SOLID + pv[2] + bias); }
  function feTag(w, nm, col) { view(w, pv); if (proj(pv) <= 0) return; tagAt(psx, psy + TCH, 0, nm, col, false); }
  function feDraw() {
    const E = [-A[EARTH][0], -A[EARTH][1], -A[EARTH][2]], [sl, sn] = feSub(E), gs = feGround(sl, sn, 0), sunw = feGround(sl, sn, 0.22 * FE_R);
    const eye = unrot([0, 0, Dcam], [0, 0, 0]); for (let i = 0; i < 3; i++) eye[i] += cam[i];
    txwant = Math.PI * FE_R * S / SCW;
    const dv = [0, 0, 0], dd = [0, 0, 0], vv = [0, 0, 0];
    for (let r = 0; r < SROWS; r++) for (let c = 0; c < SCOLS; c++) {
      dv[0] = (SOX + (c + 0.5) * SCW - cx) / S; dv[1] = (cy - (SOY + (r + 0.5) * SCH)) / S; dv[2] = -Dcam;
      unrot(dv, dd);
      if (Math.abs(dd[2]) < 1e-9) continue;
      const tt = -eye[2] / dd[2]; if (tt <= 0) continue;
      const p = [eye[0] + tt * dd[0], eye[1] + tt * dd[1], 0], rho = Math.hypot(p[0], p[1]);
      if (rho > FE_R) continue;
      view(p, vv); const z = SOLID + vv[2];
      if (eye[2] < 0) { put(c, r, 35, fin(0x5a4a3e, 0.25), z); continue; }
      const lat = Math.PI / 2 - rho / FE_R * Math.PI, lon = Math.atan2(p[1], p[0]);
      scol = PLC[EARTH]; salb = 1; let glow = 0;
      if (txb[EARTH]) txSplit(txGet(txb[EARTH], lon, lat));
      if (txNight) glow = txGet(txNight, lon, lat)[0] / 255;
      const dl = Math.hypot(p[0] - gs[0], p[1] - gs[1]) / FE_R; let day = flat ? 1 : clamp((0.62 - dl) / 0.14, 0, 1);
      day = day * day * (3 - 2 * day);
      const val = ((1 - day) * 0.35 + day) * salb;
      if (day < 0.5 && glow > 0.18) put(c, r, (glow > 0.55 ? '*' : glow > 0.32 ? ':' : '.').charCodeAt(0), fin(0xffc27a, 0.25 + 0.75 * glow), z);
      else put(c, r, rampc(0.15 + 0.85 * val), fin(scol, 0.3 + 0.7 * Math.pow(val, 0.8)), z);
    }
    for (let k = 0; k < 900; k++) {
      const a = k * TAU / 900, ca = Math.cos(a), sa = Math.sin(a);
      const ph = (k * 0.6180339887) % 1, sp = 0.55 + 0.25 * ((k * 0.381966) % 1);
      for (let j = 0; j < 7; j++) {
        const tau = (j / 7 + ph + t * sp * 0.35) % 1, r = FE_R * (1 + 0.05 * tau), h = -FE_R * 0.32 * tau * tau;
        const ch = tau < 0.12 ? '~' : tau < 0.75 ? (j & 1 ? '|' : ':') : tau < 0.9 ? "'" : '.';
        fePut([r * ca, r * sa, h], ch.charCodeAt(0), fin(lerpc(0x5f8fc0, 0xeaf3f8, clamp(tau * 1.3, 0, 1)), 0.85 - 0.75 * tau), 0);
      }
    }
    for (const s of st) {
      if (!s.real || s.b < 0.53) continue;
      const [la, lo] = feSub([s.x, s.y, s.z]); fePut(feDome(la, lo), s.ch, fin(s.col, s.b * 0.7 - 0.12), 0.001);
    }
    for (const p of [MERCURY, VENUS, MARS, JUPITER, SATURN]) {
      const [la, lo] = feSub([A[p][0] - A[EARTH][0], A[p][1] - A[EARTH][1], A[p][2] - A[EARTH][2]]), w = feDome(la, lo);
      fePut(w, 42, fin(PLC[p], 0.9), 0.002); feTag(w, PNAME[p], fin(PLC[p], 0.55));
    }
    {
      const M_ = (134.963 + 13.064993 * d) * D2R, F_ = (93.272 + 13.229350 * d) * D2R;
      const lam = (218.316 + 13.176396 * d) * D2R + 6.289 * D2R * Math.sin(M_), bet = 5.128 * D2R * Math.sin(F_);
      const [la, lo] = feSub([Math.cos(bet) * Math.cos(lam), Math.cos(bet) * Math.sin(lam), Math.sin(bet)]), w = feGround(la, lo, 0.2 * FE_R);
      view(sunw, sunv);
      sphere(view(w, [0, 0, 0]), 0.11, [0, 0, 1], lo + Math.PI, TMOON, 0xcfc8c2, -1);
      feTag(w, 'Moon', fin(0xcfc8c2, 0.55));
    }
    view(sunw, sunv); sunr = 0.13; drawSun(); sunr = SUNR;
    feTag(sunw, 'Sun', fin(0xffb59a, 0.6));
  }

  // ---- frame ----
  const tmpv = [0, 0, 0], tmpw = [0, 0, 0], tmpp = [0, 0, 0];
  function frame() {
    gch.fill(32); gz.fill(-1e30); gcol.fill(0); tch.fill(32); nslot = 0;
    S = 0.47 * bw / 6.4 * zoom; Dcam = Math.max(4 * (bw / 2) / S, dmin);
    cx = bw / 2 + ox * bw; cy = bh / 2 + oy * bh;
    view([0, 0, 0], sunv);
    hr.fill(-1);
    if (fe) { feDraw(); status(); return; }
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), F = bw * 0.45;
    for (const s of st) {
      const x1 = s.x * ca + s.y * sa, y1 = -s.x * sa + s.y * ca;
      const X = x1, Y = y1 * se + s.z * ce, Z = -y1 * ce + s.z * se;
      if (Z > -0.2) continue;
      let b = s.b * (0.8 + 0.2 * Math.sin(t * s.w + s.ph)); b = Math.floor(b * 6) / 6;
      if (b < 0.04 && s.ch === 46) b = 0.04;
      put(cellx(cx + X / -Z * F), celly(cy - Y / -Z * F), s.ch, fin(s.col, b * 0.7 - 0.12), -1e20);
    }
    const ac0 = fin(0x8c837c, 0.1), ac1 = fin(0x8c837c, 0.06);
    for (const s of ast) {
      pos(s.a, s.e, s.I, s.w, s.O, solveE(s.M0 + s.n * (d - d0), s.e), tmpw);
      tmpw[0] *= s.f; tmpw[1] *= s.f; tmpw[2] *= s.f;
      point(tmpw, s.ch, s.kind ? ac1 : ac0, 0);
    }
    drawSun();
    for (let p = 0; p < NPL; p++) { view(P[p], tmpv); sphere(tmpv, RAD[p], polev(p, tmpp), spa[p], p, PLC[p], p); }
    rings();
    for (let k = 0; k < NMOON; k++) {
      if (k === 5 && hr[PLUTO] < SCW * 0.75) continue;
      const w = [0, 0, 0], pole = [0, 0, 0], spin = moonw(k, w, pole);
      sphere(view(w, [0, 0, 0]), mrad(k), pole, spin, TMOON + k, MD[k].col, HM + k);
    }
    for (let i = 0; i < com.length; i++) cometDraw(i);
    drawVoyager();
    const tpar = tgt >= 0 && tgt < NPL ? tgt : tgt >= 200 && tgt < 200 + NMOON ? MD[tgt - 200].par : -1;
    for (let i = 0; i < NHIT; i++) {
      if (i >= NPL + com.length && i < HM) continue;
      if (hr[i] < 0) continue;
      if (i >= HM && i < VOY && MD[i - HM].par !== tpar) continue;
      if (i >= NPL && i < HM) { const au = cometPos(com[i - NPL], d, tmpw); if (dot(au, au) > 36) continue; }
      if (i === VOY && tgt === 300) continue;
      const nm = i < NPL ? PNAME[i] : i === VOY ? 'Voyager 1' : i >= HM ? MD[i - HM].name : com[i - NPL].halley ? 'Halley' : 'Comet';
      const tg = i < NPL ? i : i === VOY ? 300 : i >= HM ? 200 + i - HM : 100 + i - NPL;
      const base = i < NPL ? PLC[i] : i === VOY ? 0xd9cbb4 : i >= HM ? MD[i - HM].col : 0xf2e6dc;
      const col = fin(base, tg === tgt ? 0.8 : LIGHT ? 0.5 : 0.32);
      tagAt(hx[i], hy[i], hr[i] * (i === SATURN ? 1.25 : 1), nm, col, i >= HM);
    }
    status();
  }
  function status() {
    if (!showStatus) return;
    const ut = new Date((d + 2451545.0 - 2440587.5) * 86400000);
    const iso = ut.toISOString(), ds = spd === 6 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
    let fo = '';
    const len3 = a => Math.sqrt(dot(a, a)).toFixed(2);
    if (tgt >= 0 && tgt < NPL) fo = `${PNAME[tgt]} ${len3(A[tgt])} AU   `;
    else if (tgt >= 100 && tgt - 100 < com.length) fo = `${com[tgt - 100].halley ? 'Halley' : 'Comet'} ${len3(cometPos(com[tgt - 100], d, tmpw))} AU   `;
    else if (tgt >= 200 && tgt < 200 + NMOON) { const pp = MD[tgt - 200].par; fo = `${MD[tgt - 200].name} (${PNAME[pp]}) ${len3(A[pp])} AU   `; }
    else if (tgt === 300) fo = `Voyager 1 ${len3(voyAU(tmpw))} AU   `;
    if (fe) fo = 'Flat Earth (joke)   ';
    const lk = anc >= 0 || t < ancMsg ? `   angle: ${anc === tgt ? 'stars' : anc < 0 ? 'Sun' : PNAME[anc]}` : '';
    const buf = `${fo}${ds}  ${SPEEDNAME[spd]}${lk}${orbit ? '   orbiting' : ''}`;
    stc0 = (SCOLS - buf.length) >> 1; stc1 = stc0 + buf.length;
    text(stc0, TROWS - 2 - statusLift, buf, fin(0xd6cdc6, t < msgT ? 0.9 : LIGHT ? 0.4 : 0.2));
  }

  const now = () => Date.now() / 86400000 + 2440587.5 - 2451545.0;
  const wreal = p => (W[p][0] + W[p][1] * d) * D2R + woff[p];
  function spinUpdate() {
    if (!spinit) {
      const eps = 23.4393 * D2R, ce = Math.cos(eps), se = Math.sin(eps);
      for (let p = 0; p < NPL; p++) {
        const w = polev(p), q = [w[0], w[1] * ce - w[2] * se, w[1] * se + w[2] * ce], Q = [-q[1], q[0], 0];
        if (dot(Q, Q) < 1e-9) { woff[p] = 0; continue; }
        norm(Q);
        const Qw = [Q[0], Q[1] * ce + Q[2] * se, -Q[1] * se + Q[2] * ce], pd = w[0];
        const e1 = norm([1 - pd * w[0], -pd * w[1], -pd * w[2]]), e2 = cross(w, e1);
        woff[p] = Math.atan2(dot(Qw, e2), dot(Qw, e1));
      }
      for (let p = 0; p < NPL; p++) spa[p] = wreal(p);
      dlast = d; spinit = true; return;
    }
    const dd = d - dlast; dlast = d;
    for (let p = 0; p < NPL; p++) {
      const step = W[p][1] * D2R * dd, cap = 0.35;
      if (Math.abs(step) <= cap) { spa[p] += step; spa[p] += clamp(rem(wreal(p) - spa[p], TAU), -cap * 0.3, cap * 0.3); }
      else spa[p] += Math.sign(step) * cap;
    }
    vcl += clamp(-88.52 * D2R * dd, -0.35, 0.35);
  }
  function updateBodies() {
    for (let p = 0; p < NPL; p++) { planet(p, d, A[p]); const f = fa(aa[p]); for (let i = 0; i < 3; i++) P[p][i] = A[p][i] * f; }
    spinUpdate();
  }
  function tpos(tg, o) {
    o[0] = o[1] = o[2] = 0;
    if (tg >= 200 && tg < 200 + NMOON) { moonw(tg - 200, o, [0, 0, 0]); return true; }
    if (tg >= 0 && tg < NPL) { o[0] = P[tg][0]; o[1] = P[tg][1]; o[2] = P[tg][2]; return true; }
    if (tg >= 100 && tg - 100 < com.length) { mapSq(cometPos(com[tg - 100], d, tmpw), o); return true; }
    if (tg === 300) { voyW(o); return true; }
    return tg === -1;
  }
  function setTgt(tg, dur = 0.9) {
    if (tg === tgt) return;
    from[0] = cam[0]; from[1] = cam[1]; from[2] = cam[2]; fb = 0; glideDur = dur; tgt = tg; msgT = t + 3;
  }

  // ---- public API ----
  let lt = -2, la = -2, ll = 0;
  const api = {
    get target() { return tgt; },
    get flatEarth() { return fe; },
    get orbiting() { return orbit; },
    init(stardata) {
      d = now(); d0 = d; asteroids(); halley(); stars(stardata);
      for (let i = 0; i < 5; i++) { spotNew(i); spot[i][3] = d - 30 * frand(); }
      updateBodies();
    },
    /** maps: { name: {data, w, h, ch} } as decoded by the loader */
    addMap(name, img) {
      const i = PLMAP.indexOf(name), j = MOONMAP.indexOf(name);
      if (name === 'earth_clouds') txClouds = txFromImage(img.data, img.w, img.h, 1);
      else if (name === 'earth_night') txNight = txFromImage(img.data, img.w, img.h, 1);
      else if (i >= 0) txb[i] = txFromImage(img.data, img.w, img.h, 3);
      else if (j >= 0) txb[TMOON + j] = txFromImage(img.data, img.w, img.h, 3);
    },
    setRing(buf) { ringP = new Uint8Array(buf); },
    mapNames: [...PLMAP, ...MOONMAP.filter(Boolean), 'earth_clouds', 'earth_night'],
    resize(w, h, cell) {
      bw = w; bh = h; SCW = SCH = Math.max(4, Math.round(cell)); TCH = 2 * SCW;
      SCOLS = Math.floor(bw / SCW); SROWS = Math.floor(bh / SCH); SOX = (bw - SCOLS * SCW) >> 1; SOY = (bh - SROWS * SCH) >> 1;
      const n = SCOLS * SROWS; gch = new Uint8Array(n); gcol = new Int32Array(n); gz = new Float32Array(n);
      TROWS = SROWS >> 1; tch = new Uint8Array(SCOLS * TROWS); tcol = new Int32Array(SCOLS * TROWS);
      return { cols: SCOLS, rows: SROWS, cell: SCW, trows: TROWS, ox: SOX, oy: SOY };
    },
    grid() { return { ch: gch, col: gcol, tch, tcol, slots, nslot }; },
    /** texture-array layer for a map name: bodies by index, then Earth's clouds and night lights */
    mapLayer(name) { const i = PLMAP.indexOf(name), j = MOONMAP.indexOf(name); return i >= 0 ? i : j >= 0 ? TMOON + j : name === 'earth_clouds' ? NPL + NMOON : NPL + NMOON + 1; },
    set gpu(v) { gpu = v; },
    gpuMap(layer) { onGpu[layer] = 1; },
    /** advance by dt seconds and rasterise */
    step(dt) {
      t += dt;
      if (idle) az += dt * TAU / (orbit ? 120 : 1800);
      const sp = SPEEDS[spd]; d += sp * dt;
      if (sp !== 0 && frand() < Math.abs(sp) * dt / 200) cometSpawn(sp);
      for (let i = 1; i < com.length; i++)
        if (Math.abs(d - com[i].Tp) > com[i].life * 1.05) {
          if (tgt === 100 + i) setTgt(-1); else if (tgt === 100 + com.length - 1) tgt = 100 + i;
          com[i] = com[com.length - 1]; com.pop(); i--;
        }
      updateBodies();
      ringPhase += dt * 0.6 * ringSpin;
      const tp = [0, 0, 0]; if (!tpos(tgt, tp)) { setTgt(-1); tpos(-1, tp); }
      {   // the angle lock: following a body, the view turns with it around the Sun
        const ap = [0, 0, 0]; tpos(anc, ap);
        const dx = ap[0] - tp[0], dy = ap[1] - tp[1];
        if (!fe && anc !== tgt && dx * dx + dy * dy > 1e-12) {
          const lon = Math.atan2(dy, dx);
          if (lt === tgt && la === anc) az += rem(lon - ll, TAU);
          ll = lon; lt = tgt; la = anc;
        } else lt = la = -2;
      }
      if (fb < 1) {
        fb = glideDur > 0 ? Math.min(1, fb + dt / glideDur) : 1;
        const e = fb * fb * (3 - 2 * fb);
        for (let i = 0; i < 3; i++) cam[i] = from[i] + (tp[i] - from[i]) * e;
      } else { cam[0] = tp[0]; cam[1] = tp[1]; cam[2] = tp[2]; }
      if (g1) {   // page glide: zoom (with a bow out on long trips), tilt, turn, screen offset
        const prev = ge; ge = Math.min(1, fb);
        const e = ge * ge * (3 - 2 * ge), ep = prev * prev * (3 - 2 * prev);
        zoom = Math.exp(Math.log(g0.zoom) + (Math.log(g1.zoom) - Math.log(g0.zoom)) * e - g1.bow * Math.sin(Math.PI * e));
        el = g0.el + (g1.el - g0.el) * e; dmin = g0.dmin + (g1.dmin - g0.dmin) * e;
        az += g1.daz * (e - ep);
        ox = g0.ox + (g1.ox - g0.ox) * e; oy = g0.oy + (g1.oy - g0.oy) * e;
        if (ge >= 1) g1 = null;
      }
      frame();
    },
    /** fly to a page view: { target, frac (body radius / short screen side), el, face: 'lit'|'sunRight'|'sunLeft'|null, ox, oy, dur, speed } */
    fly(o) {
      const tg = o.target ?? -1, tp = [0, 0, 0]; tpos(tg, tp);
      let z = o.zoom ?? zoom;
      if (o.frac) {
        const R = tg >= 0 && tg < NPL ? RAD[tg] : tg >= 200 ? mrad(tg - 200) : SUNR;
        z = clamp(o.frac * Math.min(bw, bh) / (R * 0.47 * bw / 6.4), ZMIN, ZMAX);
      }
      let daz = 0;
      if (o.face === 'lit' || o.face === 'sunRight' || o.face === 'sunLeft') {
        let want;
        if (o.face === 'lit') want = Math.atan2(-tp[1], -tp[0]) + (o.phase ?? 40) * D2R + Math.PI / 2;
        else want = Math.atan2(-tp[1], -tp[0]) + (o.face === 'sunLeft' ? Math.PI : 0) + (o.turn ?? 0) * D2R;
        daz = rem(want - az, TAU);
      }
      const dist = Math.hypot(tp[0] - cam[0], tp[1] - cam[1], tp[2] - cam[2]);
      const dur = o.dur ?? clamp(0.9 + dist * 0.12, 0.9, 2.4);
      g0 = { zoom, el, ox, oy, dmin };
      g1 = { zoom: z, el: o.el ?? el, ox: o.ox ?? 0, oy: o.oy ?? 0, dmin: o.persp ?? 2.5, daz, bow: dur > 0 ? Math.min(1.6, Math.abs(Math.log(z / zoom)) * 0.25 + dist * 0.05) : 0 };
      ge = 0;
      if (tg === tgt) { from[0] = cam[0]; from[1] = cam[1]; from[2] = cam[2]; fb = 0; glideDur = dur; }
      else setTgt(tg, dur);
      if (dur <= 0) { fb = 1; dmin = g1.dmin; }
      if (o.speed != null) spd = o.speed;
    },
    setOffset(x, y) { if (!g1) { ox = x; oy = y; } else { g1.ox = x; g1.oy = y; } },
    drag(dx, dy) { az -= dx * 3.0 / bw; el = clamp(el + dy * 3.0 / bh, -Math.PI / 2, Math.PI / 2); g1 = null; },
    zoomBy(f) { zoom = clamp(zoom * f, ZMIN, ZMAX); g1 = null; },
    twist(a) { az += a; },
    /** what is at (x, y) in canvas px: target id, or null */
    pick(mx, my) {
      if (fe) return null;
      let best = -1, bd = 1e18;
      for (let i = 0; i < NHIT; i++) {
        if (i >= NPL + com.length && i < HM) continue;
        if (hr[i] < 0) continue;
        const dd = Math.hypot(mx - hx[i], my - hy[i]), rad = Math.max(hr[i] * 1.15, TCH * 1.2);
        if (i >= HM && i < VOY) {
          const pp = MD[i - HM].par;
          if (hr[pp] >= 0 && hz[i] < hz[pp] && Math.hypot(hx[i] - hx[pp], hy[i] - hy[pp]) < hr[pp]) continue;
        }
        if (dd < rad && dd < bd) { bd = dd; best = i; }
      }
      if (best < 0) return null;
      return best < NPL ? best : best === VOY ? 300 : best >= HM ? 200 + best - HM : 100 + best - NPL;
    },
    onStatus(mx, my) {
      if (!showStatus) return false;
      const row = Math.floor((my - SOY) / TCH), col = Math.floor((mx - SOX) / SCW);
      return Math.abs(row - (TROWS - 2 - statusLift)) <= 1 && col >= stc0 - 2 && col <= stc1 + 2;
    },
    focus(tg) { setTgt(tg); g1 = null; },
    today() { d = now(); spd = 8; msgT = t + 3; for (let i = 1; i < com.length; i++) com[i].Tp = d + 1e9; },
    speed(delta) { spd = clamp(spd + delta, 0, SPEEDS.length - 1); msgT = t + 3; },
    toggleOrbit() { orbit = !orbit; msgT = t + 3; },
    toggleShadows() { flat = !flat; },
    toggleFlatEarth() { fe = !fe; setTgt(-1); msgT = t + 3; },
    lock(n) { anc = n >= 1 && n <= NPL ? n - 1 : -1; ancMsg = t + 3; },
    set idle(v) { idle = v; },
    set showStatus(v) { showStatus = v; },
    /** rows to raise the status line by, in CSS px (it sits above the touch buttons on phones) */
    statusAbove(px) { statusLift = Math.ceil(px / TCH); },
    set ringSpin(v) { ringSpin = v; },
    set transmit(v) { transmit = v; },
    /** Voyager's distance in AU and one-way light time in seconds */
    voyager() { const r = Math.sqrt(dot(voyAU(tmpw), voyAU(tmpw))); return { au: r, light: r * 499.004784 }; },
  };
  return api;
}
