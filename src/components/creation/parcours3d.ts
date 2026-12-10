/* ───────────────────────────────────────────────────────────────
   Mon parcours, en 3D : le chemin que trace l'étoile, sa vitesse et la caméra qui la suit en travelling. Fonctions
   pures (sans three.js), partagées par la scène (CreationScene : le trait, l'étoile, la caméra) et l'interface
   (ParcoursOverlay : les étapes et le titre, posés sur leur point 3D) : tout bouge ensemble, à la même image.

   Le monde, en unités 3D : l'étoile part de loin (z = 150), là où la station l'a laissée au centre de l'écran, et file
   vers l'origine (z = 0), où les mains vont la trouver. Le chemin serpente de gauche à droite, passe par les quatre
   étapes et fait deux boucles d'écriture (des spirales autour de sa course). La caméra le suit comme un drone :
   - au départ, elle est juste derrière l'étoile (l'image de la fin de la station) ; elle s'élance, se rapproche et
     prend de la hauteur, si bien que la route devant l'étoile apparaît ;
   - en route, elle reste derrière et au-dessus, vise un peu devant l'étoile, et s'incline à peine dans les virages ;
   - à l'arrivée, elle redescend dans l'axe et s'arrête face à l'étoile, au centre de l'écran.
   Vitesse : une seule courbe, continue. Départ arrêté avec accélération douce, croisière, ralentissement à chaque étape
   (le temps de la lire), freinage doux à l'arrivée : la vitesse ne saute jamais.
   ─────────────────────────────────────────────────────────────── */

export type V3 = [number, number, number];
type Way = { p: V3; step?: number } | { spiral: V3; r: number; len: number; dir: 1 | -1 };

/* Points de passage (x : droite, y : haut, z : vers la caméra). Les dix dernières unités sont droites, dans l'axe
   (la caméra s'y arrête, face à l'étoile) ; les premières aussi (elle y part, juste derrière). */
const WAY: Way[] = [
  { p: [0, 0, 150] },
  { p: [0, 0, 142] },
  { p: [-1.8, -0.5, 132] },
  { p: [-3.4, -0.9, 121], step: 0 },
  { p: [-2.4, -0.3, 110] },
  { spiral: [-0.4, 0, 101], r: 1.5, len: 9, dir: 1 },
  { p: [2.3, 0.6, 92] },
  { p: [3.3, 0.9, 85], step: 1 },
  { p: [1.8, 0.3, 75] },
  { p: [-1.3, -0.4, 66] },
  { p: [-3.2, -0.8, 57], step: 2 },
  { p: [-1.9, -0.3, 48] },
  { spiral: [0.4, 0.1, 40], r: 1.35, len: 8, dir: -1 },
  { p: [2.6, 0.5, 30], step: 3 },
  { p: [0, 0, 19] },
  { p: [0, 0, 10] },
  { p: [0, 0, 0] },
];
/** Le titre « Mon parcours. », en haut à gauche de l'étoile au départ : la caméra passe à côté. */
const TITLE: V3 = [-3.7, 1.7, 147];

/* La caméra */
const FOV_WIDE = 38;       // degrés (vertical) ; écran étroit : plus ouvert
const FOV_TALL = 54;
const B0 = 14;             // au départ, distance derrière l'étoile
const B1 = 7.2;            // en route
const BEND = 8;            // à l'arrivée (≤ les 10 unités droites de la fin)
const UP = 2.1;            // hauteur au-dessus du chemin, en route
const LEAD = 6;            // elle vise si loin devant l'étoile
const DEPART = 0.17;       // part du défilement pour s'élancer (la caméra se place)
const ARRIVE = 0.16;       // pour arriver
/* La vitesse */
const RAMP_IN = 0.13;      // accélération : part du défilement
const RAMP_OUT = 0.15;     // freinage
const DWELL = 0.7;         // ralentissement à chaque étape (0 : aucun ; 1 : arrêt)
const DWELL_W = 7;         // sur quelle longueur de chemin (unités)
const LOOP_SLOW = 0.6;     // dans une boucle, l'étoile va 2,5 fois moins vite
const LOOP_EASE = 3;       // elle y entre et en sort en douceur (unités de chemin)
const DWELL_AT = -2;       // centré juste avant l'étape (son texte est allumé, à bonne distance)

const PER = 28;            // échantillons par segment
const TABLE = 1024;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

export type Parcours3 = {
  tall: boolean;
  xs: Float32Array; ys: Float32Array; zs: Float32Array; ls: Float32Array;   // courbe échantillonnée, longueur cumulée
  total: number;
  steps: V3[]; stepLen: number[]; title: V3;
  side: ('r' | 'l')[];
  lenAt: Float32Array;     // avancée (0 → 1, table) → longueur parcourue par l'étoile
};

