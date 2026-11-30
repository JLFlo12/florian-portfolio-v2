/* Mon parcours, dessiné par l'étoile avant les mains et les projets (creation/ParcoursOverlay). Dans l'ordre ; tiré du CV
   (data/cv.ts) : formation, stage de 2e année de BUT ; la dernière étape dit ce que je cherche. */

type Text = { fr: string; en: string };
export interface ParcoursStep { when: Text; title: Text; place: Text }

export const PARCOURS_TITLE: Text = { fr: 'Mon parcours.', en: 'My journey.' };
/** au-dessus du titre, en petit */
export const PARCOURS_INTRO: Text = { fr: 'Du lycée au stage de fin d’études', en: 'From high school to my final internship' };

export const PARCOURS: ParcoursStep[] = [
  {
    when: { fr: '2023 – 2024', en: '2023 – 2024' },
    title: { fr: 'Bac technologique', en: 'Technological baccalaureate' },
    place: { fr: 'Lycée Roland Garros', en: 'Lycée Roland Garros' },
  },
  {
    when: { fr: '2024', en: '2024' },
    title: { fr: 'BUT Réseaux & Télécoms', en: 'BUT Networks & Telecoms' },
    place: { fr: 'IUT de La Réunion', en: 'IUT de La Réunion' },
  },
  {
    when: { fr: '2025 – 2026', en: '2025 – 2026' },
    title: { fr: 'Stage réseaux & infra', en: 'Network & infra internship' },
    place: { fr: 'ESIROI : le Wi-Fi du département informatique', en: "ESIROI: the IT department's Wi-Fi" },
  },
  {
    when: { fr: '2026 – 2027', en: '2026 – 2027' },
    title: { fr: 'BUT 3 en cybersécurité', en: 'Year 3 in cybersecurity' },
    place: { fr: "Je cherche mon stage de fin d'études, dès avril 2027", en: 'Looking for my final internship, from April 2027' },
  },
];
