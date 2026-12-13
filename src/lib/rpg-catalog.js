/**
 * RPG item catalogue.
 *
 * Catalogue prices are game design, not AOTR build data. Build statistics stay
 * in builds-data.js and are never sourced from here.
 */
import { RANK_CARDS } from './rank-cards.js';

export const RARITIES = {
  common: { key: 'common', label: 'Common', emoji: '⚪', color: 0x95a5a6, weight: 40 },
  uncommon: { key: 'uncommon', label: 'Uncommon', emoji: '🟢', color: 0x57f287, weight: 25 },
  rare: { key: 'rare', label: 'Rare', emoji: '🔵', color: 0x3498db, weight: 18 },
  epic: { key: 'epic', label: 'Epic', emoji: '🟣', color: 0x9b59b6, weight: 10 },
  legendary: { key: 'legendary', label: 'Legendary', emoji: '🟠', color: 0xf39c12, weight: 5 },
  mythic: { key: 'mythic', label: 'Mythic', emoji: '🔴', color: 0xe74c3c, weight: 2 },
};

export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

const PRICE_MULTIPLIERS = {
  roles: 3,
  equipment: 3,
  cigarettes: 2,
  apartments: 2,
  buildings: 2,
  jets: 2,
  yachts: 2,
  infrastructure: 2,
  cards: 2,
  rankcards: 1,
  troll: 1,
};

export function priceMultiplier(category) {
  return PRICE_MULTIPLIERS[category] || 1;
}

export function applyPrice(item) {
  if (!item) return item;
  const multiplier = priceMultiplier(item.category);
  if (multiplier === 1) return item;
  return { ...item, price: Math.round((item.price || 0) * multiplier) };
}

export const SHOP_CATEGORIES = [
  { key: 'rankcards', label: 'Rank cards', emoji: '🎴', blurb: 'Full community cards for /rank — equipped on purchase' },
  { key: 'roles', label: 'Collectible roles', emoji: '🎭', blurb: 'Role cards you can equip after purchase' },
  { key: 'equipment', label: 'RPG equipment', emoji: '⚔️', blurb: 'Swords, helmets, armor, boots and rings' },
  { key: 'cigarettes', label: 'Cigarettes & lighters', emoji: '🚬', blurb: 'Small collectible consumables' },
  { key: 'apartments', label: 'Apartments', emoji: '🏠', blurb: 'A place to call home' },
  { key: 'buildings', label: 'Buildings', emoji: '🏢', blurb: 'Business and support buildings' },
  { key: 'jets', label: 'Jets', emoji: '✈️', blurb: 'Private air transport' },
  { key: 'yachts', label: 'Yachts', emoji: '🛥️', blurb: 'Ships for the truly ambitious' },
  { key: 'infrastructure', label: 'Infrastructure', emoji: '🏗️', blurb: 'Airports, oil platforms and utilities' },
  { key: 'troll', label: 'Troll commands', emoji: '🎭', blurb: 'Buy 10-minute troll commands (UwU, lisp, shake locks)' },
  { key: 'boosts', label: 'Boosts', emoji: '⚡', blurb: 'XP and Titan Shard boosts for a limited time' },
  { key: 'artifacts', label: 'Duel artifacts', emoji: '🏺', blurb: 'Legendary and mythic relics that add power in duels' },
];

const CATEGORY_EMOJI = {
  rankcards: '🎴',
  roles: '🎭',
  equipment: '⚔️',
  cigarettes: '🚬',
  apartments: '🏠',
  buildings: '🏢',
  jets: '✈️',
  yachts: '🛥️',
  infrastructure: '🏗️',
  troll: '🤡',
  boosts: '⚡',
  cards: '🃏',
  relics: '💎',
  artifacts: '🏺',
};

