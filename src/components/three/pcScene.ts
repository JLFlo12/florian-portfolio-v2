import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { gpuTier } from './webgl';

/* ───────────────────────────────────────────────────────────────
   Le vieux PC de l'intro (fx/PcIntro) : un vrai IBM 5150 (2026-11-27 ; modèle 3D « IBM 5150 » de DoZ84 sur Sketchfab,
   licence Sketchfab Standard ; converti par Blender en public/pc/ibm-5150.glb : unité centrale, écran, clavier et son
   câble, textures réduites à 1024 px ; le bureau et les objets autour retirés). Il est dans une pièce sombre et enfumée,
   à droite de l'image, vu de trois quarts (sa phrase est à gauche, en HTML) ; son verre reçoit un écran cathodique
   dessiné ici, qui montre l'accueil du site en sombre : c'est la vraie lumière de la pièce, elle éclaire un peu le
   clavier devant, et elle bave en halo (bloom). L'image passe par une cassette VHS. On s'en approche en défilant, d'un
   seul mouvement de caméra : elle passe de face, puis avance dans l'écran jusqu'à ce que le verre remplisse la fenêtre ;
   il devient noir, et le démarrage BIOS (fx/Preloader) prend le relais en plein écran. Le site est donc ce que montre ce
   vieil écran (d'où ses coins arrondis, CrtScreen).
   ─────────────────────────────────────────────────────────────── */

export interface PcSceneOptions {
  fr: boolean;
  /** la première image est affichée */
  onFirstFrame?: () => void;
  /** à chaque image : l'avancée vers l'écran (0 → 1) et le noir par-dessus (0 → 1) */
  onFrame?: (progress: number, black: number) => void;
  /** on est entré dans l'écran (ou le rendu a échoué) : le démarrage peut commencer */
  onEnter: () => void;
}
export interface PcScene { dispose(): void }

/* ——— Mesures (mètres) ——— */
const FOV = 34;
const MODEL_URL = '/pc/ibm-5150.glb';
const UNIT_WIDTH = 0.495;   // l'unité centrale d'un vrai IBM 5150 fait 49,5 cm de large : le modèle est mis à cette échelle
const AZ0 = 0.62;    // de trois quarts, depuis la droite : le PC regarde sa phrase, à gauche
const EL0 = 0.16;    // un peu d'en haut
const SCREEN_LIGHT = 0.55;   // la lumière de l'écran allumé : la seule vraie lumière de la pièce (2026-11-27)

const COLORS = { desk: 0x251f1a };

/* ——— Petits outils ——— */
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const smoother = (x: number) => { const t = clamp01(x); return t * t * t * (t * (t * 6 - 15) + 10); };
const easeOut = (x: number) => { const t = clamp01(x); return 1 - (1 - t) * (1 - t); };
const damp = (a: number, b: number, lambda: number, dt: number) => a + (b - a) * (1 - Math.exp(-lambda * dt));

/** L'écran allumé : l'accueil du site en petit, en sombre comme le site (la planète noire au bord orange, ses terres en
 *  points, le nom), comme une image d'attente. Sa lumière, faible et orangée, est celle qui éclaire la pièce. */
