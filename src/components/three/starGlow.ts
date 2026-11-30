/* ───────────────────────────────────────────────────────────────
   L'étoile qui relie la station à la section suivante : à la fin de la visite de la station, il ne reste dans le ciel
   qu'elle ; la section suivante (three/creation) commence par la même lueur, au même endroit (le centre de l'écran) :
   elle dessine le parcours, puis devient l'étincelle entre les mains. Une seule définition pour les deux rendus : le
   passage de l'un à l'autre ne se voit pas.
   r : distance au centre de l'étoile, en hauteurs d'écran. Couleur affichée (ajoutée au fond du site).
   ─────────────────────────────────────────────────────────────── */

export const STAR_GLOW_GLSL = /* glsl */ `
vec3 starGlow(float r) {
  float core = exp(-pow(r / .0045, 2.));
  float halo = exp(-r / .014) * .5 + exp(-r / .055) * .11;
  float ring = exp(-pow((r - .024) / .0045, 2.)) * .07;   // un anneau fin autour du cœur
  return vec3(1., .93, .74) * core + vec3(1., .8, .42) * (halo + ring);
}
`;

/** Taille du carré qui porte la lueur, en hauteurs d'écran (au-delà, elle est nulle). */
export const STAR_GLOW_SIZE = 0.5;
