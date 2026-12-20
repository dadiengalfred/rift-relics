import React from 'react';
import Tilt from 'react-parallax-tilt';

import { allCards, cardNames } from '../assets';
import { SwordIcon, ShieldIcon } from './Icons';

const randomArt = () => Math.floor(Math.random() * allCards.length);
const art1 = randomArt();
const art2 = (art1 + 1 + Math.floor(Math.random() * (allCards.length - 1))) % allCards.length;

const Stat = ({ Icon, value, label, side }) => (
  <div
    className={`absolute top-2 ${side} flex items-center gap-1 bg-ink text-plate-ink pl-1.5 pr-2 py-0.5`}
    title={label}
  >
    <Icon className="w-4 h-4" />
    <span className="figure font-semibold text-lg leading-none">{value}</span>
  </div>
);

// One card for the whole game: the artwork is the only picture, cast in an ink frame,
// and every piece of text sits in its own slot so nothing can run into anything else.
const Card = ({ card, title, restStyles = '', cardRef, playerTwo, art, compact }) => {
  const index = art ?? (playerTwo ? art2 : art1);
  const name = cardNames[index];
  const size = compact ? 'w-[180px] h-[232px]' : 'sm:w-[250px] w-[210px] sm:h-[322px] h-[270px]';

  const body = (
    <div
      ref={cardRef}
      className={`relative ${size} overflow-hidden bg-ink border-[3px] border-ink shadow-cast z-0 ${restStyles}`}
    >
      <img src={allCards[index]} alt={name} className="absolute inset-0 w-full h-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-ink via-ink/80 to-transparent" />

      {card && <Stat Icon={SwordIcon} value={card.att} label="Attack" side="left-2" />}
      {card && <Stat Icon={ShieldIcon} value={card.def} label="Defense" side="right-2" />}

      <div className="absolute inset-x-0 bottom-0 px-3 pb-3 text-center">
        {title ? (
          <>
            <p className="font-body font-medium text-xs text-plate-ink/75 truncate">{name}</p>
            <p className="font-display font-bold uppercase sm:text-[26px] text-[22px] leading-tight text-plate-ink truncate">
              {title}
            </p>
          </>
        ) : (
          <p className="font-display font-bold uppercase text-xl leading-tight text-plate-ink truncate">{name}</p>
        )}
      </div>
    </div>
  );

  return compact ? body : <Tilt tiltMaxAngleX={6} tiltMaxAngleY={6}>{body}</Tilt>;
};

export default Card;
