import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import SectionHeading from '@/components/SectionHeading';
import { useReveal } from '@/lib/motion';

/* ───────────────────────────────────────────────────────────────
   À propos, en page de magazine : une phrase d'introduction en grand, puis des lignes séparées par un filet (le nom de
   la rubrique à gauche en petit, son contenu à droite) : formation, expérience, ce que je fais, le CV. Pas de cartes,
   pas d'icônes, pas de numéros : le texte suffit. Au défilement, chaque filet se dessine, puis sa ligne apparaît.
   ─────────────────────────────────────────────────────────────── */

const About = () => {
  const { t } = useTranslation();
  const page = useRef<HTMLDivElement>(null);
  useReveal(page);

  const skills = [
    { title: t('about.networkTitle'), text: t('about.networkDescription') },
    { title: t('about.systemsTitle'), text: t('about.systemsDescription') },
    { title: t('about.cybersecurityTitle'), text: t('about.cybersecurityDescription') },
  ];

  // Intro en grand, avec le dernier mot en italique d'accent
  const introWords = t('about.intro').split(' ');

  return (
    <div ref={page} className="pb-24 pt-[calc(var(--nav-h)+56px)]">
      <section className="container-x">
        <SectionHeading as="h1" index="//" label="about" title={t('about.title')} />
        <p className="mt-14 max-w-5xl font-sans text-[clamp(1.7rem,4.2vw,3.6rem)] font-medium leading-[1.1] tracking-[-.035em] [font-stretch:108%]" data-band="0.4">
          {introWords.slice(0, -1).join(' ')}{' '}
          <span className="serif-accent">{introWords.slice(-1)}</span>
        </p>
      </section>

      <section className="container-x mt-[clamp(4rem,9vw,8rem)]">
        <div className="ab-row">
          <i className="ab-row__rule" data-rule aria-hidden="true" />
          <h2 className="ab-row__label">{t('about.educationTitle')}</h2>
          <div className="ab-row__body" data-reveal>
            <p className="ab-row__title">{t('about.educationDegree')}</p>
            <p className="ab-row__text">{t('about.educationDescription')}</p>
          </div>
        </div>

        <div className="ab-row">
          <i className="ab-row__rule" data-rule aria-hidden="true" />
          <h2 className="ab-row__label">{t('about.experienceTitle')}</h2>
          <div className="ab-row__body" data-reveal>
            <p className="ab-row__title">{t('about.internshipTitle')}</p>
            <p className="ab-row__text">{t('about.internshipDescription')}</p>
          </div>
        </div>

        <div className="ab-row">
          <i className="ab-row__rule" data-rule aria-hidden="true" />
          <h2 className="ab-row__label">{t('about.expertiseTitle')}</h2>
          <dl className="ab-row__body ab-skills" data-stagger>
            {skills.map(({ title, text }) => (
              <div key={title} className="ab-skill">
                <dt className="ab-row__title">{title}</dt>
                <dd className="ab-row__text">{text}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="ab-row">
          <i className="ab-row__rule" data-rule aria-hidden="true" />
          <h2 className="ab-row__label">{t('about.cvTitle')}</h2>
          <div className="ab-row__body ab-cv" data-reveal>
            <a href="/mon-cv.pdf" target="_blank" rel="noopener noreferrer" className="ab-cv__link">{t('about.downloadCV')} <span aria-hidden="true">↗</span></a>
            <Link to="/cv" className="ab-cv__link">{t('about.viewCV')} <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default About;
