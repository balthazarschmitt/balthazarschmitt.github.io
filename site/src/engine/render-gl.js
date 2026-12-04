// Draws the engine's glyph grid with WebGL: one texture holds every cell (rgb = colour, a = character code),
// another holds the glyph atlas (JetBrains Mono, drawn once per cell size). One full-screen triangle and a
// fragment shader do the rest, so the cost doesn't grow with the number of cells.
const VS = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision mediump float;
uniform sampler2D grid, atlas;
uniform vec2 gsize, cell, origin, res, asize;
uniform vec3 bgTop, bgBot;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec3 bg = mix(bgTop, bgBot, p.y / res.y) + (hash(p) - 0.5) / 255.0;
  vec2 c = floor((p - origin) / cell);
  if (c.x < 0.0 || c.y < 0.0 || c.x >= gsize.x || c.y >= gsize.y) { gl_FragColor = vec4(bg, 1.0); return; }
  vec4 g = texture2D(grid, (c + 0.5) / gsize);
  float ch = floor(g.a * 255.0 + 0.5) - 32.0;
  if (ch <= 0.0) { gl_FragColor = vec4(bg, 1.0); return; }
  vec2 local = p - origin - c * cell;
  vec2 a = vec2(mod(ch, 16.0), floor(ch / 16.0));
  float alpha = texture2D(atlas, (a * cell + local) / asize).a;
  gl_FragColor = vec4(mix(bg, g.rgb, alpha), 1.0);
}`;

const hex3 = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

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
  const gridTex = mkTex(0), atlasTex = mkTex(1);
  gl.uniform1i(U('grid'), 0); gl.uniform1i(U('atlas'), 1);
  let pix = null, cols = 0, rows = 0;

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
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.uniform2f(U('asize'), c.width, c.height);
  }

  return {
    /** layout from engine.resize(); light: theme */
    layout(L, light) {
      cols = L.cols; rows = L.rows; pix = new Uint8Array(cols * rows * 4);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gridTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      gl.uniform2f(U('gsize'), cols, rows); gl.uniform2f(U('cell'), L.cw, L.ch); gl.uniform2f(U('origin'), L.ox, L.oy);
      gl.uniform2f(U('res'), canvas.width, canvas.height);
      this.theme(light);
      atlas(L.cw, L.ch);
    },
    theme(light) {
      gl.uniform3fv(U('bgTop'), hex3(light ? 0xfff5ef : 0x13100e));
      gl.uniform3fv(U('bgBot'), hex3(light ? 0xf6e9e2 : 0x0b0908));
    },
    draw(grid) {
      const { ch, col } = grid, n = cols * rows;
      for (let i = 0, j = 0; i < n; i++, j += 4) { const c = col[i]; pix[j] = c >> 16; pix[j + 1] = c >> 8; pix[j + 2] = c; pix[j + 3] = ch[i]; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gridTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