function drawScreen(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d') as (CanvasRenderingContext2D & { letterSpacing?: string; fontStretch?: string }) | null;
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#080605';
  ctx.fillRect(0, 0, W, H);
  // la planète : son halo, le disque noir, son bord net et lumineux
  const cx = W * 0.66, cy = H * 0.62, r = H * 0.34;
  const halo = ctx.createRadialGradient(cx, cy, r * 0.94, cx, cy, r * 1.6);
  halo.addColorStop(0, 'rgba(255,150,70,1)');
  halo.addColorStop(0.1, 'rgba(255,105,35,0.8)');
  halo.addColorStop(0.42, 'rgba(210,62,16,0.22)');
  halo.addColorStop(1, 'rgba(140,34,6,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#060404';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,196,140,0.95)';
  ctx.stroke();
  // ses terres, en points, plus vives près du bord éclairé (toujours les mêmes : tirage à graine fixe)
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 1600; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.97;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    if (Math.sin(x * 0.021 + Math.sin(y * 0.017) * 2.2) * Math.cos(y * 0.025 - x * 0.006) < 0.25) continue;
    const edge = d / r;
    ctx.fillStyle = `rgba(255,${130 + Math.round(60 * edge)},70,${(0.12 + 0.55 * edge * edge).toFixed(3)})`;
    ctx.fillRect(x, y, 2.2, 2.2);
  }
  // le nom, devant
  const family = '"Hubot Sans", Arial, sans-serif';
  ctx.font = `900 200px ${family}`;
  if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const size = (200 * W * 0.84) / ctx.measureText('FLORIAN').width;
  ctx.font = `900 ${size.toFixed(1)}px ${family}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4ede2';
  ctx.fillText('FLORIAN', W * 0.08, H * 0.47);
  ctx.font = `600 ${(size * 0.16).toFixed(1)}px ${family}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(size * 0.05).toFixed(1)}px`;
  ctx.fillStyle = 'rgba(214,204,190,0.8)';
  ctx.fillText('GIRARDOT LAHOGUE', W * 0.085, H * 0.47 + size * 0.34);
}

function radial(size: number, stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ——— L'écran cathodique : verre sombre, image un peu bombée, lignes de balayage, reflets ——— */
const SCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const SCREEN_FRAG = /* glsl */ `
  uniform sampler2D uText;
  uniform float uTime, uPower, uRefl, uBright;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec2 c = vUv - 0.5;
    // l'image du tube, un peu bombée
    vec2 q = c * 2.0;
    q *= 1.0 + q.yx * q.yx * 0.045;
    vec2 uv = q * 0.5 + 0.5;
    float inside = step(abs(q.x), 1.0) * step(abs(q.y), 1.0);
    // ses couleurs bavent un peu (le rouge traîne à droite)
    vec3 img = vec3(texture2D(uText, uv - vec2(0.0025, 0.0)).r, texture2D(uText, uv).g, texture2D(uText, uv + vec2(0.0015, 0.0)).b);
    // lignes de balayage, effacées quand elles deviennent plus fines qu'un pixel (pas de moirage de loin)
    float rows = 230.0;
    float sl = 0.5 + 0.5 * cos(uv.y * rows * 6.2831853);
    float fw = fwidth(uv.y * rows);
    float lineVis = 1.0 - smoothstep(0.12, 0.4, fw);
    float scan = mix(1.0, 0.55 + 0.45 * sl, lineVis);
    float flick = 0.992 + 0.008 * sin(uTime * 37.0);
    // plus sombre vers les bords du tube
    vec2 e = c * vec2(1.0, 1.12);
    float vig = 1.0 - smoothstep(0.08, 0.34, dot(e, e)) * 0.55;
    // l'image est plus lumineuse que tout le reste : c'est elle qui fait le halo (bloom)
    vec3 phos = img * uBright * scan * flick * vig * uPower * inside;
    // le verre : gris très sombre ; de près, la trame du balayage apparaît (comme sur l'écran du démarrage, qui prend
    // le relais)
    vec3 glass = vec3(0.012, 0.011, 0.01) * mix(1.0, 0.62 + 0.38 * sl, lineVis) * vig;
    // reflets : le bord (Fresnel) et une fenêtre floue en haut à gauche ; ils s'effacent quand on entre
    vec3 n = normalize(vN);
    vec3 v = normalize(vV);
    float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
    vec2 h = (vUv - vec2(0.26, 0.79)) * vec2(2.4, 5.5);
    float hl = exp(-dot(h, h)) * 0.05;
    vec3 col = glass + phos + vec3(0.95, 0.88, 0.8) * (fres * 0.14 + hl) * uRefl;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

/* ——— La poussière dans la lumière (le motif du site : des poussières crème, une sur cinq orange) ——— */
const DUST_VERT = /* glsl */ `
  uniform float uTime, uPx;
  attribute float aSeed;
  attribute vec3 aColor;
  varying vec3 vC;
  varying float vA;
  void main() {
    vec3 p = position;
    p.y = mod(p.y + uTime * (0.006 + 0.008 * fract(aSeed * 7.31)), 0.95);
    p.x += sin(uTime * 0.13 + aSeed * 6.283) * 0.05;
    p.z += cos(uTime * 0.11 + aSeed * 4.1) * 0.05;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = -mv.z;
    gl_PointSize = max(uPx * (0.006 + 0.004 * fract(aSeed * 13.7)) / max(dist, 0.05), 3.0);
    vA = smoothstep(0.12, 0.45, dist) * (0.15 + 0.35 * fract(aSeed * 3.77)) * smoothstep(0.0, 0.12, p.y) * smoothstep(0.95, 0.75, p.y);
    vC = aColor;
    gl_Position = projectionMatrix * mv;
  }`;
