import { TOOLS, type Tool } from '@/data/tools';
import { MODULE_PLANS, moduleOfCategory, type ModuleId, type ModulePlan, type V3 } from './layout';

/* ───────────────────────────────────────────────────────────────
   ScrollTimeline : la visite de la station est une seule cinématique continue.
   Chaque étape a un trajet (la caméra se déplace) puis une halte (elle ralentit
   près du module et dérive doucement pendant que son panneau s'affiche).
   Les longueurs sont en hauteurs d'écran (vh) ; la progression t va de 0 à 1
   sur toute la section. La caméra passe par toutes les clés, sans saut :
   la scène interpole position, cible, focale et décalage optique (CameraController).
   ─────────────────────────────────────────────────────────────── */

/** Plan de caméra : position, point visé, focale verticale (°), décalage optique
 *  (shift > 0 : le point visé se place à gauche du centre, pour laisser la droite au panneau). */
export interface Shot { pos: V3; target: V3; fov: number; shift?: number }

export type StopId = 'approach' | 'overview' | ModuleId | 'final';

interface StopDef {
  id: StopId;
  travel: number;   // longueur du trajet qui mène à la halte (vh)
  via?: Shot[];     // plans intermédiaires du trajet (contournements)
  arrive: Shot;     // début de la halte
  mid?: Shot[];     // plans intermédiaires de la halte
  leave: Shot;      // fin de la halte
  dwell: number;    // longueur de la halte (vh)
}

export interface StationModule extends ModulePlan {
  tools: Tool[];
}

/* Modules et leurs outils, lus dans data/tools.tsx (ordre du fichier conservé) */
export const STATION_MODULES: StationModule[] = MODULE_PLANS.map((plan) => ({
  ...plan,
  tools: TOOLS.filter((tool) => moduleOfCategory(tool.category) === plan.id),
}));
export const moduleById = (id: ModuleId) => STATION_MODULES.find((m) => m.id === id)!;

const shot = (pos: V3, target: V3, fov: number, shift = 0): Shot => ({ pos, target, fov, shift });
/** Plan d'ouverture (le globe, comme à la fin du hero) : la planète s'oriente d'après lui (SpaceEnvironment). */
export const OPENING = { pos: [-2740, -15480, 14560] as V3, target: [-1202, -9929, 6386] as V3, fov: 34 };
const APPROACH_END = { pos: [-640, 170, 960] as V3, target: [0, -6, 0] as V3, fov: 21 };

/* Approche, de l'ouverture au premier plan de la station : à chaque pas, la distance à la station est divisée par le
   même facteur (le rapprochement paraît régulier, sans à-coup) ; la direction tourne sur un arc ; la visée, d'abord
   sous la station (elle est en haut de l'écran, au-dessus du globe), glisse vers son centre ; la focale se resserre. */
function approachShots(n: number): Shot[] {
  const v3 = (f: (i: number) => number): V3 => [f(0), f(1), f(2)];
  const len = (v: V3) => Math.hypot(v[0], v[1], v[2]);
  const D0 = len(OPENING.pos);
  const D1 = len(APPROACH_END.pos);
  const d0 = v3((i) => OPENING.pos[i] / D0);
  const d1 = v3((i) => APPROACH_END.pos[i] / D1);
  const omega = Math.acos(Math.min(1, d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]));
  const out: Shot[] = [];
  for (let k = 1; k <= n; k++) {
    const u = k / (n + 1);
    const a = Math.sin((1 - u) * omega) / Math.sin(omega);
    const b = Math.sin(u * omega) / Math.sin(omega);
    const dist = D0 * Math.pow(D1 / D0, u);
    const center = 1 - u * u * (3 - 2 * u);   // visée : de sous la station vers son centre
    const pos = v3((i) => Math.round((a * d0[i] + b * d1[i]) * dist));
    const aim = v3((i) => Math.round(OPENING.target[i] * (dist / D0) * center + APPROACH_END.target[i] * (1 - center)));
    out.push(shot(pos, aim, Math.round(OPENING.fov * Math.pow(APPROACH_END.fov / OPENING.fov, u) * 10) / 10));
  }
  return out;
}
const APPROACH_LAST = () => shot(APPROACH_END.pos, APPROACH_END.target, APPROACH_END.fov);