const ITEM_EMOJI_OVERRIDES = {
  'cigarettes:zippo': '🔥',
  'cigarettes:brass': '🔥',
  'apartments:dorm': '🛏️',
  'apartments:trost': '🏠',
  'apartments:stohess': '🏙️',
  'apartments:mitras': '🏰',
  'apartments:penthouse': '🏙️',
  'buildings:depot': '📦',
  'buildings:yard': '🥋',
  'buildings:smithy': '🔨',
  'buildings:distillery': '🍺',
  'buildings:hall': '🏛️',
  'jets:cargo': '📦',
  'jets:scoutjet': '🛩️',
  'jets:founderjet': '🛫',
  'yachts:cruiser': '🛥️',
  'yachts:oceanic': '⛵',
  'yachts:superyacht': '🛳️',
  'infrastructure:airport': '🛫',
  'infrastructure:oil': '🛢️',
  'infrastructure:rail': '🚆',
  'infrastructure:port': '⚓',
  'infrastructure:grid': '⚡',
  'cards:bronze': '🥉',
  'cards:silver': '🥈',
  'cards:gold': '🥇',
  'cards:platinum': '💎',
  'troll:uwu': '🐱',
  'troll:lisp': '🐍',
  'troll:shake': '🫨',
};

const role = (key, name, price, rarity, description, color = 0x5865f2) => ({
  key: `role:${key}`,
  category: 'roles',
  type: 'role',
  name,
  price,
  rarity,
  description,
  emoji: ITEM_EMOJI_OVERRIDES[`roles:${key}`] || CATEGORY_EMOJI.roles,
  roleColor: color,
  unique: true,
});

export const ROLE_ITEMS = [
  role('cadet', 'Survey Corps Cadet', 800, 'common', 'A fresh recruit with something to prove.', 0x95a5a6),
  role('garrison', 'Garrison Recruit', 900, 'common', 'Wall duty, long shifts and a sturdy cape.', 0x7f8c8d),
  role('vanguard', 'Vanguard Runner', 1200, 'common', 'First through the gate and last to complain about it.', 0x6c7a89),
  role('quartermaster', 'Quartermaster', 1400, 'common', 'Every blade and every ration passes through these hands.', 0x808b96),
  role('guard', 'Wall Guard', 1600, 'uncommon', 'The wall is only as strong as the people on it.', 0x27ae60),
  role('scout', 'Scout Runner', 1800, 'uncommon', 'Fast enough to carry a message across the district.', 0x2ecc71),
  role('medic', 'Field Medic', 2200, 'uncommon', 'Steady hands, clean bandages and no questions.', 0x1abc9c),
  role('engineer', 'Gear Engineer', 2600, 'uncommon', 'Gas lines, grappling hooks and a well-kept workshop.', 0x16a085),
  role('specialist', 'ODM Specialist', 4200, 'rare', 'Precision gear work and clean kills.', 0x3498db),
  role('scars', 'Titan Scars', 5000, 'rare', 'A survivor’s mark, worn with pride.', 0x2980b9),
  role('sniper', 'Survey Sniper', 6000, 'rare', 'One breath, one shot, one less Titan.', 0x2471a3),
  role('captain', 'Survey Captain', 8000, 'rare', 'Leads from the front and counts everyone home.', 0x1f618d),
  role('ackerman', 'Ackerman Bloodline', 9500, 'epic', 'A name that carries its own gravity.', 0x9b59b6),
  role('female', 'Female Titan Crest', 11000, 'epic', 'A crystalline crest for the relentless.', 0x8e44ad),
  role('beast', 'Beast Titan Mark', 14000, 'epic', 'A shadow that throws more than it should.', 0xaf7ac5),
  role('armored', 'Armored Titan Plate', 16000, 'epic', 'Built to take the hit and keep walking.', 0x7d3c98),
  role('founder', 'Founding Titan Sigil', 24000, 'legendary', 'The mark of someone who changes the board.', 0xf39c12),
  role('colossal', 'Colossal Ember', 26000, 'legendary', 'Warmth that arrives before the thunder.', 0xe67e22),
  role('warhammer', 'War Hammer Titan', 42000, 'legendary', 'A weapon that answers only to its bearer.', 0xd68910),
  role('ymir', 'Ymir’s Chosen', 60000, 'mythic', 'A rare title for a rare member.', 0xe74c3c),
  role('paths', 'Keeper of the Paths', 75000, 'mythic', 'The rarest collectible role in the catalogue.', 0xc0392b),
  role('rumbling', 'The Rumbling', 95000, 'legendary', 'The ground shakes when this name is spoken.', 0xb9770e),
  role('titanlord', 'Titan Lord', 120000, 'mythic', 'A ruler of titans, feared across the walls.', 0xb03a2e),
  role('paths_heir', 'Heir of the Paths', 150000, 'mythic', 'The founder’s bloodline, reborn in you.', 0x6c3483),
];