const DUST_FRAG = /* glsl */ `
  varying vec3 vC;
  varying float vA;
  void main() {
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vC * a * vA, 1.0);
    #include <colorspace_fragment>
  }`;

/* ——— La fumée de la pièce (au loin, sur une sphère autour de tout) et la brume au sol : un bruit fractal déformé, lu
   dans une texture calculée une fois (noiseTexture) plutôt que recalculé à chaque pixel (trop cher sur puce intégrée) ——— */

/** Bruit fractal qui se répète sans couture (256 px, 5 octaves) : deux tirages différents, en rouge et en vert. */
function noiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const lattice = (period: number, seed: number) => {
    const a = new Float32Array(period * period);
    let s = seed;
    for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; }
    return a;
  };
  const layers = [11, 523].map((seed) => [4, 8, 16, 32, 64].map((period, i) => ({ period, w: 0.5 ** (i + 1), a: lattice(period, seed + i * 97) })));
  const sample = (octaves: { period: number; w: number; a: Float32Array }[], x: number, y: number) => {
    let v = 0;
    for (const o of octaves) {
      const fx = (x / size) * o.period, fy = (y / size) * o.period;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const x1 = (ix + 1) % o.period, y1 = (iy + 1) % o.period;
      const top = o.a[iy * o.period + ix] + (o.a[iy * o.period + x1] - o.a[iy * o.period + ix]) * tx;
      const bottom = o.a[y1 * o.period + ix] + (o.a[y1 * o.period + x1] - o.a[y1 * o.period + ix]) * tx;
      v += o.w * (top + (bottom - top) * ty);
    }
    return v / 0.96875;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      data[k] = Math.round(sample(layers[0], x, y) * 255);
      data[k + 1] = Math.round(sample(layers[1], x, y) * 255);
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
const SMOKE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDir;
  void main() {
    vUv = uv;
    vDir = normalize(mat3(modelMatrix) * position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const SMOKE_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform vec3 uColor, uWarm, uGlowDir;
  varying vec2 vUv;
  varying vec3 vDir;
  void main() {
    vec2 p = vec2(vUv.x * 3.5, vUv.y * 1.25);
    float q = texture2D(uNoise, p + vec2(uTime * 0.005, uTime * 0.0075)).g;
    float n = texture2D(uNoise, p + q * 0.42 + vec2(uTime * 0.003, 0.0)).r;
    float smoke = smoothstep(0.38, 0.92, n);
    // elle traîne bas, au-dessus de l'horizon (fondue juste au-dessus : le bureau la coupe là, sans quoi une ligne
    // droite se voit) ; rien en haut ; plus claire et plus chaude derrière le PC
    float low = smoothstep(0.86, 0.5, vUv.y) * smoothstep(0.5, 0.57, vUv.y);
    float glow = pow(max(dot(normalize(vDir), uGlowDir), 0.0), 6.0);
    gl_FragColor = vec4(mix(uColor, uWarm, glow) * smoke * (0.35 + 0.95 * glow) * low, 1.0);
  }`;
const MIST_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const MIST_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime, uK;
  uniform vec3 uColor;
  varying vec3 vW;
  void main() {
    vec2 p = vW.xz * 0.4;
    float q = texture2D(uNoise, p * 0.7 - uTime * 0.0075).g;
    float n = texture2D(uNoise, p + vec2(uTime * 0.0125, uTime * 0.005) + q * 0.3).r;
    float near = smoothstep(1.4, 0.15, length(vW.xz - vec2(0.0, 0.4)));   // devant l'écran, là où il éclaire
    gl_FragColor = vec4(uColor * smoothstep(0.4, 0.9, n) * near * uK, 1.0);
  }`;

/* ——— La cassette : la bande flotte (chaque bande de pixels glisse un peu de côté, une douzaine de fois par seconde), la
   couleur bave (le rouge traîne à droite, le bleu à gauche : la chrominance floue du VHS), un peu de bruit en couleur.
   Rien qui roule, pas de bande blanche (refusés sur le site le 2026-11-26). Les lignes de balayage et le grain sont en
   CSS, par-dessus la phrase aussi (.pc-intro__vhs). ——— */
const VHS = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uK: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uK;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n1(float x) { float i = floor(x), f = fract(x); return mix(hash(vec2(i, 0.37)), hash(vec2(i + 1.0, 0.37)), f * f * (3.0 - 2.0 * f)); }
    void main() {
      vec2 uv = vUv;
      // une onde lente et continue (2026-11-27, « ça clignote toujours » : par bandes de 5 px, même glissantes, les
      // contours bouillonnaient)
      float wob = sin(uv.y * 24.0 + uTime * 0.9) * 0.3 + sin(uv.y * 6.0 - uTime * 0.5) * 0.2;
      uv.x += wob * uK / uRes.x;
      vec2 px = vec2(uK / uRes.x, 0.0);
      vec3 c;
      c.g = texture2D(tDiffuse, uv).g;
      c.r = texture2D(tDiffuse, uv - px * 2.0).r * 0.5 + texture2D(tDiffuse, uv - px * 4.5).r * 0.3 + texture2D(tDiffuse, uv).r * 0.2;
      c.b = texture2D(tDiffuse, uv + px * 1.5).b * 0.6 + texture2D(tDiffuse, uv + px * 3.0).b * 0.4;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 0.9);
      float tick = floor(uTime * 60.0);
      vec2 g = floor(uv * uRes);
      vec3 nz = vec3(hash(g + tick * 17.0), hash(g + tick * 31.0 + 4.0), hash(g + tick * 7.0 + 9.0)) - 0.5;
      c += nz * 0.004 * uK * (0.4 + l);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
      // dernière passe : elle fait aussi la mise en couleurs de l'écran (une passe plein écran de moins)
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function createPcScene(host: HTMLElement, opts: PcSceneOptions): PcScene {
  const low = gpuTier() === 'low';
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // puce intégrée : une image plus petite (la cassette VHS est floue de toute façon)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 0.8 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;   // rien ne bouge dans la pièce : l'ombre est calculée une fois
  renderer.shadowMap.needsUpdate = true;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040303);
  const fog = new THREE.Fog(0x040303, 2, 5);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.01, 30);

  // repères du PC, connus une fois le modèle chargé (setup) : le centre du verre et son axe, sa partie visible, le milieu
  // du PC et la taille de l'ensemble (pour le cadrage)
  const S = new THREE.Vector3(0, 0.3, 0);
  const N = new THREE.Vector3(0, 0, 1);
  const T0 = new THREE.Vector3(0, 0.2, 0);
  const VIS = { w: 0.25, h: 0.18 };
  let R = 0.4, AZ_END = 0, EL_END = 0;

  // reflets doux du plastique : une pièce neutre, très atténuée
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.015;

  /* ——— Image : le rendu (en haute dynamique), le halo des parties les plus lumineuses (l'écran, le voyant), puis la
     cassette VHS, qui fait aussi la mise en couleurs de l'écran du visiteur ——— */
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 1);
  if (low) {   // puce intégrée : le halo calculé à demi-résolution (il est flou, ça ne se voit pas)
    const setSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w: number, h: number) => setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
  }
  // par sécurité, le halo ignore toute valeur invalide (NaN, infini) : sinon un seul pixel noircit toute l'image
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
    'gl_FragColor = mix( outputColor, texel, alpha );',
    'gl_FragColor = mix( outputColor, texel, alpha ); if ( any( isnan( gl_FragColor ) ) || any( isinf( gl_FragColor ) ) ) gl_FragColor = vec4( 0.0 );',
  );
  composer.addPass(bloom);
  const vhs = new ShaderPass(VHS);
  composer.addPass(vhs);

  /* ——— Lumières : la pièce est dans le noir (2026-11-27, « un effet d'obscurité, la lumière du PC qui éclaire un peu
     devant ») : l'écran allumé est la vraie lumière (un projecteur très large posé contre le verre, tourné vers l'avant
     et le bas, qui décroît doucement : il éclaire le clavier, l'avant du socle et le bureau devant ; le cadre de l'écran
     reste dans l'ombre) ; une lampe à peine allumée en haut pour la forme du PC, un contre-jour qui détache les bords ——— */
  const screenLight = new THREE.SpotLight(0xffb27a, SCREEN_LIGHT, 1.8, 1.2, 1, 1.4);
  scene.add(screenLight, screenLight.target);
  const key = new THREE.SpotLight(0xfff3e6, 0.7, 0, 0.32, 1, 2);   // à peine : la forme du PC dans le noir
  key.position.set(-0.85, 2.6, 1.15);
  key.target.position.set(0, 0.12, -0.05);
  key.castShadow = true;
  key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  key.shadow.camera.near = 1.6;
  key.shadow.camera.far = 4.4;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 3;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffc49a, 0.9);
  rim.position.set(0.4, 0.9, -1.8);   // de derrière : les arêtes du haut s'allument, le flanc vu reste sombre
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0x2f2b27, 0x040303, 0.035));

  /* ——— Le PC : le vrai modèle, mis à l'échelle et posé sur le bureau ; son verre reçoit l'écran cathodique ——— */
  const pc = new THREE.Group();
  scene.add(pc);
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 720;
  drawScreen(screenCanvas);
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const screenMat = new THREE.ShaderMaterial({
    uniforms: { uText: { value: screenTex }, uTime: { value: 0 }, uPower: { value: 1 }, uRefl: { value: 1 }, uBright: { value: 2 } },
    vertexShader: SCREEN_VERT,
    fragmentShader: SCREEN_FRAG,
  });

  let ready = false;
  const setup = (model: THREE.Object3D) => {
    // à l'échelle (l'unité centrale à sa vraie largeur), centré sur elle, posé sur le bureau
    model.updateMatrixWorld(true);
    const unitObj = model.getObjectByName('Caja') ?? model;
    const unit = new THREE.Box3().setFromObject(unitObj);
    model.scale.setScalar(UNIT_WIDTH / Math.max(1e-6, unit.max.x - unit.min.x));
    model.updateMatrixWorld(true);
    unit.setFromObject(unitObj);
    const all = new THREE.Box3().setFromObject(model);
    model.position.set(-(unit.min.x + unit.max.x) / 2, -all.min.y, -(unit.min.z + unit.max.z) / 2);
    model.updateMatrixWorld(true);
    unit.setFromObject(unitObj);
    all.setFromObject(model);

    let glass: THREE.Mesh | null = null;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined;
      if (mat?.name === 'Pantalla') glass = m;
      else if (mat?.isMeshStandardMaterial) {
        // le relief des textures, trop marqué (le plastique avait l'air froissé), et le blanc cassé chaud des IBM d'époque
        if (mat.normalMap) mat.normalScale.set(0.22, 0.22);
        if (mat.map) mat.color.setRGB(1, 0.95, 0.88);
      }
    });
    pc.add(model);

    // le cadrage : le milieu de l'ensemble (un peu bas) et sa taille
    const size = all.getSize(new THREE.Vector3());
    all.getCenter(T0);
    T0.y *= 0.8;
    R = (size.length() / 2) * 0.72;

    // contact sous l'unité centrale
    const us = unit.getSize(new THREE.Vector3());
    contact.position.set(0, 0.0006, (unit.min.z + unit.max.z) / 2);
    contact.scale.set((us.x * 1.3) / 0.66, 1, (us.z * 1.3) / 0.6);

    // le verre : son axe (normales moyennes, tournées vers l'avant), sa partie visible, et des coordonnées de texture
    // refaites à plat (celles du modèle visaient son image d'origine)
    const g = glass as THREE.Mesh | null;
    if (g) {
      const geo = g.geometry as THREE.BufferGeometry;
      const pos = geo.attributes.position, nor = geo.attributes.normal;
      const nm = new THREE.Matrix3().getNormalMatrix(g.matrixWorld);
      const v = new THREE.Vector3(), n = new THREE.Vector3();
      N.set(0, 0, 0);
      if (nor) for (let i = 0; i < nor.count; i++) { n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.add(n.z < 0 ? n.negate() : n); }
      if (N.lengthSq() < 1e-6) N.set(0, 0, 1);
      N.normalize();
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), N).normalize();
      const up = new THREE.Vector3().crossVectors(N, right).normalize();
      const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
      const ab = new Float32Array(pos.count * 2);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, f1 = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(g.matrixWorld).sub(c);
        const a = v.dot(right), b = v.dot(up), f = v.dot(N);
        ab[i * 2] = a; ab[i * 2 + 1] = b;
        a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); f1 = Math.max(f1, f);
      }
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = (ab[i * 2] - a0) / Math.max(1e-6, a1 - a0);
        uv[i * 2 + 1] = (ab[i * 2 + 1] - b0) / Math.max(1e-6, b1 - b0);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.material = screenMat;
      g.castShadow = false;
      VIS.w = (a1 - a0) * 0.9;
      VIS.h = (b1 - b0) * 0.9;
      S.copy(c).addScaledVector(N, f1);
      AZ_END = Math.atan2(N.x, N.z);
      EL_END = Math.asin(THREE.MathUtils.clamp(N.y, -1, 1));
    }
    screenLight.position.copy(S).addScaledVector(N, 0.02);
    screenLight.target.position.copy(S).addScaledVector(N, 0.5).add(new THREE.Vector3(0, -0.3, 0));
    key.target.position.copy(T0);
    fit();
    renderer.shadowMap.needsUpdate = true;
    ready = true;
    if (import.meta.env.DEV) console.info('[pc] modèle', { S: S.toArray(), N: N.toArray(), VIS, R, T0: T0.toArray() });
    if (!disposed && !document.hidden) raf = requestAnimationFrame(frame);
  };
  new GLTFLoader().load(
    MODEL_URL,
    (gltf) => { if (!disposed) setup(gltf.scene); },
    undefined,
    () => { if (!disposed) enter(); },   // pas de modèle : on passe au démarrage
  );

  /* ——— La pièce : un bureau sombre, éclairé seulement sous la lampe, l'ombre au contact du PC, de la fumée au loin
     (plus claire et plus chaude derrière le PC) et une brume au sol que l'écran éclaire (le vignettage est en CSS,
     .pc-intro__vignette) ——— */
  // sans reflet de la pièce : vu en rasant, au loin, il s'éclaircirait (Fresnel) au lieu de se perdre dans le noir
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: COLORS.desk, roughness: 0.9, metalness: 0, envMapIntensity: 0 }));
  desk.receiveShadow = true;
  scene.add(desk);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: radial(128, [[0, 'rgba(0,0,0,0.62)'], [0.55, 'rgba(0,0,0,0.32)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false, toneMapped: false }),
  );
  contact.position.set(0, 0.0006, -0.01);
  scene.add(contact);
  const noise = noiseTexture();
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: noise },
      uTime: { value: 0 },
      uColor: { value: new THREE.Vector3(0.016, 0.014, 0.015) },
      uWarm: { value: new THREE.Vector3(0.04, 0.024, 0.015) },
      uGlowDir: { value: new THREE.Vector3(-0.5, 0.18, -0.85).normalize() },   // derrière le PC, vu de la caméra de départ
    },
    vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG,
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const smoke = new THREE.Mesh(new THREE.SphereGeometry(7, 48, 24), smokeMat);
  smoke.rotation.y = 2.19;   // la couture du motif passe derrière la caméra
  scene.add(smoke);
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uNoise: { value: noise }, uTime: { value: 0 }, uK: { value: 1 }, uColor: { value: new THREE.Vector3(0.03, 0.022, 0.017) } },
    vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), mistMat);
  mist.position.y = 0.012;
  scene.add(mist);

  // la poussière
  const DUST_N = low ? 60 : 100;
  const dustGeo = new THREE.BufferGeometry();
  {
    const p = new Float32Array(DUST_N * 3), seed = new Float32Array(DUST_N), col = new Float32Array(DUST_N * 3);
    const cream = new THREE.Color(1, 0.86, 0.66).multiplyScalar(0.55), orange = new THREE.Color(1, 0.45, 0.15).multiplyScalar(0.7);
    for (let i = 0; i < DUST_N; i++) {
      // autour et derrière le PC, jamais dans le couloir de la caméra (devant l'écran)
      let x = 0, z = 0;
      do { x = (Math.random() * 2 - 1) * 1.2; z = -0.9 + Math.random() * 1.5; } while (Math.abs(x) < 0.5 && z > -0.1);
      p[i * 3] = x;
      p[i * 3 + 1] = Math.random() * 0.95;
      p[i * 3 + 2] = z;
      seed[i] = Math.random();
      const c = i % 5 === 0 ? orange : cream;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    dustGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  }
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
    vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // les textes attendent leurs polices (déjà sur le site : c'est rapide) ; d'ici là, une police de secours
  let disposed = false;
  if (document.fonts) {
    Promise.race([
      Promise.all(['900 72px "Hubot Sans"', '600 24px "Mona Sans"', '800 72px "Hubot Sans"'].map((f) => document.fonts.load(f))),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]).then(() => {
      if (disposed) return;
      drawScreen(screenCanvas);
      screenTex.needsUpdate = true;
    }, () => {});
  }

  /* ——— Cadrage : au départ, le PC grand, à droite de l'image (sa phrase est à gauche) ; en portrait, en bas (la phrase
     au-dessus). L'image est décalée (setViewOffset) sans changer la perspective. À l'arrivée, le verre remplit la fenêtre,
     au centre ——— */
  let d0 = 1.4, dEnd = 0.25, offX = 0, offY = 0, W = 1, H = 1;
  const fit = () => {
    W = window.innerWidth;
    H = window.innerHeight;
    renderer.setSize(W, H, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
    camera.aspect = W / H;
    const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const wide = camera.aspect >= 1.15;
    // le PC (rayon R, mesuré sur le modèle) tient dans 80 % de la hauteur, dans la moitié droite en paysage
    const rFrac = Math.min(0.46, camera.aspect * (wide ? 0.27 : 0.44));
    d0 = R / (tanH * rFrac * 2);
    offX = wide ? -0.21 : 0;
    offY = wide ? 0.02 : -0.16;
    dEnd = Math.min(VIS.h / 2 / tanH, VIS.w / 2 / (tanH * camera.aspect)) * 0.84;
    fog.near = d0 + 0.6;
    fog.far = d0 + 3.5;
    dustMat.uniforms.uPx.value = (H * renderer.getPixelRatio()) / (2 * tanH);
    vhs.uniforms.uRes.value.set(W * renderer.getPixelRatio(), H * renderer.getPixelRatio());
  };
  fit();

  /* ——— Avancer : molette, glisser, flèches ; un clic (ou Entrée) fait tout le chemin ——— */
  let time = 0, goal = 0, midP = 0, prog = 0, vel = 0;
  let tween: { p0: number; v0: number; t0: number; T: number; fast: boolean } | null = null;
  const ptr = { x: 0, y: 0, gx: 0, gy: 0 };
  const lock = (fast = false) => {
    if (tween && (tween.fast || !fast)) return;
    const T = fast ? 0.9 : THREE.MathUtils.clamp(0.9 + 1.3 * (1 - prog), 0.9, 2.2);
    const v0 = Math.min(Math.max(vel, 0), (2.8 * (1 - prog)) / T);   // sans dépasser l'écran
    tween = { p0: prog, v0, t0: time, T, fast };
  };
  const push = (dp: number) => {
    if (tween) return;
    goal = clamp01(goal + dp);
    if (goal >= 0.6) lock();   // passé ce point, la caméra finit le chemin seule
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();   // la page dessous ne défile pas (Lenis écoute la fenêtre)
    const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
    push(px / 1100);   // environ 7 crans de molette
  };
  let touchY: number | null = null;
  let down: { x: number; y: number; t: number } | null = null;
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (e.pointerType !== 'mouse') touchY = e.clientY;
  };
  const onMove = (e: PointerEvent) => {
    ptr.gx = (e.clientX / window.innerWidth) * 2 - 1;
    ptr.gy = (e.clientY / window.innerHeight) * 2 - 1;
    if (touchY !== null) { push((touchY - e.clientY) / (window.innerHeight * 1.2)); touchY = e.clientY; }
  };
  const onUp = (e: PointerEvent) => {
    touchY = null;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8 && performance.now() - down.t < 600) lock();
    down = null;
  };
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowDown' || k === 'PageDown') push(0.18);
    else if (k === 'ArrowUp' || k === 'PageUp') push(-0.18);
    else if (k === 'Enter' || k === ' ') lock();
    else if (k === 'Escape') lock(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  host.addEventListener('wheel', onWheel, { passive: false });
  host.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', fit);

  /* ——— La caméra : un seul mouvement, de trois quarts à face (fini aux trois quarts du chemin), le PC revenant au
     centre de l'image, puis tout droit dans l'écran ; la distance suit une progression géométrique (vitesse d'approche
     constante à l'œil) ——— */
  const target = new THREE.Vector3();
  const place = (p: number) => {
    const k = easeOut(p / 0.75);
    const free = 1 - k;
    const arrival = (1 - smoother(time / 2.8)) * free;   // à l'ouverture, la caméra se pose
    const az = AZ0 * free + AZ_END * k + (0.01 * Math.sin(time * 0.21) + 0.035 * ptr.x) * free + 0.1 * arrival;
    const el = EL0 * free + EL_END * k + (0.005 * Math.sin(time * 0.27 + 1.3) - 0.02 * ptr.y) * free + 0.03 * arrival;
    const d = d0 * Math.pow(dEnd / d0, p) * (1 + 0.14 * arrival);
    target.lerpVectors(T0, S, easeOut(p / 0.65));
    camera.position.set(
      target.x + Math.sin(az) * Math.cos(el) * d,
      target.y + Math.sin(el) * d,
      target.z + Math.cos(az) * Math.cos(el) * d,
    );
    camera.lookAt(target);
    const o = 1 - easeOut(p / 0.55);
    camera.setViewOffset(W, H, offX * W * o, offY * H * o, W, H);
  };

  /* ——— Boucle ——— */
  let raf = 0, last = 0, first = false, entered = false, direct = false;
  const enter = () => {
    if (entered) return;
    entered = true;
    cancelAnimationFrame(raf);
    opts.onEnter();
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    time += dt;
    const before = prog;
    if (tween) {
      const s = Math.min(1, (time - tween.t0) / tween.T);
      const s2 = s * s, s3 = s2 * s;
      prog = Math.min(1, (2 * s3 - 3 * s2 + 1) * tween.p0 + (s3 - 2 * s2 + s) * tween.T * tween.v0 + (3 * s2 - 2 * s3));
      if (s >= 1) prog = 1;
    } else {
      midP = damp(midP, goal, 8, dt);
      prog = damp(prog, midP, 4.6, dt);
    }
    vel = (prog - before) / dt;
    ptr.x = damp(ptr.x, ptr.gx, 2.5, dt);
    ptr.y = damp(ptr.y, ptr.gy, 2.5, dt);

    place(prog);
    const power = 1 - smooth((prog - 0.84) / 0.12);   // l'écran se vide juste avant qu'on y entre
    const u = screenMat.uniforms;
    u.uTime.value = time;
    u.uPower.value = power;
    u.uRefl.value = 1 - smooth((prog - 0.7) / 0.25);
    screenLight.intensity = SCREEN_LIGHT * power;
    mistMat.uniforms.uK.value = power;
    dustMat.uniforms.uTime.value = time;
    smokeMat.uniforms.uTime.value = time;
    mistMat.uniforms.uTime.value = time;
    vhs.uniforms.uTime.value = time;
    if (direct) renderer.render(scene, camera); else composer.render(dt);

    const black = Math.max(1 - smooth(time / 1.2), smooth((prog - 0.9) / 0.08));
    opts.onFrame?.(prog, black);
    if (!first) { first = true; opts.onFirstFrame?.(); }
    if (tween && prog >= 1) enter();
  };

  // onglet caché : la boucle s'arrête ; contexte WebGL perdu : on passe au démarrage
  const onVisible = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && !entered && !disposed && ready) { last = 0; raf = requestAnimationFrame(frame); }
  };
  document.addEventListener('visibilitychange', onVisible);
  const onLost = (e: Event) => { e.preventDefault(); enter(); };
  canvas.addEventListener('webglcontextlost', onLost);

  // pour les captures de test (développement seulement) : se placer à un point du chemin
  if (import.meta.env.DEV) {
    (window as unknown as { __pc?: unknown }).__pc = {
      at: (p: number) => { tween = null; goal = midP = prog = clamp01(p); },
      lock: (fast = false) => lock(fast),
      state: () => ({ prog, goal, tween: !!tween, d0, dEnd }),
      fx: (o: { bloom?: boolean; vhs?: boolean; smoke?: boolean; mist?: boolean; light?: boolean; dust?: boolean; direct?: boolean }) => {
        if (o.direct !== undefined) direct = o.direct;
        if (o.bloom !== undefined) bloom.enabled = o.bloom;
        if (o.vhs !== undefined) vhs.enabled = o.vhs;
        if (o.smoke !== undefined) smoke.visible = o.smoke;
        if (o.mist !== undefined) mist.visible = o.mist;
        if (o.light !== undefined) screenLight.visible = o.light;
        if (o.dust !== undefined) dust.visible = o.dust;
      },
    };
  }

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', onVisible);
      canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
      });
      screenTex.dispose();
      noise.dispose();
      env.dispose();
      bloom.dispose();
      vhs.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      if (import.meta.env.DEV) delete (window as unknown as { __pc?: unknown }).__pc;
    },
  };
}
