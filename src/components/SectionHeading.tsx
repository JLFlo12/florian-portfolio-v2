import React from 'react';
import { AccentTitle } from '@/lib/motion';

interface SectionHeadingProps {
  index: string;          // "01", "02"… (affiché en chiffres LED)
  label?: string;         // ancien surtitre (plus affiché)
  title: string;          // titre (premier mot en italique à empattements)
  lede?: React.ReactNode; // texte d'introduction à droite
  as?: 'h1' | 'h2';
  id?: string;
  children?: React.ReactNode;
}

/* En-tête de section commun : numéro de section (s'il y en a un), grand titre en capitales (le même traitement que
   les titres de l'accueil), intro. Ils apparaissent l'un après l'autre derrière la bande de couleur.
   label : ancien surtitre façon chemin de terminal, plus affiché (gardé pour ne pas casser les appels). */
const SectionHeading = ({ index, title, lede, as = 'h2', id, children }: SectionHeadingProps) => {
  const numbered = /^\d+$/.test(index);
  return (
    <header className="relative z-[1] flex flex-wrap items-end justify-between gap-x-14 gap-y-6">
      <div className="min-w-0">
        {numbered && (
          <p className="eyebrow" data-band>
            <span className="eyebrow__index">{index}</span>
          </p>
        )}
        <AccentTitle text={title} as={as} id={id} band={0.12} serifWords={0} className={`title-xl ${numbered ? 'mt-5' : ''} ${as === 'h1' ? '!text-[clamp(3rem,9vw,8.5rem)]' : ''}`} />
      </div>
      {(lede || children) && (
        <div className="max-w-md border-l border-primary/35 pl-5 text-muted-foreground text-base lg:text-lg">
          {lede && <div data-band="0.35">{lede}</div>}
          {children && <div data-reveal>{children}</div>}
        </div>
      )}
    </header>
  );
};

export default SectionHeading;