/** Une boucle d'écriture : une spirale d'un tour autour de la course, qui avance pendant qu'elle tourne. */
function spiral([cx, cy, cz]: V3, r: number, len: number, dir: 1 | -1): V3[] {
  const out: V3[] = [];
  const K = 9;
  for (let k = 0; k <= K; k++) {
    const t = k / K;
    const a = -Math.PI / 2 + dir * Math.PI * 2 * t;
    out.push([cx + Math.cos(a) * r * dir, cy + Math.sin(a) * r, cz + len / 2 - len * t]);
  }
  return out;
}

export function buildParcours3(tall: boolean): Parcours3 {
  // écran étroit : le chemin serpente moins (il resterait hors du cadre)
  const lat = tall ? 0.55 : 1;
  const pts: V3[] = [];
  const stepAt: number[] = [];
  const loopAt: [number, number][] = [];   // premier et dernier point de chaque boucle
  for (const w of WAY) {
    if ('spiral' in w) {
      const first = pts.length;
      spiral([w.spiral[0] * lat, w.spiral[1], w.spiral[2]], w.r * (tall ? 0.8 : 1), w.len, w.dir).forEach((p) => pts.push(p));
      loopAt.push([first, pts.length - 1]);
    } else {
      if (w.step !== undefined) stepAt[w.step] = pts.length;
      pts.push([w.p[0] * lat, w.p[1], w.p[2]]);
    }
  }
  const n = pts.length;
  const at = (i: number): V3 => {
    if (i < 0) return pts[0].map((v, j) => 2 * v - pts[1][j]) as V3;
    if (i >= n) return pts[n - 1].map((v, j) => 2 * v - pts[n - 2][j]) as V3;
    return pts[i];
  };
  // Catmull-Rom (passe par tous les points), échantillonné
  const N = (n - 1) * PER + 1;
  const xs = new Float32Array(N), ys = new Float32Array(N), zs = new Float32Array(N), ls = new Float32Array(N);
  const atPoint: number[] = [0];
  let k = 0, len = 0;
  [xs[0], ys[0], zs[0]] = pts[0];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1), p1 = pts[i], p2 = pts[i + 1], p3 = at(i + 2);
    for (let j = 1; j <= PER; j++) {
      const t = j / PER, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number) =>
        0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      const x = c(p0[0], p1[0], p2[0], p3[0]), y = c(p0[1], p1[1], p2[1], p3[1]), z = c(p0[2], p1[2], p2[2], p3[2]);
      len += Math.hypot(x - xs[k], y - ys[k], z - zs[k]);
      k++;
      xs[k] = x; ys[k] = y; zs[k] = z; ls[k] = len;
    }
    atPoint.push(len);
  }
  const stepLen = stepAt.map((i) => atPoint[i]);
  const loops = loopAt.map(([a, b]) => [atPoint[a], atPoint[b]]);

  // Vitesse le long du chemin : plus lente autour de chaque étape et dans les boucles (l'étoile y tourne près de la
  // caméra : à la même vitesse, elle passerait trop vite à l'écran). Temps nécessaire pour parcourir chaque longueur…
  const M = 2048;
  const time = new Float32Array(M + 1);
  for (let i = 1; i <= M; i++) {
    const L = (i / M) * len;
    let v = 1;
    for (const s of stepLen) v -= DWELL * Math.exp(-(((L - s - DWELL_AT) / DWELL_W) ** 2));
    for (const [a, b] of loops) v -= LOOP_SLOW * smooth((L - a + LOOP_EASE) / (2 * LOOP_EASE)) * smooth((b + LOOP_EASE - L) / (2 * LOOP_EASE));
    time[i] = time[i - 1] + 1 / Math.max(v, 0.2);
  }
  // … et départ arrêté, freinage à l'arrivée : la vitesse monte et descend en douceur (défilement → temps)
  const ease = new Float32Array(TABLE + 1);
  for (let i = 1; i <= TABLE; i++) {
    const q = (i - 0.5) / TABLE;
    ease[i] = ease[i - 1] + smooth(q / RAMP_IN) * (1 - smooth((q - (1 - RAMP_OUT)) / RAMP_OUT));
  }
  const lenAt = new Float32Array(TABLE + 1);
  let m = 0;
  for (let i = 0; i <= TABLE; i++) {
    const T = (ease[i] / ease[TABLE]) * time[M];
    while (m < M - 1 && time[m + 1] < T) m++;
    const span = time[m + 1] - time[m] || 1;
    lenAt[i] = ((m + Math.min(1, Math.max(0, (T - time[m]) / span))) / M) * len;
  }
  lenAt[TABLE] = len;

  return {
    tall, xs, ys, zs, ls, total: len,
    steps: stepAt.map((i) => pts[i]), stepLen,
    title: tall ? [-2.4, 2.3, 147] : TITLE,
    side: tall ? ['r', 'r', 'r', 'r'] : ['r', 'l', 'r', 'l'],
    lenAt,
  };
}

