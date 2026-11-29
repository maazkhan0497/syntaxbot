/**
 * Descriptive reference text for value-database items: family effects, perk
 * slots and effects, artifact effects, serum drops.
 *
 * Prices are deliberately NOT stored here. Every number the bot quotes comes
 * from `aotr-value-db.js` (the transcription of the supplied PDF), so the bot
 * has exactly one value system.
 */
import { ARTIFACTS, COSMETICS, FAMILIES, PERKS, SERUMS } from './aotr-data.js';

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BUFFS = new Map();

function add(name, text) {
  const key = normalize(name);
  if (!key || !text) return;
  if (!BUFFS.has(key)) BUFFS.set(key, text);
}

for (const family of FAMILIES) add(family.name, family.effect);
for (const perk of PERKS) add(perk.name, `**${perk.slot}** slot · ${perk.effect}`);
for (const artifact of ARTIFACTS) add(artifact.name, `**${artifact.slot}** slot · ${artifact.effect}`);
for (const serum of SERUMS) {
  add(serum.name, `${serum.effect}${serum.drop ? `\n**Drops from:** ${serum.drop}` : ''}`);
}
for (const cosmetic of COSMETICS) if (cosmetic.effect) add(cosmetic.name, cosmetic.effect);

/** Buff / effect text for an item name, or null when the guide has none. */
export function buffText(name) {
  return BUFFS.get(normalize(name)) || null;
}
