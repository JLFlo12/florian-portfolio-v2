
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Logo from '@/components/Logo';
import Footer from '@/components/Footer';
import SmoothScroll, { useLenis } from '@/components/fx/SmoothScroll';
import Preloader from '@/components/fx/Preloader';
import PcIntro from '@/components/fx/PcIntro';
import LiquidGlass from '@/components/fx/LiquidGlass';
import CrtScreen from '@/components/fx/CrtScreen';
import Vhs from '@/components/fx/Vhs';
import NavControls from '@/components/NavControls';
import SpaceControls from '@/components/SpaceControls';
import { useNavItems } from '@/lib/nav';
import { gsap, ScrollTrigger, prefersReducedMotion, EASE } from '@/lib/motion';
import { gpuTier } from '@/components/three/webgl';

interface LayoutProps {
  children: React.ReactNode;
}

/* ─────────────── Contenu du layout (a besoin du contexte Lenis) ─────────────── */
const Shell: React.FC<LayoutProps> = ({ children }) => {
  const location = useLocation();
  const { t } = useTranslation();
  const lenis = useLenis();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const hudBar = useRef<HTMLElement>(null);
  const hudPct = useRef<HTMLSpanElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);
  const firstRoute = useRef(true);

  // machine modeste (puce graphique intégrée) : les effets plein écran se figent (index.css, html.gpu-low)
  useLayoutEffect(() => { document.documentElement.classList.toggle('gpu-low', gpuTier() === 'low'); }, []);

  const navItems = useNavItems();

  const isActive = (path: string) => (path === '/' ? location.pathname === '/' : location.pathname.startsWith(path));
  const currentLabel = navItems.find((i) => isActive(i.path))?.label ?? (location.pathname.startsWith('/games') ? t('nav.games') : location.pathname === '/cv' ? 'CV' : ['/mentions-legales', '/legal'].includes(location.pathname) ? t('ui.legal') : '404');

  /* Changement de page : retour en haut, puis la nouvelle page sort d'un flou (fluide, sans rideau) */
  useLayoutEffect(() => {
    setMenuOpen(false);
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
    requestAnimationFrame(() => ScrollTrigger.refresh());

    if (firstRoute.current) { firstRoute.current = false; return; }
    if (!page.current || prefersReducedMotion()) return;
    // passage d'une page à l'autre : la cassette « saute » un instant (lignes et couleurs décalées), puis redevient discrète
    const html = document.documentElement;
    html.classList.add('is-vhs');
    window.setTimeout(() => html.classList.remove('is-vhs'), 650);
    gsap.fromTo(page.current, { autoAlpha: 0, filter: 'blur(18px)', y: 14 }, {
      autoAlpha: 1, filter: 'blur(0px)', y: 0, duration: 0.85, ease: EASE.out, delay: 0.04,
      clearProps: 'filter,transform,opacity,visibility',   // un filtre laissé en place gênerait les éléments fixes de la page
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  /* Barre de navigation : masquée quand on descend, visible quand on remonte */
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    // hauteur de la page gardée en mémoire (mise à jour quand elle change) : la relire à chaque image forçait le
    // navigateur à recalculer la mise en page au milieu du défilement
    let max = 1;
    const measure = () => { max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener('resize', measure);
    const hud = hudBar.current?.closest<HTMLElement>('[data-scroll-hud]') ?? null;
    let shownPct = -1, shownOn = '';
    const update = () => {
      const y = window.scrollY;
      // Indicateur de défilement mis à jour directement (sans re-rendu React), et seulement ce qui change
      const p = Math.min(1, Math.max(0, y / max));
      if (hudBar.current) hudBar.current.style.transform = `scaleX(${p.toFixed(4)})`;
      const pct = Math.round(p * 100);
      if (pct !== shownPct && hudPct.current) { shownPct = pct; hudPct.current.textContent = `${pct}%`; }
      const on = y > window.innerHeight * 0.5 && p < 0.96 ? '1' : '0';
      if (on !== shownOn && hud) { shownOn = on; hud.style.opacity = on; }
      if (Math.abs(y - last) > 6) { setHidden(y > last && y > window.innerHeight * 0.5); last = y; }
      ticking = false;
    };
    const onScroll = () => { if (!ticking) { requestAnimationFrame(update); ticking = true; } };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', measure); ro.disconnect(); };
  }, []);

  /* Menu mobile : bloque le défilement pendant qu'il est ouvert */
  useEffect(() => {
    if (!lenis) return;
    if (menuOpen) lenis.stop(); else lenis.start();
  }, [menuOpen, lenis]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Preloader />
      <PcIntro />
      <LiquidGlass />
      <div className="grain" aria-hidden="true" />
      <Vhs />
      <CrtScreen />

      {/* Rideau de transition entre les pages */}
      <div ref={curtain} className="curtain" aria-hidden="true">
        <span className="curtain__label">{currentLabel}</span>
      </div>

      {/* ─────────────── Navigation : du texte, sans verre ───────────────
          La marque en haut à gauche ; sur grand écran, les pages puis les réglages empilés sur le bord droit, petits et
          alignés à droite. Ils s'effacent quand on descend (vite, un par un) et reviennent quand on remonte.
          Sur l'accueil, tant que les satellites sont dans le ciel, ils font office de menu et les objets 3D (rangés dans
          le coin) de réglages : les liens et les réglages en texte reviennent quand ils partent. */}
      <header
        className="tnav fixed inset-x-0 top-0 z-50"
        data-hidden={hidden && !menuOpen ? '' : undefined}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <nav className="container-x relative flex h-[var(--nav-h)] max-w-[1800px] items-center justify-between gap-6" aria-label={t('ui.mainNav')}>
          <Link to="/" className="tnav-brand relative z-[2]" aria-label={t('ui.homeLink')}>
            <span>Florian.G.L</span>
          </Link>

          <div className="tnav-right z-[2] flex items-center">
            <ul className="tnav-links hidden md:flex">
              {navItems.filter((item) => item.path !== '/').map((item, i) => (
                <li key={item.path} style={{ '--i': i } as React.CSSProperties}>
                  <Link to={item.path} className={`tnav-link${isActive(item.path) ? ' is-active' : ''}`} aria-current={isActive(item.path) ? 'page' : undefined}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="tnav-controls hidden md:flex"><NavControls bar /></div>
            {/* Accueil : planète, soucoupe, pulsar et soleil en 3D, rangés dans le coin tant que les satellites sont dans le ciel */}
            {location.pathname === '/' && <SpaceControls />}
            {/* Bouton menu (mobile) */}
            <button
              type="button"
              className="tnav-link tnav-menu md:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? t('ui.close') : t('ui.menu')}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? t('ui.close') : t('ui.menu')}
            </button>
          </div>
        </nav>

        {/* Menu plein écran (mobile) */}
        <div
          id="mobile-menu"
          className={`fixed inset-0 -z-[1] flex flex-col justify-between bg-background px-[var(--gutter)] pb-10 pt-[calc(var(--nav-h)+24px)] transition-[opacity,visibility] duration-500 md:hidden ${menuOpen ? 'visible opacity-100' : 'invisible opacity-0'}`}
        >
          <ul className="space-y-1">
            {navItems.map((item, i) => (
              <li
                key={item.path}
                className={`transition-all duration-700 [transition-timing-function:var(--ease-out)] ${menuOpen ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}
                style={{ transitionDelay: menuOpen ? `${i * 50}ms` : '0ms' }}
              >
                <Link to={item.path} className={`flex items-baseline gap-4 py-1 font-display text-[clamp(2rem,10vw,3.2rem)] font-extrabold uppercase leading-none tracking-tight [font-stretch:118%] ${isActive(item.path) ? 'text-primary' : 'text-foreground'}`}>
                  <span className="led text-sm text-foreground/40">{String(i + 1).padStart(2, '0')}</span>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="tnav-mobile-controls flex flex-wrap items-center gap-x-6 gap-y-3"><NavControls /></div>
        </div>
      </header>

      {/* ─────────────── Contenu ─────────────── */}
      <main ref={page} className="relative">{children}</main>

      {location.pathname !== '/chatbot' && <Footer />}

      {/* Indicateur de défilement minimaliste (grand écran) : un trait fin et le pourcentage */}
      <div data-scroll-hud className="pointer-events-none fixed bottom-6 left-[var(--gutter)] z-40 hidden items-center gap-3 font-mono text-[.62rem] tabular-nums text-muted-foreground opacity-0 transition-opacity duration-500 lg:flex" aria-hidden="true">
        <span className="relative h-px w-12 overflow-hidden bg-foreground/20">
          <i ref={hudBar} className="absolute inset-0 origin-left scale-x-0 bg-primary" />
        </span>
        <span ref={hudPct}>0%</span>
      </div>
    </div>
  );
};

const Layout: React.FC<LayoutProps> = ({ children }) => (
  <SmoothScroll>
    <Shell>{children}</Shell>
  </SmoothScroll>
);

export default Layout;
