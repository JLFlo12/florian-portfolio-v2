import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ToolsSection from '@/components/ToolsSection';
import HeroPlanet from '@/components/three/HeroPlanet';
import { hasWebGL } from '@/components/three/webgl';
import OrbitNav from '@/components/OrbitNav';
import Manifesto from '@/components/Manifesto';
import CreationSection from '@/components/creation/CreationSection';
import { gsap, ScrollTrigger, prefersReducedMotion, EASE } from '@/lib/motion';
import { planetState } from '@/components/three/planetState';
import { onReady } from '@/lib/ready';

const Home = () => {
  const { t } = useTranslation();
  const hero = useRef<HTMLElement>(null);
  // Satellites du menu en orbite autour de la planète : grand écran, WebGL, animations permises
  const [orbit] = useState(() => hasWebGL() && !prefersReducedMotion() && window.matchMedia('(min-width: 768px)').matches);
  // Le manifeste se lit pendant la mise en orbite (hero épinglé) ; animations réduites : à sa place, sous le hero
  const [pinned] = useState(() => !prefersReducedMotion());
  // longueur de la mise en orbite (manifeste lu pendant) : 1,7 écran (2,2 avant le resserrement de l'accueil)
  const pinEnd = () => `+=${window.innerHeight * (window.innerWidth < 768 ? 1.5 : 1.7)}`;
  const mfPin = useMemo(() => ({ trigger: hero, end: pinEnd, from: 0.14, to: 0.86 }), []);

  /* ——— Intro du hero (après l'écran de chargement) + plongée vers les outils au scroll ——— */
  useEffect(() => {
    const root = hero.current;
    if (!root || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      const chars = root.querySelectorAll('.hero-name .split-char');
      const intro = root.querySelectorAll('[data-intro]');
      gsap.set(chars, { yPercent: 115, rotationX: -80, transformPerspective: 800, transformOrigin: '50% 100%' });
      gsap.set(intro, { autoAlpha: 0, y: 26, filter: 'blur(12px)' });
      const off = onReady(() => {
        gsap.timeline({ defaults: { ease: EASE.out } })
          .to(chars, { yPercent: 0, rotationX: 0, duration: 1.5, stagger: 0.06 })
          .to(intro, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 1.1, stagger: 0.07, clearProps: 'filter' }, 0.3);
      });
      // Mise en orbite : le hero reste épinglé ; le nom s'efface en montant, le manifeste s'allume mot à mot pendant
      // que la caméra recule et monte en orbite ; à la fin, la planète n'est plus qu'un horizon en bas de l'écran,
      // exactement comme au début de la station des outils qui suit (pas de texte, pas de voile : continuité).
      const mf = root.querySelector('[data-mf]');
      if (mf) gsap.set(mf, { autoAlpha: 0, y: 40 });
      gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: root,
          start: 'top top',
          end: pinEnd,
          pin: true,
          scrub: 0.6,
          refreshPriority: 1, // calculé avant les animations placées plus bas dans la page
          invalidateOnRefresh: true,
          onUpdate: (self) => { planetState.dive = self.progress; },
        },
      })
        .to('[data-dive-ui]', { yPercent: -10, autoAlpha: 0, ease: EASE.in, duration: 0.18 }, 0)
        .to(mf, { autoAlpha: 1, y: 0, duration: 0.1, ease: EASE.out }, 0.14)
        // chaque mot du manifeste passe du flou au net en s'allumant
        .fromTo(root.querySelectorAll('[data-mf] .mf-word'), { opacity: 0.13, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.04, stagger: 0.016 }, 0.2)
        .to(mf, { autoAlpha: 0, y: -40, duration: 0.1, ease: EASE.in }, 0.76)
        // fondu enchaîné : la station est déjà là, juste derrière (même horizon) ; le hero s'efface et la découvre
        .to(root.querySelectorAll('[data-orbit-fade]'), { autoAlpha: 0, duration: 0.12, ease: EASE.inOut }, 0.88);
      ScrollTrigger.refresh();
      return off;
    }, root);
    return () => ctx.revert();
  }, []);

  const socials = [
    { href: 'mailto:f.girardot--lahogue@rt-iut.re', label: 'Email' },
    { href: 'https://github.com/JLFlo12', label: 'GitHub' },
    { href: 'https://www.linkedin.com/in/florian-girardot-lahogue-4aa367341/', label: 'LinkedIn' },
  ];

  return (
    <div>
      {/* ═══════════════ HERO + PLANÈTE 3D ═══════════════ */}
      <section ref={hero} className="relative z-[4] min-h-[100svh] overflow-hidden">
        {/* Fond opaque (la station glisse dessous pendant la fin de l'orbite), effacé au moment du fondu */}
        <div className="pointer-events-none absolute inset-0 bg-background" aria-hidden="true" data-orbit-fade />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_72%_45%,hsl(var(--primary)/.14),transparent_70%)]" aria-hidden="true" data-dive-ui />
        <div className="absolute inset-0" data-orbit-fade><HeroPlanet section={hero} orbit={orbit} /></div>
        {/* Téléphone : voile sous le texte du hero, pour qu'il reste lisible devant la planète */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-[64%] bg-gradient-to-t from-background via-background/80 to-transparent md:hidden" aria-hidden="true" data-dive-ui />
        {/* Manifeste, lu pendant la mise en orbite (au-dessus de l'horizon de la planète) */}
        {pinned && (
          <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center pb-[18svh]">
            <Manifesto pinned={mfPin} />
          </div>
        )}

        <div className="container-x pointer-events-none relative z-[2] flex min-h-[100svh] max-w-[1800px] flex-col justify-end gap-10 pb-14 pt-[calc(var(--nav-h)+36px)]" data-dive-ui>

          {/* Bas du hero : nom, rôle, bio, liens */}
          <div>
            <h1 className="hero-name display-xl text-[clamp(3.6rem,14vw,13.5rem)]" aria-label="FLORIAN GIRARDOT LAHOGUE">
              <span className="block overflow-hidden pb-[.04em]" aria-hidden="true">
                {'FLORIAN'.split('').map((c, i) => <span key={i} className="split-char">{c}</span>)}
              </span>
            </h1>
            <p className="mt-3 font-display text-[clamp(1rem,2.4vw,1.9rem)] font-normal uppercase tracking-[.32em] text-foreground/80 [font-stretch:125%] md:font-light md:text-muted-foreground" data-intro>
              Girardot Lahogue
            </p>
            <p className="mt-3 text-[clamp(1.1rem,2vw,1.6rem)] font-semibold text-foreground/85" data-intro>
              {t('home.role')}
            </p>

            {/* lieu, réseaux et projets : du texte mono, comme la navigation (pas de pastilles ni d'icônes) */}
            <div className="hero-links mt-10" data-intro>
              <p className="hero-links__place">{t('home.location')}</p>
              <div className="pointer-events-auto flex flex-wrap items-baseline gap-x-7 gap-y-2">
                {socials.map(({ href, label }) => (
                  <a key={label} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="hero-links__a">{label}</a>
                ))}
                <Link to="/projects" className="hero-links__a hero-links__a--main">{t('home.cta')} <span aria-hidden="true">→</span></Link>
              </div>
            </div>
          </div>
        </div>
        {orbit && <OrbitNav />}
      </section>

      {/* Animations réduites : pas d'épinglage, le manifeste reste à sa place, sous le hero */}
      {!pinned && <section className="section-y relative"><Manifesto /></section>}

      {/* ═══════════════ OUTILS : la station, en orbite autour de la planète du hero ═══════════════ */}
      <ToolsSection />

      {/* ═══════════════ PARCOURS, CRÉATION, PROJETS : la dernière étoile de la station dessine mon parcours, puis
          devient l'étincelle entre les mains de « La Création d'Adam » ; elles se séparent, et les projets sortent de
          l'étincelle (chacun avec la compétence qu'il montre) ═══════════════ */}
      <CreationSection />

    </div>
  );
};

export default Home;