const item = (key, category, name, price, rarity, description, extra = {}) => ({
  key: `${category}:${key}`,
  category,
  type: 'collectible',
  name,
  price,
  rarity,
  description,
  emoji: ITEM_EMOJI_OVERRIDES[`${category}:${key}`] || CATEGORY_EMOJI[category] || '📦',
  ...extra,
});

const OTHER_ITEMS = [
  item('marlboro', 'cigarettes', 'Marlboro Red Pack', 120, 'common', 'A sealed pack. Purely a collectible.'),
  item('lucky', 'cigarettes', 'Lucky Strike Pack', 140, 'common', 'The pack with the target on it.'),
  item('camel', 'cigarettes', 'Camel Pack', 150, 'uncommon', 'A smooth classic for the collection.'),
  item('zippo', 'cigarettes', 'Zippo Lighter', 400, 'rare', 'Brass, engraved, and reliably lit.'),
  item('brass', 'cigarettes', 'Brass Lighter', 650, 'epic', 'A heavier lighter with a polished finish.'),

  item('dorm', 'apartments', 'Cadet Dorm', 1200, 'common', 'A bunk, a locker and a window.', { unique: true }),
  item('trost', 'apartments', 'Trost Studio', 3500, 'uncommon', 'Small, central and surprisingly quiet.', { unique: true }),
  item('stohess', 'apartments', 'Stohess Loft', 8000, 'rare', 'High ceilings and a view of the inner wall.', { unique: true }),
  item('mitras', 'apartments', 'Mitras Suite', 18000, 'epic', 'Address required for the right invitations.', { unique: true }),
  item('penthouse', 'apartments', 'Paradis Penthouse', 45000, 'legendary', 'The top floor, in every sense.', { unique: true }),

  item('depot', 'buildings', 'Supply Depot', 6000, 'uncommon', 'Keeps the shelves full and the ledgers tidy.', { unique: true }),
  item('yard', 'buildings', 'Training Yard', 9000, 'rare', 'Where cadets learn to fall correctly.', { unique: true }),
  item('smithy', 'buildings', 'Blacksmith', 14000, 'rare', 'Blades, buckles and replacement parts.', { unique: true }),
  item('distillery', 'buildings', 'Distillery', 22000, 'epic', 'A profitable smell.', { unique: true }),
  item('hall', 'buildings', 'Trade Hall', 38000, 'legendary', 'Every deal in the district passes through here.', { unique: true }),

  item('cargo', 'jets', 'Survey Cargo Plane', 30000, 'rare', 'Slow, loud and impossible to miss.', { unique: true }),
  item('scoutjet', 'jets', 'Scout Jet', 60000, 'epic', 'Fast transport with room for the essentials.', { unique: true }),
  item('founderjet', 'jets', 'Founder’s Private Jet', 150000, 'mythic', 'A bespoke aircraft with a very large tail fin.', { unique: true }),

  item('cruiser', 'yachts', 'Harbor Cruiser', 25000, 'rare', 'A sensible boat with a sensible name.', { unique: true }),
  item('oceanic', 'yachts', 'Oceanic Yacht', 70000, 'epic', 'Built for long weekends and longer guest lists.', { unique: true }),
  item('superyacht', 'yachts', 'Founder’s Superyacht', 180000, 'mythic', 'The harbour has never seen anything like it.', { unique: true }),

  item('airport', 'infrastructure', 'District Airport', 120000, 'legendary', 'Runways, towers and a permanent queue.', { unique: true }),
  item('oil', 'infrastructure', 'Oil Platform', 160000, 'legendary', 'A very expensive silhouette on the horizon.', { unique: true }),
  item('rail', 'infrastructure', 'Rail Hub', 90000, 'epic', 'Everything moves faster when the trains run.', { unique: true }),
  item('port', 'infrastructure', 'Deepwater Port', 110000, 'legendary', 'Cranes by day, floodlights by night.', { unique: true }),
  item('grid', 'infrastructure', 'Power Grid', 140000, 'epic', 'Keep the lights on and the economy moving.', { unique: true }),
];

