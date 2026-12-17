#!/usr/bin/env node
/**
 * Rank card shop checks: catalogue prices, buying (which equips), ownership
 * rules, equip switching, voice minutes for the VOICE panel, and a real canvas
 * render of every card.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from '../src/lib/db.js';
import { RANK_CARDS, rankCardByKey, rankCardChoices } from '../src/lib/rank-cards.js';
import { SHOP_CATEGORIES, resolveItem, shopItems } from '../src/lib/rpg-catalog.js';
import {
  creditBalance, equipRankCard, getBalance, getEquippedRankCard, listOwnedRankCards, purchaseCatalogItem,
} from '../src/lib/rpg-db.js';
import { noteVoiceState, voiceMinutes } from '../src/lib/voice.js';
import { renderRankThemeCard } from '../src/lib/xp-card.js';

openDatabase(':memory:');
const guildId = '111111111111111111';
const userId = '222222222222222222';

/* ------------------------------------------------------------- catalogue */

assert.ok(SHOP_CATEGORIES.some((category) => category.key === 'rankcards'), 'shop needs a rank card category');
assert.ok(RANK_CARDS.length >= 13, 'all classic and premium cards are wired');
assert.ok(RANK_CARDS.filter((card) => card.price > 5_000_000).length >= 10, 'ten premium cards cost more than 5M');
assert.equal(new Set(RANK_CARDS.map((card) => card.key)).size, RANK_CARDS.length, 'card keys are unique');
assert.equal(Math.min(...RANK_CARDS.map((card) => card.price)), 500_000, 'the cheapest card starts at 500K');
assert.equal(Math.max(...RANK_CARDS.map((card) => card.price)), 25_000_000, 'the most expensive card caps at 25M');
for (const card of RANK_CARDS) {
  assert.ok(card.price >= 500_000 && card.price <= 25_000_000, `${card.name} price must stay in 500K–25M`);
  assert.ok(fs.existsSync(path.resolve(process.cwd(), card.art)), `${card.name} art is missing`);
  const item = resolveItem(`rankcard:${card.key}`);
  assert.ok(item, `${card.name} missing from the catalogue`);
  assert.equal(item.type, 'rankcard');
  assert.equal(item.price, card.price);
}
assert.deepEqual(shopItems('rankcards').map((item) => item.name), RANK_CARDS.map((card) => card.name));
assert.deepEqual(rankCardChoices().map((choice) => choice.value), RANK_CARDS.map((card) => card.key));
for (const card of RANK_CARDS) assert.equal(rankCardByKey(card.key).price, card.price, `${card.name} lookup`);
assert.equal(rankCardByKey('missing_card'), null);

/* -------------------------------------------------------------- purchase */

const cheap = RANK_CARDS.find((card) => card.price === Math.min(...RANK_CARDS.map((entry) => entry.price)));
const expensive = RANK_CARDS.find((card) => card.price === Math.max(...RANK_CARDS.map((entry) => entry.price)));

creditBalance(guildId, userId, cheap.price + 1000);
const bought = purchaseCatalogItem({ guildId, userId, itemKey: `rankcard:${cheap.key}` });
assert.equal(bought.balance, 1000, 'the price is deducted');
assert.deepEqual(listOwnedRankCards(guildId, userId).map((row) => row.card_key), [cheap.key]);
assert.equal(getEquippedRankCard(guildId, userId).card_key, cheap.key, 'a bought card is equipped immediately');

assert.throws(() => purchaseCatalogItem({ guildId, userId, itemKey: `rankcard:${cheap.key}` }), /already own/i);
assert.throws(() => purchaseCatalogItem({ guildId, userId, itemKey: `rankcard:${expensive.key}` }), /Titan Shards/i);
assert.equal(getBalance(guildId, userId), 1000, 'a failed purchase changes nothing');
assert.throws(() => equipRankCard(guildId, userId, expensive.key), /do not own/i);

/* ------------------------------------------------------------ voice time */

noteVoiceState(
  { guild: { id: guildId }, member: { id: userId, user: { bot: false } }, channelId: null },
  { guild: { id: guildId }, member: { id: userId, user: { bot: false } }, channelId: 'voice-1' },
  1_000,
);
assert.equal(voiceMinutes(guildId, userId, 1_000 + 600), 10, 'live sessions count towards minutes');
noteVoiceState(
  { guild: { id: guildId }, member: { id: userId, user: { bot: false } }, channelId: 'voice-1' },
  { guild: { id: guildId }, member: { id: userId, user: { bot: false } }, channelId: null },
  1_600,
);
assert.equal(voiceMinutes(guildId, userId, 99_999), 10, 'banked minutes persist after leaving');

/* ---------------------------------------------------------------- render */

fs.mkdirSync('previews', { recursive: true });
for (const card of RANK_CARDS) {
  const png = await renderRankThemeCard({
    theme: card,
    guildName: 'The Titan Ghouls',
    username: 'zeke_yeager',
    cash: 9789376,
    shards: 9954460,
    rank: 1,
    totalMembers: 288,
    level: 100,
    voiceMinutes: 1240,
    reputation: 3,
    aura: 71,
  });
  assert.ok(png.length > 20_000, `${card.name} rendered an empty image`);
  assert.equal(png.subarray(1, 4).toString(), 'PNG', `${card.name} is not a PNG`);
  fs.writeFileSync(`previews/rank-card-${card.key}.png`, png);
}

console.log('rank card checks passed');
console.log(RANK_CARDS.map((card) => `${card.name}: ${card.price.toLocaleString('en-US')} shards`).join('\n'));
