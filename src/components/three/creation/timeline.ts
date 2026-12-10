/* ───────────────────────────────────────────────────────────────
   Parcours, création, projets : la timeline du défilement de la section qui suit la station sur l'accueil
   (creation/CreationSection), partagée par la scène (CreationScene) et l'interface (ParcoursOverlay, ProjectsList).
   Tout est compté en hauteurs d'écran (vh) défilées depuis le haut de la section.
   1. MON PARCOURS : la dernière étoile de la station file vers les mains en traçant un chemin en 3D, suivie par la
      caméra en travelling (parcours3d) ; elle s'arrête au milieu de l'écran ;
   2. LA CRÉATION : les mains de « La Création d'Adam » entrent par les côtés, se cherchent, hésitent et se frôlent :
      l'étoile devient l'étincelle entre les deux index ; puis elles se séparent (la gauche tombe, la droite monte) ;
   3. MES PROJETS : la liste sort de l'étincelle, un pas de défilement par projet (BAND) ;
   4. le bas de la scène se fond dans le fond du site, sous lequel arrive le pied de page.
   ─────────────────────────────────────────────────────────────── */

const PARCOURS_AT = 18;     // le chemin commence : la station s'est effacée
const PARCOURS_VH = 640;    // le travelling : 6,4 hauteurs d'écran (270, 420, puis 540 le 2026-12-10 : « trop rapide », « encore un peu plus lent » ; + 19 % pour les boucles ralenties)

/** Les mains (vh) : elles entrent quand l'étoile est revenue au milieu. Leur séquence (CreationScene) dure 9,4 temps :
 *  1,4 pour entrer, puis elles se cherchent ; elles se séparent à 6,4 et sont parties 2,75 temps plus tard. */
export const HANDS = { at: PARCOURS_AT + PARCOURS_VH - 2, vh: 260 };   // 140 vh avant le 2026-11-26 (« scroller plus longtemps pour plus les voir »)
const UNIT = HANDS.vh / 9.4;                 // un temps de la séquence, en vh
const SPLIT_AT = HANDS.at + UNIT * 6.4;

/** La liste des projets : un pas par projet (perCard vh), puis la fin de la section (exit). */
export const BAND = { exit: 14, perCard: 42 };
/** Début de la liste des projets, en défilement depuis le haut de la section (vh) : une fois les mains parties. */
export const BAND_START = Math.round(SPLIT_AT + UNIT * 2.9);

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth01 = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const ramp = (s: number, a: number, b: number) => smooth01((s - a) / (b - a));

/** Valeurs dérivées du défilement (raw : vh depuis le haut de la section ; band : longueur de la liste en vh). */
export function timelineAt(raw: number, band: number) {
  const bandEnd = BAND_START + band;
  return {
    /** mon parcours : il apparaît une fois la station effacée, le chemin avance avec la page (0 → 1), puis il
     *  s'efface dans un flou quand les mains arrivent */
    parcoursIn: ramp(raw, 6, 18),
    parcours: clamp01((raw - PARCOURS_AT) / PARCOURS_VH),
    parcoursOut: ramp(raw, HANDS.at + 4, HANDS.at + 20),
    /** la séquence des mains (0 → 1) */
    hands: clamp01((raw - HANDS.at) / HANDS.vh),
    /** la liste sort de l'étincelle (un peu petite, floue) pendant que les mains s'en vont : elle ne passe pas sous elles */
    emerge: ramp(raw, SPLIT_AT + UNIT * 1.6, SPLIT_AT + UNIT * 2.6),
    /** avancée dans la liste (0 → 1) */
    band: clamp01((raw - BAND_START) / Math.max(1, band)),
    /** fin de la section : le bas de la scène se fond dans le fond du site, avant que la scène ne remonte */
    outro: ramp(raw, bandEnd + 2, bandEnd + BAND.exit - 2),
  };
}
export type TimelineValues = ReturnType<typeof timelineAt>;

/** Longueur totale de la section défilée (vh), sans l'écran de la scène collée. */
export const sectionVh = (band: number) => BAND_START + band + BAND.exit;
