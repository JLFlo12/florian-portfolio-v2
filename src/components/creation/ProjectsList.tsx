import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { SHOWCASE } from '@/data/projectsShowcase';
import { useDynamicProjects } from '@/hooks/useDynamicProjects';
import { GiantText, setLetterState } from '@/components/fx/GiantText';
import type { TimelineValues } from '@/components/three/creation/timeline';

/* ───────────────────────────────────────────────────────────────
   MES PROJETS, sortis de l'étincelle entre les deux mains (le mur et les braises restent derrière, assombris).
   Épurée : une liste discrète (numéro et titre en mono, estompés). Le projet en cours s'ouvre : sa compétence prend la
   place de son titre sur la ligne, puis son titre en grand monte lettre par lettre (deux lignes au plus), une phrase
   et le lien ; tout s'ouvre et se ferme en douceur (aucun saut de mise en page). À droite, sa capture seule (pas de
   légende) : la suivante monte par un masque qui s'ouvre vers le haut, la précédente sort par le haut, dans un léger
   flou (transitions en temps, déclenchées par le défilement : fluides même à l'arrêt) ; chaque capture a sa parallaxe
   (--p : sa propre avancée, sans saut quand le projet change).
   Mis à jour à chaque image par la scène (update), sans rendu React. Une ligne cliquée : la page défile jusqu'à elle.
   Animations réduites ou sans WebGL (still) : les projets ouverts l'un sous l'autre, chacun avec sa capture.
   ─────────────────────────────────────────────────────────────── */

export type ProjectsListHandle = { update: (tl: TimelineValues) => void };
type Props = { still?: boolean; onGo?: (i: number) => void };

const N = SHOWCASE.length;
const pad = (n: number) => String(n).padStart(2, '0');
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const img = (s: { thumb: string; cover?: string }) => {
  const base = s.cover ?? `/thumbs/${s.thumb}`;
  return { src: `${base}-800.webp`, srcSet: `${base}-800.webp 800w, ${base}-1600.webp 1600w` };
};

