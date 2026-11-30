import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown } from 'lucide-react';
import { TOOLS, type Tool } from '@/data/tools';
import { ScrollTrigger, hasFinePointer } from '@/lib/motion';
import { fadeJump } from '@/lib/fadeJump';
import { useLenis } from '@/components/fx/SmoothScroll';
import { onReady } from '@/lib/ready';
import type { OrbitalScene, SceneFrame } from '@/components/three/station/OrbitalScene';
import type { Quality } from '@/components/three/station/kit';
import ModulePanel, { type Logos } from './ModulePanel';
import { moduleOfCategory, type ModuleId } from './layout';
import { createStationAudio, type StationAudio } from './stationAudio';
import { STATION_MODULES, buildTimeline, focusAt, isCompactStation, presenceAt, stationFxAt, stationHeight, stopIndexAt, type StationModule } from './scrollTimeline';
import { GiantText, revealLetters } from '@/components/fx/GiantText';
import { useTheme } from '@/contexts/ThemeContext';
import { gpuTier } from '@/components/three/webgl';

/* ───────────────────────────────────────────────────────────────
   Section Outils : visite d'une station spatiale en 3D, pilotée par le défilement.
   La section est haute (≈ 12 écrans) ; la scène reste collée à l'écran (sticky)
   pendant que le défilement fait avancer la caméra le long de la timeline.
   - la scène three.js n'est chargée qu'à l'approche de la section ;
   - l'interface (titre, étiquettes des modules, panneau holographique, récapitulatif,
     progression) suit la progression lissée de la scène, image par image ;
   - les filtres de catégories, les repères de la barre et précédent / suivant
     font défiler la page jusqu'à l'étape voulue : la caméra y vole sans saut.
   ─────────────────────────────────────────────────────────────── */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const x = clamp01((v - a) / (b - a || 1e-6)); return x * x * (3 - 2 * x); };
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Un module sans outil (catégorie retirée des données) n'a ni panneau ni halte affichée
const moduleOf = (id: string) => STATION_MODULES.find((m) => m.id === id && m.tools.length > 0) ?? null;

interface Props {
  onOpen: (tool: Tool) => void;
  onLost: () => void;
}

