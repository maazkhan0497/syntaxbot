/**
 * AOTR lookup engine: item search, value formatting and trade maths.
 *
 * There is exactly ONE value system: every price here comes from
 * `aotr-value-db.js`, the transcription of the supplied PDF. `aotr-data.js`
 * only contributes descriptive text (buffs, slots, drops), never numbers.
 * Shared by the `/aotr` command, `/values` and the ping help desk so all three
 * quote the same value for the same item.
 */
import { RARITY_EMOJI } from './aotr-data.js';
import { VALUE_ITEM_INDEX, categoryByKey, displayValue, valueToNumber } from './aotr-value-db.js';
import { buffText } from './aotr-buffs.js';

const CATEGORY_LABELS = {
  families: 'Families',
  perks: 'Perks',
  vessels: 'Vessels',
  fragments: 'Fragments',
  shards: 'Shards',
  serums: 'Serums',
  potions: 'Potions',
  accessories: 'Accessories',
  gamepasses: 'Gamepasses',
  other: 'Other',
  leaderboards: 'Leaderboards',
};

const CATEGORY_ICONS = {
  families: '🧬',
  perks: '✨',
  vessels: '🗡️',
  fragments: '🧩',
  shards: '💠',
  serums: '🧪',
  potions: '⚗️',
  accessories: '🎩',
  gamepasses: '🎮',
  other: '📦',
  leaderboards: '🏆',
};

export function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "5/10" -> 5 so demand can be compared; anything else stays unlisted. */
function demandNumber(demand) {
  const match = /^(\d+)\s*\/\s*10$/.exec(String(demand ?? '').trim());
  return match ? Number(match[1]) : null;
}

/**
 * Every priced entry in one list, built from the value database. `value` is the
 * numeric form used for trade maths; `quoted` is the PDF's own notation so the
 * bot never reformats a value it was given.
 */
export const ITEM_INDEX = VALUE_ITEM_INDEX.map((item) => ({
  ...item,
  category: categoryByKey(item.categoryKey)?.label || item.category,
  value: valueToNumber(item.value),
  quoted: displayValue(item.value),
  demand: demandNumber(item.demand),
  demandQuote: displayValue(item.demand),
  effect: buffText(item.name),
}));

export function categoryLabel(categoryKey) {
  return CATEGORY_LABELS[categoryKey] || categoryKey;
}

export function categoryIcon(categoryKey) {
  return CATEGORY_ICONS[categoryKey] || '•';
}

export function rarityIcon(rarity) {
  return RARITY_EMOJI[rarity] || '▫️';
}

/** 1200000 → "1.2M", 505000 → "505K", 945 → "945". */
export function formatKeys(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 'no quote';
  const number = Number(value);
  const trim = (n) => String(Number(n.toFixed(n >= 100 ? 0 : 1)));
  if (number >= 1_000_000) return `${trim(number / 1_000_000)}M keys`;
  if (number >= 1_000) return `${trim(number / 1_000)}K keys`;
  const label = trim(number);
  return `${label} ${label === '1' ? 'key' : 'keys'}`;
}

export function demandBar(demand) {
  if (!demand) return 'demand ?/10';
  return `demand ${demand}/10`;
}

/**
 * Relevance score for a needle. Word-boundary aware so one or two letters of
 * noise ("a", "x", "the") match nothing instead of the first item with that
 * substring — a trade must never be priced from a typo.
 */
const STOP_WORDS = new Set(['the', 'and', 'of', 'a', 'an', 'for', 'to', 'in', 'on', 'with', 'is', 'it']);

function score(item, needle) {
  const name = normalize(item.name);
  if (name === needle) return 100;
  // A filler word alone must never select an item just because it appears in a
  // longer name ("the" is not "Mask of the Devil").
  if (STOP_WORDS.has(needle)) return 0;
  if (needle.length >= 3) {
    if (name.startsWith(needle)) return 80;
    if (name.includes(` ${needle}`)) return 60;
    // Mid-word hits only count for longer needles, and only as a weak match.
    if (needle.length >= 5 && name.includes(needle)) return 30;
  }
  const words = needle.split(' ').filter((word) => word.length >= 2 && !STOP_WORDS.has(word));
  if (!words.length) return 0;
  const nameWords = name.split(' ');
  const hits = words.filter((word) => nameWords.some((part) => part === word || part.startsWith(word))).length;
  if (hits === words.length) return 40;
  if (hits > 0) return 20 + hits;
  return 0;
}

/** Fuzzy search over every category, best matches first. */
export function searchItems(query, limit = 10) {
  const needle = normalize(query);
  if (!needle) return [];
  return ITEM_INDEX
    .map((item) => ({ item, points: score(item, needle) }))
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points || (b.item.value || 0) - (a.item.value || 0))
    .slice(0, limit)
    .map((entry) => entry.item);
}

export function findItem(query) {
  const [best] = searchItems(query, 1);
  return best || null;
}

