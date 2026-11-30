import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Gamepad2, Globe } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { armSound, sound, useSound } from '@/lib/ambient';
import { handwrite, toPath } from '@/lib/handwriting';
import { prefersReducedMotion } from '@/lib/motion';
import type { ControlsScene, ControlsState } from '@/components/three/spaceControls';

/* ───────────────────────────────────────────────────────────────
   Réglages de l'accueil en objets 3D (idée de Florian) : langue = planète, mini-jeux = soucoupe volante,
   musique = pulsar (le soleil du thème clair a été retiré).
   Rangés dans le coin de l'en-tête : au repos, un seul objet (le dernier utilisé) ; au survol (ou au clavier), les
   quatre se déplient vers la gauche, chacun avec son rôle écrit à la main, et on clique celui qu'on veut ; ils se
   rangent quand la souris s'en va. La molette (horizontale) et les flèches passent aussi d'un objet à l'autre.
   Visibles tant que les satellites du menu sont dans le ciel (attribut data-orbit-nav) ; ils partent avec eux au
   scroll et les réglages en texte de l'en-tête reviennent ; la scène se met alors en pause.
   La scène 3D (three/spaceControls.ts) se charge une fois la page affichée ; en attendant, sans WebGL ou avec les
   animations réduites, les icônes habituelles la remplacent.
   ─────────────────────────────────────────────────────────────── */

const SLOT = 64;            // écart entre deux objets dépliés (px)
const COUNT = 3;   // langue, jeux, musique (le soleil du thème clair est retiré, 2026-11-27)
const CANVAS_W = COUNT * SLOT + 48;
const CANVAS_H = 82;
const RIGHT = CANVAS_W / 2 - 36;                        // place de l'objet rangé (repère de la scène : centre = 0)
const SLOTS = Array.from({ length: COUNT }, (_, i) => RIGHT - (COUNT - 1 - i) * SLOT);
const SPOTS = SLOTS.map((x, i) => ({ x, y: 0, s: i === 1 ? 0.92 : 1, rz: [0.06, -0.1, 0.05, -0.06][i] }));

