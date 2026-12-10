import { useEffect, useRef } from 'react';
import { gsap, EASE } from '@/lib/motion';
import { markReady } from '@/lib/ready';
import { bootRows, startBoot, type Gate } from '@/lib/boot';
import { armBootGuard, pcDone, pcWanted } from '@/lib/pcIntro';
import { armBootAudio, bootSfx, type Sfx } from '@/lib/bootAudio';
import { sound } from '@/lib/ambient';

/* ───────────────────────────────────────────────────────────────
   Écran de chargement : un démarrage façon BIOS sur un vieil écran cathodique, en orange (lib/boot.ts, lib/crt.ts).
   Les lignes défilent vite ; deux d'entre elles suivent le vrai chargement (les polices, puis les images de l'intro
   quand elle doit jouer) : leur « OK » n'arrive que quand c'est prêt. Puis « SYSTEM READY », et l'écran s'éteint
   comme un vieux téléviseur (une ligne, un point) sur le site, ou sur l'intro et son « Cliquez pour commencer ».
   Environ 4 s comme un vieux PC qui démarre (Échap, clic : accélérer) ; très court aux chargements suivants.
   L'écran est dessiné dans un worker (lib/bootWorker.ts) : il reste fluide pendant que le site démarre. À défaut,
   dans la page ; et sans WebGL, le texte seul, avec des lignes de balayage en CSS.
   À la première ouverture de l'accueil, le vieux PC (fx/PcIntro) passe d'abord : le démarrage attend qu'on soit
   entré dans son écran (pcDone), puis joue en plein écran.
   ─────────────────────────────────────────────────────────────── */

/** Lance le démarrage dans `el` ; renvoie de quoi l'arrêter. `finished` : l'écran a disparu. */
function begin(root: HTMLElement, el: HTMLDivElement, finished: () => void) {
  let quick = false;
  try { quick = sessionStorage.getItem('florian-boot') === '1'; sessionStorage.setItem('florian-boot', '1'); } catch { /* stockage indisponible */ }
  const rows = bootRows();
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const hint = touch ? 'TAP TO SKIP' : 'PRESS ESC TO SKIP';
  // première visite de la session : l'écran attend un clic à « SYSTEM READY » (les suivantes s'ouvrent seules)
  const waitTap = !quick;
  const fr = (document.documentElement.lang || navigator.language || 'fr').toLowerCase().startsWith('fr');
  const prompt = fr ? (touch ? 'TOUCHEZ POUR CONTINUER' : 'CLIQUEZ POUR CONTINUER') : (touch ? 'TAP TO CONTINUE' : 'CLICK TO CONTINUE');
  const size = () => ({ width: window.innerWidth, height: window.innerHeight, dpr: Math.min(window.devicePixelRatio || 1, 1.5) });
  let flat = false;
  let ended = false;
  let collapse: gsap.core.Timeline | undefined;

  // un canvas neuf à chaque montage (un canvas confié à un worker ne peut plus servir dans la page)
  let canvas = document.createElement('canvas');
  canvas.className = 'crt__screen';
  el.appendChild(canvas);

  const onFirst = (crt: boolean) => { flat = !crt; el.classList.add('is-on'); if (flat) el.classList.add('is-flat'); };
  const onOff = () => {
    if (ended) return;
    el.classList.add('is-off');
    markReady();   // le site démarre derrière l'écran qui s'éteint
    // sans écran cathodique : l'extinction est faite ici (ligne, puis point)
    if (flat) collapse = gsap.timeline()
      .to(canvas, { scaleY: 0.004, duration: 0.2, ease: EASE.in })
      .to(canvas, { scaleX: 0, opacity: 0, duration: 0.18, ease: EASE.in });
  };
  const onDone = () => {
    if (ended) return;
    ended = true;
    root.classList.remove('is-loading');
    worker?.terminate();
    sound.hold(false);   // la musique d'ambiance attend la fin du démarrage
    finished();
  };

  /* ——— Dans un worker si possible, sinon dans la page ——— */
  let worker: Worker | null = null;
  let local: ReturnType<typeof startBoot> | null = null;
  const startLocal = () => {
    local = startBoot(canvas, {
      rows, quick, hint, waitTap, prompt, ...size(),
      now: () => performance.now(),
      raf: (cb) => requestAnimationFrame(cb),
      onFirstFrame: () => onFirst(!!local?.crt),
      onSfx: bootSfx,
      onOff, onDone,
    });
  };
  if ('transferControlToOffscreen' in canvas && typeof Worker !== 'undefined') {
    try {
      const offscreen = canvas.transferControlToOffscreen();
      worker = new Worker(new URL('../../lib/bootWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ type: string; crt?: boolean; e?: Sfx }>) => {
        const { type, crt } = event.data;
        if (type === 'sfx' && event.data.e) { bootSfx(event.data.e); return; }
        if (type === 'first') onFirst(!!crt);
        else if (type === 'off') onOff();
        else if (type === 'done') onDone();
      };
      // le worker n'a pas pu démarrer : on recommence dans la page, sur un canvas neuf
      worker.onerror = () => {
        worker?.terminate();
        worker = null;
        const fresh = document.createElement('canvas');
        fresh.className = 'crt__screen';
        canvas.replaceWith(fresh);
        canvas = fresh;
        startLocal();
      };
      worker.postMessage({ type: 'init', canvas: offscreen, rows, quick, hint, waitTap, prompt, ...size(), font: '/fonts/departure-mono.woff2' }, [offscreen]);
    } catch {
      worker = null;
    }
  }
  if (!worker) startLocal();

  /* ——— Étapes suivies : leur « OK » attend la fin réelle ——— */
  const send = (gate: Gate) => { if (worker) worker.postMessage({ type: 'resolve', gate }); else local?.resolve(gate); };
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), wait(2500)]).then(() => send('fonts'));

  // toucher (clic, Échap, Entrée, Espace) : accélère le déroulé, puis, à « SYSTEM READY », ouvre le site
  const tap = () => { if (worker) worker.postMessage({ type: 'tap' }); else local?.tap(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') tap(); };
  window.addEventListener('keydown', onKey);
  el.addEventListener('pointerdown', tap);

  const resize = () => { if (worker) worker.postMessage({ type: 'resize', ...size() }); else local?.resize(size().width, size().height, size().dpr); };
  window.addEventListener('resize', resize);

  return () => {
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKey);
    el.removeEventListener('pointerdown', tap);
    collapse?.kill();
    worker?.terminate();
    local?.stop();
    canvas.remove();
  };
}