/**
 * Confident lookup for prices: exact, prefix, word-start or all-words matches
 * only. Weak mid-word and partial-word hits are treated as "not priced" so a
 * trade calculator never quotes the wrong item.
 */
export function findItemStrict(query) {
  const needle = normalize(query);
  if (!needle) return null;
  const best = ITEM_INDEX
    .map((item) => ({ item, points: score(item, needle) }))
    .filter((entry) => entry.points >= 40)
    .sort((a, b) => b.points - a.points || (b.item.value || 0) - (a.item.value || 0))[0];
  return best ? best.item : null;
}

export function itemTitle(item) {
  return `${categoryIcon(item.categoryKey)} ${item.name}`;
}

export function itemValueLine(item) {
  const parts = [rarityIcon(item.rarity) + ' ' + item.rarity];
  if (item.demand) parts.push(`demand ${item.demand}/10`);
  return `**${item.name}** — ${parts.join(' · ')} · **${item.quoted}**`;
}

/** Plain-text version of the item card, for chat replies. */
export function describeItem(item) {
  const lines = [];
  lines.push(`**${item.name}**`);
  lines.push(`${categoryIcon(item.categoryKey)} ${categoryLabel(item.categoryKey)} · ${rarityIcon(item.rarity)} ${item.rarity}`);
  lines.push(`**Value:** ${item.quoted}${item.demand ? ` · demand ${item.demand}/10` : ''}`);
  if (item.effect) lines.push(`**Buffs:** ${item.effect}`);
  return lines.join('\n');
}

/** Most valuable items; `categoryKeys` limits it to those value-db categories. */
export function topItems(limit = 15, categoryKeys = null) {
  return ITEM_INDEX
    .filter((item) => item.value && (!categoryKeys || categoryKeys.includes(item.categoryKey)))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* Trade calculator                                                    */
/* ------------------------------------------------------------------ */

function parseQuantity(part) {
  const text = String(part).trim();

  let match = text.match(/^(\d+)\s*[x×*]\s*(.+)$/i);
  if (match) return { qty: Number(match[1]), name: match[2] };

  match = text.match(/^(.+?)\s*[x×*]\s*(\d+)$/i);
  if (match) return { qty: Number(match[2]), name: match[1] };

  match = text.match(/^(\d+)\s+(.+)$/);
  if (match) return { qty: Number(match[1]), name: match[2] };

  match = text.match(/^(.+?)\s+(\d+)$/);
  if (match) return { qty: Number(match[2]), name: match[1] };

  return { qty: 1, name: text };
}

export function parseTradeSide(text) {
  return String(text || '')
    .split(/[,+\n;]|(?:\s+and\s+)/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(parseQuantity)
    .filter((entry) => entry.name && entry.qty > 0);
}

export function priceTradeSide(text, { limit = 12 } = {}) {
  const entries = parseTradeSide(text);
  const lines = [];
  const unknown = [];
  let total = 0;

  for (const entry of entries) {
    const item = findItemStrict(entry.name);
    if (!item) {
      unknown.push(`\`${entry.name}\`${entry.qty > 1 ? ` ×${entry.qty}` : ''}`);
      continue;
    }
    const qty = Math.min(entry.qty, 999);
    if (!item.value) {
      unknown.push(`${item.name}${qty > 1 ? ` ×${qty}` : ''} (no quote)`);
      continue;
    }
    const subtotal = item.value * qty;
    total += subtotal;
    lines.push(
      `${rarityIcon(item.rarity)} **${item.name}**${qty > 1 ? ` ×${qty}` : ''} — ${formatKeys(item.value)} each · ${formatKeys(subtotal)}`,
    );
  }

  return { lines: lines.slice(0, limit), unknown, total, count: lines.length };
}

export function calculateTrade(offerText, wantText) {
  const offer = priceTradeSide(offerText);
  const want = priceTradeSide(wantText);

  let verdict = 'FAIR';
  let percent = 0;
  const diff = offer.total - want.total;
  if (want.total > 0) {
    percent = Math.round((diff / want.total) * 100);
    if (percent > 10) verdict = 'LOSS';
    else if (percent < -10) verdict = 'WIN';
  }

  return { offer, want, diff, percent, verdict };
}

export function tradeVerdict(trade) {
  if (!trade.want.total) {
    return `Offer valued at **${formatKeys(trade.offer.total)}** — add what you are getting to compare the two sides.`;
  }
  if (trade.verdict === 'FAIR') return '✅ Fair trade — both sides are within 10%.';
  if (trade.verdict === 'LOSS') {
    return `❌ Loss — you are overpaying by **${formatKeys(trade.diff)}** (${trade.percent > 0 ? '+' : ''}${trade.percent}%).`;
  }
  return `✅ Win — you are gaining **${formatKeys(-trade.diff)}** (${trade.percent}%).`;
}
