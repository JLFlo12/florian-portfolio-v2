import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { armSound, sound, useSound } from '@/lib/ambient';

/* ───────────────────────────────────────────────────────────────
   Réglages de l'en-tête, en texte (comme haoqi.design) : SON[|] (le thème clair a été retiré) ; dans le menu mobile, aussi LANG[FR] et JEUX
   (sur grand écran, la langue est dans le pied de page et le dock de l'accueil, les jeux dans le pied de page).
   La valeur en cours est entre crochets ; pendant la musique, le trait de SON tourne comme un petit moteur.
   ─────────────────────────────────────────────────────────────── */

const SPIN = ['|', '/', '–', '\\'];

const SoundText = ({ label }: { label: string }) => {
  const { t } = useTranslation();
  const { wanted, playing } = useSound();
  const glyph = useRef<HTMLSpanElement>(null);
  useEffect(armSound, []);
  useEffect(() => {
    const el = glyph.current;
    if (!el) return;
    if (!playing) { el.textContent = wanted ? '·' : '–'; return; }
    let i = 0;
    const id = window.setInterval(() => { el.textContent = SPIN[i++ % SPIN.length]; }, 150);
    return () => window.clearInterval(id);
  }, [playing, wanted]);
  const title = wanted ? t('ui.soundOff') : t('ui.soundOn');
  return (
    <button type="button" className="tnav-link" data-sound-toggle onClick={sound.toggle} aria-pressed={wanted} aria-label={title} title={title}>
      {label}[<span ref={glyph} className="tnav-glyph" aria-hidden="true">–</span>]
    </button>
  );
};

const NavControls = ({ bar = false }: { bar?: boolean }) => {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  const fr = i18n.language === 'fr';
  const switchLanguage = () => {
    const next = fr ? 'en' : 'fr';
    i18n.changeLanguage(next);
    document.documentElement.lang = next;
  };
  return (
    <>
      {!bar && <button type="button" className="tnav-link" onClick={switchLanguage} aria-label={`${t('ui.language')} : ${fr ? 'Français' : 'English'}. ${fr ? 'Switch to English' : 'Passer en français'}`}>
        LANG[{fr ? 'FR' : 'EN'}]
      </button>}
      {!bar && <Link to="/games" className={`tnav-link${pathname.startsWith('/games') ? ' is-active' : ''}`} aria-label={t('ui.games')}>
        {t('nav.games')}
      </Link>}
      <SoundText label={fr ? 'SON' : 'SOUND'} />
    </>
  );
};

export default NavControls;
