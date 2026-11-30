import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollTrigger, prefersReducedMotion } from '@/lib/motion';
import { hasWebGL } from '@/components/three/webgl';
import { duringBoot, onScrollPause } from '@/lib/scrollPause';
import type { CreationScene } from '@/components/three/creation/CreationScene';
import { BAND, BAND_START, sectionVh, timelineAt } from '@/components/three/creation/timeline';
import { SHOWCASE } from '@/data/projectsShowcase';
import { useLenis } from '@/components/fx/SmoothScroll';
import { useTheme } from '@/contexts/ThemeContext';
import ProjectsList, { type ProjectsListHandle } from './ProjectsList';
import ParcoursOverlay, { type ParcoursHandle } from './ParcoursOverlay';

/* ───────────────────────────────────────────────────────────────
   MON PARCOURS, LA CRÉATION, puis MES PROJETS : juste après la station des outils, dans son ciel. La dernière étoile
   de la station dessine mon parcours en descendant ; revenue au milieu, elle devient l'étincelle entre les deux mains
   de « La Création d'Adam », qui entrent par les côtés et se frôlent ; elles se séparent, et la liste des projets sort
   de l'étincelle (le projet en cours, la compétence qu'il montre, sa capture). Enfin le bas de la scène se fond dans
   le fond du site, sous lequel arrive le pied de page.
   La scène (three/creation/) n'est chargée qu'à l'approche, ou avant : derrière l'écran de démarrage, pendant une
   pause du défilement, ou au repos après l'ouverture.
   Sans WebGL ou avec les animations réduites : le parcours, puis les projets, l'un sous l'autre.
   ─────────────────────────────────────────────────────────────── */

