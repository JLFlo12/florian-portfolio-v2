/* ───────────────────────────────────────────────────────────────
   Thème clair des scènes de nuit (la station, le parcours et les mains) : la même image, sur papier.
   paper(c) prend une couleur affichée (sRGB) de la scène de nuit et rend sa version claire :
   - le noir de la nuit (#0b0907) devient exactement le crème du site (fond du thème clair) ;
   - les couleurs ternes s'inversent en clarté (le métal sombre devient clair, le blanc devient une encre brune) en
     gardant leur teinte ;
   - les couleurs vives (halo de la planète, feux et accents orange) gardent leur clarté : l'orange reste orange.
   Calcul dans l'espace OKLab (clarté perçue), une seule fonction partagée par la station et les mains : l'étoile qui
   relie les deux sections reste identique d'un rendu à l'autre.
   ─────────────────────────────────────────────────────────────── */

export const PAPER_RGB = [0.969, 0.954, 0.931] as const;   // hsl(36 38% 95%), --background du thème clair

export const PAPER_GLSL = /* glsl */ `
const vec3 PAPER_RGB = vec3(${PAPER_RGB.join(', ')});
const vec3 INK_RGB = vec3(.165, .11, .071);
const vec3 NIGHT_RGB = vec3(.0413, .035, .0287);
vec3 pp_lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 pp_srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float pp_cbrt(float x) { return sign(x) * pow(abs(x), 1. / 3.); }
vec3 pp_lab(vec3 c) {
  float l = pp_cbrt(.4122214708 * c.r + .5363325363 * c.g + .0514459929 * c.b);
  float m = pp_cbrt(.2119034982 * c.r + .6806995451 * c.g + .1073969566 * c.b);
  float s = pp_cbrt(.0883024619 * c.r + .2817188376 * c.g + .6299787005 * c.b);
  return vec3(.2104542553 * l + .793617785 * m - .0040720468 * s,
              1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
              .0259040371 * l + .7827717662 * m - .808675766 * s);
}
vec3 pp_rgb(vec3 o) {
  float l = o.x + .3963377774 * o.y + .2158037573 * o.z;
  float m = o.x - .1055613458 * o.y - .0638541728 * o.z;
  float s = o.x - .0894841775 * o.y - 1.291485548 * o.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
              -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
              -.0041960863 * l - .7034186147 * m + 1.707614701 * s);
}
vec3 paper(vec3 c) {
  vec3 lab = pp_lab(pp_lin(clamp(c, 0., 1.)));
  vec3 P = pp_lab(pp_lin(PAPER_RGB)), K = pp_lab(pp_lin(INK_RGB)), N = pp_lab(pp_lin(NIGHT_RGB));
  float t = clamp((lab.x - N.x) / (1. - N.x), 0., 1.);          // 0 : le noir de la nuit, 1 : le blanc
  vec2 ab = lab.yz - N.yz * (1. - t);                            // teinte propre (sans celle du noir chaud)
  vec3 inv = vec3(mix(P.x, K.x, t), mix(P.yz, K.yz, t) + ab * 1.25);
  float keep = smoothstep(.06, .16, length(lab.yz)) * smoothstep(.32, .62, lab.x);   // couleurs vives : gardées
  return pp_srgb(max(pp_rgb(mix(inv, lab, keep)), 0.));
}
`;
