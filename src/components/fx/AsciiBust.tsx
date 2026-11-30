import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { hasWebGL } from '@/components/three/webgl';
import { prefersReducedMotion } from '@/lib/motion';
import { duringBoot, onScrollPause } from '@/lib/scrollPause';
import type { BustHandle } from '@/components/three/asciiBust';

/* ───────────────────────────────────────────────────────────────
   Le pied de page entier, dans la scène du buste (three/asciiBust) : le buste en caractères au milieu, puis en bas la
   citation (quote), et sous elle le reste du pied de page (children : liens et barre).
   Le buste change de rendu en tournant (tous les 25°), tout seul ou à la main : il ne réagit QUE quand on maintient le
   clic sur lui et qu'on glisse, il tourne alors avec la main ; la main n'apparaît que sur lui. Pas de boutons de rendu. Le code 3D et le modèle ne sont chargés que pendant une pause du défilement ou à l'approche du pied de page, et
   ne dessinent que visibles. Sans WebGL : le pied de page seul.
   ─────────────────────────────────────────────────────────────── */

// couleur CSS (hsl(var(--x))) → [r, g, b] (0..1, sRGB), lue sur la page (thème clair ou sombre) ; three n'est pas
// importé ici : il n'est chargé qu'avec le buste
const cssColor = (probe: HTMLElement, v: string): [number, number, number] => {
  probe.style.color = `hsl(var(${v}))`;
  const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
  return [r / 255, g / 255, b / 255];
};

const AsciiBust = ({ quote, children }: { quote?: ReactNode; children?: ReactNode }) => {
  const { t } = useTranslation();
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ui = useRef<HTMLDivElement>(null);
  const handle = useRef<BustHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [ok] = useState(() => typeof window !== 'undefined' && hasWebGL());

  useEffect(() => {
    const el = stage.current, cv = canvas.current;
    if (!ok || !el || !cv) return;
    let alive = true;
    let idleId = 0;
    const probe = document.createElement('i');
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const colors = () => handle.current?.setColors(cssColor(probe, '--background'), cssColor(probe, '--foreground'), cssColor(probe, '--primary'));
    const theme = new MutationObserver(colors);
    const vis = new IntersectionObserver(([e]) => handle.current?.setVisible(e.isIntersecting), { rootMargin: '10% 0px' });
    // la place des textes du bas : le buste se cadre au-dessus
    const inset = () => { const u = ui.current; if (u) handle.current?.setInset(el.getBoundingClientRect().bottom - u.getBoundingClientRect().top); };
    const ro = new ResizeObserver(inset);
    // préparé pendant une pause du défilement (le contexte WebGL et le modèle coûtent ~80 ms : invisible à l'arrêt) ;
    // si l'on ne s'arrête jamais, à l'approche du pied de page
    let started = false;
    const go = () => {
      if (started || !alive) return;
      started = true;
      near.disconnect();
      offPause();
      import('@/components/three/asciiBust')
        .then(({ createBust }) => createBust(cv, { still: prefersReducedMotion() }))
        .then((h) => {
          if (!alive) { h.dispose(); return; }
          handle.current = h;
          colors();
          inset();
          if (ui.current) ro.observe(ui.current);
          theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
          vis.observe(el);
          setReady(true);
        })
        .catch(() => { /* pas de buste : le pied de page reste seul */ });
    };
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      idleId = window.requestIdleCallback ? window.requestIdleCallback(go, { timeout: 2000 }) : window.setTimeout(go, 300);
    }, { rootMargin: '160% 0px' });
    near.observe(el);
    const offPause = onScrollPause(go, 9000);
    const offBoot = duringBoot(go, 2200);   // ou derrière l'écran de démarrage, après le parcours et les mains
    return () => {
      alive = false;
      window.cancelIdleCallback?.(idleId);
      offPause();
      offBoot();
      near.disconnect(); vis.disconnect(); theme.disconnect(); ro.disconnect();
      probe.remove();
      handle.current?.dispose();
      handle.current = null;
    };
  }, [ok]);

  // le buste ne réagit qu'à la main posée DESSUS et qui glisse : il tourne avec elle, et s'arrête quand on lâche ; la
  // main ouverte au survol du buste, fermée pendant qu'on le tourne
  useEffect(() => {
    const el = stage.current;
    if (!ok || !el || !ready) return;
    const at = (e: MouseEvent): [number, number] => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const onUi = (e: Event) => !!(e.target as HTMLElement).closest('a, button, input, textarea, .ft-bust__ui > * > *');
    let drag: { id: number; x: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || onUi(e)) return;
      const [x, y] = at(e);
      if (!handle.current?.hit(x, y)) return;
      drag = { id: e.pointerId, x: e.clientX };
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-grabbing');
      handle.current.grab(true);
      e.preventDefault();   // pas de sélection de texte pendant le geste
    };
    let lastMove = 0;
    const onMove = (e: PointerEvent) => {
      if (drag) {
        if (e.pointerId !== drag.id) return;
        handle.current?.turn(e.clientX - drag.x);
        drag.x = e.clientX;
        return;
      }
      if (e.pointerType !== 'mouse' || e.timeStamp - lastMove < 90) return;
      lastMove = e.timeStamp;
      const [x, y] = at(e);
      el.classList.toggle('is-over', !onUi(e) && !!handle.current?.hit(x, y));
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      el.classList.remove('is-grabbing');
      handle.current?.grab(false);
    };
    const onLeave = () => { if (!drag) el.classList.remove('is-over'); };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [ok, ready]);

  if (!ok) return <div className="ft-bust ft-bust--flat"><div className="container-x ft-bust__ui"><div className="ft-bust__top"><div className="ft-bust__quote">{quote}</div></div>{children}</div></div>;
  return (
    <div ref={stage} className={`ft-bust${ready ? ' is-ready' : ''}`} title={ready ? t('ui.bustHint') : undefined}>
      <canvas ref={canvas} className="ft-bust__canvas" aria-hidden="true" />
      <div ref={ui} className="container-x ft-bust__ui">
        <div className="ft-bust__top">
          <div className="ft-bust__quote">{quote}</div>
        </div>
        {children}
      </div>
    </div>
  );
};

export default AsciiBust;