const CreationSection = () => {
  const { t } = useTranslation();
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const parcours = useRef<ParcoursHandle>(null);
  const list = useRef<ProjectsListHandle>(null);
  const outro = useRef<HTMLDivElement>(null);
  const lenis = useLenis();
  const trigger = useRef<ScrollTrigger | null>(null);
  const scene = useRef<CreationScene | null>(null);
  const { theme } = useTheme();
  useEffect(() => { scene.current?.setLight(theme !== 'dark'); }, [theme]);
  const [still] = useState(() => !hasWebGL() || prefersReducedMotion());
  const [small] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'lost'>('idle');
  const bandVh = SHOWCASE.length * BAND.perCard;   // la liste des projets : un pas par projet
  const total = sectionVh(bandVh);
  const state = useRef({ s: 0, band: bandVh });
  state.current.band = bandVh;

  // Défilement → scène (elle met l'interface à jour à chaque image) ; sans elle, l'interface suit le défilement
  useLayoutEffect(() => {
    const el = section.current;
    if (!el || still) return;
    const paint = () => {
      const tl = timelineAt(state.current.s, state.current.band);
      if (outro.current) outro.current.style.opacity = tl.outro.toFixed(3);
      if (scene.current) return;
      parcours.current?.update(tl);
      list.current?.update(tl);
    };
    const st = ScrollTrigger.create({
      trigger: el, start: 'top top', end: 'bottom bottom',
      onUpdate: (self) => { state.current.s = self.progress * total; scene.current?.setProgress(state.current.s); paint(); },
    });
    trigger.current = st;
    state.current.s = st.progress * total;
    scene.current?.setBand(bandVh);
    scene.current?.setProgress(state.current.s);
    paint();
    // les déclencheurs placés plus bas se recalent sur la hauteur de la section
    const raf = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => { cancelAnimationFrame(raf); st.kill(); trigger.current = null; };
  }, [still, total, bandVh]);

  // Chargement à l'approche (1,5 écran), ou avant : derrière l'écran de démarrage, pendant une pause de défilement, ou
  // au repos quelques secondes après l'ouverture du site (pendant le hero)
  useEffect(() => {
    const el = section.current;
    if (!el || still || status !== 'idle') return;
    const go = () => setStatus((s) => (s === 'idle' ? 'loading' : s));
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) go(); }, { rootMargin: '150% 0px 150% 0px' });
    io.observe(el);
    const cancel = onScrollPause(go, 5500);
    const cancelBoot = duringBoot(go, 200);
    let idle = 0;
    const timer = window.setTimeout(() => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(go, { timeout: 4000 }) : window.setTimeout(go, 0);
    }, 7000);
    return () => {
      io.disconnect(); cancel(); cancelBoot(); window.clearTimeout(timer);
      if (idle) { if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else window.clearTimeout(idle); }
    };
  }, [still, status]);

  useEffect(() => {
    if (status !== 'loading' || !canvas.current) return;
    let alive = true;
    let handle: CreationScene | null = null;
    import('@/components/three/creation/CreationScene').then(({ createCreation }) => {
      if (!alive || !canvas.current) return;
      handle = createCreation(canvas.current, {
        small,
        start: { s: state.current.s, band: state.current.band },
        onLost: () => { if (alive) setStatus('lost'); },
        // à chaque image : l'interface suit la scène
        onFrame: (s) => {
          const tl = timelineAt(s, state.current.band);
          parcours.current?.update(tl);
          list.current?.update(tl);
        },
      });
      handle.setLight(!document.documentElement.classList.contains('dark'));
      scene.current = handle;
      return handle.loaded.then(() => { if (alive) setStatus('ready'); });
    }).catch(() => { if (alive) setStatus('lost'); });
    return () => { alive = false; handle?.dispose(); scene.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status === 'idle']);

  // Contexte WebGL perdu : l'interface seule (parcours et projets) suit le défilement
  useEffect(() => {
    if (status !== 'lost') return;
    scene.current?.dispose();
    scene.current = null;
  }, [status]);

  // Rendu en pause hors de l'écran
  useEffect(() => {
    const el = section.current;
    if (!el || still) return;
    const io = new IntersectionObserver(([e]) => scene.current?.setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [still, status]);

  // un projet cliqué dans la liste (ou un pas de molette) : la section défile jusqu'au milieu de son étape
  const goTo = (i: number, duration = 0.7) => {
    const st = trigger.current;
    if (!st) return;
    const s = BAND_START + ((i + 0.5) / SHOWCASE.length) * bandVh;
    const y = st.start + (s / total) * (st.end - st.start);
    if (lenis) lenis.scrollTo(y, { duration, easing: (x: number) => 1 - Math.pow(1 - x, 4) });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };
  const goToRef = useRef(goTo);
  goToRef.current = goTo;

  // Dans la liste des projets, la molette avance de projet en projet, au rythme où on la tourne :
  // - molette : chaque cran = un projet, aucun perdu (les pas trop rapprochés attendent leur tour : 110 ms au moins entre
  //   deux) ; une molette lancée fait donc défiler plusieurs projets ;
  // - pavé tactile : un projet tous les 240 px de geste (au plus toutes les 300 ms) : un petit geste avance d'un projet,
  //   un grand de plusieurs, son inertie comprise ;
  // chaque pas glisse en 0,55 s. Au premier projet en remontant, au dernier en descendant, après un court arrêt
  // (420 ms), le défilement reprend normalement.
  useEffect(() => {
    if (still) return;
    const n = SHOWCASE.length;
    const bandStart = BAND_START;
    let acc = 0;            // pavé tactile : défilement accumulé vers le prochain pas
    let queued = 0;         // molette : crans pas encore joués (signés)
    let target = -1;        // projet visé par le dernier pas (la page y glisse encore)
    let lastStep = -1e9;    // moment du dernier pas
    let timer = 0;
    const current = () => {
      const s = state.current.s;
      const here = Math.min(n - 1, Math.max(0, Math.floor(((s - bandStart) / bandVh) * n)));
      return target >= 0 && performance.now() - lastStep < 700 ? target : here;
    };
    const step = (dir: number) => {
      const next = Math.min(n - 1, Math.max(0, current() + dir));
      if (next === current()) return false;
      target = next;
      lastStep = performance.now();
      goToRef.current(target, 0.55);
      return true;
    };
    // les crans en attente, joués l'un après l'autre
    const drain = () => {
      timer = 0;
      if (!queued) return;
      const dir = Math.sign(queued);
      queued -= dir;
      if (!step(dir)) { queued = 0; return; }
      if (queued) timer = window.setTimeout(drain, 110);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const s = state.current.s;
      if (s < bandStart - 4 || s > bandStart + bandVh + 4) { target = -1; acc = 0; queued = 0; return; }
      let dy = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : 0;
      if (!dy) return;
      if (e.deltaMode === 1) dy *= 33;   // en lignes (Firefox)
      const now = performance.now();
      const cur = current();
      const dir = dy > 0 ? 1 : -1;
      const atEdge = (dir < 0 && cur <= 0) || (dir > 0 && cur >= n - 1);
      if (atEdge && !queued && now - lastStep > 420) { target = -1; acc = 0; return; }   // on sort de la liste
      e.preventDefault();
      e.stopImmediatePropagation();
      if (atEdge) return;
      if (Math.abs(dy) >= 50) {
        // molette : un cran = un pas ; changement de sens : on repart de zéro
        if (Math.sign(queued) !== dir) queued = 0;
        queued += dir;
        if (!timer) {
          const wait = Math.max(0, lastStep + 110 - now);
          if (wait) timer = window.setTimeout(drain, wait); else drain();
        }
        return;
      }
      // pavé tactile
      if (Math.sign(acc) !== dir) acc = 0;
      acc += dy;
      if (Math.abs(acc) < 240 || now - lastStep < 300) return;
      acc = 0;
      step(dir);
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => { window.removeEventListener('wheel', onWheel, { capture: true }); window.clearTimeout(timer); };
  }, [still, bandVh]);

  return (
    <section
      ref={section}
      className={`creation${still ? ' creation--still' : ' creation--moving'}`}
      style={{ height: still ? 'auto' : `calc(${total}vh + 100svh)` }}
      aria-label={t('home.creation.label')}
    >
      <div className="creation__stage">
        <ParcoursOverlay ref={parcours} still={still} />
        {!still && status !== 'lost' && (
          <canvas ref={canvas} className={`creation__canvas${status === 'ready' ? ' is-ready' : ''}`} aria-hidden="true" />
        )}
        {!still && <ProjectsList ref={list} onGo={goTo} />}
        {/* fin de la section : le bas de la scène se fond dans le fond du site, sous lequel arrive le pied de page */}
        {!still && <div ref={outro} className="creation__outro" aria-hidden="true" />}
      </div>
      {still && <ProjectsList still />}
    </section>
  );
};

export default CreationSection;
