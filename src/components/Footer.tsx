import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Github, Linkedin, Mail } from 'lucide-react';
import HandQuote from '@/components/HandQuote';
import AsciiBust from '@/components/fx/AsciiBust';
import { useLenis } from '@/components/fx/SmoothScroll';
import { fadeJump } from '@/lib/fadeJump';

/* Heure de La Réunion (UTC+4), mise à jour chaque seconde */
export const useReunionTime = () => {
  const format = () => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Indian/Reunion' }).format(new Date());
  const [time, setTime] = useState(format);
  useEffect(() => {
    const id = setInterval(() => setTime(format()), 1000);
    return () => clearInterval(id);
  }, []);
  return time;
};

export const SOCIALS = [
  { icon: Mail, label: 'Email', value: 'f.girardot--lahogue@rt-iut.re', href: 'mailto:f.girardot--lahogue@rt-iut.re' },
  { icon: Github, label: 'GitHub', value: 'github.com/JLFlo12', href: 'https://github.com/JLFlo12' },
  { icon: Linkedin, label: 'LinkedIn', value: 'linkedin.com/in/florian-girardot-lahogue-4aa367341', href: 'https://www.linkedin.com/in/florian-girardot-lahogue-4aa367341/' },
];

/* ───────────────────────────────────────────────────────────────
   Fin de page, tout entière dans la scène du buste (fx/AsciiBust) : le buste en caractères qui tourne, la
   citation écrite à la main dans le coin bas gauche, puis, minimalistes, une ligne de liens en police mono (les pages à
   gauche, les réseaux à droite) et une barre fine : la marque, l'heure de La Réunion, la langue, les mentions légales
   et le retour en haut.
   ─────────────────────────────────────────────────────────────── */
const Footer = () => {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLElement>(null);
  const lenis = useLenis();
  const time = useReunionTime();
  const fr = i18n.language === 'fr';

  const nav = [
    { path: '/projects', label: t('nav.projects') },
    { path: '/about', label: t('nav.about') },
    { path: '/contact', label: t('nav.contact') },
  ];

  // Retour en haut : fondu au noir rapide et saut direct (un défilement traverserait toutes les scènes 3D en accéléré)
  const toTop = () => fadeJump(0, lenis, { fadeIn: 0.22, hold: 0.08, fadeOut: 0.45 });
  const switchLanguage = () => { const next = fr ? 'en' : 'fr'; i18n.changeLanguage(next); document.documentElement.lang = next; };

  return (
    <footer ref={ref} className="ft">
      {/* tout le pied de page est dans la scène du buste */}
      <AsciiBust quote={<HandQuote />}>
        <div className="ft__row">
          <nav className="ft__links" aria-label={t('ui.menu')}>
            {nav.map((item) => <Link key={item.path} to={item.path} className="ft__link">{item.label}</Link>)}
          </nav>
          <div className="ft__links">
            {SOCIALS.map(({ label, href }) => (
              <a key={label} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="ft__link">{label}</a>
            ))}
          </div>
        </div>

        <div className="ft__bar">
          <p className="ft__brand">Florian.G.L <span>© {new Date().getFullYear()}</span></p>
          <p className="ft__meta">{t('home.location').split(',')[0]} · <span className="tabular-nums">{time.slice(0, 5)}</span> GMT+4</p>
          <div className="ft__actions">
            <button type="button" className="ft__link" onClick={switchLanguage} aria-label={`${t('ui.language')} : ${fr ? 'Français. Switch to English' : 'English. Passer en français'}`}>
              LANG[{fr ? 'FR' : 'EN'}]
            </button>
            <Link to="/mentions-legales" className="ft__link">{t('ui.legal')}</Link>
            <button type="button" onClick={toTop} className="ft__link">{t('ui.backTop')} ↑</button>
          </div>
        </div>
      </AsciiBust>
    </footer>
  );
};

export default Footer;