const Preloader = () => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!el || !root.classList.contains('is-loading')) { markReady(); return; }

    // tant que l'écran de chargement est là, la page dessous ne défile pas : un geste commencé pour entrer dans le
    // vieux PC (l'élan d'un pavé tactile, un glissé de trop) la ferait descendre derrière le démarrage. Le PC garde ses
    // propres gestes. Les écouteurs (non passifs) s'en vont dès que le chargement est fini.
    const loading = () => root.classList.contains('is-loading');
    const release = () => {
      window.removeEventListener('wheel', hold, true);
      window.removeEventListener('touchmove', hold, true);
      window.removeEventListener('keydown', holdKeys, true);
    };
    function hold(e: Event) {
      if (!loading()) { release(); return; }
      if ((e.target as Element | null)?.closest?.('.pc-intro')) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();   // ni Lenis (sur la fenêtre), ni la page
    }
    function holdKeys(e: KeyboardEvent) {
      if (!loading()) { release(); return; }
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) e.preventDefault();
    }
    window.addEventListener('wheel', hold, { capture: true, passive: false });
    window.addEventListener('touchmove', hold, { capture: true, passive: false });
    window.addEventListener('keydown', holdKeys, true);

    // bruitages du vieux PC : le son s'ouvre au premier clic ou à la première touche ; la musique attend la fin
    armBootAudio();
    sound.hold(true);
    let stop: (() => void) | null = null;
    let cancelled = false;
    if (pcWanted()) {
      // le vieux PC d'abord ; le garde-fou de 15 s repart avec le démarrage (il était suspendu pendant le PC)
      void pcDone().then(() => {
        if (cancelled) return;
        root.classList.add('is-loading');
        armBootGuard();
        stop = begin(root, el, release);
      });
    } else {
      stop = begin(root, el, release);
    }

    return () => {
      cancelled = true;
      release();
      stop?.();
      sound.hold(false);
      root.classList.remove('is-loading');
      markReady();
    };
  }, []);

  return <div ref={ref} className="loader" aria-hidden="true" />;
};

export default Preloader;
