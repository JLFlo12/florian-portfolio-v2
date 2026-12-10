import { useEffect, useRef, useState } from 'react';

/* ───────────────────────────────────────────────────────────────
   La cassette VHS par-dessus tout le site (styles .vhs dans index.css) : lignes de balayage et grain partout ; et, sur
   Chrome / Edge d'ordinateur, un filtre SVG appliqué à toute l'image qui passe dessous (3D comprise, en backdrop-filter,
   comme les coins de CrtScreen) :
   - la bande ondule : chaque bande de quelques pixels est un peu décalée de côté (bruit en bandes horizontales, fixe :
     animé, il faisait clignoter l'image) ;
   - la couleur bave : la chrominance est floutée en largeur et glissée à droite, la luminosité reste nette.
   Un filtre plus fort pendant un changement de page (html.is-vhs). Ailleurs (Firefox, Safari, téléphones), la bavure est
   faite sur le texte seul (CSS). Coût mesuré sur puce intégrée (accueil entier, production, 2026-11-27) : aucune image
   au-dessus de 40 ms, les images courantes de 8 à 17 ms. Forçable pour comparer : ?vhs=1 (filtre) ou ?vhs=0 (sans).
   ─────────────────────────────────────────────────────────────── */

const isChromium = () => {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => /Chromium/.test(b.brand));
};

const tapeWanted = () => {
  const forced = new URLSearchParams(window.location.search).get('vhs');
  if (forced === '0' || forced === '1') return forced === '1';
  return isChromium() && !window.matchMedia('(pointer: coarse)').matches;
};

// 2026-11-30 « je voulais un style vhs et pas glitch » : plus de copies rouge / bleu nettes et décalées (effet glitch).
// Comme sur une cassette, la luminosité reste nette et seule la couleur bave : floutée en largeur (smear), un peu
// glissée à droite (shift), puis recollée sur l'image nette en mode « color ». Couleurs légèrement délavées (sat).
const FILTERS = [
  { id: 'vhs-tape', smear: 1.4, shift: 0.6, sat: 0.95, wobble: 0.3 },
  { id: 'vhs-tape-hard', smear: 4.5, shift: 2.5, sat: 0.8, wobble: 2.5 },
];

const Vhs = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [tape] = useState(tapeWanted);

  useEffect(() => {
    const el = ref.current;
    if (!tape || !el) return;
    const root = document.documentElement;
    root.classList.add('vhs-tape');
    const size = () => el.querySelectorAll('filter').forEach((f) => {
      f.setAttribute('width', String(window.innerWidth));
      f.setAttribute('height', String(window.innerHeight));
    });
    size();
    window.addEventListener('resize', size);

    // la bande ne bouge plus (2026-11-27, « ça clignote toujours beaucoup ») : ses ondulations restent en place
    return () => {
      window.removeEventListener('resize', size);
      root.classList.remove('vhs-tape');
    };
  }, [tape]);

  return (
    <div ref={ref} className="vhs" aria-hidden="true">
      {tape && (
        <>
          <svg width="0" height="0" style={{ position: 'absolute' }} focusable="false">
            {FILTERS.map((f) => (
              <filter key={f.id} id={f.id} x="0" y="0" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                <feTurbulence type="fractalNoise" baseFrequency="0 0.055" numOctaves={1} seed={1} result="noise" />
                <feColorMatrix in="noise" type="matrix" values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1" result="bands" />
                <feDisplacementMap in="SourceGraphic" in2="bands" scale={f.wobble} xChannelSelector="R" yChannelSelector="G" result="wobbled" />
                <feGaussianBlur in="wobbled" stdDeviation={`${f.smear} 0`} edgeMode="duplicate" result="smeared" />
                <feOffset in="smeared" dx={f.shift} dy={0} result="chroma" />
                <feBlend in="chroma" in2="wobbled" mode="color" result="bled" />
                <feColorMatrix in="bled" type="saturate" values={String(f.sat)} />
              </filter>
            ))}
          </svg>
          <i className="vhs__tape" />
        </>
      )}
    </div>
  );
};

export default Vhs;