const ProjectsList = forwardRef<ProjectsListHandle, Props>(({ still, onGo }, ref) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'fr';
  const root = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const shown = useRef(-1);
  const open = useRef(false);
  const { data: projects = [] } = useDynamicProjects();

  // lien de chaque projet : sa page, retrouvée par sa couverture (sinon la liste des projets)
  const links = useMemo(() => SHOWCASE.map((s) => {
    const p = projects.find((q) => q.thumbnail_url?.includes(`/${s.thumb}-`));
    return p ? `/projects/dynamic-${p.id}` : '/projects';
  }), [projects]);

  // projet en cours (a = -1 : aucun, la liste sort encore de l'étincelle) : classes et états posés directement (pas de
  // rendu React pendant le défilement). Les grands titres suivent le sens du défilement : au-dessus du projet en cours,
  // ils sont repartis vers le haut ; en dessous, ils attendent sous leur masque.
  const setActive = (a: number) => {
    const el = root.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('.pl-row').forEach((r, i) => {
      r.classList.toggle('is-on', i === a);
      r.querySelector('.pl-row__name')?.toggleAttribute('aria-current', i === a);
      setLetterState(r.querySelector<HTMLElement>('.pl-row__big .gt'), i === a ? 'in' : a >= 0 && i < a ? 'above' : 'below');
      const go = r.querySelector<HTMLAnchorElement>('.pl-row__go');
      if (go) go.tabIndex = i === a ? 0 : -1;
    });
    el.querySelectorAll<HTMLAnchorElement>('.pl-card').forEach((c, i) => {
      c.className = `pl-card ${a >= 0 && i < a ? 'is-past' : i === a ? 'is-on' : 'is-next'}`;
      c.tabIndex = i === a ? 0 : -1;
      if (i === a) c.removeAttribute('aria-hidden'); else c.setAttribute('aria-hidden', 'true');
    });
  };
  useLayoutEffect(() => { if (!still) { shown.current = -1; open.current = false; setActive(-1); } }, [still]);

  useImperativeHandle(ref, () => ({
    update(tl) {
      const el = root.current;
      if (!el) return;
      const on = tl.emerge;   // reste jusqu'au bout : la scène remonte avec elle quand le pied de page arrive
      el.style.opacity = on.toFixed(3);
      const vis = on > 0.005 ? 'visible' : 'hidden';
      if (el.style.visibility !== vis) el.style.visibility = vis;
      el.classList.toggle('is-off', on < 0.3);
      // la liste s'ouvre une fois sortie de l'étincelle (le premier projet se déplie), se referme si on y remonte
      if (open.current ? on < 0.4 : on > 0.55) open.current = !open.current;
      const x = Math.min(N - 0.0001, Math.max(0, tl.band * N));
      const a = open.current ? Math.floor(x) : -1;
      if (a !== shown.current) { shown.current = a; setActive(a); }
      if (on <= 0.005) return;
      // la liste sort de l'étincelle (un peu petite, floue)
      const e = easeOut(tl.emerge);
      if (inner.current) {
        inner.current.style.transform = `scale(${(0.9 + 0.1 * e).toFixed(4)})`;
        const b = (1 - e) * 16;
        const f = b > 0.3 ? `blur(${b.toFixed(1)}px)` : '';
        if (inner.current.style.filter !== f) inner.current.style.filter = f;
      }
      // parallaxe : chaque capture suit sa propre avancée (continue quand le projet change : pas de saut)
      el.querySelectorAll<HTMLElement>('.pl-card').forEach((c, i) => {
        if (Math.abs(x - i) > 2.5) return;
        const v = Math.min(2, Math.max(-1, x - i)).toFixed(3);
        if (c.style.getPropertyValue('--p') !== v) c.style.setProperty('--p', v);
      });
    },
  }), []);

  // le grand titre tient dans la largeur de la liste, sur deux lignes au plus (la meilleure coupure entre ses mots) :
  // taille mesurée. Mesures de mise en page (offset*) : justes même pendant que la liste sort de l'étincelle (réduite).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => {
      const small = window.innerWidth < 768;
      const max = small ? 40 : Math.min(window.innerWidth * 0.042, 72);
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;font:800 100px/1 "Hubot Sans","Arial Black",sans-serif;font-stretch:125%;text-transform:uppercase;letter-spacing:-.01em';
      el.appendChild(probe);
      // largeur pour 1 px de corps ; lettres une à une (sans crénage) : un peu de marge
      const wide = (txt: string) => { probe.textContent = txt; return (probe.offsetWidth / 100) * 1.04; };
      el.querySelectorAll<HTMLElement>('.pl-row').forEach((row, i) => {
        const avail = row.offsetWidth - 8;
        if (avail <= 0) return;
        const words = SHOWCASE[i].title[lang].split(' ');
        let best = avail / wide(words.join(' '));
        for (let k = 1; k < words.length; k++) {
          best = Math.max(best, avail / Math.max(wide(words.slice(0, k).join(' ')), wide(words.slice(k).join(' '))));
        }
        row.style.setProperty('--fit', `${Math.max(22, Math.min(max, best)).toFixed(1)}px`);
      });
      probe.remove();
    };
    fit();
    document.fonts?.ready.then(fit).catch(() => {});
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lang]);

  const card = (i: number, state: string) => {
    const s = SHOWCASE[i];
    return (
      <Link key={s.thumb} to={links[i]} className={`pl-card ${state}`} aria-label={s.title[lang]} tabIndex={state === 'is-on' ? 0 : -1} aria-hidden={state === 'is-on' ? undefined : true}>
        <span className="pl-card__img"><img {...img(s)} sizes="(max-width: 767px) 92vw, 44vw" alt="" loading="lazy" decoding="async" draggable={false} /></span>
      </Link>
    );
  };

  return (
    <div ref={root} className={`pl${still ? ' pl--still' : ' is-off'}`} role="region" aria-labelledby="pl-title" style={still ? undefined : { opacity: 0, visibility: 'hidden' }}>
      <div ref={inner} className="pl__inner">
        <header className="pl__head">
          <h2 id="pl-title" className="pl__title">{t('home.works.title')}</h2>
          <Link to="/projects" className="pl__all">{t('home.works.all')} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        </header>
        <div className="pl__grid">
          <ol className="pl__rows">
            {SHOWCASE.map((s, i) => (
              <li key={s.thumb} className={`pl-row${still ? ' is-on' : ''}`}>
                <button type="button" className="pl-row__name" onClick={() => onGo?.(i)}>
                  <span className="pl-row__i">{pad(i + 1)}</span>
                  <span className="pl-row__t">
                    <span className="pl-row__w">{s.title[lang]}</span>
                    <span className="pl-row__skill">{s.skill[lang]}</span>
                  </span>
                </button>
                <div className="pl-row__more">
                  <div>
                    <span className="pl-row__big" aria-hidden="true"><GiantText st={still ? undefined : 'below'} text={s.title[lang]} /></span>
                    <p className="pl-row__text">{s.text[lang]}</p>
                    <Link to={links[i]} className="pl-row__go" tabIndex={still ? undefined : -1}>
                      {t('home.works.see')} <ArrowUpRight aria-hidden="true" />
                    </Link>
                    {still && <div className="pl-row__card">{card(i, 'is-on')}</div>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {!still && <div className="pl__media">{SHOWCASE.map((_, i) => card(i, 'is-next'))}</div>}
        </div>
      </div>
    </div>
  );
});
ProjectsList.displayName = 'ProjectsList';
export default ProjectsList;