const P = 0.3; // décalage optique pendant les haltes (le module à gauche, le panneau à droite)

// Halte d'un module : plus longue quand il a beaucoup d'outils (le focus passe d'un outil à l'autre)
// halte d'un module : de quoi lire son panneau (resserrée le 2026-11-26 : la visite faisait 22 écrans, elle en fait ~11)
const dwellFor = (id: ModuleId) => 16 + 5 * moduleById(id).tools.length;

const STOPS: StopDef[] = [
  // 01 — Approche, comme l'ouverture d'Universal : la planète entière (côté nuit, ses villes, le croissant éclairé)
  //      qui tourne, le titre posé dessus, la station toute petite au-dessus de son bord ; la caméra arrive en
  //      arc, la planète devient un horizon, la station grossit
  {
    id: 'approach', travel: 0, dwell: 115,
    arrive: shot(OPENING.pos, OPENING.target, OPENING.fov),
    // le globe reste posé un moment (fondu depuis le hero, lecture du titre), puis la caméra arrive en douceur
    mid: [shot(OPENING.pos, OPENING.target, OPENING.fov), shot(OPENING.pos, OPENING.target, OPENING.fov), ...approachShots(6), APPROACH_LAST()],
    leave: shot([-330, 92, 520], [0, 0, 0], 28),
  },
  // 02 — Vue d'ensemble : la caméra contourne la station par l'avant
  {
    id: 'overview', travel: 24, dwell: 62,
    arrive: shot([-210, 132, 470], [0, 2, 0], 32),
    mid: [shot([90, 182, 500], [0, 6, 0], 32)],
    leave: shot([270, 74, 330], [10, 0, 0], 34),
  },
  // 03 — Security Lab (avant du noyau)
  {
    id: 'security', travel: 42, dwell: dwellFor('security'),
    via: [shot([132, 34, 186], [12, 4, 34], 38, P * 0.5)],
    arrive: shot([64, 14, 92], [0, 1, 46], 40, P),
    leave: shot([50, 20, 102], [0, 2, 47], 40, P),
  },
  // 04 — Network Hub : on longe la poutre et on contourne les antennes
  {
    id: 'network', travel: 38, dwell: dwellFor('network'),
    via: [shot([66, 36, 80], [26, 6, 18], 42, P * 0.6)],
    arrive: shot([78, 28, 44], [44, 6, 0], 42, P),
    leave: shot([84, 15, 35], [46, 5, 0], 42, P),
  },
  // 05 — Telecommunications Array (bout de poutre, côté droit)
  {
    id: 'telecom', travel: 34, dwell: dwellFor('telecom'),
    arrive: shot([142, 36, 60], [104, 9, 0], 42, P),
    leave: shot([150, 23, 47], [106, 8, 0], 42, P),
  },
  // 06 — Data Center : sous le noyau ; la caméra traverse la salle de part en part
  {
    id: 'datacenter', travel: 46, dwell: dwellFor('datacenter') + 18,
    via: [shot([84, -24, 100], [12, -34, 0], 44, P * 0.6)],
    arrive: shot([20, -31, 72], [0, -36, 0], 46, P),
    mid: [shot([3, -35, 22], [0, -36.5, -10], 56, P * 0.7)],
    leave: shot([1.5, -39, -34], [0, -62, -2], 50, P * 0.6),
  },
  // 07 — Technical Archive (bas de l'axe, côté arrière)
  {
    id: 'archive', travel: 34, dwell: dwellFor('archive'),
    arrive: shot([-28, -67, -56], [0, -70, 0], 42, P),
    leave: shot([-38, -59, -52], [0, -70, 0], 42, P),
  },
  // 08 — Virtualization Module (poutre, côté gauche)
  {
    id: 'virtualization', travel: 38, dwell: dwellFor('virtualization'),
    arrive: shot([-76, 17, -42], [-44, 0, 0], 42, P),
    leave: shot([-66, 23, -50], [-44, 1, 0], 42, P),
  },
  // 09 — Development Lab (arrière du noyau)
  {
    id: 'development', travel: 34, dwell: dwellFor('development'),
    arrive: shot([-46, 3, -76], [0, 0, -40], 40, P),
    leave: shot([-36, 9, -86], [0, 1, -41], 40, P),
  },
  // 10 — Game Dev Hangar : la caméra s'approche de la porte ouverte
  {
    id: 'gamedev', travel: 42, dwell: dwellFor('gamedev'),
    via: [shot([-64, 4, -100], [-92, -8, -20], 44, P * 0.6)],
    arrive: shot([-78, -7, -70], [-104, -15, -6], 44, P),
    leave: shot([-88, -11, -50], [-105, -16, 0], 48, P),
  },
  // 11 — Engineering Module (sommet de l'axe : hardware et systèmes)
  {
    id: 'engineering', travel: 52, dwell: dwellFor('engineering'),
    via: [shot([-92, 40, -84], [-30, 50, 0], 42, P * 0.5)],
    arrive: shot([-44, 94, -56], [0, 62, 0], 40, P),
    leave: shot([-22, 101, -63], [0, 62, 0], 40, P),
  },
  // 12 — Vue finale : la caméra s'éloigne, récapitulatif des outils
  {
    id: 'final', travel: 64, dwell: 40,
    via: [shot([90, 160, 240], [0, 20, 0], 34)],
    arrive: shot([390, 232, 650], [0, -84, 0], 28),
    leave: shot([450, 262, 770], [0, -96, 0], 26),
  },
];

