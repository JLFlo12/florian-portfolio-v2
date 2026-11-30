import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PARCOURS, PARCOURS_INTRO, PARCOURS_TITLE } from '@/data/parcours';
import type { TimelineValues } from '@/components/three/creation/timeline';
import { buildParcours, cameraAt, lengthAt, type ParcoursGeo } from './parcoursPath';

/* ───────────────────────────────────────────────────────────────
   MON PARCOURS, avant les mains et les projets. L'étoile (la dernière de la station) est la tête d'un chemin qu'elle dessine
   en descendant : un trait clair et lumineux, avec quelques boucles d'écriture à la main ; devant elle, la suite du
   chemin en pointillés et les étapes à venir en cercles vides, leur texte éteint. Quand la tête passe une étape, son
   point se remplit et son texte s'allume (numéro, années, titre, lieu). Tout avance au rythme du défilement, comme une
   page (parcoursPath) ; des étoiles lointaines défilent plus lentement. Au bout, l'étoile revient au milieu, où les
   mains vont la trouver (elle devient leur étincelle) : le parcours s'efface alors dans un flou.
   Mis à jour à chaque image par la scène (update), sans rendu React. Animations réduites ou sans WebGL (still) : les
   étapes l'une sous l'autre.
   ─────────────────────────────────────────────────────────────── */

export type ParcoursHandle = { update: (tl: TimelineValues) => void };

const FIELD = 64;     // étoiles lointaines
const DEPTH = 0.45;   // elles défilent à cette fraction du mouvement de la caméra (profondeur)
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const px = (x: number, y: number) => `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;

const ParcoursOverlay = forwardRef<ParcoursHandle, { still?: boolean }>(({ still }, ref) => {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'fr';
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const world = useRef<SVGGElement>(null);
  const field = useRef<SVGGElement>(null);
  const ahead = useRef<SVGPathElement>(null);
  const line = useRef<SVGPathElement>(null);
  const glow = useRef<SVGPathElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const geo = useRef<ParcoursGeo | null>(null);
  const dash = useRef(1);   // longueur exacte du tracé / longueur échantillonnée
  const last = useRef({ q: -1, cur: -2, on: false });

  // géométrie, à l'ouverture et à chaque changement de taille
  useLayoutEffect(() => {
    const el = root.current;
    if (still || !el) return;
    const layout = () => {
      const W = el.clientWidth, H = el.clientHeight;
      const s = svg.current, a = ahead.current, p = line.current, gl = glow.current, fl = field.current;
      if (!W || !H || !s || !a || !p || !gl || !fl) return;
      const g = buildParcours(W, H);
      geo.current = g;
      s.setAttribute('viewBox', `0 0 ${W} ${H}`);
      [a, p, gl].forEach((path) => path.setAttribute('d', g.d));
      const real = p.getTotalLength();
      [p, gl].forEach((path) => { path.style.strokeDasharray = `${real.toFixed(1)} ${(real + 10).toFixed(1)}`; });
      dash.current = real / g.total;
      el.querySelectorAll<SVGCircleElement>('.pa__dot').forEach((c, k) => {
        c.setAttribute('cx', g.steps[k][0].toFixed(1));
        c.setAttribute('cy', g.steps[k][1].toFixed(1));
      });
      el.querySelectorAll<HTMLElement>('.pa-step').forEach((st, k) => st.classList.toggle('pa-step--l', g.side[k] === 'l'));
      // étoiles lointaines, au hasard, sur toute la course (plus lente) de la caméra
      const span = g.depth * DEPTH;
      fl.replaceChildren(...Array.from({ length: FIELD }, () => {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', ((Math.random() - 0.5) * W).toFixed(1));
        c.setAttribute('cy', ((Math.random() - 0.5) * H + Math.random() * span).toFixed(1));
        c.setAttribute('r', (0.5 + Math.random() * 0.8).toFixed(2));
        c.setAttribute('opacity', (0.12 + Math.random() * 0.4).toFixed(2));
        return c;
      }));
      last.current.q = -1;   // à replacer
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    return () => ro.disconnect();
  }, [still]);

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
      const g = geo.current, p = line.current, gl = glow.current, wg = world.current, fg = field.current;
      if (on <= 0.004 || !g || !p || !gl || !wg || !fg) return;
      const q = clamp01(tl.parcours);
      if (Math.abs(q - st.q) < 1e-5) return;
      st.q = q;
      // la caméra : le monde du parcours se place autour d'elle (écran = centre + monde − caméra)
      const cam = cameraAt(g, q);
      const ox = g.W / 2 - cam.x, oy = g.H / 2 - cam.y;
      wg.setAttribute('transform', `translate(${ox.toFixed(1)} ${oy.toFixed(1)})`);
      fg.setAttribute('transform', `translate(${(g.W / 2 - cam.x * DEPTH).toFixed(1)} ${(g.H / 2 - cam.y * DEPTH).toFixed(1)})`);
      // le trait : dessiné jusqu'à la tête (l'étoile 3D est posée dessus par la scène)
      const L = lengthAt(g, q);
      const off = ((g.total - L) * dash.current).toFixed(1);
      p.style.strokeDashoffset = off;
      gl.style.strokeDashoffset = off;
      // les textes suivent leur point ; le titre suit le monde
      el.querySelectorAll<HTMLElement>('.pa-step').forEach((s, k) => { s.style.transform = px(ox + g.steps[k][0], oy + g.steps[k][1]); });
      if (intro.current) intro.current.style.transform = px(ox + g.title[0], oy + g.title[1]);
      // étapes atteintes : la tête les a passées
      let cur = -1;
      g.marks.forEach((m, k) => { if (L >= m - 1) cur = k; });
      if (cur === st.cur) return;
      st.cur = cur;
      el.querySelectorAll('.pa-step').forEach((s, k) => s.classList.toggle('is-reached', k <= cur));
      el.querySelectorAll('.pa__dot').forEach((d, k) => d.classList.toggle('is-reached', k <= cur));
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
        <svg ref={svg} className="pa__svg">
          <g ref={field} className="pa__field" />
          <g ref={world}>
            <path ref={ahead} className="pa__ahead" />
            <path ref={glow} className="pa__glow" />
            <path ref={line} className="pa__line" />
            {PARCOURS.map((_, k) => <circle key={k} className="pa__dot" r="7" />)}
          </g>
        </svg>
        <div ref={intro} className="pa__intro">
          <p className="pa__eyebrow">{PARCOURS_INTRO[lang]}</p>
          <p className="pa__title">{title}</p>
        </div>
        {PARCOURS.map((s, k) => (
          <div key={k} className="pa-step">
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
