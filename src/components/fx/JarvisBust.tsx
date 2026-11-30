import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { hasWebGL } from '@/components/three/webgl';
import { prefersReducedMotion } from '@/lib/motion';
import type { BustHandle, BustMood } from '@/components/three/asciiBust';

/* ───────────────────────────────────────────────────────────────
   Jarvis a le visage du buste du pied de page (three/asciiBust, en marionnette), en grand, au-dessus de ses
   sous-titres : son humeur (mood) choisit son rendu et ses gestes, sa tête suit la souris, et chaque morceau de
   réponse fait s'envoler des grains (puff). On le touche pour lui parler (onTouch), seulement sur sa silhouette.
   Le code 3D et le modèle sont chargés à l'ouverture de la page ; sans WebGL : rien (la page reste utilisable).
   ─────────────────────────────────────────────────────────────── */

export type JarvisBustHandle = { puff: () => void };

// couleur CSS (hsl(var(--x))) → [r, g, b] (0..1, sRGB), lue sur la page (thème clair ou sombre)
const cssColor = (probe: HTMLElement, v: string): [number, number, number] => {
  probe.style.color = `hsl(var(${v}))`;
  const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
  return [r / 255, g / 255, b / 255];
};

const JarvisBust = forwardRef<JarvisBustHandle, { mood: BustMood; inset: number; onTouch?: () => void; label?: string }>(
  ({ mood, inset, onTouch, label }, ref) => {
    const stage = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const handle = useRef<BustHandle | null>(null);
    const [ready, setReady] = useState(false);
    const [ok] = useState(() => typeof window !== 'undefined' && hasWebGL());
    const touch = useRef(onTouch);
    touch.current = onTouch;

    useImperativeHandle(ref, () => ({ puff: () => handle.current?.puff() }), []);

    useEffect(() => {
      const el = stage.current, cv = canvas.current;
      if (!ok || !el || !cv) return;
      let alive = true;
      const probe = document.createElement('i');
      probe.style.display = 'none';
      document.body.appendChild(probe);
      const colors = () => handle.current?.setColors(cssColor(probe, '--background'), cssColor(probe, '--foreground'), cssColor(probe, '--primary'));
      const theme = new MutationObserver(colors);
      const vis = new IntersectionObserver(([e]) => handle.current?.setVisible(e.isIntersecting));
      import('@/components/three/asciiBust')
        .then(({ createBust }) => createBust(cv, { still: prefersReducedMotion(), puppet: true }))
        .then((h) => {
          if (!alive) { h.dispose(); return; }
          handle.current = h;
          colors();
          theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
          vis.observe(el);
          setReady(true);
        })
        .catch(() => { /* pas de buste : la page reste utilisable */ });
      return () => {
        alive = false;
        vis.disconnect(); theme.disconnect();
        probe.remove();
        handle.current?.dispose();
        handle.current = null;
      };
    }, [ok]);

    // humeur et place gardée en bas pour les sous-titres
    useEffect(() => { handle.current?.setMood(mood); }, [mood, ready]);
    useEffect(() => { handle.current?.setInset(inset); }, [inset, ready]);

    // la tête suit la souris (toute la page) ; toucher sa silhouette lui parle
    useEffect(() => {
      const el = stage.current;
      if (!ok || !el || !ready) return;
      const onMove = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        handle.current?.look((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
        const r = el.getBoundingClientRect();
        el.classList.toggle('is-over', !!touch.current && !!handle.current?.hit(e.clientX - r.left, e.clientY - r.top));
      };
      const onDown = (e: PointerEvent) => {
        if (e.button !== 0 || !touch.current) return;
        const r = el.getBoundingClientRect();
        if (handle.current?.hit(e.clientX - r.left, e.clientY - r.top)) touch.current();
      };
      window.addEventListener('pointermove', onMove, { passive: true });
      el.addEventListener('pointerdown', onDown);
      return () => { window.removeEventListener('pointermove', onMove); el.removeEventListener('pointerdown', onDown); };
    }, [ok, ready]);

    if (!ok) return null;
    return (
      <div ref={stage} className={`jv-bust${ready ? ' is-ready' : ''}`} title={label}>
        <canvas ref={canvas} className="jv-bust__canvas" aria-hidden="true" />
      </div>
    );
  },
);
JarvisBust.displayName = 'JarvisBust';
export default JarvisBust;
