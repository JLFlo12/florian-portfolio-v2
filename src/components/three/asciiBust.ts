import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { maxDpr } from '@/components/three/webgl';
import { STAR_GLOW_GLSL } from '@/components/three/starGlow';

/* ───────────────────────────────────────────────────────────────
   Le buste du pied de page : un vrai buste en marbre scanné (« Marble Bust 01 », Rico Cilliers, Poly Haven, CC0 :
   public/bust) qui tourne lentement, éclairé dans une image hors écran (lumière + silhouette), puis redessiné en
   caractères ou en trame par un shader plein écran. Cinq rendus : ASCII, binaire (0 et 1), pixels (tramage ordonné),
   trame de points, gravure (hachures + contour), sur le fond uni du site (le fond de carrés gris a été retiré : « j'aime
   pas les pixels ») ; à droite de la silhouette, des grains qui s'envolent.
   Il CHANGE DE RENDU EN TOURNANT : tous les 25°, d'un coup (sans effet). Laissé seul, il tourne lentement et passe
   au rendu suivant tous les 25° (≈ 1,8 s). Il ne réagit QUE quand on maintient le clic sur lui et qu'on glisse : il
   tourne sous la main (et s'arrête quand on lâche), le rendu suivant ou précédent selon le sens. Pas de boutons, pas
   d'effet au survol. Ne dessine que s'il est visible ; animations réduites : une image fixe (pas de changement tout
   seul), redessinée quand on le tourne.
   Marionnette (puppet, page Jarvis) : il ne tourne plus tout seul ; il fait face, sa tête suit le regard qu'on lui
   donne (look), et son humeur (setMood) choisit son rendu et ses gestes : au repos, la gravure et la tête qui suit la
   souris ; il écoute, en binaire, tourné vers nous ; il réfléchit, en pixels, en tournant lentement la tête ; il
   répond, en ASCII, et ses grains s'envolent (puff : une bouffée à chaque morceau de réponse).
   ─────────────────────────────────────────────────────────────── */

export const BUST_MODES = 5;
const MODEL = '/bust/bust.gltf';
const GLYPHS = ' .:-=+*#%@01';   // rampe ASCII (10 niveaux), puis 0 et 1
const TURN_STEP = (25 * Math.PI) / 180;   // un rendu tous les 25° tournés (tout seul ou à la main)
const SPIN = 0.24;                        // rad/s quand on ne le tient pas (≈ 13,8°/s : un rendu toutes les 1,8 s)

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tLit;     // rgb : lumière du buste ; a : silhouette
uniform sampler2D tGlyph;   // caractères, blancs sur transparent
uniform vec2 uRes;          // taille de la toile (px physiques)
uniform float uDpr, uTime;
uniform int uA;             // rendu affiché
uniform vec3 uBg, uInk, uAccent;
uniform float uDust;
uniform float uInvert;      // thème clair : l'encre va dans les ombres (comme une gravure sur papier)
uniform vec2 uStar;         // l'étoile du parcours, en px physiques (pied de page)
uniform float uStarK;
${STAR_GLOW_GLSL}

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

// lumière (0..1, contrastée) et silhouette, en un point de l'écran
vec2 lit(vec2 p) {
  vec4 t = texture2D(tLit, p / uRes);
  float l = pow(max(dot(t.rgb, vec3(0.299, 0.587, 0.114)), 0.0), 1.0 / 2.2);
  l = smoothstep(0.08, 0.86, l);
  return vec2(mix(l, 0.12 + 0.88 * (1.0 - l), uInvert), t.a);
}
float glyph(float idx, vec2 uv) { return texture2D(tGlyph, vec2((idx + uv.x) / 12.0, uv.y)).a; }

