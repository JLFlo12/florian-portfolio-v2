import { onReady } from '@/lib/ready';
import { pcDone, pcWanted } from '@/lib/pcIntro';

/* ───────────────────────────────────────────────────────────────
   Préparer une scène lourde pendant une pause : `run` est appelé une seule fois, au plus tôt `after` ms après
   l'ouverture du site, au premier moment où l'on ne fait pas défiler la page depuis ~0,9 s (et où le navigateur
   est libre). Les scènes 3D du bas de l'accueil (les mains, les projets, le buste) se construisent ainsi pendant que l'on
   regarde le haut de la page, pas en plein défilement (où leur création se voyait comme un à-coup).
   Si l'on ne s'arrête jamais de défiler, leur chargement à l'approche (IntersectionObserver) prend le relais.
   ─────────────────────────────────────────────────────────────── */

export function onScrollPause(run: () => void, after = 4000) {
  let done = false;
  let start = 0;
  let quiet = 0;
  let idle = 0;
  const cleanup = () => {
    off();
    clearTimeout(start);
    clearTimeout(quiet);
    if (idle && 'cancelIdleCallback' in window) window.cancelIdleCallback(idle);
    window.removeEventListener('scroll', arm);
  };
  const fire = () => {
    if (done) return;
    done = true;
    cleanup();
    run();
  };
  function arm() {
    clearTimeout(quiet);
    quiet = window.setTimeout(() => {
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(fire, { timeout: 1500 });
      else fire();
    }, 900);
  }
  const off = onReady(() => {
    start = window.setTimeout(() => {
      window.addEventListener('scroll', arm, { passive: true });
      arm();
    }, after);
  });
  return () => { done = true; cleanup(); };
}

/* ───────────────────────────────────────────────────────────────
   Préparer une scène lourde PENDANT L'ÉCRAN DE DÉMARRAGE (html.is-loading) : il est dessiné dans un worker, il reste
   fluide même si la page travaille, et personne ne fait défiler la page à ce moment-là (comme les sites qui chargent
   tout derrière leur écran d'accueil). `delay` (ms) étale les scènes pour ne pas tout faire d'un bloc. Renvoie une
   fonction d'annulation ; ne fait rien si le démarrage est déjà fini (les autres déclencheurs prennent le relais).
   Le vieux PC de l'intro (fx/PcIntro) passe avant le démarrage, mais il est dessiné dans la page : on attend qu'il ait
   fini (on est entré dans son écran), sinon ces préparations le feraient saccader pendant que l'on s'en approche.
   ─────────────────────────────────────────────────────────────── */
export function duringBoot(run: () => void, delay = 0) {
  const loading = () => document.documentElement.classList.contains('is-loading');
  if (!loading()) return () => {};
  let cancelled = false;
  let timer = 0;
  let idle = 0;
  const schedule = () => {
    if (cancelled || !loading()) return;
    timer = window.setTimeout(() => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 500 }) : window.setTimeout(run, 0);
    }, delay);
  };
  if (pcWanted()) void pcDone().then(schedule);
  else schedule();
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
    if (idle) { if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else window.clearTimeout(idle); }
  };
}
