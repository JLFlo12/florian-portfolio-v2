import * as THREE from 'three';
import { makeRng, type Quality } from './kit';
import { DEPART, OPENING } from '@/components/station/scrollTimeline';
import { STAR_GLOW_GLSL, STAR_GLOW_SIZE } from '@/components/three/starGlow';
import { orbitFit } from '@/components/three/planetState';

/* ───────────────────────────────────────────────────────────────
   SpaceEnvironment : le décor autour de la station.
   - étoiles (taille et éclat variés, scintillement léger) et Voie lactée discrète ;
   - planète en contrebas, surtout côté nuit : continents sombres, villes orange,
     liseré d'atmosphère doré au terminateur ;
   - soleil (halo) ; poussières qui défilent près de la caméra (sensation de vitesse) ;
   - carte d'environnement (reflets des métaux) générée depuis ce même ciel.
   ─────────────────────────────────────────────────────────────── */

export interface SpaceEnvironment {
  group: THREE.Group;
  envMap: THREE.Texture;
  /** spin : rotation de la planète sur elle-même (radians, s'ajoute à sa position de départ) ;
   *  fx : présence des effets de la station (0 : l'image du globe du hero, 1 : la visite) ; call : l'étoile du parcours
   *  (fin de la visite : le ciel s'éteint autour d'elle) ; lit : l'étoile du parcours brille déjà parmi les autres (avant call) */
  update(camera: THREE.PerspectiveCamera, time: number, spin?: number, fx?: number, call?: number, lit?: number): void;
  dispose(): void;
}

const NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm(vec3 p) {
  float f = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { f += a * snoise(p); p *= 2.03; a *= 0.5; }
  return f;
}`;

/* ——— La planète du hero : mêmes continents (même bruit) et couleurs rendues par la station ———
   La station passe par un tone mapping ACES (le hero écrit ses couleurs telles quelles, en couleurs affichées) : chaque
   couleur du hero est passée par l'inverse d'ACES (toStation), pour que l'écran affiche exactement la même. BG : le
   noir chaud du site (#0b0907), le fond derrière le globe du hero. */
const LAND_GLSL = /* glsl */ `
float landField(vec3 p) { return snoise(p * 1.45) * .62 + snoise(p * 3.3) * .28 + snoise(p * 8.) * .1; }
`;
const HERO_GLSL = /* glsl */ `
const vec3 BG = vec3(.0413, .0350, .0287);
vec3 srgbToLinear(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
// inverse du tone mapping ACES de three.js (exposition 1.05) : la couleur affichée sera celle du hero
vec3 toStation(vec3 hero) {
  vec3 y = clamp(srgbToLinear(clamp(hero, 0., .995)), 0., .995);
  const mat3 INV_OUT = mat3(0.643038, 0.059269, 0.005962, 0.311187, 0.931436, 0.063929, 0.045775, 0.009295, 0.930118);
  const mat3 INV_IN = mat3(1.764741, -0.147028, -0.036337, -0.675778, 1.160252, -0.162436, -0.088963, -0.013224, 1.198773);
  vec3 c = INV_OUT * y;
  vec3 A = 1. - .983729 * c, B = .0245786 - .432951 * c, C = -(.000090537 + .238081 * c);
  vec3 v = (-B + sqrt(max(B * B - 4. * A * C, 0.))) / (2. * A);
  return max(INV_IN * v, 0.) * (.6 / 1.05);
}
// couleur à écrire pour que l'écran affiche « hero » : sans tone mapping au plan d'ouverture et à la fin (fx = 0 : la
// sortie de la station y est linéaire, l'image est alors exactement celle du hero), avec ACES pendant la visite
vec3 heroOut(vec3 hero, float fx) { return mix(srgbToLinear(clamp(hero, 0., 1.)), toStation(hero), fx); }
`;

/* ——— Étoiles ——— */
const STAR_VERTEX = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
uniform float uTime;
uniform float uPixel;
uniform float uK;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.85 + 0.15 * sin(uTime * (0.6 + aPhase) + aPhase * 40.0);
  vColor = aColor * tw * uK;
  gl_PointSize = aSize * uPixel;
}`;
const STAR_FRAGMENT = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vColor * (exp(-r2 * 5.0) + 0.5 * exp(-r2 * 30.0)), 1.0);
}`;

/* ——— Ciel lointain : Voie lactée très discrète ——— */
const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FRAGMENT = /* glsl */ `
${NOISE}
${HERO_GLSL}
uniform vec3 uSun;
uniform float uEnv;
uniform float uFx;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 bandN = normalize(vec3(0.32, 0.86, -0.4));
  float band = exp(-pow(dot(d, bandN) * 3.4, 2.0));
  float cloud = smoothstep(-0.2, 0.9, fbm(d * 3.2)) * 0.7 + 0.3 * smoothstep(0.0, 1.0, fbm(d * 9.0 + 4.0));
  float dustLane = smoothstep(0.1, 0.5, fbm(d * 5.0 + 11.0)) * band;
  vec3 col = vec3(0.012, 0.010, 0.009) * band * cloud * (1.0 - 0.7 * dustLane);
  col += vec3(0.0016, 0.0013, 0.0011);
  // Pour la carte d'environnement : soleil et lueur de la planète en dessous
  float sun = max(dot(d, uSun), 0.0);
  col += uEnv * (vec3(1.0, 0.92, 0.82) * (pow(sun, 600.0) * 7.0 + pow(sun, 24.0) * 0.45) + vec3(0.07, 0.036, 0.016) * smoothstep(0.1, -0.6, d.y) + vec3(0.025, 0.022, 0.02) * smoothstep(-0.2, 0.6, -dot(d, uSun)));
  // pendant la visite, la Voie lactée (le noir chaud vient de l'étalonnage) ; au plan d'ouverture et à la fin, le fond
  // du site tel quel, sans étalonnage (même image que derrière le globe du hero, puis que le début de la section suivante)
  col = col * uFx + heroOut(BG * (1. - uFx), uFx);
  gl_FragColor = vec4(col, 1.0);
}`;

/* ——— Planète : la même que celle du hero (components/three/Planet.tsx) ———
   Mêmes continents (même bruit), mêmes points, même halo, même lumière dans le repère de la caméra : au fondu
   enchaîné de la fin du hero, les deux globes se superposent, à l'identique (couleurs par toStation, points et halo
   mélangés comme sur la toile du hero, effets de la station éteints tant que la caméra est au plan d'ouverture). */
const CORE_VERTEX = /* glsl */ `
varying vec3 vNormal;
varying vec3 vPos;
varying vec3 vView;
void main() {
  vPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = normalize(-mv.xyz);
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;
const CORE_FRAGMENT = /* glsl */ `
${NOISE}
${LAND_GLSL}
${HERO_GLSL}
uniform vec3 uLight, uAccent, uOcean, uOcean2, uLand, uLand2;
uniform vec2 uShade;
uniform float uRim, uFx;
varying vec3 vNormal;
varying vec3 vPos;
varying vec3 vView;
void main() {
  vec3 p = normalize(vPos);
  float n = landField(p);
  float isLand = smoothstep(.08, .14, n);
  float bands = sin(p.y * 22. + snoise(p * 2.) * 2.) * .5 + .5;
  vec3 ocean = mix(uOcean, uOcean2, bands * .35);
  vec3 ground = mix(uLand, uLand2, smoothstep(.14, .5, n));
  vec3 col = mix(ocean, ground, isLand * .85);
  float diff = max(dot(vNormal, normalize(uLight)), 0.);
  col *= uShade.x + diff * uShade.y;
  float fres = pow(1. - max(dot(vNormal, vView), 0.), 2.6);
  col += uAccent * fres * uRim;
  gl_FragColor = vec4(heroOut(col, uFx), 1.0);
}`;
const DOTS_VERTEX = /* glsl */ `
${NOISE}
${LAND_GLSL}
uniform float uSize, uPixel, uK, uRim;
uniform vec3 uLight, uAccent, uOcean, uOcean2, uLand, uLand2;
uniform vec2 uShade;
varying float vLand;
varying float vLit;
varying vec3 vCore;
void main() {
  vec3 p = normalize(position);
  float n = landField(p);
  vLand = smoothstep(.1, .15, n);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 nrm = normalize(normalMatrix * p);
  vLit = max(dot(nrm, normalize(uLight)), 0.);
  // couleur du noyau sous le point (même calcul que CORE_FRAGMENT) : le point s'y mélange comme sur la toile du hero
  float bands = sin(p.y * 22. + snoise(p * 2.) * 2.) * .5 + .5;
  vec3 ocean = mix(uOcean, uOcean2, bands * .35);
  vec3 ground = mix(uLand, uLand2, smoothstep(.14, .5, n));
  vec3 col = mix(ocean, ground, smoothstep(.08, .14, n) * .85) * (uShade.x + vLit * uShade.y);
  vCore = col + uAccent * pow(1. - max(dot(nrm, normalize(-mv.xyz)), 0.), 2.6) * uRim;
  gl_PointSize = clamp(uSize * uPixel * vLand * (uK / -mv.z), 0., 7. * uPixel);
  gl_Position = projectionMatrix * mv;
}`;
const DOTS_FRAGMENT = /* glsl */ `
${HERO_GLSL}
uniform vec3 uAccent, uCream;
uniform float uFx;
varying float vLand;
varying float vLit;
varying vec3 vCore;
void main() {
  if (vLand < .5) discard;
  vec2 c = gl_PointCoord - .5;
  if (dot(c, c) > .25) discard;
  vec3 col = mix(uAccent, uCream, smoothstep(.2, .75, vLit));
  // mélange fait en couleurs affichées, comme dans le hero, puis rendu opaque
  gl_FragColor = vec4(heroOut(mix(vCore, col, .5 + vLit * .5), uFx), 1.);
}`;
const HALO_VERTEX = /* glsl */ `
varying vec3 vView;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv; }`;
/* Le halo du hero est une sphère vue de dos (rayon 1,2) dont l'éclat dépend de la normale dans le repère de la caméra.
   Ici il est recalculé pour chaque pixel (rayon de vue, sphère analytique) : celui de la station (sa caméra), et celui
   du hero (sa caméra : focale 35°, globe en fin d'orbite) ; au plan d'ouverture (fx = 0), c'est celui du hero qui est
   dessiné, à l'identique ; pendant l'approche, celui de la station prend le relais. Le hero écrit sur une toile
   transparente : sa couleur est saturée à 1 avant d'être multipliée par l'alpha (i), son alpha vaut i². */
const HALO_FRAGMENT = /* glsl */ `
${HERO_GLSL}
uniform vec3 uColor, uCenter, uHeroC;
uniform float uK, uFx, uRadius, uHeroR, uHeroTan, uAspect, uOn;
uniform vec2 uViewport;
varying vec3 vView;
float glowOf(vec3 d, vec3 c, float r, float k) {
  float b = dot(d, c);
  float disc = b * b - (dot(c, c) - r * r);
  if (disc < 0.) return 0.;
  vec3 n = (d * (b + sqrt(disc)) - c) / r;   // face arrière (la plus lointaine)
  return pow(max(.72 - n.z, 0.), 3.2) * k;
}
void main() {
  float iS = glowOf(normalize(vView), uCenter, uRadius, uK);
  vec2 ndc = gl_FragCoord.xy / uViewport * 2. - 1.;
  float iH = glowOf(normalize(vec3(ndc.x * uHeroTan * uAspect, ndc.y * uHeroTan, -1.)), uHeroC, uHeroR, .45);
  float i = mix(iH, iS, uFx) * uOn;   // uOn : 0 quand la caméra est dans l'atmosphère (le halo l'entourerait de toutes parts)
  vec3 B = BG * (1. - uFx);
  vec3 D = min(uColor * i * 2.4, vec3(1.)) * i + B * (1. - min(i * i, 1.));
  gl_FragColor = vec4(heroOut(D, uFx) - heroOut(B, uFx), 0.0);
}`;

/* ——— L'étoile du parcours : à la fin de la visite, la caméra lève les yeux, le ciel s'éteint autour d'une seule étoile
   (au centre de l'écran) ; la section suivante commence par la même étoile (même lueur, components/three/starGlow.ts),
   qui dessine mon parcours, puis devient l'étincelle entre les mains. ——— */
const BEACON_FRAGMENT = /* glsl */ `
${HERO_GLSL}
${STAR_GLOW_GLSL}
uniform float uK, uFx, uSize;
varying vec2 vUv;
void main() {
  vec3 B = BG * (1. - uFx);
  vec3 D = min(B + starGlow(length(vUv - .5) * uSize) * uK, vec3(1.));
  gl_FragColor = vec4(heroOut(D, uFx) - heroOut(B, uFx), 0.0);
}`;

/* ——— Soleil ——— */
const SUN_FRAGMENT = /* glsl */ `
uniform float uK;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float core = exp(-r * r * 220.0) * 40.0;
  float halo = exp(-r * 6.0) * 0.6 + exp(-r * 2.2) * 0.12;
  float streak = exp(-abs(p.y) * 90.0) * exp(-abs(p.x) * 2.5) * 0.5;
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.72) * (core + halo + streak) * smoothstep(1.0, 0.7, r) * uK, 0.0);
}`;

/* ——— Poussières près de la caméra ——— */
const DUST_VERTEX = /* glsl */ `
uniform vec3 uCam;
uniform float uBox;
uniform float uPixel;
varying float vA;
void main() {
  vec3 p = mod(position - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  vA = smoothstep(2.0, 12.0, d) * (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, d));
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(0.18 * uPixel / max(d, 0.1), 1.0, 6.0);
}`;
const DUST_FRAGMENT = /* glsl */ `
uniform float uK;
varying float vA;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  if (dot(p, p) > 1.0) discard;
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * vA * 0.33 * uK, 0.0);   // poussière d'étoiles : la même crème que les mains et le buste
}`;

const additive = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;

export const PLANET = { center: new THREE.Vector3(600, -6900, -3200), radius: 5600 };

export function createSpaceEnvironment(renderer: THREE.WebGLRenderer, q: Quality, sun: THREE.Vector3): SpaceEnvironment {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  const time = { value: 0 };
  const pixel = { value: 1 };

  // Ciel attaché à la caméra
  const sky = new THREE.Group();
  group.add(sky);
  // fx : effets de la station (0 au plan d'ouverture et à la fin, 1 pendant la visite), partagé par les matériaux
  const fxU = { value: 1 };
  const skyMat = keep(new THREE.ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, uniforms: { uSun: { value: sun }, uEnv: { value: 0 }, uFx: fxU }, side: THREE.BackSide, depthWrite: false }));
  const skyMesh = new THREE.Mesh(keep(new THREE.SphereGeometry(9000, 48, 24)), skyMat);
  skyMesh.renderOrder = -10;
  skyMesh.frustumCulled = false;
  sky.add(skyMesh);

  const rng = makeRng(77);
  const N = q === 'high' ? 7000 : 3200;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const phase = new Float32Array(N);
  const bandN = new THREE.Vector3(0.32, 0.86, -0.4).normalize();
  const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    // Un tiers des étoiles se resserrent autour de la Voie lactée
    do { v.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1); } while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
    v.normalize();
    if (i % 3 === 0) { v.addScaledVector(bandN, -v.dot(bandN) * (0.75 + rng() * 0.25)).normalize(); }
    v.multiplyScalar(8000);
    pos.set([v.x, v.y, v.z], i * 3);
    const mag = Math.pow(rng(), 6);
    const warm = rng();
    const c = warm < 0.6 ? [1, 0.94, 0.86] : warm < 0.85 ? [1, 0.8, 0.6] : [0.86, 0.9, 1];
    const b = 0.25 + mag * 3.2;
    col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
    size[i] = 1.2 + mag * 3.4;
    phase[i] = rng();
  }
  const starGeo = keep(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const starK = { value: 1 };
  const stars = new THREE.Points(starGeo, keep(new THREE.ShaderMaterial({ vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, uniforms: { uTime: time, uPixel: pixel, uK: starK }, ...additive })));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  sky.add(stars);

  // Soleil (halo), dans la direction de la lumière
  const sunMat = keep(new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: SUN_FRAGMENT, uniforms: { uK: fxU }, ...additive }));
  const sunMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), sunMat);
  sunMesh.scale.setScalar(2600);
  sunMesh.position.copy(sun).multiplyScalar(7000);
  sunMesh.renderOrder = -8;
  sky.add(sunMesh);

  // Planète : celle du hero, à l'échelle de la station. Son orientation (update) est donnée dans le repère de la caméra
  // d'ouverture, comme le globe du hero dans le sien : au fondu enchaîné, les continents tombent au même endroit.
  const ACCENT = new THREE.Color('#ff6a1f');
  const CREAM = new THREE.Color('#ffe2c4');
  const BASE = new THREE.Color('#150c07');
  const HERO_LIGHT = new THREE.Vector3(-0.9, 0.55, 0.85).normalize();
  const globe = new THREE.Group();
  globe.position.copy(PLANET.center);
  globe.scale.setScalar(PLANET.radius);
  group.add(globe);
  const seg = q === 'high' ? 160 : 112;
  const coreUniforms = {
    uLight: { value: HERO_LIGHT }, uAccent: { value: ACCENT },
    uOcean: { value: BASE }, uOcean2: { value: BASE.clone().multiplyScalar(1.7) }, uLand: { value: BASE.clone().multiplyScalar(2.4) }, uLand2: { value: BASE.clone().multiplyScalar(3.6) },
    uShade: { value: new THREE.Vector2(0.22, 1.05) }, uRim: { value: 0.6 * 0.55 },   // le liseré du hero en fin d'orbite
    uFx: fxU,
  };
  const core = new THREE.Mesh(keep(new THREE.SphereGeometry(1, seg, seg / 2)), keep(new THREE.ShaderMaterial({
    vertexShader: CORE_VERTEX, fragmentShader: CORE_FRAGMENT, uniforms: coreUniforms,
  })));
  core.renderOrder = -5;
  globe.add(core);
  const DOTS = 11000;   // même sphère de Fibonacci que les continents en points du hero
  const dotPos = new Float32Array(DOTS * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < DOTS; k++) {
    const y = 1 - (k / (DOTS - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    dotPos.set([Math.cos(golden * k) * r * 1.004, y * 1.004, Math.sin(golden * k) * r * 1.004], k * 3);
  }
  const dotGeo = keep(new THREE.BufferGeometry());
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
  const DOT_K = (2 * PLANET.radius) / 2.016;
  const dotUniforms = { ...coreUniforms, uSize: { value: 4.2 }, uPixel: { value: 1 }, uK: { value: DOT_K }, uCream: { value: CREAM } };
  const dots = new THREE.Points(dotGeo, keep(new THREE.ShaderMaterial({ vertexShader: DOTS_VERTEX, fragmentShader: DOTS_FRAGMENT, uniforms: dotUniforms, transparent: true, depthWrite: false })));
  dots.renderOrder = -4.5;
  dots.frustumCulled = false;
  globe.add(dots);
  const haloUniforms = {
    uColor: { value: ACCENT }, uK: { value: 0.45 }, uFx: fxU,
    uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1.2 * PLANET.radius },
    uHeroC: { value: new THREE.Vector3() }, uHeroR: { value: 1 }, uHeroTan: { value: Math.tan((35 * Math.PI) / 360) },
    uAspect: { value: 1 }, uViewport: { value: new THREE.Vector2(1, 1) }, uOn: { value: 1 },
  };
  const halo = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 96, 48)), keep(new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX, fragmentShader: HALO_FRAGMENT, uniforms: haloUniforms,
    side: THREE.BackSide, ...additive,
  })));
  halo.scale.setScalar(1.26);   // un peu plus grand que le halo (1,2) : il couvre aussi celui, calculé, du hero
  halo.renderOrder = -4;
  globe.add(halo);
  // L'étoile du parcours, au centre de la vue de départ (la caméra y lève les yeux à la fin de la visite)
  const beaconDir = new THREE.Vector3(...DEPART.target).sub(new THREE.Vector3(...DEPART.pos)).normalize();
  const beaconU = { uK: { value: 0 }, uFx: fxU, uSize: { value: STAR_GLOW_SIZE } };
  const beacon = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: BEACON_FRAGMENT, uniforms: beaconU, ...additive,
  })));
  beacon.renderOrder = -7;
  beacon.frustumCulled = false;
  beacon.visible = false;
  sky.add(beacon);
  // repère de la caméra d'ouverture (même point de vue que le globe du hero dans le sien)
  const opening = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(...OPENING.pos), new THREE.Vector3(...OPENING.target), new THREE.Vector3(0, 1, 0)));
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3);
  const spinQ = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);

  // Poussières
  const DN = q === 'high' ? 1400 : 600;
  const box = 140;
  const dust = new Float32Array(DN * 3).map(() => (rng() - 0.5) * box);
  const dustGeo = keep(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const dustUniforms = { uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uPixel: { value: 1 }, uK: fxU };
  const dustPts = new THREE.Points(dustGeo, keep(new THREE.ShaderMaterial({ vertexShader: DUST_VERTEX, fragmentShader: DUST_FRAGMENT, uniforms: dustUniforms, ...additive })));
  dustPts.frustumCulled = false;
  dustPts.renderOrder = 8;
  group.add(dustPts);

  // Carte d'environnement : le même ciel, avec le soleil et la lueur de la planète
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envMat = new THREE.ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, uniforms: { uSun: { value: sun }, uEnv: { value: 1 }, uFx: { value: 1 } }, side: THREE.BackSide, depthWrite: false });
  const envGeo = new THREE.SphereGeometry(50, 64, 32);
  envScene.add(new THREE.Mesh(envGeo, envMat));
  const envRT = pmrem.fromScene(envScene, 0, 0.1, 200);
  envMat.dispose(); envGeo.dispose(); pmrem.dispose();
  disposables.push(envRT);

  const drawSize = new THREE.Vector2();
  return {
    group,
    envMap: envRT.texture,
    update(camera, t, spin = 0, fx = 1, call = 0, lit = call) {
      time.value = t;
      fxU.value = fx;
      // à la fin, l'étoile du parcours brille d'abord parmi les autres (la plus brillante), puis le ciel s'éteint autour
      // d'elle et elle s'allume pleinement
      starK.value = fx * (1 - call);
      beaconU.uK.value = Math.max(call, lit * (0.6 + 0.4 * call));
      beacon.visible = beaconU.uK.value > 0.001;
      if (beacon.visible) {
        // face à la caméra, à taille fixe à l'écran (STAR_GLOW_SIZE hauteurs d'écran)
        const d = 6000;
        beacon.position.copy(beaconDir).multiplyScalar(d);
        beacon.quaternion.copy(camera.quaternion);
        beacon.scale.setScalar(STAR_GLOW_SIZE * 2 * d * Math.tan((camera.fov * Math.PI) / 360));
      }
      // orientation du globe du hero (inclinaison 0,3, puis rotation sur lui-même), vue depuis la caméra d'ouverture
      globe.quaternion.copy(opening).multiply(tilt).multiply(spinQ.setFromAxisAngle(yAxis, spin));
      // halo : celui du hero de loin (fondu enchaîné) ; de près, il s'efface (sinon une immense bande orange derrière la station)
      const far = THREE.MathUtils.smoothstep(camera.position.distanceTo(PLANET.center), 9000, 19000);
      haloUniforms.uK.value = 0.04 + 0.41 * far;
      // posée sur la planète (fin de la visite), la caméra est dans la sphère du halo : il s'éteint, le liseré de
      // l'horizon reste (bord du noyau)
      const dc = camera.position.distanceTo(PLANET.center);
      haloUniforms.uOn.value = THREE.MathUtils.smoothstep(dc, PLANET.radius * 1.24, PLANET.radius * 1.42);
      halo.visible = haloUniforms.uOn.value > 0.001;
      camera.updateMatrixWorld();
      haloUniforms.uCenter.value.copy(PLANET.center).applyMatrix4(camera.matrixWorldInverse);
      const fit = orbitFit(camera.aspect);
      haloUniforms.uHeroC.value.set(0, fit.y, -7);
      haloUniforms.uHeroR.value = 1.2 * fit.scale;
      haloUniforms.uAspect.value = camera.aspect;
      renderer.getDrawingBufferSize(haloUniforms.uViewport.value);
      sky.position.copy(camera.position);
      sunMesh.quaternion.copy(camera.quaternion);
      dustUniforms.uCam.value.copy(camera.position);
      const h = renderer.getDrawingBufferSize(drawSize).y;
      pixel.value = h / 900;
      dotUniforms.uPixel.value = renderer.getPixelRatio();
      // points des continents à la même taille par rapport au globe que ceux du hero (dont l'échelle dépend de l'écran)
      dotUniforms.uK.value = DOT_K * (2.016 / orbitFit(camera.aspect).scale);
      dustUniforms.uPixel.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    },
    dispose() { disposables.forEach((d) => d.dispose()); },
  };
}
