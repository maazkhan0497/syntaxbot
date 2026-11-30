/**
 * Shop ranks.
 *
 * Every catalogue item gets a rank inside its own shop category (cheapest is
 * #1), and every member earns a collector rank per category from how many
 * distinct items from that category they own. The same ladder is used for role
 * cards, property, vehicles, infrastructure and gear, so "rank" means the same
 * thing on every shop page.
 */
import { CATALOG, resolveItem, shopItems } from './rpg-catalog.js';
import { listCollectibles, listGear, listInventory, listOwnedRankCards } from './rpg-db.js';

export const RANK_TIER_NAMES = ['Initiate', 'Adept', 'Veteran', 'Elite', 'Legend', 'Mythic'];

const COLLECTOR_CATEGORIES = [
  { key: 'roles', label: 'Role Collector', emoji: '🎭' },
  { key: 'rankcards', label: 'Card Collector', emoji: '🎴' },
  { key: 'cigarettes', label: 'Cigarette Collector', emoji: '🚬' },
  { key: 'apartments', label: 'Property Owner', emoji: '🏠' },
  { key: 'buildings', label: 'Estate Builder', emoji: '🏢' },
  { key: 'jets', label: 'Fleet Pilot', emoji: '✈️' },
  { key: 'yachts', label: 'Yacht Club', emoji: '🛥️' },
  { key: 'infrastructure', label: 'Infrastructure Baron', emoji: '🏗️' },
  { key: 'cards', label: 'Card Sharp', emoji: '🃏' },
  { key: 'equipment', label: 'Gear Collector', emoji: '⚔️' },
];

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

function categoryPool(category) {
  const shop = shopItems(category);
  return shop.length ? shop : Object.values(CATALOG).filter((entry) => entry.category === category);
}

function rankTier(position, total) {
  const index = Math.min(
    RANK_TIER_NAMES.length - 1,
    Math.max(0, Math.floor((position - 1) / Math.max(1, total) * RANK_TIER_NAMES.length)),
  );
  return RANK_TIER_NAMES[index];
}

/** Rank of one catalogue item inside its shop category. */
export function itemRank(itemOrKey) {
  const item = typeof itemOrKey === 'string' ? resolveItem(itemOrKey) : itemOrKey;
  if (!item) return null;
  const pool = categoryPool(item.category);
  const sorted = [...pool].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
  const position = sorted.findIndex((entry) => entry.key === item.key) + 1;
  if (!position) return null;
  return {
    position,
    total: sorted.length,
    tier: rankTier(position, sorted.length),
  };
}

/** The item keys a member owns, as catalogue keys, across every collection. */
function ownedKeys(guildId, userId) {
  if (!guildId) return new Set();
  const keys = new Set();
  for (const row of listCollectibles(guildId, userId)) keys.add(row.item_key);
  for (const row of listInventory(guildId, userId)) keys.add(row.item_key);
  for (const row of listOwnedRankCards(guildId, userId)) keys.add(`rankcard:${row.card_key}`);
  for (const row of listGear(guildId, userId)) keys.add(`gear:${row.kind}:${row.class}`);
  return keys;
}

function thresholdsFor(total) {
  if (!total) return [];
  return Array.from({ length: 5 }, (_, index) =>
    Math.max(1, Math.round(1 + ((total - 1) * index) / 4)),
  );
}

function levelFor(owned, thresholds) {
  let level = 0;
  for (const threshold of thresholds) if (owned >= threshold) level += 1;
  return level;
}

/** Collector rank for every shop category, highest progress first. */
export function collectionRanks(guildId, userId) {
  const keys = ownedKeys(guildId, userId);
  return COLLECTOR_CATEGORIES.map((category) => {
    const pool = categoryPool(category.key);
    const owned = pool.filter((entry) => keys.has(entry.key)).length;
    const total = pool.length;
    const thresholds = thresholdsFor(total);
    const level = levelFor(owned, thresholds);
    const nextAt = level >= thresholds.length ? null : thresholds[level];
    return {
      ...category,
      owned,
      total,
      level,
      title: level ? `Rank ${ROMAN[level]}` : 'Unranked',
      nextAt,
    };
  });
}
