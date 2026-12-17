// Draws the engine's grid as a dot matrix with WebGL. One texture holds every dot (rgb = colour, a = size),
// another the text cells (names, the status line), a third the glyph atlas for that text (JetBrains Mono).
// One full-screen triangle and a fragment shader do the rest, so the cost doesn't grow with the number of dots.
const VS = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision mediump float;
uniform sampler2D dots, text, atlas;
uniform vec2 gsize, tsize, origin, res, asize;
uniform float cell;
uniform vec3 bgTop, bgBot;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec3 bg = mix(bgTop, bgBot, p.y / res.y) + (hash(p) - 0.5) / 255.0;
  vec2 q = p - origin, c = floor(q / cell);
  if (c.x < 0.0 || c.y < 0.0 || c.x >= gsize.x || c.y >= gsize.y) { gl_FragColor = vec4(bg, 1.0); return; }
  // text first: a character covers two dot rows and hides the dots under it
  vec2 tcell = vec2(cell, 2.0 * cell), tc = floor(q / tcell);
  if (tc.y < tsize.y) {
    vec4 t = texture2D(text, (tc + 0.5) / tsize);
    float ch = floor(t.a * 255.0 + 0.5) - 32.0;
    if (ch > 0.0) {
      vec2 a = vec2(mod(ch, 16.0), floor(ch / 16.0));
      float alpha = texture2D(atlas, (a * tcell + q - tc * tcell) / asize).a;
      gl_FragColor = vec4(mix(bg, t.rgb, alpha), 1.0); return;
    }
  }
  vec4 g = texture2D(dots, (c + 0.5) / gsize);
  float d = length(q - (c + 0.5) * cell), aa = 0.75;
  // an unlit dot is still faintly there, like on a real panel
  float r = g.a > 0.0 ? cell * (0.13 + 0.19 * g.a) : cell * 0.1;
  vec3 col = g.a > 0.0 ? g.rgb : bg + 0.014;
  gl_FragColor = vec4(mix(bg, col, 1.0 - smoothstep(r - aa, r + aa, d)), 1.0);
}`;

const hex3 = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// dot size for each character the engine draws: the shading ramp grows, anything else is a mid-sized dot
const SIZE = new Uint8Array(128).fill(190);
' .:-=+*#%@'.split('').forEach((c, i) => { SIZE[c.charCodeAt(0)] = Math.round((i / 9) * 255); });

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const mkTex = unit => {
    const tx = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tx);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tx;
  };
  const dotTex = mkTex(0), textTex = mkTex(1), atlasTex = mkTex(2);
  gl.uniform1i(U('dots'), 0); gl.uniform1i(U('text'), 1); gl.uniform1i(U('atlas'), 2);
  gl.uniform3fv(U('bgTop'), hex3(0x13100e)); gl.uniform3fv(U('bgBot'), hex3(0x0b0908));
  let dpix = null, tpix = null, cols = 0, rows = 0, trows = 0;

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
    draw(grid) {
      pack(grid.ch, grid.col, dpix, true); pack(grid.tch, grid.tcol, tpix, false);
      upload(0, dotTex, cols, rows, dpix, true); upload(1, textTex, cols, trows, tpix, true);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