export const WARD_ITEM = {
  key: 'equipment:ward',
  category: 'equipment',
  type: 'ward',
  name: 'Titan Ward',
  price: 1200,
  rarity: 'rare',
  description: 'Protects your wallet from robbery for 24 hours after purchase.',
  effect: '24h robbery protection',
  emoji: '🛡️',
};

export const CARD_ITEMS = [
  item('bronze', 'cards', 'Bronze Rank Card', 500, 'common', 'A tradeable rank card.'),
  item('silver', 'cards', 'Silver Rank Card', 1800, 'uncommon', 'A tradeable rank card.'),
  item('gold', 'cards', 'Gold Rank Card', 7000, 'rare', 'A tradeable rank card.'),
  item('platinum', 'cards', 'Platinum Rank Card', 26000, 'epic', 'A tradeable rank card.'),
];

// Rank cards are the big community cards: buying one equips it for /rank.
// The catalogue is generated from rank-cards.js so new art is one entry there.
const RANK_CARD_EMOJI = {
  silver_fang: '🐺',
  crimson_moon: '🌙',
  gilded_walls: '🏰',
};

export const RANK_CARD_ITEMS = RANK_CARDS.map((card) => ({
  key: `rankcard:${card.key}`,
  cardKey: card.key,
  category: 'rankcards',
  type: 'rankcard',
  name: card.name,
  price: card.price || 0,
  rarity: card.rarity,
  description: card.description,
  effect: card.tagline,
  emoji: RANK_CARD_EMOJI[card.key] || CATEGORY_EMOJI.rankcards,
  unique: true,
}));

export const TROLL_ITEMS = [
  item('uwu', 'troll', 'UwU Lock (10 min)', 500000, 'epic', 'Lock a member into UwU speech for 10 minutes.'),
  item('lisp', 'troll', 'Lisp Lock (10 min)', 430000, 'rare', 'Lock a member into lisp speech for 10 minutes.'),
  item('shake', 'troll', 'Shake Lock (10 min)', 800000, 'legendary', 'Lock a member into shaky text for 10 minutes.'),
];

/**
 * Titan relics are earned from the bestiary, not sold in the shop. They live in
 * the catalogue so inventory helpers can validate them; the category is absent
 * from SHOP_CATEGORIES, so /shop never lists them.
 */
const RELIC_ITEMS = [
  ['female', 'Female Titan Shard', 120],
  ['armored', 'Armored Titan Plate', 150],
  ['colossal', 'Colossal Ember', 200],
  ['beast', 'Beast Titan Claw', 180],
  ['warhammer', 'War Hammer Fragment', 220],
].map(([key, name, duelPower]) => ({
  ...item(`relic_${key}`, 'relics', name, 0, 'legendary', 'A relic recovered from a titan encounter.', {
    duelPower,
    effect: `+${duelPower} duel power`,
  }),
  key: `relics:${key}`,
}));

/**
 * Duel artifacts are legendary and mythic collectibles sold in the shop. Each
 * one adds a fixed amount of power to its owner in `/character duel`.
 */
export const ARTIFACT_ITEMS = [
  ['odm_rig', 'ODM Prototype Rig', 60000, 'legendary', 160, 'An early ODM frame that still answers faster than most modern rigs.'],
  ['thunder_spear', 'Thunder Spear Cache', 75000, 'legendary', 200, 'A full rack of thunder spears, kept dry and ready.'],
  ['hardening_vial', 'Hardening Vial', 90000, 'legendary', 240, 'A single dose of Titan hardening, sealed in crystal.'],
  ['wings_banner', 'Wings of Freedom Banner', 105000, 'legendary', 280, 'The old banner, carried through every lost wall.'],
  ['crystal_blade', 'Crystal Blade', 130000, 'legendary', 320, 'A blade that never needs sharpening.'],
  ['founding_crown', 'Founding Crown', 180000, 'mythic', 500, 'A crown that remembers every path it has crossed.'],
  ['colossal_heart', 'Colossal Heart', 220000, 'mythic', 600, 'A core of heat and steam that never cools.'],
  ['paths_key', 'Key to the Paths', 280000, 'mythic', 750, 'The key that opens the roads between all Eldians.'],
  ['rumbling_horn', 'Horn of the Rumbling', 350000, 'mythic', 900, 'Blow it and the ground answers.'],
].map(([key, name, price, rarity, duelPower, description]) => item(key, 'artifacts', name, price, rarity, description, {
  duelPower,
  effect: `+${duelPower} duel power`,
  unique: true,
}));

