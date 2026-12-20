// arenas
import voidArena from './background/void.jpg';
import forge from './background/forge.jpg';
import frost from './background/frost.jpg';
import grove from './background/grove.jpg';

// relic cards: the order is the on-chain art index (0..29)
import emberwyrm from './cards/emberwyrm.webp';
import voltfang from './cards/voltfang.webp';
import tidecaller from './cards/tidecaller.webp';
import shardback from './cards/shardback.webp';
import ashenMonk from './cards/ashen_monk.webp';
import gloomspore from './cards/gloomspore.webp';
import riftstalker from './cards/riftstalker.webp';
import ironhorn from './cards/ironhorn.webp';
import solarSeraph from './cards/solar_seraph.webp';
import frostlynx from './cards/frostlynx.webp';
import coilshade from './cards/coilshade.webp';
import cogwarden from './cards/cogwarden.webp';
import nyxowl from './cards/nyxowl.webp';
import thornqueen from './cards/thornqueen.webp';
import magmaul from './cards/magmaul.webp';
import stormkite from './cards/stormkite.webp';
import duskblade from './cards/duskblade.webp';
import hexwitch from './cards/hexwitch.webp';
import prismjinn from './cards/prismjinn.webp';
import bonepiper from './cards/bonepiper.webp';
import vaultkeeper from './cards/vaultkeeper.webp';
import neonKitsune from './cards/neon_kitsune.webp';
import deepmaw from './cards/deepmaw.webp';
import starhelm from './cards/starhelm.webp';
import glitchimp from './cards/glitchimp.webp';
import mirewalker from './cards/mirewalker.webp';
import lumenMoth from './cards/lumen_moth.webp';
import cinderFox from './cards/cinder_fox.webp';
import tombwarden from './cards/tombwarden.webp';
import riftTitan from './cards/rift_titan.webp';

// icons
import AlertIcon from './AlertIcon.jsx';

// players
import player01 from './player01.png';
import player02 from './player02.png';

// sounds
import attackSound from './sounds/attack.mp3';
import defenseSound from './sounds/defense.mp3';
import explosion from './sounds/explosion.mp3';

export const allCards = [
  emberwyrm,
  voltfang,
  tidecaller,
  shardback,
  ashenMonk,
  gloomspore,
  riftstalker,
  ironhorn,
  solarSeraph,
  frostlynx,
  coilshade,
  cogwarden,
  nyxowl,
  thornqueen,
  magmaul,
  stormkite,
  duskblade,
  hexwitch,
  prismjinn,
  bonepiper,
  vaultkeeper,
  neonKitsune,
  deepmaw,
  starhelm,
  glitchimp,
  mirewalker,
  lumenMoth,
  cinderFox,
  tombwarden,
  riftTitan,
];

// Display names, same order as allCards.
export const cardNames = [
  'Emberwyrm', 'Voltfang', 'Tidecaller', 'Shardback', 'Ashen Monk', 'Gloomspore',
  'Riftstalker', 'Ironhorn', 'Solar Seraph', 'Frostlynx', 'Coilshade', 'Cogwarden',
  'Nyxowl', 'Thornqueen', 'Magmaul', 'Stormkite', 'Duskblade', 'Hexwitch',
  'Prismjinn', 'Bonepiper', 'Vaultkeeper', 'Neon Kitsune', 'Deepmaw', 'Starhelm',
  'Glitchimp', 'Mirewalker', 'Lumen Moth', 'Cinder Fox', 'Tombwarden', 'Rift Titan',
];

export {
  AlertIcon,
  player01,
  player02,
  attackSound,
  defenseSound,
  explosion,
};

export const battlegrounds = [
  { id: 'bg-void', image: voidArena, name: 'Void Shelf' },
  { id: 'bg-forge', image: forge, name: 'Magma Forge' },
  { id: 'bg-frost', image: frost, name: 'Frost Citadel' },
  { id: 'bg-grove', image: grove, name: 'Emerald Grove' },
];

export const gameRules = [
  'Each round both fighters pick Attack or Defend at the same time.',
  'Strength A is rolled from 1 to 9 every round. Defense is D = 10 − A.',
  'Attack costs 3 mana and needs at least 3. Defend restores 3 mana. Everyone starts with 10.',
  'Attacked while attacking: you take the full strength A of your opponent.',
  'Attacked while defending: you take max(0, A − D). Both defend: no damage.',
  'Start with 25 HP, plus +3 / +6 / +10 HP from an equipped Common / Rare / Legendary relic.',
];
