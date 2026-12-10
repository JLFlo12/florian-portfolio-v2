import * as THREE from 'three';

/**
 * Coque d'AETHER-01, partagée par la maquette extérieure et l'intérieur : 1 unité = 1 mètre,
 * l'avant vers -Z, l'axe du vaisseau en y = 0. Tout ce qui se voit à la fois dedans et dehors
 * (volumes, hublots) est décrit ici une seule fois, pour que les deux restent superposables.
 */

/** Hauteur du pont : le plancher passe 0,9 m sous l'axe dans tous les modules habités. */
export const DECK = -0.9;
/** Épaisseur de coque (structure, isolation, conduites). */
export const SKIN = 0.22;

/** Profil du module de commandement : [rayon, distance depuis la pointe], pointe en z = NOSE_TIP. */
export const NOSE_TIP = -38;
export const NOSE_PROFILE: [number, number][] = [[0, 0], [1.2, 0.5], [2.3, 2.0], [3.0, 4.2], [3.3, 7.2], [3.3, 11], [2.7, 12.4], [1.6, 13]];
/** Profil du bloc propulsion : [z, rayon]. */
export const ENGINE_PROFILE: [number, number][] = [[23, 3.4], [26, 4.8], [30.45, 5.1]];

export const SPINE_R = 1.5;
export const HUB = { z0: -14.7, z1: -11.3, r: 2.4 };
export const PODS = { z0: -3, z1: 5, r: 1.65, offset: 3.5 };
/** Sas, perpendiculaire à la poutre, côté tribord. */
export const SAS = { z: -20, x0: 1.2, x1: 5.4, r: 1.7 };
export const CARGO = { z0: 15.2, z1: 22.6, r: 2.6 };

const lerpProfile = (points: [number, number][], t: number) => {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [a, ra] = points[i - 1], [b, rb] = points[i];
    if (t <= b) return ra + ((rb - ra) * (t - a)) / (b - a);
  }
  return points[points.length - 1][1];
};

/** Rayon extérieur du nez à la cote z. */
export const noseRadius = (z: number) => lerpProfile(NOSE_PROFILE.map(([r, y]) => [NOSE_TIP + y, r] as [number, number]), z);
export const engineRadius = (z: number) => lerpProfile(ENGINE_PROFILE, z);

const DEG = Math.PI / 180;

/** Vitres de la passerelle : bandes en z, colonnes en angle (0 = zénith, positif vers tribord). */
export const CANOPY = {
  rows: [[-36.85, -35.75], [-35.6, -34.35]] as [number, number][],
  side: [-33.9, -32.1] as [number, number],
  columns: [[-95, -69], [-66, -41], [-38, -14], [-11, 11], [14, 38], [41, 66], [69, 95]].map(([a, b]) => [a * DEG, b * DEG] as [number, number]),
  /** Grande vitre frontale, dans la cloison avant. */
  front: { z: -37, y0: DECK + 1.02 },
};

/** Hublots ronds : module (centre de l'axe), cote, angle, rayon du verre. */
export interface Porthole { cx: number; z: number; theta: number; size: number; rExt: number }
export const PORTHOLES: Porthole[] = [
  ...[-30.1, -27.9].flatMap((z) => [-1, 1].map((s) => ({ cx: 0, z, theta: s * 77 * DEG, size: 0.36, rExt: noseRadius(z) }))),
  ...[-1, 1].map((s) => ({ cx: 0, z: -13, theta: s * 60 * DEG, size: 0.27, rExt: HUB.r })),
  { cx: -PODS.offset, z: 3.1, theta: -66 * DEG, size: 0.27, rExt: PODS.r },
];

/** Position et normale extérieure d'un point de coque cylindrique (axe Z). */
export const onHull = (cx: number, r: number, theta: number, z: number) => ({
  position: new THREE.Vector3(cx + r * Math.sin(theta), r * Math.cos(theta), z),
  normal: new THREE.Vector3(Math.sin(theta), Math.cos(theta), 0),
});

/**
 * Morceau de surface de révolution (axe Z, centre en x = cx) entre deux cotes et deux angles.
 * @param inward faces tournées vers l'axe (intérieur) ou vers l'espace (extérieur)
 */
export const hullPatch = (radius: (z: number) => number, cx: number, z0: number, z1: number, t0: number, t1: number, inward: boolean, segZ = 4, segT = 8) => {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let i = 0; i <= segZ; i++) {
    const z = z0 + ((z1 - z0) * i) / segZ;
    const r = radius(z);
    const slope = (radius(z + 0.01) - radius(z - 0.01)) / 0.02;
    for (let j = 0; j <= segT; j++) {
      const t = t0 + ((t1 - t0) * j) / segT;
      const s = Math.sin(t), c = Math.cos(t);
      positions.push(cx + r * s, r * c, z);
      const n = new THREE.Vector3(s, c, -slope).normalize().multiplyScalar(inward ? -1 : 1);
      normals.push(n.x, n.y, n.z);
      uvs.push(r * t, z);
    }
  }
  const row = segT + 1;
  for (let i = 0; i < segZ; i++) for (let j = 0; j < segT; j++) {
    const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
    // Sens des triangles choisi pour que la face visible soit du côté demandé
    if (inward) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
};