const StationExperience = ({ onOpen, onLost }: Props) => {
  const { t } = useTranslation();
  const lenis = useLenis();
  const lenisRef = useRef(lenis);
  lenisRef.current = lenis;
  const [compact] = useState(isCompactStation);
  const [quality] = useState<Quality>(() => (compact || !window.matchMedia('(pointer: fine)').matches || gpuTier() === 'low' ? 'low' : 'high'));
  const timeline = useMemo(() => buildTimeline(compact), [compact]);
  const { stops } = timeline;
  const stopIndexOf = useMemo(() => new Map(stops.map((s, i) => [s.id, i])), [stops]);

  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<OrbitalScene | null>(null);
  const { theme } = useTheme();
  // thème clair : la scène passe sur papier (fondu)
  useEffect(() => { scene.current?.setLight(theme !== 'dark'); }, [theme]);
  const trigger = useRef<ScrollTrigger | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const introTitle = useRef<HTMLHeadingElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const cats = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const readyRef = useRef(false);
  const [stopIndex, setStopIndex] = useState(0);
  // récapitulatif de fin de visite : le module dont on voit les outils
  const summaryMods = useMemo(() => STATION_MODULES.filter((m) => m.tools.length), []);
  const [summaryOn, setSummaryOn] = useState(0);
  const [scrollFocus, setScrollFocus] = useState(0);
  const [manual, setManual] = useState<number | null>(null);
  const [ambient, setAmbient] = useState(true);
  const [logos, setLogos] = useState<Logos>(null);
  const stopRef = useRef(0);
  const focusRef = useRef(0);
  // Mesures de mise en page gardées en cache (relues au changement d'étape, au redimensionnement, ou toutes les 30 images)
  const layout = useRef<{ half: number; age: number }>({ half: 0, age: 99 });
  const audio = useRef<StationAudio | null>(null);

  // Vrais logos des outils (tracés Simple Icons, chargés à part) : on reconnaît chaque outil d'un coup d'œil
  useEffect(() => {
    let alive = true;
    import('@/data/toolLogos').then((m) => { if (alive) setLogos(m.LOGOS); }).catch(() => { /* icônes du site */ });
    return () => { alive = false; };
  }, []);


  const stop = stops[stopIndex];
  const mod: StationModule | null = moduleOf(stop.id);
  const focus = manual ?? scrollFocus;

  /* ——— Interface posée à chaque image (sans rendu React, sauf changement d'étape ou d'outil) ——— */
  const paint = useCallback((tt: number, frame: SceneFrame | null) => {
    const L = layout.current;
    if (++L.age > 30) {
      L.half = (labels.current?.clientWidth ?? 0) * 0.5;
      L.age = 0;
    }
    const { half } = L;
    const idx = stopIndexAt(stops, tt);
    const st = stops[idx];
    if (idx !== stopRef.current) { stopRef.current = idx; setStopIndex(idx); setManual(null); L.age = 26; }
    const m = moduleOf(st.id);
    const p = m ? presenceAt(st, tt) : 0;
    if (m) {
      const f = focusAt(st, tt, m.tools.length);
      if (f !== focusRef.current) { focusRef.current = f; setScrollFocus(f); setManual(null); }
    }
    const approach = stops[0];
    const overview = stops[stopIndexOf.get('overview')!];
    const final = stops[stops.length - 1];
    // voile et étalonnage : absents tant que la caméra tient le plan d'ouverture (l'image du globe du hero) et à la fin
    if (veil.current) veil.current.style.opacity = stationFxAt(timeline, tt).fx.toFixed(3);
    // « MES OUTILS » : les lettres montent pendant le fondu depuis le hero, et repartent quand la caméra s'approche
    const { hold } = timeline.marks;
    revealLetters(introTitle.current, smooth(0, hold * 0.28, tt), smooth(approach.leave * 0.42, approach.leave * 0.66, tt), 0.28);
    if (intro.current) {
      const k = 1 - smooth(approach.leave * 0.55, approach.leave, tt);
      intro.current.style.opacity = k.toFixed(3);
      intro.current.style.transform = `translate3d(0, ${(-(1 - k) * 40).toFixed(1)}px, 0) scale(${(1 + (1 - k) * 0.06).toFixed(3)})`;
      intro.current.style.visibility = k < 0.01 ? 'hidden' : '';
    }
    if (hint.current) hint.current.style.opacity = (1 - smooth(0.004, 0.03, tt)).toFixed(3);
    if (bar.current) bar.current.style.transform = `scaleX(${tt.toFixed(4)})`;
    // l'interface de la visite s'efface quand la caméra quitte la station pour le ciel (fin de la visite)
    if (hud.current) hud.current.style.opacity = (smooth(0.01, 0.05, tt) * (1 - smooth(final.leave, final.leave + (1 - final.leave) * 0.3, tt))).toFixed(3);
    // les filtres aussi : à la fin, il ne reste que l'étoile du parcours dans le ciel
    if (cats.current) {
      const k = 1 - smooth(final.leave, final.leave + (1 - final.leave) * 0.25, tt);
      cats.current.style.opacity = k.toFixed(3);
      cats.current.style.visibility = k < 0.01 ? 'hidden' : '';
    }
    // le récapitulatif s'efface dès que la caméra quitte la vue finale pour le ciel (le départ est long : 14 % de lui)
    const pf = presenceAt(final, tt) * (1 - smooth(final.leave, final.leave + (1 - final.leave) * 0.14, tt));
    if (summary.current) {
      summary.current.style.setProperty('--p', pf.toFixed(3));
      summary.current.style.visibility = pf < 0.01 ? 'hidden' : '';
    }
    // Étiquettes des modules pendant la vue d'ensemble
    const po = presenceAt(overview, tt);
    if (labels.current) {
      labels.current.style.opacity = po.toFixed(3);
      labels.current.style.visibility = po < 0.01 || !frame ? 'hidden' : '';
      if (frame && po > 0.01) {
        const nodes = labels.current.children;
        frame.anchors.forEach((a, i) => {
          const el = nodes[i] as HTMLElement | undefined;
          if (!el) return;
          el.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0)`;
          el.style.opacity = a.front ? '' : '0';
          // Étiquette tournée vers l'extérieur de la station (moins de chevauchements)
          const side = a.x < half ? 'l' : 'r';
          if (el.dataset.side !== side) el.dataset.side = side;
        });
      }
    }
    // Texte du module visité (la caméra cadre le module juste à côté : pas de ligne entre eux)
    if (panel.current) {
      panel.current.style.setProperty('--p', p.toFixed(3));
      panel.current.style.visibility = p < 0.01 ? 'hidden' : '';
    }
  }, [stops, stopIndexOf, timeline]);

  // Défilement → progression (la scène lisse elle-même ; sans scène, l'interface suit le défilement)
  useLayoutEffect(() => {
    const el = section.current;
    if (!el) return;
    const st = ScrollTrigger.create({
      trigger: el,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        scene.current?.setProgress(self.progress);
        if (!readyRef.current) paint(self.progress, null);
        // fin de la visite : la station s'efface sous la section du parcours (CreationSection), qui la recouvre déjà
        // (10 % d'écran, voir .creation--moving ; même étoile au même endroit)
        if (stage.current) {
          const left = (self.end - self.start) * (1 - self.progress) / (window.innerHeight * 0.1);
          const k = Math.min(1, Math.max(0, left));
          stage.current.style.opacity = (k * k * (3 - 2 * k)).toFixed(3);
        }
      },
    });
    trigger.current = st;
    paint(st.progress, null);
    // La section vient d'apparaître (chargée à part) : les déclencheurs placés plus bas se recalent
    const raf = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => { cancelAnimationFrame(raf); st.kill(); trigger.current = null; };
  }, [paint]);

  // Chargement de la scène à l'approche de la section (1,5 écran avant), ou plus tôt, en tâche de fond,
  // 2,5 s après l'ouverture du site (après l'intro du héros) : la construction de la station (textures générées,
  // compilation des shaders) se fait alors pendant que l'on regarde le héros, pas pendant la plongée vers les outils
  useEffect(() => {
    const el = section.current;
    if (!el || status !== 'idle') return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setStatus('loading'); }, { rootMargin: '150% 0px 150% 0px' });
    io.observe(el);
    let timer = 0;
    let idle = 0;
    const off = onReady(() => {
      timer = window.setTimeout(() => {
        const go = () => setStatus((s) => (s === 'idle' ? 'loading' : s));
        if ('requestIdleCallback' in window) idle = window.requestIdleCallback(go, { timeout: 2500 });
        else go();
      }, 2500);
    });
    return () => {
      io.disconnect();
      off();
      clearTimeout(timer);
      if (idle && 'cancelIdleCallback' in window) window.cancelIdleCallback(idle);
    };
  }, [status]);

  useEffect(() => {
    if (status !== 'loading' || !canvas.current) return;
    let alive = true;
    let handle: OrbitalScene | null = null;
    import('@/components/three/station/OrbitalScene').then(({ createOrbitalScene }) => {
      if (!alive || !canvas.current) return;
      handle = createOrbitalScene(canvas.current, {
        timeline,
        quality,
        onFrame: (f) => { paint(f.t, f); audio.current?.update(f.speed, f.motion); },
        onReady: () => { if (alive) { readyRef.current = true; setStatus('ready'); } },
        onLost,
      });
      handle.setProgress(trigger.current?.progress ?? 0, true);
      handle.setLight(!document.documentElement.classList.contains('dark'));
      scene.current = handle;
    }).catch(() => onLost());
    return () => {
      alive = false;
      readyRef.current = false;
      handle?.dispose();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status === 'idle']);

  // Rendu en pause quand la section est hors de l'écran (et bruitages coupés)
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      scene.current?.setVisible(e.isIntersecting);
      if (!e.isIntersecting) audio.current?.silence();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [status]);

  // Bruitages discrets (souffle du déplacement, mécanismes des modules)
  useEffect(() => {
    const a = createStationAudio();
    audio.current = a;
    const onResize = () => { layout.current.age = 99; };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); a.dispose(); audio.current = null; };
  }, []);

  useEffect(() => { scene.current?.setAmbient(ambient); }, [ambient, status]);

  // Léger mouvement de caméra lié à la souris
  useEffect(() => {
    if (!hasFinePointer()) return;
    const move = (e: PointerEvent) => scene.current?.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);

  /* ——— Navigation : on fait défiler la page, la caméra suit tout le trajet ——— */
  const scrollToProgress = useCallback((tt: number) => {
    const st = trigger.current;
    if (!st) return;
    const y = st.start + clamp01(tt) * (st.end - st.start);
    const dist = Math.abs(y - window.scrollY);
    const l = lenisRef.current;
    if (l) l.scrollTo(y, { duration: Math.min(3.6, 1.1 + (dist / window.innerHeight) * 0.18), easing: ease });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  }, []);
  const goTo = useCallback((i: number) => {
    const s = stops[Math.max(0, Math.min(stops.length - 1, i))];
    scrollToProgress(s.id === 'approach' ? 0 : s.arrive + (s.leave - s.arrive) * 0.03);
  }, [stops, scrollToProgress]);
  // Passer la visite : fondu au noir, saut direct après la station, la caméra posée sur la vue finale
  // (avant : un défilement de 1,2 s qui faisait traverser toute la station à la caméra, en saccadant)
  const skip = () => {
    const st = trigger.current;
    if (!st) return;
    fadeJump(st.end + 2, lenisRef.current, { hold: 0.25, onJump: () => scene.current?.setProgress(1, true) });
  };

  const stopLabel = (i: number) => {
    const s = stops[i];
    const m = moduleOf(s.id);
    if (m) return t(`home.station.modules.${m.id}`);
    return t(`home.station.${s.id}`);
  };

  return (
    <section
      ref={section}
      className="station dark"
      style={{ height: stationHeight(compact) }}
      aria-label={t('home.station.label')}
    >
      <div ref={stage} className={`station__stage ${ambient ? '' : 'is-paused'}`}>
        <canvas ref={canvas} className={`station__canvas ${status === 'ready' ? 'is-ready' : ''}`} aria-hidden="true" />
        <div ref={veil} className="station__veil" aria-hidden="true" style={{ opacity: 0 }} />

        {/* 01 — Titre de l'approche */}
        <div ref={intro} className="station-intro">
          <GiantText as="h2" ref={introTitle} className="station-intro__title" text={t('home.station.title')} />
          {status !== 'ready' && <p className="station-intro__loading">{t('home.station.loading')}</p>}
        </div>

        {/* 02 — Étiquettes des modules (suivent leur position 3D) */}
        <div ref={labels} className="station-labels" aria-hidden="true">
          {STATION_MODULES.map((m) => (
            <span key={m.id} className="station-label">
              <i />
              {/* téléphone : le nom court (Sécurité, Réseau…), les noms longs s'y chevauchent */}
              <span className="station-label__name">{t(compact ? `home.station.short.${m.id}` : `home.station.modules.${m.id}`)}</span>
              <span className="station-label__count">{m.tools.length}</span>
            </span>
          ))}
        </div>

        {/* 03 à 11 — Le texte du module visité (du texte, pas de cadre : comme la liste des projets) */}
        <div className="station-panel-slot">
          {mod && (
            <ModulePanel
              ref={panel}
              module={mod}
              focus={Math.min(focus, mod.tools.length - 1)}
              logos={logos}
              onFocus={setManual}
              onOpen={onOpen}
            />
          )}
        </div>

        {/* 12 — Récapitulatif final, épuré : les modules en un mot sur une ligne ; dessous, les seuls outils du module
            choisi (survol, clic ou clavier). Chaque outil ouvre sa fiche. */}
        <div ref={summary} className="station-summary">
          <p className="station-summary__title">{t('home.station.summary', { count: TOOLS.length })}</p>
          <div className="station-summary__mods">
            {summaryMods.map((m, k) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={k === summaryOn}
                className={`station-summary__mod${k === summaryOn ? ' is-on' : ''}`}
                style={{ '--i': k } as React.CSSProperties}
                onPointerEnter={(e) => { if (e.pointerType === 'mouse') setSummaryOn(k); }}
                onFocus={() => setSummaryOn(k)}
                onClick={() => setSummaryOn(k)}
              >
                {t(`home.station.short.${m.id}`)}
              </button>
            ))}
          </div>
          <ul key={summaryMods[summaryOn]?.id} className="station-summary__tools" aria-label={t(`home.station.modules.${summaryMods[summaryOn]?.id}`)}>
            {summaryMods[summaryOn]?.tools.map((tool) => (
              <li key={tool.name}>
                <button type="button" onClick={() => onOpen(tool)} className="station-summary__tool">{tool.name}</button>
              </li>
            ))}
          </ul>
        </div>

        {/* Défile pour explorer */}
        <div ref={hint} className="station-hint" aria-hidden="true">
          <span>{t('home.station.scroll')}</span>
          <ArrowDown className="h-4 w-4" />
        </div>

        <div ref={hud} className="station-hud-wrap">
          <button type="button" className="station-skip" onClick={skip}>{t('home.station.skip')}</button>
        </div>

        {/* Pour les lecteurs d'écran : la liste complète */}
        <div className="sr-only">
          {STATION_MODULES.map((m) => (
            <div key={m.id}>
              <h3>{t(`home.station.modules.${m.id}`)}</h3>
              <ul>{m.tools.map((tool) => <li key={tool.name}>{tool.name} ({t(`home.categories.${tool.category}`)}) : {tool.description}</li>)}</ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default StationExperience;