float mAscii(vec2 p) {
  vec2 cell = vec2(8.0, 12.0) * uDpr;
  vec2 c = floor(p / cell);
  vec2 l = lit((c + 0.5) * cell);
  if (l.y < 0.5) return 0.0;
  float v = pow(l.x, 0.75);   // les tons moyens prennent des caractères plus pleins
  return glyph(floor(clamp(v, 0.0, 0.999) * 10.0), fract(p / cell)) * (0.55 + 0.45 * v);
}
float mBinary(vec2 p) {
  vec2 cell = vec2(8.0, 11.0) * uDpr;
  vec2 c = floor(p / cell);
  vec2 l = lit((c + 0.5) * cell);
  if (l.y < 0.5 || l.x < bayer4(c) * 0.7 + 0.04) return 0.0;
  float bit = step(0.5, hash(c + floor(uTime * 0.8 + hash(c) * 7.0)));   // chaque case change de chiffre de temps en temps
  return glyph(10.0 + bit, fract(p / cell)) * (0.5 + 0.5 * l.x);
}
float mPixel(vec2 p) {
  float cs = 6.0 * uDpr;
  vec2 c = floor(p / cs);
  vec2 l = lit((c + 0.5) * cs);
  if (l.y < 0.5) return 0.0;
  vec2 f = fract(p / cs) * cs;
  return step(bayer4(c), l.x) * step(uDpr, f.x) * step(uDpr, f.y);   // un joint de 1 px entre les cases
}
float mHalftone(vec2 p) {
  float cs = 6.5 * uDpr;
  mat2 R = mat2(0.7071, -0.7071, 0.7071, 0.7071);
  vec2 q = R * p / cs;
  vec2 center = (floor(q) + 0.5) * cs * R;   // R est orthonormée : son inverse est sa transposée
  vec2 l = lit(center);
  if (l.y < 0.5) return 0.0;
  float r = sqrt(l.x) * 0.64;
  float d = length(fract(q) - 0.5);
  return 1.0 - smoothstep(r - 0.07, r + 0.07, d);
}
float mEngrave(vec2 p) {
  vec2 l = lit(p);
  float o = 2.0 * uDpr;
  float near = max(max(lit(p + vec2(o, 0.0)).y, lit(p - vec2(o, 0.0)).y), max(lit(p + vec2(0.0, o)).y, lit(p - vec2(0.0, o)).y));
  float outline = (1.0 - step(0.5, l.y)) * step(0.5, near);
  float u = (p.x + p.y) / (5.0 * uDpr);
  float band = abs(fract(u) - 0.5) * 2.0;
  float w = fwidth(u) * 2.0;
  float hatch = smoothstep(1.0 - l.x - w, 1.0 - l.x + w, band);
  return max(outline, step(0.5, l.y) * hatch);
}
float inkOf(int m, vec2 p) {
  if (m == 0) return mAscii(p);
  if (m == 1) return mBinary(p);
  if (m == 2) return mPixel(p);
  if (m == 3) return mHalftone(p);
  return mEngrave(p);
}

