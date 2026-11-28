/**
 * AOTR Trading Value Database — Families, Perks and Leaderboards only.
 *
 * Transcribed from the supplied "Value list file compresssed.pdf" snapshot.
 * This file is the single source of truth for the `/values` browser and the
 * trading answers the bot gives. Nothing here is fetched from a website and
 * nothing is estimated: every field is copied from the PDF, including its
 * notation ("2.4K", "1.2m", "O/C", "N/A"). Fields the PDF does not list are
 * stored as null and rendered as "Not listed".
 *
 * The PDF text carries no image URLs, so every image is null and rendered as
 * "Not listed"; nothing is guessed.
 */

export const VALUE_SOURCE = {
  file: 'Value list file compresssed.pdf',
  snapshot: 'PDF snapshot',
  pages: '116-page PDF',
  note: 'Transcribed from the supplied PDF. Missing fields are shown as “Not listed”.',
};

/** Rarity palette shared by the menus and the item cards. */
export const VALUE_RARITY_COLORS = {
  Common: 0x9aa0a6,
  Uncommon: 0x4caf50,
  Rare: 0x3b82f6,
  Epic: 0xa855f7,
  Legendary: 0xf59e0b,
  Mythic: 0xef4444,
  Divine: 0x22d3ee,
  Events: 0xec4899,
};

export const VALUE_CATEGORIES = [
  {
    key: 'families',
    label: 'Families',
    emoji: '🧬',
    color: 0x8b5cf6,
    blurb: 'Rollable lineages. 13 records in the PDF.',
  },
  {
    key: 'perks',
    label: 'Perks',
    emoji: '✨',
    color: 0xf59e0b,
    blurb: 'Slotted passives. 38 records in the PDF.',
  },
  {
    key: 'leaderboards',
    label: 'Leaderboards',
    emoji: '🏆',
    color: 0x06b6d4,
    blurb: 'Leaderboard rewards. 15 records in the PDF.',
  },
];

export const VALUE_CATEGORY_KEYS = VALUE_CATEGORIES.map((category) => category.key);

const NOT_LISTED = 'Not listed';

/* ------------------------------------------------------------------ */
/* FAMILIES · 13 records (PDF pages 3–5)                              */
/* ------------------------------------------------------------------ */

