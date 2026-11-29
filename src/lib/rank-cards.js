/**
 * Purchasable rank cards.
 *
 * Each card is a full community card rendered by `/rank` once the member owns
 * and equips it. Prices are in Titan Shards: the cheapest card starts at 500K,
 * the most expensive is capped at 5M. Adding another card is a single entry
 * here — the shop catalogue, `/rank` choices and the renderer all read this
 * list.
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
    tagline: 'Golden-hour scout above the walls, the top-tier card',
    description: 'Full community card · golden walls and scout art · the most expensive card in the shop.',
  },
];

export function rankCardByKey(key) {
  return RANK_CARDS.find((card) => card.key === key) || null;
}

/** Dropdown/choice list for `/rank card:<name>`. */
export function rankCardChoices() {
  return RANK_CARDS.map((card) => ({ name: `${card.name} · ${card.price.toLocaleString('en-US')}`, value: card.key }));
}
