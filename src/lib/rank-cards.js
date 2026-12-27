/**
 * Purchasable rank cards.
 *
 * Each card is a full community card rendered by `/rank` once the member owns
 * and equips it. Prices are in Titan Shards: the cheapest card starts at 500K,
 * the classic cards go up to 5M, and the ten premium cards run from 6M to 25M.
 * Adding another card is a single entry here — the shop catalogue, `/rank`
 * choices and the renderer all read this list.
 *
 * `art` is the 1600×900 background (no baked-in text) drawn under the live
 * stats, so every number on the card is always the member's real number.
 */
export const RANK_CARDS = [
  {
    key: 'silver_fang',
    name: 'Silver Fang',
    price: 500_000,
    rarity: 'epic',
    accent: '#c9d2dd',
    accentSoft: 'rgba(201, 210, 221, 0.20)',
    art: 'assets/rank/cards/silver-fang.jpg',
    tagline: 'Monochrome silver samurai under a cold moon',
    description: 'Full community card · silver samurai art · live cash, shards, rank and stats.',
  },
  {
    key: 'crimson_moon',
    name: 'Crimson Moon',
    price: 1_500_000,
    rarity: 'legendary',
    accent: '#ff4d4d',
    accentSoft: 'rgba(255, 77, 77, 0.20)',
    art: 'assets/rank/cards/crimson-moon.jpg',
    tagline: 'Crimson samurai under a blood moon',
    description: 'Full community card · crimson samurai art · live cash, shards, rank and stats.',
  },
  {
    key: 'gilded_walls',
    name: 'Gilded Walls',
    price: 5_000_000,
    rarity: 'mythic',
    accent: '#d4af37',
    accentSoft: 'rgba(212, 175, 55, 0.20)',
    art: 'assets/rank/cards/gilded-walls.jpg',
    tagline: 'Golden-hour scout above the walls, the classic top-tier card',
    description: 'Full community card · golden walls and scout art · the classic top-tier card.',
  },
  {
    key: 'bubble_gum',
    name: 'Bubble Gum',
    price: 6_000_000,
    rarity: 'legendary',
    accent: '#ff9ed0',
    accentSoft: 'rgba(255, 158, 208, 0.20)',
    art: 'assets/rank/cards/bubble-gum.jpg',
    tagline: 'Pastel pink bubbles, clouds and ribbons',
    description: 'Full community card · pastel bubble art · live cash, shards, rank and stats.',
  },
  {
    key: 'sakura_dream',
    name: 'Sakura Dream',
    price: 7_000_000,
    rarity: 'legendary',
    accent: '#ff9ec7',
    accentSoft: 'rgba(255, 158, 199, 0.20)',
    art: 'assets/rank/cards/sakura-dream.jpg',
    tagline: 'Cherry blossoms under a pink sunset',
    description: 'Full community card · sakura and pagoda art · live cash, shards, rank and stats.',
  },
  {
    key: 'neon_samurai',
    name: 'Neon Samurai',
    price: 8_000_000,
    rarity: 'legendary',
    accent: '#ff4fd8',
    accentSoft: 'rgba(255, 79, 216, 0.20)',
    art: 'assets/rank/cards/neon-samurai.jpg',
    tagline: 'Neon skyline and a glowing katana in the rain',
    description: 'Full community card · cyberpunk samurai art · live cash, shards, rank and stats.',
  },
  {
    key: 'emerald_dragon',
    name: 'Emerald Dragon',
    price: 9_000_000,
    rarity: 'legendary',
    accent: '#3ddc84',
    accentSoft: 'rgba(61, 220, 132, 0.20)',
    art: 'assets/rank/cards/emerald-dragon.jpg',
    tagline: 'Emerald dragon in a misty forest',
    description: 'Full community card · emerald dragon art · live cash, shards, rank and stats.',
  },
  {
    key: 'frost_throne',
    name: 'Frost Throne',
    price: 10_000_000,
    rarity: 'mythic',
    accent: '#7fd8ff',
    accentSoft: 'rgba(127, 216, 255, 0.20)',
    art: 'assets/rank/cards/frost-throne.jpg',
    tagline: 'Frozen palace under the aurora',
    description: 'Full community card · ice palace art · live cash, shards, rank and stats.',
  },
  {
    key: 'solar_phoenix',
    name: 'Solar Phoenix',
    price: 12_000_000,
    rarity: 'mythic',
    accent: '#ff8a3d',
    accentSoft: 'rgba(255, 138, 61, 0.20)',
    art: 'assets/rank/cards/solar-phoenix.jpg',
    tagline: 'Golden phoenix rising in the sun',
    description: 'Full community card · solar phoenix art · live cash, shards, rank and stats.',
  },
  {
    key: 'abyss_kraken',
    name: 'Abyss Kraken',
    price: 15_000_000,
    rarity: 'mythic',
    accent: '#b07cff',
    accentSoft: 'rgba(176, 124, 255, 0.20)',
    art: 'assets/rank/cards/abyss-kraken.jpg',
    tagline: 'Giant kraken under a storm moon',
    description: 'Full community card · deep sea kraken art · live cash, shards, rank and stats.',
  },
  {
    key: 'royal_peacock',
    name: 'Royal Peacock',
    price: 18_000_000,
    rarity: 'mythic',
    accent: '#2fd6c8',
    accentSoft: 'rgba(47, 214, 200, 0.20)',
    art: 'assets/rank/cards/royal-peacock.jpg',
    tagline: 'Golden palace and a fan of peacock feathers',
    description: 'Full community card · royal peacock art · live cash, shards, rank and stats.',
  },
  {
    key: 'starlight_seraph',
    name: 'Starlight Seraph',
    price: 22_000_000,
    rarity: 'mythic',
    accent: '#ffd76a',
    accentSoft: 'rgba(255, 215, 106, 0.20)',
    art: 'assets/rank/cards/starlight-seraph.jpg',
    tagline: 'Golden wings under a halo of stars',
    description: 'Full community card · starlight seraph art · live cash, shards, rank and stats.',
  },
  {
    key: 'celestial_galaxy',
    name: 'Celestial Galaxy',
    price: 25_000_000,
    rarity: 'mythic',
    accent: '#c08cff',
    accentSoft: 'rgba(192, 140, 255, 0.20)',
    art: 'assets/rank/cards/celestial-galaxy.jpg',
    tagline: 'Galaxies, planets and a star goddess',
    description: 'Full community card · celestial galaxy art · the most expensive card in the shop.',
  },
];

export const BOOSTER_RANK_CARD = {
  key: 'nitro_nebula',
  name: 'Nitro Nebula',
  price: 0,
  rarity: 'booster exclusive',
  accent: '#F47FFF',
  accentSoft: 'rgba(244, 127, 255, 0.24)',
  art: 'assets/rank/cards/celestial-galaxy.jpg',
  tagline: 'Booster exclusive · cosmic purple and Nitro pink',
  description: 'Booster exclusive cosmic purple and Nitro pink card.',
};

export function rankCardByKey(key) {
  return key === BOOSTER_RANK_CARD.key ? BOOSTER_RANK_CARD : RANK_CARDS.find((card) => card.key === key) || null;
}

/** Dropdown/choice list for `/rank card:<name>`. */
export function rankCardChoices() {
  return [
    ...RANK_CARDS.map((card) => ({ name: `${card.name} · ${card.price.toLocaleString('en-US')}`, value: card.key })),
    { name: '💎 Nitro Nebula · Booster exclusive', value: BOOSTER_RANK_CARD.key },
  ];
}