export interface CameraKey { t: number; shot: Shot }

export interface TimelineStop {
  id: StopId;
  index: number;
  /** début du trajet, début et fin de la halte, fin (= début du trajet suivant), en progression 0..1 */
  start: number; arrive: number; leave: number; end: number;
}

/** Repères (progression 0..1) : fin du plan d'ouverture tenu, premier plan de l'approche, départ de la vue finale,
 *  arrivée au sol (derrière la silhouette), fin de la pause au sol, arrivée sur l'étoile du parcours (la caméra s'y
 *  pose jusqu'à la fin). */
export interface TimelineMarks { hold: number; move: number; tail: number; land: number; ground: number; star: number }

export interface Timeline { keys: CameraKey[]; stops: TimelineStop[]; totalVh: number; marks: TimelineMarks }

/* Départ, après la vue finale (2026-11-26 : « plus longue, on ne voit pas d'où elle apparaît ») : la caméra recule à
   peine et lève les yeux de la station vers le ciel, en tournant d'un pas régulier (directions interpolées sur la
   sphère, DEPART_TURN : avant, la cible était à 40 unités de la caméra et le regard basculait de 140° d'un coup à la
   fin). La station et la planète sortent de l'image ; l'étoile du parcours brille déjà parmi les autres quand elle
   entre dans l'image (stationFxAt : beacon), la caméra la centre lentement, puis le ciel s'éteint autour d'elle (call)
   et elle s'allume pleinement. La caméra s'y pose (hold) le temps que la section suivante prenne le relais : elle
   commence par la même étoile, qui dessine mon parcours. Le soleil ne passe jamais dans l'image (66° au plus près).
   LAND : l'ancien point au sol (700 unités au-dessus de la surface) ; il ne sert plus qu'à donner la direction de
   l'étoile, tournée à l'opposé du soleil. */
