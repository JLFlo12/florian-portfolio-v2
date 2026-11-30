/* ───────────────────────────────────────────────────────────────
   Mon parcours : le chemin, sa tête et la caméra qui le suit. Fonctions pures, partagées par l'interface
   (ParcoursOverlay : tracé, points, textes) et la scène (CreationScene : l'étoile est la tête du chemin), pour
   qu'ils bougent ensemble, à la même image.
   Le monde, en px : l'étoile part de l'origine (le centre de l'écran, là où la station l'a laissée) et DESSINE le chemin
   en descendant, d'étape en étape, avec quelques boucles d'écriture à la main ; les étapes alternent à gauche et à
   droite. Tout avance AU RYTHME DU DÉFILEMENT, comme une page : la caméra descend d'autant de px que la page défile
   (linéaire, sans arrêt ni accélération) et la tête reste près du milieu de l'écran ; dans une boucle, elle en fait le
   tour pendant que la page continue de descendre. Au bout, la tête revient au milieu : l'étoile est recentrée, là où
   les mains vont la trouver.
   ─────────────────────────────────────────────────────────────── */

export type Pt = [number, number];
type Way = { p: Pt; step?: number } | { loop: Pt; r: number; dir: 1 | -1 };
type Layout = { way: Way[]; side: ('r' | 'l')[]; title: Pt };

// positions en fractions de l'écran (x : largeur, y : hauteur) depuis le départ de l'étoile ; r : rayon des boucles
// (fraction de la hauteur) ; dir : la boucle se referme vers la droite (1) ou vers la gauche (-1)
// le chemin quitte chaque étape du côté opposé à son texte (il ne le traverse jamais), et y arrive par en haut
const WIDE: Layout = {
  title: [-0.43, -0.3],
  side: ['r', 'r', 'l', 'r'],
  way: [
    { p: [0, 0] },
    { p: [-0.12, 0.2] },
    { p: [-0.31, 0.37] },
    { p: [-0.24, 0.55], step: 0 },
    { p: [-0.31, 0.73] },
    { loop: [-0.05, 0.86], r: 0.07, dir: 1 },
    { p: [0.16, 1.08], step: 1 },
    { p: [0.07, 1.3] },
    { p: [-0.07, 1.46] },
    { p: [-0.16, 1.62], step: 2 },
    { p: [-0.07, 1.8] },
    { loop: [0.05, 1.95], r: 0.065, dir: 1 },
    { p: [0.08, 2.17], step: 3 },
    { p: [-0.03, 2.36] },
    { p: [-0.11, 2.53] },
    { p: [0, 2.7] },
  ],
};
const TALL: Layout = {
  title: [-0.42, -0.3],
  side: ['r', 'r', 'r', 'r'],
  way: [
    { p: [0, 0] },
    { p: [-0.25, 0.22] },
    { p: [-0.36, 0.5], step: 0 },
    { p: [-0.44, 0.7] },
    { p: [0.2, 0.82] },
    { p: [-0.36, 1.05], step: 1 },
    { p: [-0.44, 1.25] },
    { loop: [0.16, 1.33], r: 0.045, dir: 1 },
    { p: [-0.36, 1.58], step: 2 },
    { p: [-0.44, 1.78] },
    { p: [0.22, 1.88] },
    { p: [-0.36, 2.12], step: 3 },
    { p: [-0.42, 2.32] },
    { p: [-0.12, 2.5] },
    { p: [0, 2.62] },
  ],
};
const PER = 40;     // échantillons par segment de courbe
// avancée de la tête : surtout la longueur (le trait avance à vitesse presque constante, 1,4 × la moyenne au plus),
// un peu la descente (la tête reste entre 32 et 58 % de la hauteur de l'écran, mesuré)
const DESCENT = 0.3;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Une boucle d'écriture : on y entre par en bas, on monte, on fait le tour, on recroise le trait en redescendant. */
function loopPoints([cx, cy]: Pt, r: number, dir: 1 | -1): Pt[] {
  const k: Pt[] = [[0.25, 0.25], [0.95, -0.5], [0.15, -1.1], [-0.7, -0.55], [-0.2, 0.55]];
  return k.map(([x, y]) => [cx + dir * x * r, cy + y * r]);
}

export type ParcoursGeo = {
  W: number; H: number; tall: boolean; side: ('r' | 'l')[]; title: Pt;
  steps: Pt[];            // étapes (monde, px)
  d: string;              // tracé SVG (monde)
  xs: Float32Array; ys: Float32Array; ls: Float32Array;   // courbe échantillonnée, longueur cumulée
  keys: Float32Array;     // avancée (0 → 1) à laquelle la tête atteint chaque échantillon
  total: number; marks: number[];                         // longueur totale, longueur jusqu'à chaque étape
  depth: number;          // descente totale (px) : la caméra la parcourt d'un bout à l'autre
};