/* Rôle du réglage, écrit à la main */
const HandLabel = ({ text }: { text: string }) => {
  const g = useMemo(() => {
    const word = handwrite(text, { cap: 7, seed: 11 });
    return { paths: word.strokes.map(toPath), w: word.width + 4, h: word.height + 4 };
  }, [text]);
  return (
    <svg width={g.w} height={g.h} viewBox={`-2 -2 ${g.w} ${g.h}`} fill="none" aria-hidden="true">
      {g.paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
};

const wrap = (i: number) => ((i % COUNT) + COUNT) % COUNT;

const SpaceControls = () => {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { wanted, playing } = useSound();
  const location = useLocation();
  const navigate = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ControlsScene | null>(null);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);   // l'objet rangé dans le coin
  const [open, setOpen] = useState(false);
  const closing = useRef(0);
  useEffect(armSound, []);

  const fr = i18n.language === 'fr';
  const dark = theme === 'dark';
  const onGames = location.pathname.startsWith('/games');
  const music: ControlsState['music'] = wanted ? (playing ? 2 : 1) : 0;
  const state = useRef<ControlsState>({ dark, music, games: onGames });
  state.current = { dark, music, games: onGames };

  // place de chaque objet : dépliés en ligne, ou tous rangés sur la place de droite (seul celui du coin visible)
  const layout = (o: boolean, cur: number) => ({
    xs: SLOTS.map((x) => (o ? x : RIGHT)),
    scales: SLOTS.map((_, i) => (o || i === cur ? 1 : 0)),
  });

  // Scène 3D : chargée quand le navigateur est libre, seulement sur grand écran et si les animations sont permises
  useEffect(() => {
    if (prefersReducedMotion() || !window.matchMedia('(min-width: 768px)').matches) return;
    let cancelled = false;
    const html = document.documentElement;
    let pauseTimer = 0;
    const syncPause = () => {
      window.clearTimeout(pauseTimer);
      if (html.hasAttribute('data-orbit-nav')) scene.current?.setPaused(false);
      else pauseTimer = window.setTimeout(() => scene.current?.setPaused(true), 700);
    };
    const watch = new MutationObserver(syncPause);
    watch.observe(html, { attributes: true, attributeFilter: ['data-orbit-nav'] });
    const start = () => {
      import('@/components/three/spaceControls')
        .then(({ createSpaceControls }) => {
          if (cancelled || !canvas.current) return;
          scene.current = createSpaceControls(canvas.current, SPOTS, CANVAS_W, CANVAS_H, state.current);
          const l = layout(false, 0);
          scene.current.setLayout(l.xs, l.scales, true);
          setReady(true);
          syncPause();
        })
        .catch(() => { /* pas de WebGL : les icônes restent */ });
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 600);
    return () => {
      cancelled = true;
      watch.disconnect();
      window.clearTimeout(pauseTimer);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else window.clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => { scene.current?.setState({ dark, music, games: onGames }); }, [dark, music, onGames]);
  useEffect(() => { const l = layout(open, index); scene.current?.setLayout(l.xs, l.scales); }, [open, index, ready]);

  // La planète fait un demi-tour quand la langue change
  const lastLanguage = useRef(i18n.language);
  useEffect(() => {
    if (lastLanguage.current === i18n.language) return;
    lastLanguage.current = i18n.language;
    scene.current?.spin(0);
  }, [i18n.language]);

  const actions: { label: string; aria: string; icon: React.ReactNode; run: () => void; sound?: boolean; active?: boolean }[] = [
    {
      label: fr ? 'FR' : 'EN',
      aria: `${t('ui.language')} : ${fr ? 'Français' : 'English'}. ${fr ? 'Switch to English' : 'Passer en français'}`,
      icon: <Globe className="h-4 w-4" />,
      run: () => { const next = fr ? 'en' : 'fr'; i18n.changeLanguage(next); document.documentElement.lang = next; },
    },
    { label: fr ? 'JEUX' : 'GAMES', aria: t('ui.games'), icon: <Gamepad2 className="h-4 w-4" />, run: () => navigate('/games'), active: onGames },
    {
      label: fr ? 'MUSIQUE' : 'MUSIC',
      aria: wanted ? t('ui.soundOff') : t('ui.soundOn'),
      icon: <span className={`sound-bars ${playing ? 'is-playing' : ''} ${wanted ? '' : 'is-off'}`} aria-hidden="true"><i /><i /><i /><i /></span>,
      run: sound.toggle,
      sound: true,
    },
  ];

  const unfold = () => { window.clearTimeout(closing.current); setOpen(true); };
  const fold = (delay = 280) => { window.clearTimeout(closing.current); closing.current = window.setTimeout(() => setOpen(false), delay); };
  useEffect(() => () => window.clearTimeout(closing.current), []);

  // molette horizontale (pavé tactile) : l'objet du coin change ; flèches du clavier : pareil
  const wheelAt = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
    if (!d || open) return;
    const now = performance.now();
    if (now - wheelAt.current < 320 || Math.abs(d) < 3) return;
    wheelAt.current = now;
    setIndex((i) => wrap(i + (d > 0 ? 1 : -1)));
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = wrap(i + (e.key === 'ArrowRight' ? 1 : -1));
    (e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('.ctl-dock__hit')[next])?.focus();
  };

  return (
    <div
      className={`ctl-dock hidden md:block ${ready ? 'is-3d' : ''} ${open ? 'is-open' : ''}`}
      role="group"
      aria-label={fr ? 'Réglages' : 'Settings'}
      style={{ width: CANVAS_W, height: CANVAS_H + 26 }}
      onPointerEnter={unfold}
      onPointerLeave={() => fold()}
      onFocus={unfold}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) fold(0); }}
      onWheel={onWheel}
    >
      <canvas ref={canvas} className="sat-canvas" style={{ width: CANVAS_W, height: CANVAS_H }} aria-hidden="true" />
      {actions.map((a, i) => {
        const shown = open || i === index;
        return (
          <button
            key={i}
            type="button"
            className={`ctl-dock__hit${shown ? ' is-shown' : ''}${i === index ? ' is-current' : ''}`}
            style={{ left: CANVAS_W / 2 + (open ? SLOTS[i] : RIGHT) } as React.CSSProperties}
            tabIndex={shown ? 0 : -1}
            onClick={() => { a.run(); setIndex(i); if (i === 0) scene.current?.spin(0); }}
            onKeyDown={(e) => onKey(e, i)}
            onPointerEnter={() => scene.current?.setHover(i)}
            onPointerLeave={() => scene.current?.setHover(-1)}
            aria-label={a.aria}
            aria-pressed={a.sound ? wanted : undefined}
            aria-current={a.active ? 'page' : undefined}
            {...(a.sound ? { 'data-sound-toggle': '' } : {})}
          >
            <span className="ctl-dock__icon">{a.icon}</span>
            <span className="ctl-dock__label"><HandLabel text={a.label} /></span>
          </button>
        );
      })}
    </div>
  );
};

export default SpaceControls;