const LAND = { pos: [105, -1202, -558] as V3, ground: [93, -1232, -534] as V3, sky: [95, -1178, -527] as V3 };
const unit = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const along = (p: V3, d: V3, len: number): V3 => [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
const mix3 = (a: V3, b: V3, f: number): V3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
/** Direction intermédiaire entre deux directions (sur la sphère, à vitesse angulaire constante). */
const slerpDir = (a: V3, b: V3, f: number): V3 => {
  const th = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  if (th < 1e-4) return a;
  const s = Math.sin(th), k0 = Math.sin((1 - f) * th) / s, k1 = Math.sin(f * th) / s;
  return unit([a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1]);
};
/** Direction de l'étoile du parcours (à l'infini : seule la direction compte). */
const STAR_DIR = unit([LAND.sky[0] - LAND.pos[0], LAND.sky[1] - LAND.pos[1], LAND.sky[2] - LAND.pos[2]]);
/** La caméra s'arrête un peu en retrait de la vue finale, face à l'étoile (le ciel seul à l'image). */
const SKY_POS: V3 = [580, 330, 940];
export const DEPART = {
  dive: 0, land: 0, stay: 0, rise: 120, hold: 9,
  pos: SKY_POS, target: along(SKY_POS, STAR_DIR, 1000), fov: 34,
};
/** Le virage vers l'étoile : [part du trajet, part du virage, focale]. Vite au début (la station sort de l'image),
 *  lentement à la fin : l'étoile entre dans l'image vers 40 % du trajet, puis la caméra prend le reste pour la centrer. */
const DEPART_TURN: [number, number, number][] = [[0.2, 0.5, 29], [0.46, 0.84, 32]];
/** L'antenne posée sur la planète, 1 500 devant la caméra : son pied (unités de la scène) et son échelle. */
export const ANTENNA = { base: [-336, -2638, 310] as V3, scale: 16 };
const DIVE_SHOT = shot([300, -420, 200], ANTENNA.base, 34);
const GROUND_SHOT = shot(LAND.pos, LAND.ground, 34);
const SKY_SHOT = shot(DEPART.pos, DEPART.target, DEPART.fov);

/** Allure de la visite : plus la valeur est grande, moins la caméra avance à chaque cran de molette (1 : la caméra
 *  avance au rythme de la page ; 1,5 faisait traîner la visite). */
const PACE = 1;

/** Construit la timeline. compact : écrans étroits, défilement un peu plus court. */
export function buildTimeline(compact = false): Timeline {
  const k = (compact ? 0.82 : 1) * PACE;
  const raw: { u: number; shot: Shot }[] = [];
  const spans: { id: StopId; start: number; arrive: number; leave: number }[] = [];
  let u = 0;
  for (const stop of STOPS) {
    const start = u;
    const travel = stop.travel * k;
    (stop.via ?? []).forEach((s, i, all) => raw.push({ u: start + (travel * (i + 1)) / (all.length + 1), shot: s }));
    u += travel;
    const arrive = u;
    raw.push({ u, shot: stop.arrive });
    const dwell = stop.dwell * k;
    (stop.mid ?? []).forEach((s, i, all) => raw.push({ u: arrive + (dwell * (i + 1)) / (all.length + 1), shot: s }));
    u += dwell;
    raw.push({ u, shot: stop.leave });
    spans.push({ id: stop.id, start, arrive, leave: u });
  }
  const tail = u;
  // départ : de la vue finale, la caméra recule à peine et tourne d'un pas régulier vers l'étoile (les cibles, toutes
  // à 1 000 unités, gardent la direction au lieu de basculer d'un coup à la fin)
  const from = STOPS[STOPS.length - 1].leave;
  const d0 = unit([from.target[0] - from.pos[0], from.target[1] - from.pos[1], from.target[2] - from.pos[2]]);
  for (const [at, turn, fov] of DEPART_TURN) {
    const p = mix3(from.pos, DEPART.pos, at);
    raw.push({ u: tail + DEPART.rise * k * at, shot: shot(p, along(p, slerpDir(d0, STAR_DIR, turn), 1000), fov) });
  }
  u += DEPART.rise * k;
  raw.push({ u, shot: SKY_SHOT });
  const land = tail + (u - tail) * 0.3;
  const ground = tail + (u - tail) * 0.5;
  const star = u;
  u += DEPART.hold * k;
  raw.push({ u, shot: SKY_SHOT });
  const total = u;
  const keys = raw.map(({ u: at, shot: s }) => ({ t: at / total, shot: s }));
  // plan d'ouverture : les premières clés au même point (le globe tenu), puis la première clé de l'approche
  const isOpening = (s: Shot) => s.pos[0] === OPENING.pos[0] && s.pos[1] === OPENING.pos[1] && s.pos[2] === OPENING.pos[2];
  let h = 0;
  while (h + 1 < keys.length && isOpening(keys[h + 1].shot)) h++;
  const marks = { hold: keys[h].t, move: keys[Math.min(h + 1, keys.length - 1)].t, tail: tail / total, land: land / total, ground: ground / total, star: star / total };
  const stops = spans.map((s, index) => ({
    id: s.id,
    index,
    start: s.start / total,
    arrive: s.arrive / total,
    leave: s.leave / total,
    end: index < spans.length - 1 ? spans[index + 1].start / total : 1,
  }));
  return { keys, stops, totalVh: total, marks };
}

/** Hauteur CSS de la section (la scène collée à l'écran + la longueur du défilement). */
export const isCompactStation = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
export const stationHeight = (compact: boolean) => `calc(${buildTimeline(compact).totalVh.toFixed(2)}vh + 100svh)`;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const x = clamp01((v - a) / (b - a || 1e-6));
  return x * x * (3 - 2 * x);
};

