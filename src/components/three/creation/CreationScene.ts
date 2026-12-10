import * as THREE from 'three';
import { gsap } from '@/lib/motion';
import { PAPER_GLSL } from '@/components/three/paper';
import { STAR_GLOW_GLSL } from '@/components/three/starGlow';
import { gpuTier, maxDpr } from '@/components/three/webgl';
import { buildParcours3, frameAt, type Parcours3 } from '@/components/creation/parcours3d';
import { timelineAt } from './timeline';

/* ═══════════════════════════════════════════════════════════════
   PARCOURS, CRÉATION, PROJETS : la scène (three.js) de la section qui suit la station (creation/CreationSection),
   pilotée par le défilement (timeline.ts). Une seule lumière la traverse : l'étoile.
   1. Mon parcours : l'étoile (la dernière de la station, même lueur : starGlow.ts) file vers les mains en traçant un
      chemin en 3D (un trait lumineux derrière elle, des pointillés devant), à travers une poussière d'étoiles ; la
      caméra la suit en travelling (parcours3d : chemin, vitesse, caméra ; l'interface, ParcoursOverlay, y pose les
      étapes). À l'arrivée, la caméra s'arrête face à l'étoile, au milieu de l'écran ; quand les mains entrent, elle
      recule en resserrant le cadre (l'étoile ne bouge pas) jusqu'au plan des mains.
   2. La création : les mains de « La Création d'Adam » entrent par les côtés, se cherchent, hésitent et se frôlent
      SANS jamais se toucher, comme sur la fresque ; l'étoile est l'étincelle entre les deux index. Puis elles se
      séparent : l'étincelle jette un dernier éclat et s'éteint, la gauche tombe en rougeoyant, la droite s'élève dans
      la lumière.
   3. Mes projets : la liste (ProjectsList) sort de l'étincelle ; derrière elle, le mur et les braises restent, plus
      sombres.
   Les mains sont en 2.5D : une photo nette de deux mains dans la pose de la fresque, sur fond noir, coupée en deux et
   recolorée dans la palette du site (public/intro/hand-l.webp, hand-r.webp), avec leur ombre sur un mur sombre, une
   lueur chaude et des braises. Thème clair : la même image passée sur papier (paper.ts), comme la station.
   Chargement sans figer la page : images décodées hors du fil principal, shaders compilés en arrière-plan, images
   envoyées à la carte graphique une par image. Ne dessine que si la section est à l'écran.
   ═══════════════════════════════════════════════════════════════ */

export type CreationScene = {
  loaded: Promise<void>;
  /** Défilement de la section, en vh depuis son haut */
  setProgress: (s: number) => void;
  /** Longueur de la liste des projets (vh) */
  setBand: (vh: number) => void;
  setVisible: (v: boolean) => void;
  /** thème clair : la scène passée sur papier */
  setLight: (on: boolean) => void;
  dispose: () => void;
};

const FOV = 15;            // longue focale : peu de perspective
const EMBER_Z = -18;       // les braises occupent un couloir profond, jusque loin derrière les mains
const NIGHT = 0x0b0907;
const ENTER = 1.4 / 9.4;   // part de la séquence des mains pendant laquelle elles entrent (E dans la séquence)    // le fond des scènes de nuit (station, parcours)

/* Photo des mains : 1 unité = 145 px ; l'origine est le milieu entre les deux index.
   HAND_SCALE : sur un écran large, la photo occupe toute la largeur quand les index se touchent, les avant-bras sortent
   du cadre (pas de coupe visible) ; sur un écran étroit, les mains sont réduites pour rester entières (voir resize). */