/** Longueur parcourue par l'étoile à l'avancée q (0 → 1). */
export function headLength(g: Parcours3, q: number) {
  const f = clamp01(q) * TABLE;
  const i = Math.min(TABLE - 1, Math.floor(f));
  return g.lenAt[i] + (g.lenAt[i + 1] - g.lenAt[i]) * (f - i);
}

/** Point du chemin à la longueur L ; au-delà des bouts, il continue tout droit dans l'axe. */
export function pointAt(g: Parcours3, L: number): V3 {
  const { xs, ys, zs, ls, total } = g;
  if (L <= 0) return [xs[0], ys[0], zs[0] - L];
  const n = ls.length - 1;
  if (L >= total) return [xs[n], ys[n], zs[n] - (L - total)];
  let lo = 0, hi = n;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ls[mid] < L) lo = mid; else hi = mid; }
  const t = (L - ls[lo]) / (ls[hi] - ls[lo] || 1);
  return [xs[lo] + (xs[hi] - xs[lo]) * t, ys[lo] + (ys[hi] - ys[lo]) * t, zs[lo] + (zs[hi] - zs[lo]) * t];
}

/** Moyenne du chemin autour de L (± w) : la caméra suit la course sans tourner avec les boucles. */
function around(g: Parcours3, L: number, w: number): V3 {
  if (w < 0.01) return pointAt(g, L);
  const o: V3 = [0, 0, 0];
  const K = 7;
  for (let i = 0; i < K; i++) {
    const p = pointAt(g, L + w * ((i / (K - 1)) * 2 - 1));
    o[0] += p[0] / K; o[1] += p[1] / K; o[2] += p[2] / K;
  }
  return o;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export type Frame = {
  head: V3; headLen: number;
  cam: V3; right: V3; up: V3; fwd: V3;   // la caméra : position et axes (fwd : la direction où elle regarde)
  fov: number;                            // degrés, vertical
  starScale: number;                      // taille de la lueur de l'étoile (1 : celle de la fin de la station)
};

/** Tout l'état du travelling à l'avancée q (0 → 1). */
export function frameAt(g: Parcours3, q: number): Frame {
  const headLen = headLength(g, q);
  const head = pointAt(g, headLen);
  const go = smooth(q / DEPART);                       // elle s'élance
  const end = smooth((q - (1 - ARRIVE)) / ARRIVE);     // elle arrive
  const back = B0 + (B1 - B0) * go + (BEND - B1) * end;
  const up = UP * go * (1 - end);
  const lead = LEAD * go * (1 - end);
  const w = 5 * (1 - end);
  const base = around(g, headLen - back, w);
  const cam: V3 = [base[0], base[1] + up, base[2]];
  const aim = around(g, headLen + lead, w * 0.9);
  const fwd = norm(sub(aim, cam));
  let right = norm(cross(fwd, [0, 1, 0]));
  let upv = cross(right, fwd);
  // elle s'incline à peine dans les virages (du côté où la course tourne)
  const turn = sub(norm(sub(around(g, headLen + lead + 4, w), aim)), norm(sub(aim, base)));
  const roll = Math.max(-0.07, Math.min(0.07, -dot(turn, right) * 0.45)) * go * (1 - end);
  if (roll) {
    const c = Math.cos(roll), s = Math.sin(roll);
    const r2: V3 = [right[0] * c + upv[0] * s, right[1] * c + upv[1] * s, right[2] * c + upv[2] * s];
    upv = [upv[0] * c - right[0] * s, upv[1] * c - right[1] * s, upv[2] * c - right[2] * s];
    right = r2;
  }
  const depth = Math.max(0.5, dot(sub(head, cam), fwd));
  return {
    head, headLen, cam, right, up: upv, fwd,
    fov: g.tall ? FOV_TALL : FOV_WIDE,
    starScale: Math.min(1.6, Math.max(1, Math.sqrt(B0 / depth))),
  };
}

/** Un point 3D à l'écran (px CSS, origine en haut à gauche) ; z : sa profondeur devant la caméra ; k : son échelle
 *  (1 à REF unités de la caméra). */
export function project(f: Frame, p: V3, W: number, H: number, REF = 9) {
  const d = sub(p, f.cam);
  const z = dot(d, f.fwd);
  const focal = H / 2 / Math.tan((f.fov * Math.PI) / 360);
  const zz = Math.max(z, 0.05);
  return { x: W / 2 + (dot(d, f.right) / zz) * focal, y: H / 2 - (dot(d, f.up) / zz) * focal, z, k: REF / zz };
}
