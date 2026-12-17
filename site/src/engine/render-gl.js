// Draws the engine's grid as a dot matrix with WebGL2. Textures: the dots (rgb = colour, a = size), the text cells
// (names, the status line), the glyph atlas for that text (JetBrains Mono), the spheres the engine handed over
// (one row of floats each) and every planet map in one texture array. A dot marked as a sphere is shaded here:
// map lookup, sunlight, Earth's clouds and night lights. One full-screen triangle, one fragment shader.
const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2D dots, text, atlas, slots;
uniform sampler2DArray maps;
uniform vec2 gsize, tsize, origin, res, asize;
uniform float cell, texW;
uniform vec3 bgTop, bgBot;
out vec4 o;
const float PI = 3.14159265, TAU = 6.28318531;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 fin(vec3 c, float v, vec3 bg) { return mix(bg, c, clamp(0.25 + 0.75 * v, 0.0, 1.0)); }
vec4 S(int s, int k) { return texelFetch(slots, ivec2(k, s), 0); }

// value noise, as in util.js
float hash3(vec3 p) {
  ivec3 i = ivec3(p);
  uint h = uint(i.x) * 374761393u + uint(i.y) * 668265263u + uint(i.z) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16;
  return float(h) / 4294967295.0;
}
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.6 * noise(p) + 0.4 * noise(2.1 * p + vec3(7, 0, 0)); }
vec3 sunRamp(float t) {
  const vec3 st[6] = vec3[6](vec3(0.290, 0.078, 0.027), vec3(0.506, 0.129, 0.055), vec3(0.647, 0.235, 0.153),
                             vec3(1.0, 0.467, 0.361), vec3(1.0, 0.710, 0.604), vec3(1.0, 0.902, 0.839));
  t = clamp(t, 0.0, 1.0) * 5.0; int i = min(int(t), 4);
  return mix(st[i], st[i + 1], t - float(i));
}

// as drawSun() in solar.js: the disk (granulation, sunspots) or the corona around it
void sun(int s, bool disk, vec2 pc, vec3 bg, out vec3 col, out float lvl) {
  vec4 a = S(s, 0), P = S(s, 2), E1 = S(s, 3), E2 = S(s, 4);
  float dx = (pc.x - a.x) / a.z, dy = (a.y - pc.y) / a.z, dd = length(vec2(dx, dy)), t = E2.w;
  if (disk) {
    vec3 n = vec3(dx, dy, sqrt(max(0.0, 1.0 - dd * dd)));
    float lat = asin(clamp(dot(n, P.xyz), -1.0, 1.0)), lon = atan(dot(n, E2.xyz), dot(n, E1.xyz)) - P.w;
    vec3 q = vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
    float v = (0.45 + 0.55 * n.z) * (0.75 + 0.35 * fbm(q * 5.0 + vec3(t * 0.15, 0.0, -t * 0.1)));
    for (int k = 0; k < 5; k++) {
      vec4 sp = S(s + 1, k);
      float ang = acos(clamp(dot(q, sp.xyz), -1.0, 1.0));
      if (sp.w > 0.0 && ang < sp.w) v *= 0.25 + 0.6 * ang / sp.w;
    }
    v = clamp(v, 0.0, 1.0);
    col = sunRamp(0.25 + 0.75 * v); lvl = (3.0 + v * 6.99) / 9.0;
  } else {
    float th = atan(dy, dx);
    float sn = noise(vec3(cos(th) * 2.2 + 11.0, sin(th) * 2.2, t * 0.06)) * 0.7 + noise(vec3(cos(th) * 6.0, sin(th) * 6.0, t * 0.15 + 4.0)) * 0.3;
    float I = pow(sn, 2.2) * exp(-(dd - 1.0) * 2.4) * 1.6 * a.w;
    col = mix(bg, sunRamp(0.1 + 0.5 * I), clamp(0.35 + I, 0.0, 1.0)); lvl = I < 0.06 ? 0.0 : clamp(I, 0.11, 0.89);
  }
}