const FAMILY_ROWS = [
  ['Reiss', 'Legendary', '30', 'Stable', '4/10', '12k'],
  ['Leonhart', 'Epic', '10', 'Stable', '7/10', '2,000'],
  ['Arlert', 'Epic', '10', 'Stable', null, null],
  ['Zoe', 'Epic', '5', 'Stable', null, null],
  ['Tybur', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Ksaver', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Braun', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Finger', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Galliard', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Helos', 'Mythic', '2.4K', 'Stable', '5/10', '40k'],
  ['Fritz', 'Mythic', '2K', 'Stable', '6/10', '40k'],
  ['Ackerman', 'Legendary', '135', 'Stable', null, null],
  ['Yeager', 'Legendary', '45', 'Stable', null, null],
];

/* ------------------------------------------------------------------ */
/* PERKS · 38 records (PDF pages 6–12)                                */
/* ------------------------------------------------------------------ */

const PERK_ROWS = [
  ['Avatar of Ymir', 'Divine', '450', 'Not listed', '10/10', '1.2m'],
  ['15th Commander', 'Divine', '360', 'Not listed', '8/10', '1.2m'],
  ['Godforged', 'Divine', '315', 'Stable', '10/10', '1.2m'],
  ['Stormwrath', 'Divine', '315', 'Stable', '10/10', '1.2m'],
  ['Wings of Freedom', 'Divine', '135', 'Stable', '5/10', '1.2m'],
  ['Branching Paths', 'Divine', '135', 'Stable', '6/10', '1.2m'],
  ['Eternal', 'Divine', '135', 'Stable', '6/10', '1.2m'],
  ['Foresight', 'Divine', '135', 'Stable', '5/10', '1.2m'],
  ["Mankind's Strongest", 'Divine', '270', 'Stable', '8/10', '1.2m'],
  ['Sanguine Destroyer', 'Divine', '270', 'Stable', '8/10', '1.2m'],
  ['Maximum Firepower', 'Mythic', '30', 'Stable', '7/10', '768k'],
  ['Immortal', 'Mythic', '30', 'Stable', '9/10', '768k'],
  ['Soulfeed', 'Mythic', '25', 'Stable', '8/10', '768k'],
  ['Font of Inspiration', 'Mythic', '35', 'Stable', '9/10', '768k'],
  ['Unwavering Belief', 'Mythic', '35', 'Stable', '5/10', '768k'],
  ["Founder's Blessing", 'Mythic', '35', 'Stable', '9/10', '768k'],
  ['Kengo', 'Mythic', '35', 'Stable', '9/10', '768k'],
  ['Art of War', 'Mythic', '35', 'Stable', '9/10', '768k'],
  ['Black Flash', 'Mythic', '35', 'Stable', '8/10', '768k'],
  ['Adaptation', 'Mythic', '35', 'Stable', '8/10', '768k'],
  ['Blitzkrieg', 'Mythic', '25', 'Stable', '4/10', '384k'],
  ['Everlasting Flame', 'Mythic', '20', 'Stable', '6/10', '768k'],
  ['Explosive Fortune', 'Mythic', '10', 'Stable', '2/10', '384k'],
  ['Tatsujin', 'Mythic', '10', 'Stable', '5/10', '384k'],
  ["Founder's Blessing", 'Mythic', '20', 'Stable', '8/10', '384k'],
  ['Kengo', 'Mythic', '20', 'Stable', '9/10', '384k'],
  ['Unwavering Belief', 'Mythic', '20', 'Stable', '5/10', '384k'],
  ['Heavenly Restriction', 'Mythic', '15', 'Stable', '2/10', '768k'],
  ['Black Flash', 'Mythic', '20', 'Stable', '8/10', '384k'],
  ['Art of War', 'Mythic', '20', 'Stable', '9/10', '384k'],
  ['Adaptation', 'Mythic', '20', 'Stable', '8/10', '384k'],
  ['Font of Inspiration', 'Mythic', '20', 'Stable', '9/10', '384k'],
  ['Bombardier', 'Legendary', '3', 'Stable', '2/10', '140k'],
  ['Other Legendary Perks', 'Legendary', '2', 'Stable', '2/10', '112k'],
  ['Peerless Commander', 'Legendary', '8', 'Stable', '7/10', '224k'],
  ['Unparalleled Strength', 'Legendary', '7', 'Stable', '4/10', '224k'],
  ['Eviscerate', 'Legendary', '3', 'Stable', '3/10', '140k'],
  ['Perfect Form', 'Legendary', '7', 'Stable', '4/10', '224k'],
];

/* ------------------------------------------------------------------ */
/* LEADERBOARDS · 15 records (PDF pages 53–55)                        */
/* ------------------------------------------------------------------ */

const LEADERBOARD_ROWS = [
  ['Matrix', 'Legendary', '60.8K', 'Stable', '4/10', '80k'],
  ['2nd Generation Collapse', 'Divine', 'O/C', 'Stable', null, null],
  ['Exclusive Third Eye', 'Divine', 'O/C', 'Stable', '7/10', '80k'],
  ["1st Generation Vulcan's Grace", 'Divine', 'O/C', 'Stable', '6/10', '80k'],
  ["2nd Generation Monarch's Aura", 'Divine', 'O/C', 'Stable', 'N/A', '80k'],
  ["Generation 0 Kamish's Wrath [L]", 'Mythic', 'O/C', 'Stable', 'N/A', null],
  ["Generation 0 Kamish's Wrath [R]", 'Mythic', 'O/C', 'Stable', 'N/A', '80k'],
  ["Generation 0 Sung Dripwoo's Attire", 'Mythic', 'O/C', 'Stable', 'N/A', null],
  ['Harugon', 'Divine', '473K', 'Stable', '6/10', '80k'],
  ['3rd Generation Bearer of Worlds', 'Mythic', '189K', 'Not listed', null, '80k'],
  ['3rd Generation Eclipse', 'Mythic', '428K', 'Stable', '6/10', '80k'],
  ['1st Generation Ad Astra', 'Mythic', '180K', 'Stable', '8/10', '80k'],
  ['Excalibur Morgan', 'Divine', 'O/C', 'Stable', 'N/A', null],
  ['Ultra Instinct', 'Legendary', '104K', 'Stable', null, null],
  ['Seraphic', 'Legendary', '94.5K', 'Stable', '5/10', '80k'],
];

function slug(text) {
  return String(text)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildRows(rows, { key, label, prefix }) {
  const seen = new Map();
  return rows.map(([name, rarity, value, trend, demand, tax], index) => {
    const base = `${prefix}-${slug(name) || 'item'}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return {
      id: count > 1 ? `${base}-${count}` : base,
      entry: index + 1,
      name,
      category: label,
      categoryKey: key,
      rarity,
      value: value ?? null,
      trend: trend ?? null,
      demand: demand ?? null,
      tax: tax ?? null,
      image: null,
    };
  });
}

export const VALUE_ITEMS = {
  families: buildRows(FAMILY_ROWS, { key: 'families', label: 'Families', prefix: 'family' }),
  perks: buildRows(PERK_ROWS, { key: 'perks', label: 'Perks', prefix: 'perk' }),
  leaderboards: buildRows(LEADERBOARD_ROWS, { key: 'leaderboards', label: 'Leaderboards', prefix: 'leaderboard' }),
};

export const VALUE_ITEM_INDEX = VALUE_CATEGORIES.flatMap((category) => VALUE_ITEMS[category.key]);

export function categoryByKey(key) {
  return VALUE_CATEGORIES.find((category) => category.key === key) || null;
}

export function itemsOf(key) {
  return VALUE_ITEMS[key] || [];
}

/** PDF notation kept for display; this only orders the browser. */
export function valueToNumber(value) {
  if (!value) return null;
  const match = String(value).replace(/,/g, '').match(/^([\d.]+)\s*([km])?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  const unit = (match[2] || '').toLowerCase();
  if (unit === 'k') return number * 1_000;
  if (unit === 'm') return number * 1_000_000;
  return number;
}

export function displayValue(value) {
  return value === null || value === undefined || value === '' ? NOT_LISTED : String(value);
}

export function displayTrend(trend) {
  if (!trend) return NOT_LISTED;
  const text = String(trend).trim();
  if (/^not listed$/i.test(text)) return NOT_LISTED;
  if (/^stable$/i.test(text)) return 'Stable';
  return text;
}

export function displayDemand(demand) {
  return demand === null || demand === undefined || demand === '' ? NOT_LISTED : String(demand);
}

export function displayTax(tax) {
  return tax === null || tax === undefined || tax === '' ? NOT_LISTED : String(tax);
}

export function displayImage(item) {
  return item?.image ? String(item.image) : NOT_LISTED;
}

export function categoryColor(key) {
  return categoryByKey(key)?.color || 0xb93a2f;
}

export function rarityColor(rarity) {
  return VALUE_RARITY_COLORS[rarity] || 0x6b7280;
}

/** Sorted high → low for the browser; unpriced rows stay at the end. */
export function sortedItems(key) {
  return [...itemsOf(key)].sort((a, b) => {
    const left = valueToNumber(a.value);
    const right = valueToNumber(b.value);
    if (left === null && right === null) return a.entry - b.entry;
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left || a.entry - b.entry;
  });
}

export function findValueItemById(id) {
  return VALUE_ITEM_INDEX.find((item) => item.id === id) || null;
}

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchScore(item, needle) {
  const name = normalize(item.name);
  if (name === needle) return 100;
  if (needle.length >= 3 && name.startsWith(needle)) return 80;
  const words = needle.split(' ').filter((word) => word.length >= 2);
  if (!words.length) return 0;
  const nameWords = name.split(' ');
  const hits = words.filter((word) => nameWords.includes(word)).length;
  if (hits === words.length) return 60;
  return hits > 0 ? 20 + hits : 0;
}

/** Strict lookup used for answers — never quotes the wrong item. */
export function findValueItem(query) {
  const needle = normalize(query);
  if (!needle) return null;
  const best = VALUE_ITEM_INDEX
    .map((item) => ({ item, points: matchScore(item, needle) }))
    .filter((entry) => entry.points >= 60)
    .sort((a, b) => b.points - a.points)[0];
  return best ? best.item : null;
}

/** Looser lookup used to suggest near matches. */
export function searchValueItems(query, limit = 8) {
  const needle = normalize(query);
  if (!needle) return [];
  return VALUE_ITEM_INDEX
    .map((item) => ({ item, points: matchScore(item, needle) }))
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map((entry) => entry.item);
}

export function valueDbCounts() {
  return {
    families: VALUE_ITEMS.families.length,
    perks: VALUE_ITEMS.perks.length,
    leaderboards: VALUE_ITEMS.leaderboards.length,
    total: VALUE_ITEM_INDEX.length,
  };
}
