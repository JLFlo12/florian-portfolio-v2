import { hasWebGL } from '@/components/three/webgl';

/* ───────────────────────────────────────────────────────────────
   Le vieux PC d'introduction (fx/PcIntro, three/pcScene) passe AVANT l'écran de démarrage (fx/Preloader) : on entre
   dans son écran en défilant, puis le démarrage BIOS joue en plein écran, puis le site. Le démarrage attend donc la fin
   du PC (pcDone). Le PC ne joue qu'à la première ouverture de l'accueil dans la session, avec WebGL et les animations
   permises ; sinon, le démarrage part tout de suite, comme avant.
   ─────────────────────────────────────────────────────────────── */

let release: (() => void) | null = null;
const done = new Promise<void>((resolve) => { release = resolve; });
let wanted: boolean | null = null;

/** Vrai si le vieux PC doit jouer avant le démarrage (calculé une fois, à l'ouverture). */
export function pcWanted() {
  if (wanted !== null) return wanted;
  wanted = false;
  try {
    const root = document.documentElement;
    if (!root.classList.contains('is-loading')) return wanted;
    if (window.location.pathname !== '/') return wanted;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return wanted;
    if (sessionStorage.getItem('florian-intro') === '1') return wanted;
    if (!hasWebGL()) return wanted;
    wanted = true;
  } catch { /* stockage indisponible : pas de PC */ }
  return wanted;
}

/** Résolue quand on est entré dans l'écran du PC (ou tout de suite s'il ne joue pas). */
export const pcDone = () => (pcWanted() ? done : Promise.resolve());

/** Le PC a fini : le démarrage peut commencer ; il ne rejouera pas dans la session. */
export function endPc() {
  try { sessionStorage.setItem('florian-intro', '1'); } catch { /* stockage indisponible */ }
  release?.();
  release = null;
}

/* Garde-fou de index.html : il retire l'écran de chargement au bout de 15 s si l'application ne démarre pas. Le PC
   attend le visiteur : il le suspend, et le démarrage le réarme. */
type GuardWindow = Window & { __bootGuard?: number };
export function holdBootGuard() {
  const w = window as GuardWindow;
  if (w.__bootGuard) { window.clearTimeout(w.__bootGuard); w.__bootGuard = undefined; }
}
export function armBootGuard() {
  const w = window as GuardWindow;
  holdBootGuard();
  w.__bootGuard = window.setTimeout(() => document.documentElement.classList.remove('is-loading'), 15000);
}
