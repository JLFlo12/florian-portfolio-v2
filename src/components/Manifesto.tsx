import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { gsap, prefersReducedMotion } from '@/lib/motion';

/* ───────────────────────────────────────────────────────────────
   Manifeste (façon landonorris.com) : grande phrase centrée en capitales,
   mots d'accent en italique orange. Les mots s'allument un à un au fil
   du défilement. Dans le texte traduit, *mot* = mot d'accent.
   pinned : affiché dans le hero épinglé, pendant la mise en orbite de la planète ; c'est le hero qui allume les
   mots (attribut data-mf).
   ─────────────────────────────────────────────────────────────── */
type Pinned = { trigger: RefObject<HTMLElement>; end: () => string; from: number; to: number };

const Manifesto = ({ pinned }: { pinned?: Pinned }) => {
  const { t, i18n } = useTranslation();
  const text = t('home.manifesto');
  const words = useMemo(() => text.split(/\s+/).map((raw) => {
    const match = raw.match(/^\*(.+)\*([^*]*)$/);
    return match ? { word: match[1], tail: match[2], accent: true } : { word: raw, tail: '', accent: false };
  }), [text]);
  const plain = text.replace(/\*/g, '');
  const root = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || pinned) return;
    const tween = gsap.fromTo(el.querySelectorAll('.mf-word'), { opacity: 0.13 }, {
      opacity: 1, ease: 'none', stagger: 0.1,
      scrollTrigger: { trigger: el, start: 'top 82%', end: 'bottom 52%', scrub: 0.6 },
    });
    return () => { tween.scrollTrigger?.kill(); tween.kill(); };
  }, [words, i18n.language, pinned]);

  return (
    <div ref={root} className="container-x relative flex flex-col items-center text-center" data-mf={pinned ? '' : undefined}>
      {/* Téléphone, pendant la mise en orbite : l'horizon de la planète passe derrière le texte ; un voile sombre et
          doux le garde lisible (il apparaît et disparaît avec le manifeste) */}
      {pinned && <div className="mf-scrim md:hidden" aria-hidden="true" />}
      <p ref={ref} className="manifesto relative max-w-[18em]" aria-label={plain}>
        {words.map(({ word, tail, accent }, i) => (
          <span key={`${word}-${i}`} aria-hidden="true">
            <span className={`mf-word ${accent ? 'serif-accent' : ''}`}>{word}</span>
            {tail && <span className="mf-word">{tail}</span>}
            {i < words.length - 1 ? ' ' : null}
          </span>
        ))}
      </p>
    </div>
  );
};

export default Manifesto;