export function buildParcours(W: number, H: number): ParcoursGeo {
  const set = W / H < 0.9 ? TALL : WIDE;
  const w = ([x, y]: Pt): Pt => [x * W, y * H];
  // points de passage (monde) ; on note l'indice des étapes
  const pts: Pt[] = [];
  const stepAt: number[] = [];
  for (const v of set.way) {
    if ('loop' in v) {
      const [cx, cy] = w(v.loop);
      loopPoints([cx, cy], v.r * H, v.dir).forEach((p) => pts.push(p));
    } else {
      if (v.step !== undefined) stepAt[v.step] = pts.length;
      pts.push(w(v.p));
    }
  }
  const n = pts.length;
  // courbe qui passe par tous les points (Catmull-Rom en Bézier), extrémités prolongées
  const at = (i: number): Pt => (i < 0 ? [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]]
    : i >= n ? [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]] : pts[i]);
  const segs: [Pt, Pt, Pt, Pt][] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = at(i - 1), b = pts[i], c = pts[i + 1], d = at(i + 2);
    segs.push([b, [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c]);
  }
  const f = (p: Pt) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const d = `M ${f(pts[0])} ` + segs.map(([, c1, c2, e]) => `C ${f(c1)} ${f(c2)} ${f(e)}`).join(' ');
  // échantillons et longueurs ; l'étape k est le point de passage stepAt[k] (fin du segment stepAt[k] − 1)
  const N = segs.length * PER + 1;
  const xs = new Float32Array(N), ys = new Float32Array(N), ls = new Float32Array(N);
  let k = 0, len = 0, px = pts[0][0], py = pts[0][1];
  xs[0] = px; ys[0] = py;
  const atPoint: number[] = [0];
  segs.forEach(([p0, p1, p2, p3]) => {
    for (let j = 1; j <= PER; j++) {
      const t = j / PER, u = 1 - t;
      const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
      const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
      len += Math.hypot(x - px, y - py);
      px = x; py = y; k++;
      xs[k] = x; ys[k] = y; ls[k] = len;
    }
    atPoint.push(len);
  });
  const marks = stepAt.map((i) => atPoint[i]);
  // avancée de la tête : mélange de la descente (sans jamais remonter) et de la longueur parcourue, de 0 à 1
  const depth = Math.max(1, ys[N - 1]);
  const keys = new Float32Array(N);
  let hi = 0;
  for (let i = 0; i < N; i++) {
    hi = Math.max(hi, ys[i]);
    keys[i] = DESCENT * (hi / depth) + (1 - DESCENT) * (ls[i] / len);
  }
  keys[N - 1] = 1;
  return {
    W, H, tall: set === TALL, side: set.side, title: w(set.title), steps: stepAt.map((i) => pts[i]),
    d, xs, ys, ls, keys, total: len, marks, depth,
  };
}

/** Longueur dessinée à l'avancée q (0 → 1), au rythme du défilement. */
export function lengthAt(g: ParcoursGeo, q: number) {
  const { keys, ls } = g;
  const v = clamp01(q);
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (keys[mid] < v) lo = mid; else hi = mid; }
  const span = keys[hi] - keys[lo] || 1;
  return ls[lo] + (ls[hi] - ls[lo]) * clamp01((v - keys[lo]) / span);
}

function indexAt(g: ParcoursGeo, L: number) {
  const { ls } = g;
  const v = Math.min(Math.max(L, 0), g.total);
  let lo = 0, hi = ls.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ls[mid] < v) lo = mid; else hi = mid; }
  const span = ls[hi] - ls[lo] || 1;
  return { lo, hi, t: (v - ls[lo]) / span };
}

/** Point de la courbe à la longueur L (monde) et sa direction (radians). */
export function pointAt(g: ParcoursGeo, L: number) {
  const { lo, hi, t } = indexAt(g, L);
  const { xs, ys } = g;
  return { x: xs[lo] + (xs[hi] - xs[lo]) * t, y: ys[lo] + (ys[hi] - ys[lo]) * t, a: Math.atan2(ys[hi] - ys[lo], xs[hi] - xs[lo]) };
}

/** Caméra (centre visé, monde ; échelle 1) à l'avancée q : elle descend d'un pas égal au défilement (linéaire).
 *  Écran = centre + (monde − caméra). */
export function cameraAt(g: ParcoursGeo, q: number) {
  return { x: 0, y: clamp01(q) * g.depth, s: 1 };
}

/** Décalage de la vue 3D (px CSS) pour que l'étoile soit sur la tête du chemin : vue = caméra − tête. */
export function starOffsetAt(g: ParcoursGeo, q: number) {
  const cam = cameraAt(g, q);
  const head = pointAt(g, lengthAt(g, q));
  return { x: cam.x - head.x, y: cam.y - head.y };
}
