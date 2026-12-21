/**
 * RPG tuning. Every reward, cooldown, risk and stock value lives here so the
 * economy can be balanced without hunting through command files.
 */
// Side effect: one shared RPG profile for every server.
import './rpg-shared.js';

const TITAN_SHARDS_EMOJI = '<:Titanshards:1576308495169618061>';

export const RPG = {
  currency: {
    name: 'Titan Shards',
    plural: 'Titan Shards',
    symbol: TITAN_SHARDS_EMOJI,
    emoji: TITAN_SHARDS_EMOJI,
  },
  startingBalance: 0,
  xpPerLevel: 500,
  mergeCopies: 3,
  maxClass: 30,
  gearDurability: 100,
  assetValueRate: 0.6,
  bracketRate: 0.5,
  roll: {
    cost: 250,
    restockHourUtc: 0,
    dailyStock: {
      common: 8,
      uncommon: 6,
      rare: 4,
      epic: 2,
      legendary: 1,
      mythic: 1,
    },
  },
  rob: {
    cooldown: 60 * 60,
    successChance: 0.5,
    minPercent: 0.05,
    maxPercent: 0.15,
    cap: 2500,
    penaltyPercent: 0.05,
    protectionSeconds: 24 * 60 * 60,
  },
  invest: {
    cooldown: 2 * 60 * 60,
    min: 100,
    max: 25_000,
    outcomes: [
      { chance: 0.45, multiplier: 0.5, label: 'The venture collapsed' },
      { chance: 0.35, multiplier: 1.25, label: 'The venture turned a small profit' },
      { chance: 0.17, multiplier: 1.75, label: 'The venture paid well' },
      { chance: 0.03, multiplier: 3, label: 'The venture hit a jackpot' },
    ],
  },
  drop: {
    lifetimeSeconds: 5 * 60,
    min: 40,
    max: 220,
  },
  // OwO-style extras. Text commands: coinflip, slots, lootbox, bless, curse.
  owo: {
    chat: { min: 5, max: 10, cooldown: 60 },
    coinflip: { min: 10, max: 25_000 },
    slots: { min: 10, max: 25_000 },
    bless: { cost: 500, multiplier: 1.25, seconds: 60 * 60 },
    curse: { cost: 500, percent: 0.1, min: 50, max: 2000 },
    crates: {
      wooden: {
        key: 'wooden',
        name: 'Wooden Crate',
        emoji: '📦',
        cost: 500,
        shards: { min: 400, max: 800, weight: 70 },
        items: [
          { key: 'boosts:xp_10_30m', weight: 12 },
          { key: 'boosts:gold_10_30m', weight: 12 },
          { key: 'cigarettes:marlboro', weight: 6 },
        ],
      },
      iron: {
        key: 'iron',
        name: 'Iron Crate',
        emoji: '🧰',
        cost: 2000,
        shards: { min: 1600, max: 3000, weight: 65 },
        items: [
          { key: 'boosts:xp_40_1h', weight: 12 },
          { key: 'boosts:gold_40_1h', weight: 12 },
          { key: 'cigarettes:camel', weight: 6 },
          { key: 'cigarettes:zippo', weight: 5 },
        ],
      },
      golden: {
        key: 'golden',
        name: 'Golden Crate',
        emoji: '🏆',
        cost: 10000,
        shards: { min: 8000, max: 18000, weight: 55 },
        items: [
          { key: 'boosts:gold_40_1d', weight: 10 },
          { key: 'boosts:xp_40_1d', weight: 10 },
          { key: 'boosts:gold_100_1h', weight: 10 },
          { key: 'boosts:gold_400_30m', weight: 4 },
          { key: 'cigarettes:brass', weight: 5 },
        ],
      },
    },
  },
};

/** Earning commands: cooldown in seconds, inclusive reward range. */
export const EARNINGS = {
  daily: {
    label: 'Daily reward',
    emoji: '🎁',
    cooldown: 24 * 60 * 60,
    min: 450,
    max: 850,
    xp: 30,
    verb: 'claimed your daily Titan Shards',
    flavour: 'The quartermaster hands over today’s ration.',
  },
  work: {
    label: 'Work shift',
    emoji: '🛠️',
    cooldown: 60 * 60,
    min: 110,
    max: 260,
    xp: 12,
    verb: 'finished a work shift',
    flavour: 'You spend an hour repairing ODM gear and get paid.',
  },
  fish: {
    label: 'Fishing',
    emoji: '🎣',
    cooldown: 30 * 60,
    min: 45,
    max: 150,
    xp: 8,
    verb: 'went fishing',
    flavour: 'The canal is quiet, but your net is not empty.',
    bonusItemChance: 0.12,
    bonusItemKey: 'cigarettes:marlboro',
  },
  hunt: {
    label: 'Hunting',
    emoji: '🏹',
    cooldown: 45 * 60,
    min: 80,
    max: 230,
    xp: 10,
    verb: 'went hunting',
    flavour: 'You track something through the forest and bring back a reward.',
  },
  mine: {
    label: 'Mining',
    emoji: '⛏️',
    cooldown: 60 * 60,
    min: 100,
    max: 280,
    xp: 12,
    verb: 'worked the mines',
    flavour: 'A seam of Titan crystal pays out.',
  },
  beg: {
    label: 'Begging',
    emoji: '🥺',
    cooldown: 15 * 60,
    min: 10,
    max: 65,
    xp: 3,
    verb: 'begged for spare Shards',
    flavour: 'Someone takes pity on you.',
  },
  crime: {
    label: 'Crime',
    emoji: '🕶️',
    cooldown: 90 * 60,
    min: 220,
    max: 720,
    xp: 15,
    verb: 'ran a risky job',
    failChance: 0.4,
    penaltyMin: 100,
    penaltyMax: 350,
    flavour: 'A back-alley job with a very real chance of going wrong.',
  },
  explore: {
    label: 'Exploring',
    emoji: '🧭',
    cooldown: 75 * 60,
    min: 70,
    max: 210,
    xp: 9,
    verb: 'explored the ruins',
    flavour: 'You map a collapsed district and find something worth carrying home.',
    dropChance: 0.08,
  },
  scavenge: {
    label: 'Scavenging',
    emoji: '🔦',
    cooldown: 40 * 60,
    min: 30,
    max: 125,
    xp: 6,
    verb: 'scavenged the supply route',
    flavour: 'You pick through an abandoned supply cart.',
    dropChance: 0.06,
  },
  // Passive reward for chatting. Not in EARNING_ORDER, so it is not listed
  // as a slash command; the bot pays it quietly on normal messages.
  chat: {
    label: 'Chatting',
    emoji: '💬',
    cooldown: 60,
    min: 5,
    max: 10,
    xp: 0,
    verb: 'chatted',
    flavour: '',
  },
};

export const EARNING_ORDER = [
  'daily', 'work', 'fish', 'hunt', 'mine', 'beg', 'crime', 'explore', 'scavenge',
];

export const COOLDOWN_LABELS = {
  ...Object.fromEntries(Object.entries(EARNINGS).map(([key, value]) => [key, value.label])),
  rob: 'Robbery',
  invest: 'Investment',
};

export function randomInt(min, max, random = Math.random) {
  return Math.floor(random() * (max - min + 1)) + min;
}

export function formatShards(amount) {
  return `${RPG.currency.emoji} **${Math.trunc(Number(amount) || 0).toLocaleString('en-US')}** ${RPG.currency.name}`;
}