const BOOST_PERCENTS = [10, 40, 100, 400];
const BOOST_DURATIONS = [
  { key: '30m', label: '30 minutes', seconds: 1800 },
  { key: '1h', label: '1 hour', seconds: 3600 },
  { key: '1d', label: '1 day', seconds: 86400 },
];

function boostRarity(percent) {
  if (percent >= 400) return 'legendary';
  if (percent >= 100) return 'rare';
  if (percent >= 40) return 'uncommon';
  return 'common';
}

export const BOOST_ITEMS = [];
for (const type of ['xp', 'gold']) {
  for (const percent of BOOST_PERCENTS) {
    for (const duration of BOOST_DURATIONS) {
      const emoji = type === 'xp' ? '⚡' : '💰';
      const labelType = type === 'xp' ? 'XP' : 'Shard';
      const key = `${type}_${percent}_${duration.key}`;
      const price = Math.max(100, Math.round(100 * (percent / 10) * (duration.seconds / 1800) * (type === 'gold' ? 1.2 : 1)));
      BOOST_ITEMS.push(item(key, 'boosts', `${emoji} ${labelType} Boost +${percent}% (${duration.label})`, price, boostRarity(percent), `+${percent}% ${labelType.toLowerCase()} for ${duration.label}.`, { type: 'boost', boostType: type, percent, seconds: duration.seconds, effect: `+${percent}% ${labelType.toLowerCase()} for ${duration.label}`, emoji }));
    }
  }
}

export const CATALOG = Object.fromEntries(
  [...RANK_CARD_ITEMS, ...ROLE_ITEMS, ...OTHER_ITEMS, ...CARD_ITEMS, ...TROLL_ITEMS, WARD_ITEM, ...RELIC_ITEMS, ...ARTIFACT_ITEMS, ...BOOST_ITEMS].map((entry) => [entry.key, entry]),
);

export const GEAR_KINDS = {
  sword: { key: 'sword', label: 'Sword', emoji: '⚔️', effect: 'ODM damage' },
  helmet: { key: 'helmet', label: 'Helmet', emoji: '🪖', effect: 'defense' },
  armor: { key: 'armor', label: 'Armor', emoji: '🥋', effect: 'health' },
  boots: { key: 'boots', label: 'Boots', emoji: '🥾', effect: 'speed' },
  ring: { key: 'ring', label: 'Ring', emoji: '💍', effect: 'critical chance' },
};

const GEAR_BASE_NAMES = {
  sword: 'Titansteel Blade',
  helmet: 'Vanguard Helm',
  armor: 'ODM Harness',
  boots: 'Scout Boots',
  ring: 'Sigil Ring',
};

const GEAR_TIERS = [
  [1, 'Recruit'], [6, 'Cadet'], [11, 'Scout'], [16, 'Elite'], [21, 'Captain'], [26, 'Legend'],
];

function gearTier(cls) {
  let label = 'Recruit';
  for (const [minimum, name] of GEAR_TIERS) if (cls >= minimum) label = name;
  return label;
}

// Base gear price. resolveItem applies the equipment multiplier once, so this
// must not multiply again or gear costs nine times its listed price.
export function gearPrice(cls) {
  return Math.round(220 * cls ** 1.65);
}

export function gearRarity(cls) {
  if (cls >= 26) return 'mythic';
  if (cls >= 21) return 'legendary';
  if (cls >= 16) return 'epic';
  if (cls >= 11) return 'rare';
  if (cls >= 6) return 'uncommon';
  return 'common';
}

export function gearOffer(kind, cls) {
  const meta = GEAR_KINDS[kind];
  if (!meta || !Number.isInteger(cls) || cls < 1 || cls > 30) return null;
  const rarity = gearRarity(cls);
  return {
    key: `gear:${kind}:${cls}`,
    category: 'equipment',
    type: 'gear',
    kind,
    class: cls,
    name: `${gearTier(cls)} ${GEAR_BASE_NAMES[kind]} (Class ${cls})`,
    price: gearPrice(cls),
    rarity,
    description: `Class ${cls} ${meta.label.toLowerCase()} · +${cls * 2}% ${meta.effect}. Durability ${100}.`,
    effect: `+${cls * 2}% ${meta.effect}`,
    emoji: meta.emoji,
  };
}