/** Étape en cours : du milieu de son trajet au milieu du trajet suivant. */
export function stopIndexAt(stops: TimelineStop[], t: number) {
  for (let i = stops.length - 1; i >= 0; i--) {
    const s = stops[i];
    if (t >= s.start + (s.arrive - s.start) * 0.5) return i;
  }
  return 0;
}

/** Présence de l'interface d'une étape (0..1) : apparaît en fin de trajet, s'efface au départ. */
export function presenceAt(stop: TimelineStop, t: number) {
  const rise = Math.max(1e-4, (stop.arrive - stop.start) * 0.4);
  const fall = Math.max(1e-4, (stop.end - stop.leave) * 0.32);
  return smooth(stop.arrive - rise, stop.arrive, t) * (1 - smooth(stop.leave, stop.leave + fall, t));
}

/** Avancée dans la halte (0..1). */
export const dwellAt = (stop: TimelineStop, t: number) => clamp01((t - stop.arrive) / Math.max(1e-6, stop.leave - stop.arrive));

/** Outil mis en avant pendant la halte : le défilement passe de l'un à l'autre. */
export const focusAt = (stop: TimelineStop, t: number, count: number) =>
  Math.min(count - 1, Math.max(0, Math.floor(dwellAt(stop, t) * count * 0.999)));

/** L'antenne au sol : absente de la vue finale (elle flotterait devant les outils), elle grandit au début de la
 *  plongée ; puis, la caméra posée derrière elle, sa parabole quitte l'horizon et se lève vers le ciel, ses ondes
 *  montent, et la caméra suit son regard jusqu'à l'étoile. grow : sa taille (0 → 1) ; aim : sa visée (0 l'horizon →
 *  1 l'étoile) ; signal : ses ondes (0 → 1). */
export function antennaAt(tl: Timeline, t: number) {
  const { tail, land, ground, star } = tl.marks;
  return {
    grow: 0 * t,   // antenne retirée (la caméra ne se pose plus)
    aim: smooth(land - (land - tail) * 0.1, ground + (star - ground) * 0.25, t),
    /** ses ondes : elles montent de la parabole dès qu'elle regarde le ciel, et entraînent le regard vers l'étoile */
    signal: smooth(land + (ground - land) * 0.45, ground, t) * (1 - smooth(star, star + (1 - star) * 0.6, t)),
  };
}

/** Effets de la station (fx : étalonnage, bloom, poussières, étoiles, voile ; 0 au plan d'ouverture tenu, pour que la
 *  station y montre exactement le globe du hero, et à la fin, pour qu'elle y montre exactement le début de la section
 *  suivante) et l'étoile du parcours (beacon : elle brille parmi les autres ; call : le ciel s'éteint autour d'elle),
 *  selon la progression t. Comptés en parts du départ (de la fin de la vue finale à l'arrivée sur l'étoile). */
export function stationFxAt(tl: Timeline, t: number) {
  const { hold, move, tail, star } = tl.marks;
  const r = star - tail;
  // effets gardés pendant le virage ; ils s'éteignent une fois l'étoile dans l'image
  const fx = smooth(hold, hold + (move - hold) * 0.6, t) * (1 - smooth(tail + r * 0.6, tail + r * 0.95, t));
  return {
    fx,
    /** l'étoile s'allume (la plus brillante du ciel) juste avant d'entrer dans l'image */
    beacon: smooth(tail + r * 0.28, tail + r * 0.44, t),
    /** puis le ciel s'éteint autour d'elle pendant que la caméra la centre */
    call: smooth(tail + r * 0.64, tail + r * 0.98, t),
  };
}