const PX = 145;
const HAND_SCALE = 0.9;
// chaque moitié de photo, avec son point de repère : 25 px devant le bout de son index (l'index gauche est un peu plus bas)
const GAP_PX = 25;
// au plus près, les bouts des deux index restent séparés de cet écart (px de la photo) : ils se frôlent sans se toucher
const TIP_GAP_PX = 40;
const LEFT = { x: 0, y: 0, w: 877, h: 887, c: { x: 851 + GAP_PX, y: 516 } };
const RIGHT = { x: 877, y: 0, w: 897, h: 887, c: { x: 901 - GAP_PX, y: 491 } };

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }
`;

/* Main : la photo est en noir et blanc sur fond noir. La luminosité sert de transparence (la main sort du noir)
   et choisit la couleur dans la palette du site : brun sombre, cuivre, orange, crème dans les lumières.
   uOuter : côté du plan où l'avant-bras sort de la photo (0 = gauche, 1 = droite) ; il s'y fond dans le noir.
   uInferno : la chute (incandescence rouge braise) ; uHeaven : l'élévation (or blanc) ; uFade : disparition. */
const HAND_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uBlur;
  uniform float uGlow, uOuter, uInferno, uHeaven, uFade;
  uniform vec2 uRes;
  varying vec2 vUv;
  void main() {
    vec2 la;
    // flou de mouvement (R : la photo, G : sa silhouette) seulement quand la main bouge : sinon une seule lecture
    if (dot(uBlur, uBlur) < 1e-8) la = texture2D(uTex, vUv).rg;
    else {
      la = vec2(0.);
      for (int i = 0; i < 28; i++) la += texture2D(uTex, vUv + uBlur * (float(i) / 27. - .5)).rg;
      la /= 28.;
    }
    float l = la.x;
    // la main reste opaque (sinon le fond se voit à travers, comme des trous) ; seul le tout bout de l'avant-bras s'efface
    float edge = abs(vUv.x - uOuter);
    float a = la.y * smoothstep(.0, .08, edge);
    if (a < .003) discard;
    float t = pow(l, .85);
    vec3 col = mix(vec3(.06, .032, .02), vec3(.5, .26, .15), smoothstep(0., .4, t));   // l'ombre a la couleur du fond : elle s'y fond
    col = mix(col, vec3(1., .56, .26), smoothstep(.32, .78, t));
    col = mix(col, vec3(1., .9, .76), smoothstep(.74, 1., t));
    col *= 1. + uGlow * .35;
    col = mix(vec3(.04, .03, .022), col, .1 + .9 * smoothstep(.02, .44, edge));   // la lumière vient du centre : l'avant-bras s'assombrit vers le bord du cadre
    // la chute : incandescence rouge sang, cendre et braise (main gauche)
    vec3 hell = mix(vec3(.32, .02, .005), vec3(1., .24, .02), smoothstep(0., .45, t));
    hell = mix(hell, vec3(1., .75, .2), smoothstep(.45, 1., t));
    col = mix(col, hell, uInferno * .92);
    // l'élévation : or blanc radieux (main droite)
    vec3 celestial = mix(vec3(1., .78, .4), vec3(1., .98, .92), smoothstep(.1, .75, t)) * 1.45;
    col = mix(col, celestial, uHeaven * .92);
    float sx = gl_FragCoord.x / uRes.x;
    col = mix(vec3(.0413, .035, .0287), col, smoothstep(0., .17, min(sx, 1. - sx)));   // vignette : l'avant-bras se perd dans le noir au bord du cadre
    float alpha = a * (1. - uFade) * mix(1., smoothstep(.035, .32, l), uInferno * .45);
    gl_FragColor = vec4(col, alpha);
  }
`;

/* Mur du fond, éclairé au centre par la lueur des mains */
const WALL_FRAG = /* glsl */ `
  precision highp float;
  uniform float uK, uSpark;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - .5) * vec2(1.6, 1.);
    float lit = exp(-dot(p, p) * 10.) * .75 + .08;               // la lumière vient du milieu, les bords restent dans le noir
    lit += exp(-dot(p, p) * 70.) * uSpark * 1.4;                 // la lueur du contact éclaire le mur
    vec3 col = vec3(.075, .045, .03) * lit;
    col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012;   // grain fin, net
    float k = smoothstep(.62, .25, length((vUv - .5) * vec2(1., 1.3)));
    col = mix(vec3(.0413, .035, .0287), col, k);
    gl_FragColor = vec4(col, uK * k);
  }
`;

/* Ombre d'une main sur le mur : la silhouette de la photo, floutée, en noir transparent */
const SHADOW_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uTex;
  uniform float uK, uOuter;
  varying vec2 vUv;
  void main() {
    float a = 0.;
    for (int i = 0; i < 24; i++) {
      float ang = float(i) * 2.39996, r = sqrt((float(i) + .5) / 24.) * .06;
      a += texture2D(uTex, vUv + vec2(cos(ang), sin(ang) * 1.6) * r).g;
    }
    a = a / 24. * smoothstep(0., .45, abs(vUv.x - uOuter));
    gl_FragColor = vec4(0., 0., 0., a * uK);
  }