// grains qui s'envolent vers la droite depuis la silhouette (un grain garde son origine pendant tout son vol)
vec2 dust(vec2 p) {
  float cs = 3.0 * uDpr;
  vec2 c = floor(p / cs);
  if (lit((c + 0.5) * cs).y > 0.5) return vec2(0.0);
  vec2 res = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    if (hash(vec2(c.y, fk + 3.0)) > 0.4) continue;           // pas sur toutes les lignes
    float life = 2.6 + hash(vec2(fk, c.y)) * 1.6;
    float t = uTime / life + hash(vec2(c.y, fk));
    float ph = fract(t);
    float dist = floor(ph * (34.0 + 40.0 * hash(vec2(c.y * 0.37, fk))));
    vec2 o = vec2(c.x - dist, c.y);
    if (lit((o + 0.5) * cs).y < 0.5) continue;
    if (hash(o * 1.7 + fk * 31.0 + floor(t)) < 0.012 * uDust) res = max(res, vec2(1.0 - ph * 0.8, step(0.75, hash(o + 11.0))));
  }
  return res;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  vec3 col = mix(uBg, uInk, inkOf(uA, p));
  vec2 g = dust(p);
  col = mix(col, mix(uInk, uAccent, g.y), g.x);
  // l'étoile qui a traversé tout l'accueil (station, parcours, étincelle des mains) revient au bout de la page, là où
  // s'envolent les grains du buste
  col += starGlow(length(p - uStar) / uRes.y) * uStarK * (1.0 - uInvert);
  gl_FragColor = vec4(col, 1.0);
}
`;

type RGB = [number, number, number];
export type BustMood = 'idle' | 'listening' | 'thinking' | 'speaking';
/* Humeurs de la marionnette : rendu (0 ASCII, 1 binaire, 2 pixels, 3 trame, 4 gravure), grains, et part du regard suivi */
const MOODS: Record<BustMood, { mode: number; dust: number; follow: number }> = {
  idle: { mode: 4, dust: 0.7, follow: 1 },
  listening: { mode: 1, dust: 0.25, follow: 0.35 },
  thinking: { mode: 2, dust: 0.45, follow: 0 },
  speaking: { mode: 0, dust: 2.2, follow: 0.5 },
};
export type BustHandle = {
  setVisible(v: boolean): void;
  /** main posée sur le buste (sa rotation lente s'arrête) ou levée */
  grab(on: boolean): void;
  /** tourner le buste d'un glissement horizontal de dx px CSS : il change de rendu tous les 25° */
  turn(dx: number): void;
  /** vrai si ce point (px CSS dans la toile) est sur la silhouette du buste */
  hit(x: number, y: number): boolean;
  /** hauteur (px CSS) gardée libre en bas pour les textes : le buste se cadre au-dessus */
  setInset(px: number): void;
  resize(): void;
  /** couleurs du thème, [r, g, b] en sRGB (0..1) */
  setColors(bg: RGB, ink: RGB, accent: RGB): void;
  /** marionnette : son humeur (rendu, grains, gestes) */
  setMood(m: BustMood): void;
  /** marionnette : où regarder, -1..1 (x : de gauche à droite de l'écran ; y : de bas en haut) */
  look(x: number, y: number): void;
  /** marionnette : une bouffée de grains (un morceau de réponse arrive) */
  puff(): void;
  dispose(): void;
};

export async function createBust(canvas: HTMLCanvasElement, opts: { still: boolean; puppet?: boolean }): Promise<BustHandle> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  const dpr = () => maxDpr(window.innerWidth < 768 ? 1.25 : 1.5);

  /* ——— Le buste, éclairé hors écran ——— */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 10);
  const pivot = new THREE.Group();
  scene.add(pivot);
  scene.add(new THREE.AmbientLight(0xffffff, 0.05));
  const key = new THREE.DirectionalLight(0xffffff, 1.25);
  key.position.set(-1.2, 1.25, 1.3);
  const fill = new THREE.DirectionalLight(0xffffff, 0.16);
  fill.position.set(1.2, -0.3, 1);
  const rim = new THREE.DirectionalLight(0xffffff, 0.85);
  rim.position.set(1.5, 0.6, -1.4);
  scene.add(key, fill, rim);   // la lumière reste fixe : le buste tourne dessous

  const gltf = await new GLTFLoader().loadAsync(MODEL);
  let mesh: THREE.Mesh | null = null;
  gltf.scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
  if (!mesh) throw new Error('bust: no mesh');
  const src = (mesh as THREE.Mesh).material as THREE.MeshStandardMaterial;
  const geo = (mesh as THREE.Mesh).geometry;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const box = geo.boundingBox!;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, normalMap: src.normalMap ?? null });
  material.normalScale.set(0.9, 0.9);
  const bust = new THREE.Mesh(geo, material);
  bust.position.copy(center).multiplyScalar(-1);   // tourne autour de son propre axe
  pivot.add(bust);
  src.dispose();

  const rt = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true, type: THREE.UnsignedByteType });

  /* ——— Les caractères (police du site, pixelisée) ——— */
  try { await document.fonts.load('64px "Departure Mono"'); } catch { /* police indisponible : monospace */ }
  const atlas = document.createElement('canvas');
  atlas.width = 64 * GLYPHS.length;
  atlas.height = 88;
  const ctx = atlas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;   // trait épaissi : lisibles en petit
  ctx.lineJoin = 'round';
  ctx.font = '64px "Departure Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [...GLYPHS].forEach((ch, i) => { ctx.strokeText(ch, i * 64 + 32, 46); ctx.fillText(ch, i * 64 + 32, 46); });
  const glyphTex = new THREE.CanvasTexture(atlas);
  glyphTex.minFilter = THREE.LinearFilter;
  glyphTex.generateMipmaps = false;

  /* ——— Le dessin final ——— */
  const uniforms = {
    tLit: { value: rt.texture }, tGlyph: { value: glyphTex },
    uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uTime: { value: 0 },
    uA: { value: 0 },
    uBg: { value: new THREE.Color().setRGB(0.04, 0.035, 0.03) }, uInk: { value: new THREE.Color().setRGB(0.93, 0.9, 0.83) }, uAccent: { value: new THREE.Color().setRGB(1, 0.42, 0.12) },
    uDust: { value: opts.still ? 0 : 1 }, uInvert: { value: 0 },
    uStar: { value: new THREE.Vector2(-9999, -9999) }, uStarK: { value: opts.puppet ? 0 : 1 },
  };
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, depthTest: false, depthWrite: false }));
  post.frustumCulled = false;
  const postScene = new THREE.Scene();
  postScene.add(post);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ——— État ——— */
  let W = 1, H = 1, R = 1;
  let visible = false, raf = 0, last = 0, disposed = false, compiled = false;
  let time = 0, yaw = opts.puppet ? 0 : 0.35, pitch = 0, held = false, turned = 0;
  let mode = opts.puppet ? MOODS.idle.mode : 0;
  // marionnette : humeur, regard demandé (lissé), grains (base de l'humeur + bouffées qui retombent)
  let mood: BustMood = 'idle';
  const gaze = { x: 0, y: 0, sx: 0, sy: 0 };
  let dustBase = MOODS.idle.dust, dustNow = MOODS.idle.dust, burst = 0;
  let inset = 0, lift = 0;   // px CSS : bas gardé pour les textes ; montée du buste au milieu de la place libre
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    R = dpr();
    renderer.setPixelRatio(R);
    renderer.setSize(W, H, false);
    rt.setSize(Math.round(W * R * 0.5), Math.round(H * R * 0.5));
    uniforms.uRes.value.set(W * R, H * R);
    uniforms.uDpr.value = R;
    // cadrage : le buste tient dans la place libre au-dessus des textes (et dans 86 % de la largeur), centré dedans
    camera.aspect = W / H;
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const top = H * 0.08;
    const free = Math.max(H * 0.45, H - inset - top - H * 0.03);
    const fitH = (size.y / ((free / H) * 0.92)) / (2 * Math.tan(fov / 2));
    const fitW = (Math.max(size.x, size.z) / 0.86) / (2 * Math.tan(fov / 2) * camera.aspect);
    camera.position.set(0, 0.02, Math.max(fitH, fitW) + size.z / 2);
    camera.lookAt(0, 0, 0);
    lift = Math.max(0, H / 2 - (top + free / 2));
    // l'étoile : en haut à droite du buste, dans la traînée de ses grains (px physiques, y vers le haut)
    const sx = W / 2 + Math.min(W * 0.22, free * 0.45), sy = top + free * 0.14;
    uniforms.uStar.value.set(sx * R, (H - sy) * R);
    if (lift > 0.5) camera.setViewOffset(W, H, 0, lift, W, H); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // pas d'image avant que les shaders soient prêts : dessiner plus tôt les compilerait d'un bloc (120 ms mesurés)
    if (compiled && !raf) draw();
  };

  const draw = () => {
    pivot.rotation.set(pitch, yaw, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    uniforms.uTime.value = time;
    uniforms.uA.value = mode;
    renderer.render(postScene, postCam);
  };

  // tourner de a (rad) : tous les 25° dans le même sens, le rendu suivant (vers la droite) ou précédent (vers la gauche)
  const advance = (a: number) => {
    yaw += a;
    if (Math.sign(turned) !== Math.sign(a)) turned = 0;
    turned += a;
    while (Math.abs(turned) >= TURN_STEP) {
      const dir = turned > 0 ? 1 : -1;
      turned -= dir * TURN_STEP;
      mode = (mode + dir + BUST_MODES) % BUST_MODES;
    }
  };

  // marionnette : la tête va vers le regard demandé (et respire), ou tourne lentement quand il réfléchit ; les grains
  // suivent l'humeur, plus les bouffées, et battent un peu quand il parle
  const pose = (dt: number) => {
    const f = MOODS[mood].follow;
    const k = 1 - Math.exp(-dt * 3);
    gaze.sx += (gaze.x * f - gaze.sx) * k;
    gaze.sy += (gaze.y * f - gaze.sy) * k;
    const think = mood === 'thinking' ? Math.sin(time * 0.9) * 0.38 : 0;
    const yawTo = gaze.sx * 0.55 + think + Math.sin(time * 0.37) * 0.025;
    const pitchTo = -gaze.sy * 0.16 + (mood === 'listening' ? 0.05 : 0) + Math.sin(time * 0.29 + 1) * 0.012
      + (mood === 'speaking' ? Math.sin(time * 5.2) * 0.012 : 0);
    const kk = 1 - Math.exp(-dt * 2.4);
    yaw += (yawTo - yaw) * kk;
    pitch += (pitchTo - pitch) * kk;
    burst *= Math.exp(-dt * 3.5);
    dustNow += (dustBase - dustNow) * (1 - Math.exp(-dt * 2));
    uniforms.uDust.value = (dustNow + burst) * (mood === 'speaking' ? 0.85 + 0.3 * Math.sin(time * 7.3) : 1);
  };

  const frame = (now: number) => {
    raf = 0;
    if (disposed || !visible) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    time += dt;
    if (!opts.puppet) uniforms.uStarK.value = 0.88 + 0.12 * Math.sin(time * 1.3);   // elle respire à peine
    if (opts.puppet) pose(dt);
    else if (!held) advance(dt * SPIN);   // il tourne lentement sur lui-même (et change de rendu), sauf quand on le tient
    draw();
    raf = requestAnimationFrame(frame);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  // shaders compilés en tâche de fond (sans bloquer la page) avant la première image
  await renderer.compileAsync(scene, camera).catch(() => {});
  await renderer.compileAsync(postScene, postCam).catch(() => {});
  compiled = true;
  draw();

  return {
    setVisible(v) {
      visible = v;
      if (v && !raf && !opts.still) { last = performance.now(); raf = requestAnimationFrame(frame); }
      if (!v && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    grab(on) { held = on; turned = 0; },
    turn(dx) {
      advance(dx * 0.009);   // un glissement de la largeur du buste ≈ un demi-tour
      if (compiled && !raf) draw();   // animations réduites : pas de boucle, on redessine ici
    },
    hit(x, y) {
      // un rayon depuis la caméra (avec son décalage de cadrage) vers le buste tel qu'il est tourné à l'image
      pivot.rotation.set(pitch, yaw, 0);
      pivot.updateMatrixWorld(true);
      ndc.set((x / W) * 2 - 1, 1 - (y / H) * 2);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObject(bust, false).length > 0;
    },
    setInset(px) {
      if (Math.abs(px - inset) < 1) return;
      inset = px;
      resize();
    },
    resize,
    setColors(bg, ink, accent) {
      // valeurs sRGB gardées telles quelles : le shader écrit directement à l'écran (mêmes couleurs que le CSS)
      uniforms.uBg.value.setRGB(...bg);
      uniforms.uInk.value.setRGB(...ink);
      uniforms.uAccent.value.setRGB(...accent);
      uniforms.uInvert.value = bg[0] * 0.3 + bg[1] * 0.59 + bg[2] * 0.11 > 0.5 ? 1 : 0;   // fond clair
      if (compiled && !raf) draw();
    },
    setMood(m) {
      if (m === mood) return;
      mood = m;
      mode = MOODS[m].mode;   // d'un coup, comme au pied de page
      dustBase = opts.still ? 0 : MOODS[m].dust;
      if (compiled && !raf) draw();
    },
    look(x, y) { gaze.x = Math.max(-1, Math.min(1, x)); gaze.y = Math.max(-1, Math.min(1, y)); },
    puff() { if (!opts.still) burst = Math.min(4, burst + 0.9); },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      geo.dispose(); material.dispose(); material.normalMap?.dispose();
      rt.dispose(); glyphTex.dispose();
      post.geometry.dispose(); (post.material as THREE.Material).dispose();
      renderer.dispose();
    },
  };
}
