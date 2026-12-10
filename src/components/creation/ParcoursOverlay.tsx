import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PARCOURS, PARCOURS_INTRO, PARCOURS_TITLE } from '@/data/parcours';
import type { TimelineValues } from '@/components/three/creation/timeline';
import { buildParcours3, frameAt, project, type Parcours3 } from './parcours3d';

/* ───────────────────────────────────────────────────────────────
   MON PARCOURS, avant les mains et les projets. L'étoile (la dernière de la station) file vers les mains en traçant un
   chemin en 3D, et la caméra la suit en travelling (parcours3d : chemin, vitesse, caméra ; la scène dessine le trait
   et l'étoile). Ici, l'interface posée sur ce monde 3D : le titre au départ, puis chaque étape, un point et son texte,
   placés sur leur point 3D, à leur taille selon la distance. Les étapes à venir sont éteintes ; quand l'étoile en passe
   une, son point se remplit et son texte s'allume (numéro, années, titre, lieu). Au bout, l'étoile s'arrête au milieu,
   où les mains vont la trouver (elle devient leur étincelle) : le parcours s'efface alors dans un flou.
   Mis à jour à chaque image par la scène (update), sans rendu React. Animations réduites ou sans WebGL (still) : les
   étapes l'une sous l'autre.
   ─────────────────────────────────────────────────────────────── */

export type ParcoursHandle = { update: (tl: TimelineValues) => void };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const MARGIN = 14;   // px : un texte ne sort jamais de l'écran
const REACH = 6;     // une étape s'allume quand l'étoile en est à moins de 6 unités

