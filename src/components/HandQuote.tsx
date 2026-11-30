import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { handwrite, toPath, sketch } from '@/lib/handwriting';
import { prefersReducedMotion } from '@/lib/motion';

/* ───────────────────────────────────────────────────────────────
   Fin de page : « Il semble que la perfection soit atteinte non quand il n'y a plus rien à ajouter, mais quand il n'y
   a plus rien à retrancher. » (Antoine de Saint-Exupéry, Terre des hommes, 1939 ; en anglais, la traduction habituelle
   de Wind, Sand and Stars). Elle dit ce que le site fait : retrancher. Écrite à la main avec l'écriture du site (celle des satellites du menu et de l'écran de chargement) : quand elle
   arrive dans l'écran, elle s'écrit trait par trait, à la vitesse d'un crayon. Les lignes sont coupées selon la
   largeur disponible. Animations réduites : déjà écrite. Les lecteurs d'écran lisent le texte, caché à l'écran.
   ─────────────────────────────────────────────────────────────── */

const QUOTES = {
  fr: {
    text: '«\u00a0Il semble que la perfection soit atteinte non quand il n’y a plus rien à ajouter, mais quand il n’y a plus rien à retrancher.\u00a0»',
    author: '— Antoine de Saint-Exupéry, Terre des hommes',
  },
  en: {
    text: '“Perfection is achieved, not when there is nothing more to add, but when there is nothing left to take away.”',
    author: '— Antoine de Saint-Exupéry, Wind, Sand and Stars',
  },
};
const SPEED = 520;   // px de trait par seconde

type Line = { paths: string[]; w: number; h: number };

// Coupe le texte en lignes qui tiennent dans la largeur (en px), chaque ligne écrite à la main
function layout(text: string, cap: number, maxW: number, seed: number): Line[] {
  const words = text.toUpperCase().split(' ');
  const space = handwrite('A A', { cap }).width - 2 * handwrite('A', { cap }).width;
  const lines: string[][] = [[]];
  let w = 0;
  for (const word of words) {
    const ww = handwrite(word, { cap }).width;
    if (w > 0 && w + space + ww > maxW) { lines.push([]); w = 0; }
    lines[lines.length - 1].push(word);
    w += (w > 0 ? space : 0) + ww;
  }
  return lines.map((ws, i) => {
    const word = handwrite(ws.join(' '), { cap, seed: seed + i * 13, jitter: cap * 0.02 });
    const strokes = sketch(word.strokes, seed + i * 7, cap * 0.012);
    return { paths: strokes.map(toPath), w: word.width + 8, h: word.height + 8 };
  });
}

const HandQuote = () => {
  const { i18n } = useTranslation();
  const q = QUOTES[i18n.language === 'en' ? 'en' : 'fr'];
  const root = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  const [writing, setWriting] = useState(() => prefersReducedMotion());

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // la citation s'écrit quand elle arrive dans l'écran (une seule fois)
  useEffect(() => {
    const el = root.current;
    if (!el || writing) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setWriting(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [writing]);

  // petite, comme une note au crayon en bas de page
  const cap = Math.max(8, Math.min(11, width / 42));
  const lines = useMemo(() => (width ? layout(q.text, cap, width, 31) : []), [width, cap, q.text]);
  const author = useMemo(() => (width ? layout(q.author, cap * 0.85, width, 77) : []), [width, cap, q.author]);

  // longueur de chaque trait et départ de son tracé (les traits s'enchaînent, comme un crayon)
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let at = 0;
    el.querySelectorAll<SVGPathElement>('path').forEach((p) => {
      const len = Math.ceil(p.getTotalLength()) + 1;
      p.style.setProperty('--l', String(len));
      p.style.setProperty('--d', `${(len / SPEED).toFixed(3)}s`);
      p.style.setProperty('--at', `${at.toFixed(3)}s`);
      at += len / SPEED + 0.012;
    });
  }, [lines, author]);

  const stroke = Math.max(1, cap * 0.11);
  const draw = (l: Line, i: number, cls: string) => (
    <svg key={i} className={cls} width={l.w} height={l.h} viewBox={`-4 -4 ${l.w} ${l.h}`} fill="none" aria-hidden="true" style={{ strokeWidth: stroke }}>
      {l.paths.map((d, k) => <path key={k} d={d} />)}
    </svg>
  );

  return (
    <figure ref={root} className={`hand-quote${writing ? ' is-writing' : ''}`}>
      <blockquote className="sr-only">{q.text}</blockquote>
      <figcaption className="sr-only">{q.author}</figcaption>
      <div className="hand-quote__lines">{lines.map((l, i) => draw(l, i, 'hand-quote__line'))}</div>
      <div className="hand-quote__author">{author.map((l, i) => draw(l, i, 'hand-quote__line'))}</div>
    </figure>
  );
};

export default HandQuote;
