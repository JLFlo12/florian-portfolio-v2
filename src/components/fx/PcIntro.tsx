import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { endPc, holdBootGuard, pcWanted } from '@/lib/pcIntro';
import { armBootAudio } from '@/lib/bootAudio';

/* ───────────────────────────────────────────────────────────────
   Avant l'écran de démarrage, un vieux PC dans une pièce sombre (three/pcScene), à droite, et sa phrase à gauche, en
   grand, comme une pub d'ordinateur des années 1980 : capitales larges et grasses en italique, rayées comme le logo de
   la machine (IBM) et les lignes d'un écran cathodique, dégradé crème vers orange façon chrome, un peu de relief, son
   halo lumineux ; le tout passé par la même cassette VHS (lignes, grain, couleurs qui bavent). On défile pour
   s'en approcher : la phrase s'efface dans un flou, la caméra entre dans l'écran, puis le démarrage BIOS (fx/Preloader)
   joue en plein écran. Première ouverture de l'accueil dans la session seulement (lib/pcIntro : WebGL, animations
   permises). Échap, Entrée ou un clic : on y va tout de suite. La scène est chargée à part ; si elle ne peut pas
   démarrer, le démarrage BIOS part directement.
   ─────────────────────────────────────────────────────────────── */

const COPY = {
  fr: { lines: ['Étudiant en', 'cybersécurité,', 'branché sur', 'le futur.'], scroll: 'Défilez pour entrer dans la machine', swipe: 'Glissez pour entrer dans la machine' },
  en: { lines: ['A cybersecurity', 'student, plugged', 'into the future.'], scroll: 'Scroll to enter the machine', swipe: 'Swipe to enter the machine' },
};

const PcIntro = () => {
  const [on, setOn] = useState(pcWanted);
  const host = useRef<HTMLDivElement>(null);
  const black = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const fr = (typeof document !== 'undefined' ? document.documentElement.lang || navigator.language || 'fr' : 'fr').toLowerCase().startsWith('fr');
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => {
    const el = host.current;
    if (!on || !el) return;
    holdBootGuard();   // le PC attend le visiteur : pas de garde-fou de 15 s pendant ce temps
    armBootAudio();    // un clic sur le PC l'allume avec le son (lib/bootAudio)
    let scene: { dispose(): void } | null = null;
    let over = false;
    const timers: number[] = [];
    const stop = () => {
      over = true;
      timers.forEach((t) => window.clearTimeout(t));
      scene?.dispose();
      scene = null;
      endPc();
    };
    const finish = () => {
      if (over) return;
      stop();
      setOn(false);
    };
    const narrow = window.matchMedia('(max-aspect-ratio: 23/20)');   // la phrase au-dessus du PC (index.css)
    let lastP = -1, lastB = '';
    // la phrase sort du flou quand la pièce est apparue, dans sa police (au plus 1,2 s d'attente)
    const font = document.fonts
      ? Promise.race([document.fonts.load('italic 900 64px "Hubot Sans"'), new Promise((resolve) => setTimeout(resolve, 1200))])
      : Promise.resolve();
    import('@/components/three/pcScene')
      .then(({ createPcScene }) => {
        if (over) return;
        scene = createPcScene(el, {
          fr,
          onFirstFrame: () => {
            void font.then(() => {
              if (over) return;
              timers.push(window.setTimeout(() => el.classList.add('is-title'), 450));
              timers.push(window.setTimeout(() => el.classList.add('is-hint'), 1500));
            });
          },
          onFrame: (p, b) => {
            // styles posés directement (pas de variable CSS héritée : la changer à chaque image faisait repeindre la
            // phrase et ses grands halos, des images de 30 à 50 ms sur puce intégrée) et seulement quand ils changent
            const pp = Math.round(p * 1000) / 1000;
            if (pp !== lastP) {
              lastP = pp;
              const c = copyRef.current, v = vignetteRef.current;
              if (c) {
                c.style.translate = narrow.matches ? `0 ${(-14 * pp).toFixed(2)}vh` : `${(-16 * pp).toFixed(2)}vw 0`;
                c.style.opacity = String(Math.max(0, 1 - pp * 5));
                c.style.filter = pp > 0 ? `blur(${(pp * 36).toFixed(1)}px)` : '';
                c.style.visibility = pp > 0.2 ? 'hidden' : '';
              }
              if (v) v.style.opacity = String(Math.max(0, 1 - pp * 1.6));
            }
            const bb = b.toFixed(3);
            if (black.current && bb !== lastB) { lastB = bb; black.current.style.opacity = bb; }
          },
          onEnter: finish,
        });
      })
      .catch(finish);
    return () => { if (!over) stop(); };
  }, [on, fr]);

  if (!on) return null;
  const copy = fr ? COPY.fr : COPY.en;
  return (
    <div ref={host} className="pc-intro">
      <div ref={vignetteRef} className="pc-intro__vignette" aria-hidden="true" />
      <div ref={copyRef} className="pc-intro__copy">
        {/* --fit : la ligne la plus longue, pour que chacune tienne sur une ligne */}
        <p className="pc-intro__title" style={{ '--fit': Math.max(...copy.lines.map((l) => l.length)) } as CSSProperties}>
          {copy.lines.map((line, i) => (
            <span key={line} className="pc-intro__line" data-text={line} style={{ '--i': i } as CSSProperties}>
              <span className="pc-intro__ink">{line}</span>
            </span>
          ))}
        </p>
        <p className="pc-intro__hint">
          {touch ? copy.swipe : copy.scroll} <span aria-hidden="true">↓</span>
        </p>
      </div>
      <div className="pc-intro__vhs" aria-hidden="true" />
      <div ref={black} className="pc-intro__black" aria-hidden="true" />
    </div>
  );
};

export default PcIntro;