const ParcoursOverlay = forwardRef<ParcoursHandle, { still?: boolean }>(({ still }, ref) => {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'fr';
  const root = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const geo = useRef<Parcours3 | null>(null);
  const size = useRef({ W: 1, H: 1, widths: [] as number[] });
  const last = useRef({ q: -1, cur: -2, on: false });

  // géométrie et taille des textes, à l'ouverture et à chaque changement de taille
  useLayoutEffect(() => {
    const el = root.current;
    if (still || !el) return;
    const layout = () => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const tall = W / H < 0.9;
      if (!geo.current || geo.current.tall !== tall) geo.current = buildParcours3(tall);
      el.querySelectorAll<HTMLElement>('.pa-step').forEach((st, k) => st.classList.toggle('pa-step--l', geo.current!.side[k] === 'l'));
      size.current = { W, H, widths: [...el.querySelectorAll<HTMLElement>('.pa-step__in')].map((n) => n.offsetWidth) };
      last.current.q = -1;   // à replacer
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    document.fonts?.ready.then(layout).catch(() => {});
    return () => ro.disconnect();
  }, [still, lang]);

  useImperativeHandle(ref, () => ({
    update(tl) {
      const el = root.current;
      if (!el || still) return;
      const on = tl.parcoursIn * (1 - tl.parcoursOut);
      el.style.opacity = on.toFixed(3);
      const vis = on > 0.004 ? 'visible' : 'hidden';
      if (el.style.visibility !== vis) el.style.visibility = vis;
      const b = tl.parcoursOut * 10;   // il s'efface dans un flou quand les mains arrivent
      const f = b > 0.3 ? `blur(${b.toFixed(1)}px)` : '';
      if (el.style.filter !== f) el.style.filter = f;
      const st = last.current;
      // le titre entre une fois la station effacée (animation jouée, pas suivie au défilement)
      const isOn = tl.parcoursIn > 0.6;
      if (isOn !== st.on) { st.on = isOn; el.classList.toggle('is-in', isOn); }
      const g = geo.current;
      if (on <= 0.004 || !g) return;
      const q = clamp01(tl.parcours);
      if (Math.abs(q - st.q) < 1e-5) return;
      st.q = q;
      const { W, H, widths } = size.current;
      const fr = frameAt(g, q);
      // le titre : la caméra passe à côté
      if (intro.current) {
        const p = project(fr, g.title, W, H, 13);
        // il s'efface en grandissant, avant de sortir de l'écran
        const a = smooth((p.z - 7) / 5);
        intro.current.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${Math.min(p.k, 1.3).toFixed(3)})`;
        intro.current.style.opacity = a.toFixed(3);
      }
      // les étapes : sur leur point, plus grandes en approchant ; elles naissent au loin et s'effacent une fois passées
      let cur = -1;
      // une étape s'allume quand l'étoile arrive sur elle (le texte est alors à bonne distance), et reste allumée
      // jusqu'à ce que la caméra la dépasse
      g.stepLen.forEach((m, k) => { if (fr.headLen >= m - REACH) cur = k; });
      el.querySelectorAll<HTMLElement>('.pa-step').forEach((s, k) => {
        const p = project(fr, g.steps[k], W, H);
        const a = smooth((48 - p.z) / 20) * smooth((p.z - 2.2) / 3.5);
        if (a < 0.003) { if (s.style.visibility !== 'hidden') s.style.visibility = 'hidden'; return; }
        if (s.style.visibility) s.style.visibility = '';
        const k2 = Math.min(Math.max(p.k, 0.32), 1.25);
        s.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${k2.toFixed(3)})`;
        s.style.opacity = a.toFixed(3);
        // le texte reste dans l'écran (le point, lui, ne bouge pas)
        const w = ((widths[k] ?? 0) + 26) * k2;
        const left = g.side[k] === 'l';
        const dx = left ? Math.max(0, MARGIN - (p.x - w)) : Math.min(0, W - MARGIN - (p.x + w));
        const inner = s.lastElementChild as HTMLElement | null;
        if (inner) inner.style.transform = dx ? `translateX(${(dx / k2).toFixed(1)}px)` : '';
      });
      if (cur === st.cur) return;
      st.cur = cur;
      el.querySelectorAll('.pa-step').forEach((s, k) => s.classList.toggle('is-reached', k <= cur));
    },
  }), [still]);

  const title = PARCOURS_TITLE[lang];
  const num = (k: number) => String(k + 1).padStart(2, '0');
  if (still) {
    return (
      <section className="pa pa--still" aria-labelledby="pa-title">
        <p className="pa__eyebrow">{PARCOURS_INTRO[lang]}</p>
        <h2 id="pa-title" className="pa__title">{title}</h2>
        <ol className="pa__list">
          {PARCOURS.map((s, k) => (
            <li key={k} className="pa-step is-reached">
              <div className="pa-step__in">
                <p className="pa-step__meta"><span>{num(k)}</span> {s.when[lang]}</p>
                <p className="pa-step__title">{s.title[lang]}</p>
                <p className="pa-step__place">{s.place[lang]}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  return (
    <>
      {/* lecteurs d'écran : le parcours en entier (le dessin, lui, n'est visible qu'un moment) */}
      <div className="sr-only">
        <h2>{title}</h2>
        <ol>{PARCOURS.map((s, k) => <li key={k}>{`${s.when[lang]} : ${s.title[lang]}, ${s.place[lang]}`}</li>)}</ol>
      </div>
      <div ref={root} className="pa" style={{ opacity: 0, visibility: 'hidden' }} aria-hidden="true">
        <div ref={intro} className="pa__intro">
          <p className="pa__eyebrow">{PARCOURS_INTRO[lang]}</p>
          <p className="pa__title">{title}</p>
        </div>
        {PARCOURS.map((s, k) => (
          <div key={k} className="pa-step">
            <i className="pa-step__dot" />
            <div className="pa-step__in">
              <p className="pa-step__meta"><span>{num(k)}</span> {s.when[lang]}</p>
              <p className="pa-step__title">{s.title[lang]}</p>
              <p className="pa-step__place">{s.place[lang]}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
});
ParcoursOverlay.displayName = 'ParcoursOverlay';
export default ParcoursOverlay;