export function equipmentOffers() {
  // High classes climb into epic, legendary and mythic rarity.
  const classes = [1, 3, 5, 7, 10, 15, 20, 25, 30];
  return Object.keys(GEAR_KINDS).flatMap((kind) =>
    classes.map((cls) => gearOffer(kind, cls)),
  );
}

export function shopItems(category) {
  if (category === 'equipment') return [...equipmentOffers(), applyPrice(WARD_ITEM)].map(applyPrice);
  return Object.values(CATALOG).filter((entry) => entry.category === category).map(applyPrice);
}

export function resolveItem(key) {
  if (!key) return null;
  if (CATALOG[key]) return applyPrice(CATALOG[key]);
  const gear = String(key).match(/^gear:([a-z]+):(\d+)$/);
  if (gear) return applyPrice(gearOffer(gear[1], Number(gear[2])));
  return null;
}

/** Find a shop item by its exact key or display name (case-insensitive). */
export function findCatalogItem(query) {
  const raw = String(query || '').trim();
  if (!raw) return null;
  if (CATALOG[raw]) return CATALOG[raw];
  const normalized = raw.toLowerCase();
  return Object.values(CATALOG).find((entry) => entry.name.toLowerCase() === normalized) || null;
}

export function itemName(key) {
  return resolveItem(key)?.name || key;
}

export function itemRarity(key) {
  return resolveItem(key)?.rarity || 'common';
}

export function itemPrice(key) {
  return resolveItem(key)?.price || 0;
}

export function rarityOf(key) {
  return RARITIES[itemRarity(key)] || RARITIES.common;
}

export function gearKey(kind, cls) {
  return `gear:${kind}:${cls}`;
}

/* --------------------------------------------------------------- roll pool */

function rollEntry(key, rarity, extra = {}) {
  const resolved = resolveItem(key);
  return {
    key,
    rarity,
    name: resolved?.name || key,
    type: extra.type || resolved?.type || 'collectible',
    itemKey: resolved?.type === 'collectible' || resolved?.type === 'role' ? key : null,
    kind: extra.kind || resolved?.kind || null,
    class: extra.class || resolved?.class || null,
  };
}

export const ROLL_POOL = [
  ...ROLE_ITEMS.map((entry) => rollEntry(entry.key, entry.rarity, { type: 'role' })),
  ...CARD_ITEMS.map((entry) => rollEntry(entry.key, entry.rarity, { type: 'collectible' })),
  rollEntry('gear:ring:1', 'uncommon', { type: 'gear', kind: 'ring', class: 1 }),
  rollEntry('gear:ring:2', 'uncommon', { type: 'gear', kind: 'ring', class: 2 }),
  rollEntry('gear:ring:3', 'rare', { type: 'gear', kind: 'ring', class: 3 }),
  rollEntry('gear:ring:5', 'epic', { type: 'gear', kind: 'ring', class: 5 }),
];

export const ROLL_POOL_INDEX = Object.fromEntries(ROLL_POOL.map((entry) => [entry.key, entry]));

export function rollPrize(key) {
  return ROLL_POOL_INDEX[key] || null;
}

/** Weighted pick over the roll pool, excluding items with no stock. */
export function chooseRollPrize(stockRows, random = Math.random) {
  const available = stockRows.filter((row) => row.stock > 0 && ROLL_POOL_INDEX[row.item_key]);
  if (!available.length) return null;
  const weighted = available.map((row) => ({
    row,
    weight: (RARITIES[ROLL_POOL_INDEX[row.item_key].rarity]?.weight || 1) * Math.max(1, row.stock),
  }));
  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let ticket = random() * total;
  for (const entry of weighted) {
    ticket -= entry.weight;
    if (ticket <= 0) return ROLL_POOL_INDEX[entry.row.item_key];
  }
  return ROLL_POOL_INDEX[weighted[weighted.length - 1].row.item_key];
}

export function weightedRarity(random = Math.random) {
  const total = Object.values(RARITIES).reduce((sum, entry) => sum + entry.weight, 0);
  let ticket = random() * total;
  for (const entry of Object.values(RARITIES)) {
    ticket -= entry.weight;
    if (ticket <= 0) return entry.key;
  }
  return 'common';
}