`;

export function createCreation(
  canvas: HTMLCanvasElement,
  opts: { small: boolean; onLost?: () => void; start?: { s: number; band: number }; onFrame?: (s: number) => void },
): CreationScene {
  // tout est dessiné par des shaders (photos recolorées, lueurs, braises) : ni lumières ni carte d'environnement
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: gpuTier() === 'high', alpha: false, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = import.meta.env.DEV;   // en production, pas de lecture synchrone des journaux de compilation (elle fige la page)
  renderer.setClearColor(NIGHT, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 80);
  const res = { value: new THREE.Vector2(1, 1) };   // taille du rendu, en pixels
  // thème clair : la scène est dessinée dans une texture, puis passée sur papier (une passe plein écran)
  const rt = new THREE.WebGLRenderTarget(1, 1);
  const paperMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; ${PAPER_GLSL} void main() { gl_FragColor = vec4(paper(texture2D(tDiffuse, vUv).rgb), 1.); }`,
    depthTest: false, depthWrite: false,
  });
  const post = new THREE.Scene();
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paperMat);
  postQuad.frustumCulled = false;
  post.add(postQuad);
  const postCam = new THREE.Camera();
  let light = false;

  // Halo orange derrière les mains (comme derrière la planète de l'accueil)
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: 'uniform float uK; varying vec2 vUv; void main() { float d = length(vUv - .5) * 2.; float a = pow(max(1. - d, 0.), 2.2); gl_FragColor = vec4(vec3(1., .42, .12) * a * .2 * uK, 1.); }',
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(14, 9.5), glowMat);
  glow.position.z = -1.5;
  glow.renderOrder = 1;
  scene.add(glow);

  // Mur du fond, loin derrière les mains
  const wallMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: WALL_FRAG, depthWrite: false, transparent: true,
    uniforms: { uK: { value: 0 }, uSpark: { value: 0 } },
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 15), wallMat);
  wall.position.z = -6;
  scene.add(wall);

  // Braises en suspension : quelques-unes près des mains, un couloir entier tout autour de la chute
  const EMBERS = 460;
  const emberPos = new Float32Array(EMBERS * 3);
  const emberSeed = new Float32Array(EMBERS);
  for (let i = 0; i < EMBERS; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.9 + Math.random() * 4.6;
    emberPos.set([Math.cos(a) * r * 1.3, Math.sin(a) * r * 0.75, 2 + (EMBER_Z - 1) * Math.random()], i * 3);
    emberSeed[i] = Math.random();
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('aSeed', new THREE.BufferAttribute(emberSeed, 1));
  const emberMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uK: { value: 0 }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uT, uScale;
      varying float vA;
      varying float vHot;
      void main() {
        vHot = step(.75, fract(aSeed * 7.31));
        vec3 p = position;
        p.x += sin(uT * (.2 + aSeed * .3) + aSeed * 40.) * .18;
        p.y += mod(uT * (.03 + aSeed * .05), 1.) * .6 - .3;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vA = smoothstep(.5, 3., -mv.z) * smoothstep(60., 25., -mv.z) * (.35 + .65 * aSeed);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.6 + aSeed * 3.6) * uScale / -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying float vA;
      varying float vHot;
      void main() {
        float d = length(gl_PointCoord - .5);
        // poussière d'étoiles, la même partout (station, mains, buste) : crème chaud, un grain orange sur quatre
        vec3 c = mix(vec3(1., .86, .66), vec3(1., .5, .16), vHot);
        gl_FragColor = vec4(c * smoothstep(.5, .05, d) * vA * uK, 1.);
      }`,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  scene.add(embers);

  /* ——— Mains : deux plans, chacun avec sa moitié de la photo ——— */
  const makeHand = (r: typeof LEFT, outer: number) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: HAND_FRAG, transparent: true, depthWrite: false,
      uniforms: {
        uTex: { value: null as THREE.Texture | null },
        uBlur: { value: new THREE.Vector2() },
        uGlow: { value: 0 },
        uOuter: { value: outer },
        uRes: res,
        uInferno: { value: 0 },
        uHeaven: { value: 0 },
        uFade: { value: 0 },
      },
    });
    const w = r.w / PX;
    const h = r.h / PX;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    // le plan est placé dans un groupe dont l'origine est le milieu entre les index : le groupe tourne autour de ce point
    mesh.position.set((r.x - r.c.x) / PX + w / 2, (r.c.y - r.y) / PX - h / 2, 0);
    mesh.renderOrder = 3;
    const group = new THREE.Group();
    group.add(mesh);
    scene.add(group);
    return { group, mesh, mat, pw: w, ph: h, w, h, last: new THREE.Vector2(), first: true };
  };
  const handL = makeHand(LEFT, 0);
  const handR = makeHand(RIGHT, 1);

  // Ombre de chaque main, posée sur le mur ; elle suit sa main, décalée et plus floue
  const makeShadow = (h: typeof handL, outer: number) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false,
      uniforms: { uTex: h.mat.uniforms.uTex, uK: { value: 0 }, uOuter: { value: outer } },
    });
    const mesh = new THREE.Mesh(h.mesh.geometry, mat);
    mesh.position.copy(h.mesh.position);
    mesh.renderOrder = 2;
    const group = new THREE.Group();
    group.add(mesh);
    scene.add(group);
    return { group, mat };
  };
  const shadowL = makeShadow(handL, 0);
  const shadowR = makeShadow(handR, 1);

  /* ——— L'étincelle entre les deux index : un cœur chaud et un halo, plus un anneau fin ——— */
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 0 }, uRing: { value: 0 }, uRingK: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform float uK, uRing, uRingK;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - .5) * 2.;
        float core = exp(-d * d * 220.);                 // point chaud
        float inner = exp(-d * d * 28.);                 // lueur orange douce
        float halo = exp(-d * d * 6.) * .32;             // halo large et doux
        vec3 col = vec3(1., .94, .82) * core * 1.5 + vec3(1., .55, .2) * inner + vec3(1., .42, .12) * halo;
        col += vec3(1., .62, .3) * exp(-pow((d - uRing) * 70., 2.)) * uRingK;
        gl_FragColor = vec4(col * uK, 1.);
      }`,
  });
  const spark = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), sparkMat);
  spark.position.z = 0.05;
  spark.renderOrder = 5;
  scene.add(spark);

  /* ——— L'étoile : la même lueur que l'étoile de la station (starGlow.ts), posée en pixels sur la tête du chemin, puis
     entre les deux index ——— */
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: new THREE.Vector2() }, uK: { value: 1 }, uS: { value: 1 }, uRes: res },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec2 uC, uRes;
      uniform float uK, uS;
      ${STAR_GLOW_GLSL}
      void main() { gl_FragColor = vec4(starGlow(length(gl_FragCoord.xy - uC) / (uRes.y * uS)) * uK, 1.); }`,
  });
  const star = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), starMat);
  star.frustumCulled = false;
  star.renderOrder = 6;
  scene.add(star);

  /* ——— Le chemin du parcours : un ruban tourné vers la caméra (largeur en px, selon la distance), trait clair et
     lueur dorée derrière l'étoile, pointillés devant ; il s'éteint au loin et tout près de la caméra ——— */
  const pathMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uRes: res, uHead: { value: 0 }, uK: { value: 0 }, uDpr: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aNext;
      attribute float aSide, aLen;
      uniform vec2 uRes;
      uniform float uDpr;
      varying float vLen, vSide, vDepth, vHalf, vPx;
      void main() {
        vec4 c0 = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        vec4 c1 = projectionMatrix * modelViewMatrix * vec4(aNext, 1.);
        vDepth = c0.w; vLen = aLen; vSide = aSide; vHalf = 0.; vPx = 0.;
        if (c0.w > .05 && c1.w > .05) {
          vec2 s0 = c0.xy / c0.w * uRes * .5, s1 = c1.xy / c1.w * uRes * .5;
          vec2 d = s1 - s0;
          float l = length(d);
          vec2 n = l > 1e-4 ? vec2(-d.y, d.x) / l : vec2(0., 1.);
          vPx = projectionMatrix[1][1] * uRes.y * .5 / c0.w;            // px par unité, à cette distance
          vHalf = clamp(vPx * .07, 5. * uDpr, 22. * uDpr);              // demi-largeur du ruban (lueur comprise)
          c0.xy += n * aSide * vHalf / (uRes * .5) * c0.w;
        }
        gl_Position = c0;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uHead, uK, uDpr;
      varying float vLen, vSide, vDepth, vHalf, vPx;
      void main() {
        float px = abs(vSide) * vHalf;
        float k = uK * smoothstep(2.5, 7., vDepth) * (1. - smoothstep(45., 130., vDepth));
        vec3 col;
        if (vLen <= uHead) {
          float w = clamp(vPx * .011, .75 * uDpr, 2.4 * uDpr);         // le trait s'affine au loin
          float core = 1. - smoothstep(w - .6 * uDpr, w + .6 * uDpr, px);
          float glow = exp(-px / (vHalf * .32)) * .3;
          // le bout du trait, juste derrière l'étoile, se fond dans sa lueur
          col = (vec3(1., .93, .8) * core + vec3(1., .7, .3) * glow) * (1. - smoothstep(uHead - 1.2, uHead + .2, vLen));
        } else {
          float dash = 1. - smoothstep(.12, .32, abs(fract(vLen / .85) - .5));
          float w = clamp(vPx * .007, .6 * uDpr, 1.5 * uDpr);
          col = vec3(1., .93, .8) * (1. - smoothstep(w - .5 * uDpr, w + .5 * uDpr, px)) * dash * .42;
        }
        gl_FragColor = vec4(col * k, 1.);
      }`,
  });
  const pathGeo = new THREE.BufferGeometry();
  const path = new THREE.Mesh(pathGeo, pathMat);
  path.frustumCulled = false;
  path.renderOrder = 4;
  path.visible = false;
  scene.add(path);
  let parc: Parcours3 | null = null;
  const buildPath = (g: Parcours3) => {
    const n = g.xs.length;
    const pos = new Float32Array(n * 6), next = new Float32Array(n * 6), side = new Float32Array(n * 2), len = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const j = Math.min(i + 1, n - 1), h = i === n - 1 ? i - 1 : i;   // au dernier point : la direction du précédent
      const p = [g.xs[i], g.ys[i], g.zs[i]];
      const q = i === n - 1 ? [2 * g.xs[i] - g.xs[h], 2 * g.ys[i] - g.ys[h], 2 * g.zs[i] - g.zs[h]] : [g.xs[j], g.ys[j], g.zs[j]];
      for (let s2 = 0; s2 < 2; s2++) {
        pos.set(p, (i * 2 + s2) * 3);
        next.set(q, (i * 2 + s2) * 3);
        side[i * 2 + s2] = s2 ? 1 : -1;
        len[i * 2 + s2] = g.ls[i];
      }
    }
    const index: number[] = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    pathGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pathGeo.setAttribute('aNext', new THREE.BufferAttribute(next, 3));
    pathGeo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    pathGeo.setAttribute('aLen', new THREE.BufferAttribute(len, 1));
    pathGeo.setIndex(index);
  };

  /* ——— Poussière d'étoiles autour du chemin : elle défile pendant le travelling et dit la vitesse ——— */
  const DUST = 1500;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    let x = 0, y = 0;
    do { x = (Math.random() - 0.5) * 56; y = (Math.random() - 0.5) * 34; } while (Math.abs(x) < 1.2 && Math.abs(y) < 1.2);
    dustPos.set([x, y, -12 + Math.random() * 190], i * 3);
    dustSeed[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 0 }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uScale;
      varying float vA, vHot;
      void main() {
        vHot = step(.8, fract(aSeed * 7.31));
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vA = smoothstep(.6, 5., -mv.z) * (1. - smoothstep(35., 110., -mv.z)) * (.3 + .7 * aSeed);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.1 + aSeed * 2.6) * uScale / max(-mv.z, .1);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying float vA, vHot;
      void main() {
        float d = length(gl_PointCoord - .5);
        vec3 c = mix(vec3(1., .86, .66), vec3(1., .5, .16), vHot);
        gl_FragColor = vec4(c * (1. - smoothstep(.05, .5, d)) * vA * uK, 1.);
      }`,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.visible = false;
  scene.add(dust);

  /* ——— Cadrage ——— */
  let W = 1, H = 1;
  let aspect = 1;
  let wide = 11;       // largeur visible au niveau des mains
  let handScale = HAND_SCALE;
  let spread = 1;      // écartement des mains avant le contact : réduit sur un écran étroit, pour qu'elles restent dans le cadre
  let reach = ((GAP_PX - TIP_GAP_PX / 2) / PX) * handScale;   // au plus près, chaque main dépasse son repère de si peu que les index restent séparés
  let outL = 6, outR = 5;   // avant d'entrer, chaque main attend hors du cadre, sur le prolongement de son avant-bras
  // Chaque main recule le long de son avant-bras : la gauche vers le bas à gauche, la droite vers la droite
  const dirL = new THREE.Vector2(-1, -0.3).normalize();
  const dirR = new THREE.Vector2(1, 0.12).normalize();
  const dist = (w: number) => w / (2 * Math.tan((FOV * Math.PI) / 360) * aspect);
  function resize() {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    const tall = W / H < 0.9;
    if (!parc || parc.tall !== tall) { parc = buildParcours3(tall); buildPath(parc); }
    renderer.setPixelRatio(maxDpr(opts.small ? 1.5 : 1.75));
    renderer.setSize(W, H, false);
    renderer.getDrawingBufferSize(res.value);
    rt.setSize(res.value.x, res.value.y);
    aspect = W / H;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    wide = Math.max(4.6, Math.min(11, 7 * aspect));
    // écran étroit : les mains rétrécissent avec le cadre et se rapprochent, pour rester entières à l'écran
    handScale = HAND_SCALE * Math.max(0.6, wide / 11);
    spread = Math.min(1, wide / 11);
    reach = ((GAP_PX - TIP_GAP_PX / 2) / PX) * handScale;
    // hors du cadre : le bord de la photo du côté des index (≈ son repère) passe au-delà du bord de l'écran
    outL = (wide / 2 + 0.5 + dirL.x * 0.95 * spread) / -dirL.x;
    outR = (wide / 2 + 0.5 - dirR.x * 1.6 * spread) / dirR.x;
    for (const h of [handL, handR]) { h.group.scale.setScalar(handScale); h.w = h.pw * handScale; h.h = h.ph * handScale; }
    shadowL.group.scale.setScalar(handScale * 1.12);   // l'ombre portée est un peu plus grande que la main
    shadowR.group.scale.setScalar(handScale * 1.12);
    emberMat.uniforms.uScale.value = renderer.getPixelRatio() * H * 0.022;
    dustMat.uniforms.uScale.value = renderer.getPixelRatio() * H * 0.03;
    pathMat.uniforms.uDpr.value = renderer.getPixelRatio();
  }
  const sizes = new ResizeObserver(() => { resize(); kick(); });
  sizes.observe(canvas);

  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', move, { passive: true });

  /* ——— État animé par la séquence ———
     enter : 0 = les mains attendent hors du cadre, 1 = elles sont entrées (écartées) ;
     god, adam : 0 = mains écartées, 1 = au plus près, les index se frôlent sans se toucher ;
     caress : elles s'attardent l'une près de l'autre ; cut : la séparation (l'étincelle s'éteint) */
  const s = {
    enter: 0, god: 0, adam: 0, caress: 0, glow: 0.15, ring: 0, cut: 0,
    fallY: 0, fallX: 0, fallRotZ: 0, fallRotX: 0, inferno: 0, fadeL: 0,   // la chute de la main gauche
    riseY: 0, riseX: 0, riseRotZ: 0, riseRotX: 0, heaven: 0, fadeR: 0,    // l'élévation de la main droite
  };
  // la séquence, en pause : le défilement la fait avancer, dans les deux sens. Segments successifs (jamais deux tweens à
  // la fois sur la même valeur) : on peut aller et venir.
  const E = 1.4;   // l'entrée
  const timeline = gsap.timeline({ paused: true })
    .to(s, { enter: 1, duration: E, ease: 'power2.out' }, 0)
    // elles se cherchent : la main de droite vient lentement, celle de gauche se relève vers elle
    .to(s, { god: 0.6, duration: 1.6, ease: 'sine.inOut' }, E)
    .to(s, { adam: 0.5, duration: 1.4, ease: 'sine.inOut' }, E + 0.3)
    .to(s, { glow: 0.5, duration: 1.7, ease: 'sine.inOut' }, E + 0.2)
    // une hésitation : elles reculent à peine
    .to(s, { god: 0.52, duration: 0.65, ease: 'sine.inOut' }, E + 1.65)
    .to(s, { adam: 0.44, duration: 0.65, ease: 'sine.inOut' }, E + 1.75)
    // puis elles se rapprochent, très doucement, jusqu'à se frôler (les index ne se touchent pas)
    .to(s, { god: 1, duration: 1.6, ease: 'power2.inOut' }, E + 2.3)
    .to(s, { adam: 1, duration: 1.45, ease: 'power2.inOut' }, E + 2.45)
    .to(s, { glow: 1, duration: 1.5, ease: 'power1.in' }, E + 2.4)
    // au plus près : l'étincelle entre les deux index
    .to(s, { caress: 1, duration: 0.6, ease: 'sine.out' }, E + 3.9)
    // la séparation : l'étincelle jette un dernier éclat et s'éteint, la main gauche décroche et tombe en rougeoyant,
    // la droite s'élève dans une lumière dorée
    .addLabel('split', E + 5)
    .to(s, { glow: 1.8, duration: 0.15, ease: 'power1.out' }, 'split')
    .to(s, { glow: 0.25, duration: 0.65, ease: 'power2.out' }, 'split+=0.15')
    .to(s, { cut: 1, duration: 0.5, ease: 'power1.out' }, 'split')
    .to(s, { fallX: 0.6, fallRotZ: 0.22, duration: 0.35, ease: 'power1.out' }, 'split')
    .to(s, { fallX: 3.5, fallRotZ: -0.9, fallRotX: 0.8, duration: 1.8, ease: 'power2.in' }, 'split+=0.35')
    .to(s, { fallY: 12, duration: 1.95, ease: 'power3.in' }, 'split+=0.2')
    .to(s, { inferno: 1, duration: 1.3, ease: 'power1.in' }, 'split+=0.3')
    .to(s, { fadeL: 1, duration: 0.8, ease: 'power2.in' }, 'split+=1.35')
    .to(s, { riseY: 5.5, riseX: 3.6, riseRotZ: 0.18, riseRotX: -0.14, duration: 2.6, ease: 'sine.inOut' }, 'split+=0.15')
    .to(s, { heaven: 1, duration: 1.6, ease: 'sine.out' }, 'split+=0.15')
    .to(s, { fadeR: 1, duration: 1.45, ease: 'power1.inOut' }, 'split+=1.3')
    .to({}, { duration: 0.25 }, 'split+=2.75');

  /* ——— État du défilement ——— */
  const target = { s: opts.start?.s ?? 0 };
  let band = opts.start?.band ?? 336;
  let played = -1;     // avancée de la séquence déjà jouée
  let visible = true;
  let ready = false;
  let disposed = false;
  let raf = 0;
  let last = performance.now() / 1000;
  const probe = new THREE.Vector3();
  const handQ = new THREE.Quaternion();
  const handP = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const smooth01 = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

  function render() {
    raf = 0;
    if (disposed || !ready || !visible) return;
    const now = performance.now() / 1000;
    const dt = Math.min(now - last, 0.1);
    last = now;
    // tout suit le défilement tel quel (déjà adouci par Lenis) : rien n'arrive en retard sur la page
    const tl = timelineAt(target.s, band);
    if (tl.hands !== played) { timeline.progress(tl.hands); played = tl.hands; }
    pointer.sx += (pointer.x - pointer.sx) * Math.min(dt * 2.2, 1);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(dt * 2.2, 1);

    const on = s.enter;                       // les mains sont là (0 pendant le parcours : seule l'étoile brille)
    const calm = (1 - s.fadeR) * (1 - s.fadeL);
    const touch = Math.min(s.god, s.adam);

    // ——— main gauche (Adam) : elle approche jusqu'à frôler l'autre index, puis tombe en rougeoyant ———
    const dL = 0.95 * spread * (1 - s.adam) - reach * s.adam + outL * (1 - on);
    const freeL = calm * (1 - touch * 0.85) * on;
    const xL = dirL.x * dL - s.fallX + (Math.sin(now * 0.23) * 0.05 + Math.sin(now * 0.11) * 0.03) * freeL;
    const yL = dirL.y * dL - s.fallY + (Math.sin(now * 0.31) * 0.06 + Math.sin(now * 0.17) * 0.03) * freeL;
    handL.group.position.set(xL, yL, -s.fallY * 0.22);
    handL.group.rotation.z = (-0.09 * (1 - s.adam) + Math.sin(now * 0.27) * 0.02 * (1 - touch)) * calm + s.fallRotZ;
    handL.group.rotation.y = -s.fallRotZ * 0.35;
    handL.group.rotation.x = s.fallRotX;
    const blurL = handL.mat.uniforms.uBlur.value as THREE.Vector2;
    if (handL.first) { handL.last.set(xL, yL); handL.first = false; }
    blurL.set((xL - handL.last.x) / handL.w, (yL - handL.last.y) / handL.h).multiplyScalar(0.9).clampLength(0, 0.4);
    if (blurL.lengthSq() < 4e-6) blurL.set(0, 0);   // immobile : pas de flou (une seule lecture de la photo)
    handL.last.set(xL, yL);
    handL.mat.uniforms.uInferno.value = s.inferno;
    handL.mat.uniforms.uFade.value = s.fadeL;
    handL.mat.uniforms.uGlow.value = s.glow;
    handL.group.visible = on > 0.001 && s.fadeL < 0.99;

    // ——— main droite (Dieu) : elle approche jusqu'au contact, puis s'élève dans la lumière ———
    const dR = 1.6 * spread * (1 - s.god) - reach * s.god + outR * (1 - on);
    const freeR = calm * (1 - touch * 0.85) * on;
    const xR = dirR.x * dR + s.riseX + (Math.sin(now * 0.23 + 2.2) * 0.05 + Math.sin(now * 0.11 + 6.6) * 0.03) * freeR;
    const yR = dirR.y * dR + s.riseY + (Math.sin(now * 0.31 + 3.74) * 0.06 + Math.sin(now * 0.17 + 2.2) * 0.03) * freeR;
    handR.group.position.set(xR, yR, Math.min(s.riseY * 0.05, 0.35));
    handR.group.rotation.z = (0.06 * (1 - s.god) + Math.sin(now * 0.27 + 2.2) * 0.02 * (1 - touch)) * calm + s.riseRotZ;
    handR.group.rotation.y = -s.riseRotZ * 0.25;
    handR.group.rotation.x = -s.riseRotX;
    const blurR = handR.mat.uniforms.uBlur.value as THREE.Vector2;
    if (handR.first) { handR.last.set(xR, yR); handR.first = false; }
    blurR.set((xR - handR.last.x) / handR.w, (yR - handR.last.y) / handR.h).multiplyScalar(0.9).clampLength(0, 0.35);
    if (blurR.lengthSq() < 4e-6) blurR.set(0, 0);
    handR.last.set(xR, yR);
    handR.mat.uniforms.uGlow.value = s.glow + s.heaven * 2.4;
    handR.mat.uniforms.uHeaven.value = s.heaven;
    handR.mat.uniforms.uFade.value = s.fadeR;
    handR.group.visible = on > 0.001 && s.fadeR < 0.99;

    // ——— le mur et les ombres s'allument avec les mains ; sous la liste des projets, plus sombres ———
    const dim = 1 - 0.55 * tl.emerge;
    wallMat.uniforms.uK.value = on * dim;
    wallMat.uniforms.uSpark.value = Math.min(1, Math.max(0, (touch - 0.6) / 0.4)) * (1 - s.cut) + Math.max(s.glow - 1, 0) * 0.5;
    wall.visible = on > 0.001;
    const hideL = 1 - Math.min(s.fallY / 6, 1);
    const hideR = 1 - Math.min(s.riseY / 4.5, 1);
    shadowL.group.position.set(xL + 0.3, yL - 0.42, -2.2);
    shadowL.group.rotation.copy(handL.group.rotation);
    shadowL.mat.uniforms.uK.value = 0.45 * hideL * on;
    shadowL.group.visible = hideL * on > 0.01;
    shadowR.group.position.set(xR + 0.3, yR - 0.42, -2.2);
    shadowR.group.rotation.copy(handR.group.rotation);
    shadowR.mat.uniforms.uK.value = 0.45 * hideR * on;
    shadowR.group.visible = hideR * on > 0.01;

    // ——— l'étincelle : elle naît quand les doigts s'approchent, respire quand ils se frôlent, s'éteint à la séparation ———
    const near = Math.min(Math.max((touch - 0.45) / 0.55, 0), 1);
    const breath = 0.85 + 0.15 * Math.sin(now * 1.6);
    sparkMat.uniforms.uK.value = (0.12 * on + near * near * 0.9 * (s.caress > 0 ? breath : 1)) * (1 - s.cut) + Math.max(s.glow - 1, 0) * 1.2;
    spark.scale.setScalar(0.55 + near * 0.6 + Math.max(s.glow - 1, 0) * 0.5);
    sparkMat.uniforms.uRing.value = s.ring;
    sparkMat.uniforms.uRingK.value = Math.sin(Math.PI * s.ring) * 0.6;
    spark.visible = sparkMat.uniforms.uK.value > 0.001;

    // ——— lumière, braises ———
    glowMat.uniforms.uK.value = (1 + s.glow * 1.4) * on * dim;
    glow.visible = on > 0.001;
    emberMat.uniforms.uT.value = now;
    emberMat.uniforms.uK.value = 0.35 * on * (1 - 0.3 * tl.emerge);
    embers.visible = on > 0.001;

    // ——— caméra des mains : elle s'approche avec elles et respire à peine ———
    const z = dist(wide) * (1 - 0.1 * s.god - 0.03 * s.caress);
    const life = calm * on;
    const mouse = 1 - calm;   // la souris ne déplace le cadre qu'une fois les mains parties
    camera.position.set(
      pointer.sx * 0.06 * mouse + (Math.sin(now * 0.17) * 0.015 + Math.sin(now * 0.42) * 0.022 + Math.sin(now * 0.88) * 0.011) * life,
      -pointer.sy * 0.04 * mouse + (Math.cos(now * 0.13) * 0.01 + Math.cos(now * 0.35) * 0.018 + Math.cos(now * 0.76) * 0.009) * life,
      z,
    );
    camera.lookAt(camera.position.x, camera.position.y, z - 10);
    camera.rotation.z = Math.sin(now * 0.25) * 0.004 * life;

    // ——— le travelling du parcours (parcours3d) ; quand les mains entrent, la caméra passe de son dernier plan (face à
    // l'étoile, de près, grand angle) au plan des mains (de loin, longue focale) : l'étoile reste au centre ———
    const fr = parc ? frameAt(parc, tl.parcours) : null;
    const toHands = smooth01(tl.hands / ENTER);
    if (fr && toHands < 1) {
      handQ.copy(camera.quaternion);
      handP.copy(camera.position);
      basis.makeBasis(v1.set(...fr.right), v2.set(...fr.up), v3.set(-fr.fwd[0], -fr.fwd[1], -fr.fwd[2]));
      camera.quaternion.setFromRotationMatrix(basis).slerp(handQ, toHands);
      camera.position.set(...fr.cam).lerp(handP, toHands);
    }
    const fov = fr ? fr.fov + (FOV - fr.fov) * toHands : FOV;
    if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();

    // ——— le chemin et la poussière : pendant le parcours ———
    const parcK = tl.parcoursIn * (1 - tl.parcoursOut);
    pathMat.uniforms.uHead.value = fr ? fr.headLen : 0;
    pathMat.uniforms.uK.value = parcK;
    path.visible = !!fr && parcK > 0.002;
    dustMat.uniforms.uK.value = parcK * smooth01(tl.parcours / 0.08) * 0.8;
    dust.visible = dustMat.uniforms.uK.value > 0.002;

    // ——— l'étoile : la tête du chemin, puis entre les index (l'origine, où le chemin finit) ; elle s'éteint avec
    // l'étincelle ———
    const starK = 1 - s.cut;
    starMat.uniforms.uK.value = starK;
    star.visible = starK > 0.001;
    if (star.visible) {
      if (fr && toHands < 1) probe.set(...fr.head).project(camera); else probe.set(0, 0, 0).project(camera);
      starMat.uniforms.uC.value.set((probe.x * 0.5 + 0.5) * res.value.x, (probe.y * 0.5 + 0.5) * res.value.y);
      starMat.uniforms.uS.value = fr ? fr.starScale + (1 - fr.starScale) * toHands : 1;
    }

    opts.onFrame?.(target.s);
    if (light) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(post, postCam);
    } else renderer.render(scene, camera);
    raf = requestAnimationFrame(render);
  }
  const kick = () => { if (!raf && ready && visible && !disposed) { last = performance.now() / 1000; raf = requestAnimationFrame(render); } };

  /* ——— Chargement : les deux photos décodées hors du fil principal ——— */
  const textures: THREE.Texture[] = [];
  const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const load = (file: string) => loader.loadAsync(`/intro/${file}`).then((bmp) => {
    const t = new THREE.Texture(bmp as ImageBitmap);
    t.flipY = false;   // déjà retournée au décodage
    t.needsUpdate = true;
    textures.push(t);
    return t;
  });
  const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
  resize();
  const loaded = Promise.all([load('hand-l.webp'), load('hand-r.webp')]).then(async ([l, r]) => {
    if (disposed) return;
    l.anisotropy = r.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    handL.mat.uniforms.uTex.value = l;
    handR.mat.uniforms.uTex.value = r;
    // compilation en arrière-plan (sans bloquer la page), puis les images envoyées à la carte graphique une par image :
    // rien ne tombe en plein défilement
    try { await renderer.compileAsync(scene, camera); } catch { /* compilation au premier rendu */ }
    if (light) { try { await renderer.compileAsync(post, postCam); } catch { /* idem */ } }
    for (const t of [l, r]) {
      if (disposed) return;
      await nextFrame();
      renderer.initTexture(t);
    }
    if (disposed) return;
    ready = true;
    kick();
  });

  const lost = (e: Event) => { e.preventDefault(); opts.onLost?.(); };
  canvas.addEventListener('webglcontextlost', lost);

  // Outil de test (dev) : se placer à un point précis de la section (s en vh)
  if (import.meta.env.DEV) {
    (window as unknown as { __creation?: unknown }).__creation = { at: (v: number) => { target.s = v; kick(); } };
  }

  return {
    loaded,
    setProgress: (v) => { target.s = v; kick(); },
    setBand: (vh) => { band = vh; kick(); },
    setLight: (on) => { light = on; kick(); },
    setVisible: (v) => {
      visible = v;
      if (v) { handL.first = handR.first = true; kick(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      timeline.kill();
      sizes.disconnect();
      window.removeEventListener('pointermove', move);
      canvas.removeEventListener('webglcontextlost', lost);
      textures.forEach((t) => { t.dispose(); (t.image as ImageBitmap | undefined)?.close?.(); });
      [glow, spark, wall, star, handL.mesh, handR.mesh].forEach((m) => m.geometry.dispose());
      [sparkMat, wallMat, shadowL.mat, shadowR.mat, glowMat, emberMat, handL.mat, handR.mat, starMat, pathMat, dustMat].forEach((m) => m.dispose());
      emberGeo.dispose(); pathGeo.dispose(); dustGeo.dispose();
      rt.dispose(); paperMat.dispose(); postQuad.geometry.dispose();
      renderer.dispose();
    },
  };
}
