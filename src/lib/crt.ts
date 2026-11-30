/* ───────────────────────────────────────────────────────────────
   Écran cathodique (écran de chargement) : une image 2D (le texte du démarrage, dessiné dans un canvas) passée dans
   un shader de vieux téléviseur : écran bombé, lignes de balayage, masque RVB, halo des phosphores, léger décalage
   VHS (une bande de « tracking » qui descend), grain, scintillement. Allumage : l'image s'ouvre depuis une ligne ;
   extinction : elle se referme en une ligne lumineuse, puis en un point, et laisse voir la page derrière.
   WebGL brut (pas de three.js : ce code doit rester léger). Marche aussi dans un worker (OffscreenCanvas).
   ─────────────────────────────────────────────────────────────── */

const VERT = `attribute vec2 aPos; varying vec2 vUv; void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;

const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uText;
uniform vec2 uRes;
uniform float uTime, uOn, uOff;
vec2 barrel(vec2 uv) { uv = uv * 2. - 1.; vec2 o = abs(uv.yx) / vec2(5.5, 4.2); uv += uv * o * o; return uv * .5 + .5; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // allumage : l'image s'ouvre depuis une ligne ; extinction : ligne, puis point
  float sy = max(mix(.004, 1., smoothstep(0., 1., uOn)) * mix(1., .004, smoothstep(0., .5, uOff)), .004);
  float sx = 1. - smoothstep(.5, 1., uOff);
  vec2 p = (vUv - .5) / vec2(max(sx, .001), sy) + .5;
  float band = step(0., p.x) * step(p.x, 1.) * step(0., p.y) * step(p.y, 1.);
  vec2 uv = barrel(p);
  float tube = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
  // VHS : ondulation à peine visible, et une bande de tracking qui descend lentement
  float yb = fract(-uTime * .23);
  float inBand = 1. - smoothstep(.0, .018, abs(uv.y - yb));
  uv.x += (hash(vec2(floor(uv.y * 160.), floor(uTime * 24.))) - .5) * .0035 * inBand;
  uv.x += sin(uv.y * 38. + uTime * 7.) * .0005;
  vec2 px = 1. / uRes;
  vec3 col = vec3(texture2D(uText, uv + vec2(1.3, 0.) * px).r, texture2D(uText, uv).g, texture2D(uText, uv - vec2(1.3, 0.) * px).b);
  vec3 glow = vec3(0.);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * .5236;
    vec2 o = vec2(cos(a), sin(a));
    glow += texture2D(uText, uv + o * 3.5 * px).rgb + texture2D(uText, uv + o * 10. * px).rgb * .55;
  }
  col += glow * (1.05 / 12.) + inBand * .02;
  float scan = .74 + .26 * sin(uv.y * uRes.y * 2.094);
  float m = mod(gl_FragCoord.x, 3.);
  vec3 mask = vec3(m < 1. ? 1. : .8, (m >= 1. && m < 2.) ? 1. : .8, m >= 2. ? 1. : .8);
  vec3 bg = vec3(.055, .022, .01) * (1. - length(uv - .5) * 1.15);
  float vig = pow(max(16. * uv.x * uv.y * (1. - uv.x) * (1. - uv.y), 0.), .3);
  float flick = .992 + .008 * sin(uTime * 113.) * sin(uTime * 7.3);   // atténué le 2026-11-27 (« le clignotement »)
  vec3 c = (bg + col) * scan * mask * vig * flick + (hash(gl_FragCoord.xy + fract(uTime) * 91.) - .5) * .02;
  // extinction : la ligne s'illumine un instant avant de disparaître
  float hot = smoothstep(.2, .5, uOff) * (1. - smoothstep(.75, 1., uOff));
  c = mix(c, vec3(1., .8, .58), hot * .55) * tube;
  float alpha = uOff > 0. ? band * tube : 1.;   // avant l'extinction, tout l'écran est couvert (noir hors du tube)
  gl_FragColor = vec4(max(c, 0.) * alpha, alpha);
}`;

export type CRT = {
  /** Envoie la nouvelle image du texte à la carte graphique */
  update: () => void;
  render: (time: number, on: number, off: number) => void;
  resize: (w: number, h: number) => void;
  dispose: () => void;
};

export function createCRT(canvas: HTMLCanvasElement | OffscreenCanvas, source: HTMLCanvasElement | OffscreenCanvas): CRT | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = (canvas as OffscreenCanvas).getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }) as WebGLRenderingContext | null;
  } catch { gl = null; }
  if (!gl) return null;
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = u('uRes'), uTime = u('uTime'), uOn = u('uOn'), uOff = u('uOff');
  gl.uniform1i(u('uText'), 0);
  gl.clearColor(0, 0, 0, 0);

  return {
    update() {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    },
    render(time, on, off) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uOn, on);
      gl.uniform1f(uOff, off);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    resize(w, h) { canvas.width = w; canvas.height = h; },
    dispose() {
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
