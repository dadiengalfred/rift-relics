import React from 'react';
import { useNavigate } from 'react-router-dom';

import Alert from './Alert';
import Card from './Card';
import { Mark } from './Icons';
import { useGlobalContext } from '../context';

// The three rarities a win can reveal, shown as they would sit on a collector's shelf.
const SHELF = [
  { art: 0, rarity: 'Common', bonus: '+3 HP' },
  { art: 8, rarity: 'Rare', bonus: '+6 HP' },
  { art: 20, rarity: 'Legendary', bonus: '+10 HP' },
];

const RelicShelf = () => (
  <figure className="hidden lg:block" aria-label="Card rarities">
    <div className="flex items-end justify-center gap-6">
      {SHELF.map((s, i) => (
        <div key={s.art} className={i === 1 ? '-translate-y-6' : ''}>
          <Card art={s.art} compact />
          <figcaption className="mt-4 flex items-baseline justify-between border-t-[3px] border-ink pt-2 w-[180px]">
            <span className={`font-display font-bold uppercase text-lg ${s.rarity === 'Legendary' ? 'text-ember-deep' : 'text-ink'}`}>
              {s.rarity}
            </span>
            <span className="figure text-ink-2">{s.bonus}</span>
          </figcaption>
        </div>
      ))}
    </div>
  </figure>
);

const PageHOC = (Component, title, description, { wide = false } = {}) => () => {
  const { showAlert, contract, gameData } = useGlobalContext();
  const navigate = useNavigate();

  return (
    <div className="relative min-h-screen bg-ash cast-grain text-ink font-body flex flex-col">
      {showAlert?.status && <Alert type={showAlert.type} message={showAlert.message} />}

      <header className="w-full border-b-[3px] border-ink">
        <div className="max-w-[1240px] mx-auto px-6 sm:px-10 h-16 flex items-center justify-between">
          <button
            type="button"
            className="flex items-center gap-3"
            onClick={() => navigate(contract && gameData.players.length ? '/create-battle' : '/')}
          >
            <Mark className="w-8 h-8" />
            <span className="font-display font-bold uppercase text-2xl leading-none">Rift Relics</span>
          </button>
        </div>
      </header>

      <main
        className={`flex-1 w-full max-w-[1240px] mx-auto px-6 sm:px-10 py-8 grid gap-12 ${
          wide ? 'content-start' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center'
        }`}
      >
        <section className="min-w-0">
          <h1 className="font-display font-bold uppercase text-ink text-5xl sm:text-[4.25rem] leading-[1.02] [overflow-wrap:break-word]">
            {title}
          </h1>
          <p className="text-xl text-ink-2 mt-4 mb-6 max-w-[38ch]">{description}</p>
          <Component />
        </section>
        {!wide && <RelicShelf />}
      </main>

      <footer className="w-full max-w-[1240px] mx-auto px-6 sm:px-10 pb-6 text-sm text-ink-2">
        Runs on Solana devnet with MagicBlock Ephemeral Rollups, VRF, the price oracle and a private TEE.
      </footer>
    </div>
  );
};

export default PageHOC;
