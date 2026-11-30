import React, { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DinoRunner from '@/components/games/DinoRunner';
import FlappyBird from '@/components/games/FlappyBird';
import SnakeGame from '@/components/games/SnakeGame';
import GuessBuilding from '@/components/games/GuessBuilding';
import TowerCrane from '@/components/games/TowerCrane';
import EventHorizon from '@/components/games/EventHorizon';
import SectionHeading from '@/components/SectionHeading';
import SpaceDrift from '@/components/fx/SpaceDrift';
import { gsap, prefersReducedMotion, useReveal } from '@/lib/motion';

interface GameCard {
  id: string;
  available: boolean;
}

// Noms et descriptions traduits dans i18n (games.list.<id>)
const games: GameCard[] = [
  { id: 'dino', available: true },
  { id: 'flappy', available: true },
  { id: 'snake', available: true },
  { id: 'guess-building', available: true },
  { id: 'tower-crane', available: true },
  { id: 'event-horizon', available: true },
];

const Games = () => {
  const { t } = useTranslation();
  const [activeGame, setActiveGame] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useReveal(page, [activeGame]);

  // Transition douce entre le menu et un jeu
  useLayoutEffect(() => {
    if (!stage.current || prefersReducedMotion()) return;
    gsap.fromTo(stage.current, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'expo.out', clearProps: 'transform' });
  }, [activeGame]);

  const renderGame = () => {
    const onBack = () => setActiveGame(null);
    const components: Record<string, React.ReactNode> = {
      dino: <DinoRunner onBack={onBack} />,
      flappy: <FlappyBird onBack={onBack} />,
      snake: <SnakeGame onBack={onBack} />,
      'guess-building': <GuessBuilding onBack={onBack} />,
      'tower-crane': <TowerCrane onBack={onBack} />,
      'event-horizon': <EventHorizon onBack={onBack} />,
    };
    const game = games.find((g) => g.id === activeGame);
    if (!game || !components[game.id]) return null;
    return (
      <div className="flex w-full flex-col items-center">
        <p className="eyebrow">
          <span className="eyebrow__index">{String(games.indexOf(game) + 1).padStart(2, '0')}</span>
        </p>
        <h2 className="mb-10 mt-4 text-center font-display text-[clamp(2rem,5vw,3.6rem)] font-black uppercase leading-none tracking-[-.04em] [font-stretch:125%]">
          {t(`games.list.${game.id}.name`)}
        </h2>
        {components[game.id]}
      </div>
    );
  };

  return (
    <div ref={page} className="relative overflow-x-clip pb-24 pt-[calc(var(--nav-h)+56px)]">
      {/* Le ciel de l'accueil : un champ d'étoiles discret qui dérive (à la place de l'ancien cerisier) */}
      <SpaceDrift zone={page} astronaut={false} />
      <div className="container-x relative z-[1]">
        <div ref={stage}>
          {activeGame ? (
            renderGame()
          ) : (
            <>
              <SectionHeading as="h1" index="//" label="games" title={t('games.title')} lede={t('games.subtitle')} />

              {/* la liste des jeux, en index de magazine : le nom en grand, une phrase, « Jouer » ; une ligne par jeu */}
              <ul className="gm-list" data-stagger>
                {games.map((game) => (
                  <li key={game.id}>
                    <button type="button" className="gm-row" disabled={!game.available} onClick={() => setActiveGame(game.id)}>
                      <span className="gm-row__name">{t(`games.list.${game.id}.name`)}</span>
                      <span className="gm-row__text">{t(`games.list.${game.id}.text`)}</span>
                      <span className="gm-row__go">{game.available ? <>{t('games.play')} <span aria-hidden="true">→</span></> : t('games.soon')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Games;
