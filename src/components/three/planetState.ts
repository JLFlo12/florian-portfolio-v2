/* État partagé entre la page (souris, scroll, intro) et la scène 3D de la planète.
   Fichier volontairement sans three.js pour ne pas l'embarquer dans le bundle principal. */
export const planetState = {
  px: 0,        // souris horizontale (-1 → 1)
  py: 0,        // souris verticale (-1 → 1)
  dive: 0,      // mise en orbite au défilement du hero (0 → 1) : la planète devient l'horizon de la station
  ready: false, // intro lancée (fin de l'écran de chargement)
  spin: 0,      // rotation du globe du hero sur lui-même (la planète de la station la reprend au fondu enchaîné)
  spinAt: 0,    // instant de la dernière mise à jour (performance.now)
  sats: [] as (HTMLElement | null)[], // liens du menu en orbite (accueil) : placés par la scène 3D
  satHover: -1, // satellite survolé (-1 : aucun)
};

/* Globe du hero en fin de mise en orbite : position verticale et échelle (caméra du hero : focale 35°, à 7 unités), selon
   la forme de l'écran, pour tomber exactement sur le globe qui ouvre la station (sa caméra recule et ouvre sa focale sur
   un écran en hauteur). La station s'en sert aussi pour la taille des points des continents. */
const ORBIT_FIT: [number, number, number][] = [[0, -1.056, 2.016], [0.21, -0.885, 1.705], [0.57, -0.678, 1.317], [0.79, -0.586, 1.14], [0.98, -0.516, 1.005], [1, -0.51, 0.995]];
export const orbitFit = (aspect: number) => {
  const tall = Math.min(1, Math.max(0, (1.15 - aspect) / 0.7));   // même mesure que la caméra de la station
  for (let i = 1; i < ORBIT_FIT.length; i++) {
    const [t0, y0, s0] = ORBIT_FIT[i - 1];
    const [t1, y1, s1] = ORBIT_FIT[i];
    if (tall <= t1) { const k = (tall - t0) / (t1 - t0); return { y: y0 + (y1 - y0) * k, scale: s0 + (s1 - s0) * k }; }
  }
  return { y: -0.51, scale: 0.995 };
};