// as tex() and sphere() in solar.js, for the dot centred at pc
void sphere(int s, vec2 pc, vec3 bg, out vec3 col, out float lvl) {
  vec4 a = S(s, 0), L = S(s, 1), P = S(s, 2), E1 = S(s, 3), E2 = S(s, 4), C = S(s, 5);
  float dx = (pc.x - a.x) / a.z, dy = (a.y - pc.y) / a.z;
  vec3 n = vec3(dx, dy, sqrt(max(0.0, 1.0 - dx * dx - dy * dy)));
  int fl = int(a.w), body = int(E1.w);
  bool noShade = (fl & 1) != 0;
  float b = noShade ? 0.9 : dot(n, L.xyz), alb = 1.0, glow = 0.0;
  vec3 sc = C.rgb;
  if (L.w >= 0.0) {
    float lat = asin(clamp(dot(n, P.xyz), -1.0, 1.0));
    float lon = atan(dot(n, E2.xyz), dot(n, E1.xyz)) - P.w;
    float lod = max(0.0, log2(texW / max(E2.w, 1.0))), v = 0.5 - lat / PI;
    vec3 c = textureLod(maps, vec3(fract(lon / TAU + 0.5), v, L.w), lod).rgb;
    sc = clamp(c * (240.0 / 255.0) / (max(c.r, max(c.g, c.b)) + 1.0 / 255.0), 0.0, 1.0);
    alb = 0.4 + 0.6 * sqrt(clamp(dot(c, vec3(0.3, 0.59, 0.11)), 0.0, 1.0));
    if (body == 6 && lat > 1.0472) {   // Uranus' bright pole
      float k = clamp((lat - 1.0472) / 0.2618, 0.0, 1.0);
      sc = mix(sc, vec3(0.902, 0.957, 0.949), 0.5 * k); alb += (1.0 - alb) * 0.6 * k;
    }
    if (body == 2) {
      if ((fl & 2) != 0) {
        float cl = clamp((textureLod(maps, vec3(fract((lon + C.w) / TAU + 0.5), v, 27.0), lod).r - 0.15) * 1.4, 0.0, 1.0);
        sc = mix(sc, vec3(0.957, 0.945, 0.933), cl * 0.85); alb += (1.0 - alb) * cl;
      }
      if ((fl & 4) != 0) glow = textureLod(maps, vec3(fract(lon / TAU + 0.5), v, 28.0), lod).r;
    }
  }
  float day = noShade ? 1.0 : smoothstep(0.0, 1.0, clamp((b + 0.15) / 0.3, 0.0, 1.0));
  float val = ((1.0 - day) * 0.4 + day * (0.4 + 0.6 * pow(clamp(b, 0.0, 1.0), 0.6))) * alb;
  if (day < 0.5 && glow > 0.18) { col = fin(vec3(1.0, 0.761, 0.478), 0.25 + 0.75 * glow, bg); lvl = glow > 0.55 ? 0.67 : glow > 0.32 ? 0.22 : 0.11; }
  else { col = fin(sc, 0.3 + 0.7 * pow(val, 0.8), bg); lvl = min(1.0, (1.0 + (0.15 + 0.85 * val) * 8.99) / 9.0); }
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec3 bg = mix(bgTop, bgBot, p.y / res.y) + (hash(p) - 0.5) / 255.0;
  vec2 q = p - origin, c = floor(q / cell);
  if (c.x < 0.0 || c.y < 0.0 || c.x >= gsize.x || c.y >= gsize.y) { o = vec4(bg, 1.0); return; }
  // text first: a character covers two dot rows and hides the dots under it
  vec2 tcell = vec2(cell, 2.0 * cell), tc = floor(q / tcell);
  if (tc.y < tsize.y) {
    vec4 t = texelFetch(text, ivec2(tc), 0);
    float ch = floor(t.a * 255.0 + 0.5) - 32.0;
    if (ch > 0.0) {
      vec2 a = vec2(mod(ch, 16.0), floor(ch / 16.0));
      float alpha = texture(atlas, (a * tcell + q - tc * tcell) / asize).a;
      o = vec4(mix(bg, t.rgb, alpha), 1.0); return;
    }
  }
  float d = length(q - (c + 0.5) * cell), aa = 0.75;
  if (d > cell * 0.32 + aa) { o = vec4(bg, 1.0); return; }   // between dots: skip the shading
  vec4 g = texelFetch(dots, ivec2(c), 0);
  vec3 col = g.rgb; float lvl = g.a;
  int mark = int(g.a * 255.0 + 0.5), sl = int(g.b * 255.0 + 0.5);
  vec2 pc = origin + (c + 0.5) * cell;
  if (mark == 1 && S(sl, 3).w < 0.0) sun(sl, true, pc, bg, col, lvl);
  else if (mark == 1) sphere(sl, pc, bg, col, lvl);
  else if (mark == 2) sun(sl, false, pc, bg, col, lvl);
  // an unlit dot is still faintly there, like on a real panel
  float r = lvl > 0.0 ? cell * (0.13 + 0.19 * lvl) : cell * 0.1;
  if (lvl <= 0.0) col = bg + 0.014;
  o = vec4(mix(bg, col, 1.0 - smoothstep(r - aa, r + aa, d)), 1.0);
}`;

const hex3 = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const SLOT = 24, MAXSLOT = 64, LAYERS = 29;   // as in solar.js

// dot size for each character the engine draws: the shading ramp grows, anything else is a mid-sized dot.
// Characters 1 and 2 mark a dot the shader shades: a sphere or the Sun's disk, or the Sun's corona (the slot
// number is in the colour).
const SIZE = new Uint8Array(128).fill(190);
' .:-=+*#%@'.split('').forEach((c, i) => { SIZE[c.charCodeAt(0)] = Math.round((i / 9) * 255); });
SIZE[1] = 1; SIZE[2] = 2;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const mkTex = (unit, target = gl.TEXTURE_2D, min = gl.NEAREST, mag = gl.NEAREST, wrap = gl.CLAMP_TO_EDGE) => {
    const tx = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tx);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(target, k, v);
    return tx;
  };
  const dotTex = mkTex(0), textTex = mkTex(1), atlasTex = mkTex(2), slotTex = mkTex(3);
  const mapTex = mkTex(4, gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT);
  ['dots', 'text', 'atlas', 'slots', 'maps'].forEach((n, i) => gl.uniform1i(U(n), i));
  gl.uniform3fv(U('bgTop'), hex3(0x13100e)); gl.uniform3fv(U('bgBot'), hex3(0x0b0908));
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, slotTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SLOT / 4, MAXSLOT, 0, gl.RGBA, gl.FLOAT, null);
  let dpix = null, tpix = null, cols = 0, rows = 0, trows = 0, mapW = 0, mapH = 0;

  function atlas(cw, chh) {
    const c = document.createElement('canvas'); c.width = 16 * cw; c.height = 6 * chh;
    const x = c.getContext('2d');
    x.font = '100px "JetBrains Mono", ui-monospace, monospace';
    const adv = x.measureText('M').width, size = 100 * cw / adv;
    x.font = `${size}px "JetBrains Mono", ui-monospace, monospace`;
    const m = x.measureText('M'), asc = m.fontBoundingBoxAscent ?? size * 1.02, desc = m.fontBoundingBoxDescent ?? size * 0.3;
    const base = Math.round((chh - (asc + desc)) / 2 + asc);
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    for (let k = 1; k < 95; k++) x.fillText(String.fromCharCode(32 + k), (k % 16) * cw, Math.floor(k / 16) * chh + base);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.uniform2f(U('asize'), c.width, c.height);
  }

  const upload = (unit, tex, w, h, px, sub) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    if (sub) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  };
  // rgb = colour; a = dot size (dots) or the character code (text)
  const pack = (ch, col, px, size) => {
    for (let i = 0, j = 0; i < ch.length; i++, j += 4) { const c = col[i]; px[j] = c >> 16; px[j + 1] = c >> 8; px[j + 2] = c; px[j + 3] = size ? SIZE[ch[i] & 127] : ch[i]; }
  };

  return {
    /** layout from engine.resize() */
    layout(L) {
      cols = L.cols; rows = L.rows; trows = L.trows;
      dpix = new Uint8Array(cols * rows * 4); tpix = new Uint8Array(cols * trows * 4);
      gl.viewport(0, 0, canvas.width, canvas.height);
      upload(0, dotTex, cols, rows, dpix, false); upload(1, textTex, cols, trows, tpix, false);
      gl.uniform2f(U('gsize'), cols, rows); gl.uniform2f(U('tsize'), cols, trows);
      gl.uniform1f(U('cell'), L.cell); gl.uniform2f(U('origin'), L.ox, L.oy);
      gl.uniform2f(U('res'), canvas.width, canvas.height);
      atlas(L.cell, 2 * L.cell);
    },
    /** a planet map (ImageBitmap) into its layer; every map must have the first one's size */
    addMap(layer, img) {
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D_ARRAY, mapTex);
      if (!mapW) {
        mapW = img.width; mapH = img.height;
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(mapW, mapH))) + 1, gl.RGBA8, mapW, mapH, LAYERS);
        gl.uniform1f(U('texW'), mapW);
      }
      if (img.width !== mapW || img.height !== mapH) return false;
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, mapW, mapH, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      return true;
    },
    draw(grid) {
      pack(grid.ch, grid.col, dpix, true); pack(grid.tch, grid.tcol, tpix, false);
      upload(0, dotTex, cols, rows, dpix, true); upload(1, textTex, cols, trows, tpix, true);
      if (grid.nslot) {
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, slotTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SLOT / 4, grid.nslot, gl.RGBA, gl.FLOAT, grid.slots.subarray(0, SLOT * grid.nslot));
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
