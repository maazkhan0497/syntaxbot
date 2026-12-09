#!/usr/bin/env node
/**
 * Focused Titan Shards checks: schema, atomic wallet operations, cooldowns,
 * shop purchases, merging, rolls, market, bracket, robbery, drops and restart
 * persistence. Uses a throwaway SQLite database; no Discord token or network.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-rpg.db');
process.env.DATABASE_PATH = './data/check-rpg.db';
process.env.IMAGE_CACHE_DIR = './data/check-rpg-images';
process.env.LOG_LEVEL = 'warn';
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const rpg = await import('../src/lib/rpg-db.js');
const config = await import('../src/lib/rpg-config.js');
const catalog = await import('../src/lib/rpg-catalog.js');

const G = 'rpg-test-guild';
let balance = 0;
const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

await check('schema includes every RPG table and migration version', () => {
  const tables = db.getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'rpg_%'").all();
  const names = new Set(tables.map((row) => row.name));
  for (const table of ['rpg_users', 'rpg_cooldowns', 'rpg_inventory', 'rpg_gear', 'rpg_collectibles', 'rpg_market', 'rpg_roll_stock', 'rpg_rolls', 'rpg_drops', 'rpg_transactions', 'rpg_trades']) {
    assert.ok(names.has(table), `${table} missing`);
  }
  assert.equal(db.getDb().pragma('user_version', { simple: true }), db.SCHEMA_VERSION);
  assert.ok(names.has('rpg_card_roles'), 'rpg_card_roles missing');
});

await check('currency displays use the Titanshards server emoji', () => {
  assert.equal(config.RPG.currency.emoji, '<:Titanshards:1576308495169618061>');
  assert.match(config.formatShards(1234), /^<:Titanshards:1576308495169618061> \*\*1,234\*\* Titan Shards$/);
});

await check('wallet starts at zero and accepts exactly one credit', () => {
  const user = rpg.getRpgUser(G, 'u1');
  assert.equal(user.balance, 0);
  const updated = rpg.creditBalance(G, 'u1', 1000, { kind: 'test' });
  assert.equal(updated.balance, 1000);
  balance = updated.balance;
});

await check('earning claim pays once and then respects the persistent cooldown', () => {
  const first = rpg.claimEarning({ guildId: G, userId: 'u1', command: 'work', reward: 200 });
  assert.equal(first.ok, true);
  assert.equal(first.amount, 200);
  assert.equal(first.balance, 1200);
  const second = rpg.claimEarning({ guildId: G, userId: 'u1', command: 'work', reward: 200 });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'cooldown');
  assert.ok(second.remaining > 0);
  balance = 1200;
});

await check('owner bypass ignores the earning cooldown', () => {
  const first = rpg.claimEarning({ guildId: G, userId: 'owner-bypass', command: 'work', reward: 10, ignoreCooldown: true });
  const second = rpg.claimEarning({ guildId: G, userId: 'owner-bypass', command: 'work', reward: 10, ignoreCooldown: true });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(rpg.getRpgUser(G, 'owner-bypass').balance, 20);
});

await check('owner bypass ignores the invest cooldown', () => {
  rpg.creditBalance(G, 'owner-invest', 1000, { kind: 'test' });
  const first = rpg.investShards({ guildId: G, userId: 'owner-invest', amount: 100, ignoreCooldown: true, random: () => 0.99 });
  const second = rpg.investShards({ guildId: G, userId: 'owner-invest', amount: 100, ignoreCooldown: true, random: () => 0.99 });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
});

await check('owner bypass ignores the robbery cooldown', () => {
  rpg.creditBalance(G, 'owner-robber', 1000, { kind: 'test' });
  rpg.creditBalance(G, 'rob-target', 1000, { kind: 'test' });
  const first = rpg.robUser({ guildId: G, robberId: 'owner-robber', targetId: 'rob-target', ignoreCooldown: true, random: () => 0.1 });
  const second = rpg.robUser({ guildId: G, robberId: 'owner-robber', targetId: 'rob-target', ignoreCooldown: true, random: () => 0.1 });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
});

await check('bonus items are granted atomically with the reward', () => {
  const result = rpg.claimEarning({
    guildId: G,
    userId: 'u1',
    command: 'fish',
    reward: 50,
    bonusItemKey: 'cigarettes:marlboro',
  });
  assert.equal(result.ok, true);
  const rows = rpg.listInventory(G, 'u1');
  assert.equal(rows.find((row) => row.item_key === 'cigarettes:marlboro')?.quantity, 1);
});

await check('transfers cannot overdraw and leave both wallets consistent', () => {
  const before = rpg.getRpgUser(G, 'u1').balance;
  const sent = rpg.transferBalance({ guildId: G, fromUser: 'u1', toUser: 'u2', amount: 300 });
  assert.equal(sent.from.balance, before - 300);
  assert.equal(sent.to.balance, 300);
  assert.throws(
    () => rpg.transferBalance({ guildId: G, fromUser: 'u2', toUser: 'u1', amount: 999999 }),
    (error) => error.code === 'insufficient',
  );
  assert.equal(rpg.getRpgUser(G, 'u2').balance, 300);
  balance = rpg.getRpgUser(G, 'u1').balance;
});

await check('shop purchase debits once, rejects overspend, and auto-equips gear', () => {
  const user = rpg.getRpgUser(G, 'u1');
  const item = catalog.resolveItem('gear:sword:1');
  const bought = rpg.purchaseCatalogItem({ guildId: G, userId: 'u1', itemKey: item.key });
  assert.equal(bought.balance, user.balance - item.price);
  const gear = rpg.listGear(G, 'u1', 'sword');
  assert.equal(gear.length, 1);
  assert.equal(gear[0].equipped, 1);
  assert.throws(
    () => rpg.purchaseCatalogItem({ guildId: G, userId: 'u2', itemKey: 'apartments:penthouse' }),
    (error) => error.code === 'insufficient',
  );
});

await check('role purchase creates a collectible and rejects a duplicate', () => {
  rpg.creditBalance(G, 'u2', 5000, { kind: 'test' });
  const bought = rpg.purchaseCatalogItem({ guildId: G, userId: 'u2', itemKey: 'role:cadet' });
  assert.equal(bought.item.name, 'Survey Corps Cadet');
  assert.ok(rpg.getCollectible(G, 'u2', 'role:cadet'));
  assert.throws(
    () => rpg.purchaseCatalogItem({ guildId: G, userId: 'u2', itemKey: 'role:cadet' }),
    (error) => error.code === 'already_owned',
  );
});

await check('three matching pieces merge into the next class and cannot exceed class 30', () => {
  db.getDb().prepare(
    `INSERT INTO rpg_gear (guild_id, user_id, kind, class, durability, equipped, created_at)
     VALUES (?, ?, 'helmet', 1, 100, 0, ?), (?, ?, 'helmet', 1, 100, 0, ?), (?, ?, 'helmet', 1, 100, 0, ?)`,
  ).run(G, 'u3', 1, G, 'u3', 1, G, 'u3', 1);
  const merged = rpg.mergeGear({ guildId: G, userId: 'u3', kind: 'helmet' });
  assert.equal(merged.created, 2);
  assert.equal(rpg.listGear(G, 'u3', 'helmet').filter((row) => row.class === 1).length, 0);
  assert.equal(rpg.listGear(G, 'u3', 'helmet')[0].class, 2);

  for (let index = 0; index < 3; index += 1) {
    db.getDb().prepare(
      'INSERT INTO rpg_gear (guild_id, user_id, kind, class, durability, equipped, created_at) VALUES (?, ?, ?, 30, 100, 0, ?)',
    ).run(G, 'u3', 'armor', 1);
  }
  assert.throws(
    () => rpg.mergeGear({ guildId: G, userId: 'u3', kind: 'armor' }),
    (error) => error.code === 'max_class',
  );
});

await check('roll stock restocks, debits, grants a prize and reduces the remaining copy', () => {
  rpg.creditBalance(G, 'u4', 2000, { kind: 'test' });
  const stock = rpg.ensureRollStock(G);
  assert.ok(stock.length > 0);
  const result = rpg.performRoll({ guildId: G, userId: 'u4', random: () => 0 });
  assert.ok(result.prize);
  assert.equal(result.balance, 2000 - config.RPG.roll.cost);
  assert.ok(result.remaining >= 0);
  assert.ok(rpg.listRollHistory(G, 'u4').length >= 1);
});

await check('a duplicate role roll pays compensation instead of duplicating the role', () => {
  rpg.creditBalance(G, 'u5', 2000, { kind: 'test' });
  db.getDb().prepare(
    'INSERT INTO rpg_collectibles (guild_id, user_id, item_key, equipped, created_at) VALUES (?, ?, ?, 0, ?)',
  ).run(G, 'u5', 'role:cadet', 1);
  db.getDb().prepare("UPDATE rpg_roll_stock SET stock = 0 WHERE guild_id = ?").run(G);
  db.getDb().prepare("UPDATE rpg_roll_stock SET stock = 1 WHERE guild_id = ? AND item_key = 'role:cadet'").run(G);
  const result = rpg.performRoll({ guildId: G, userId: 'u5', random: () => 0 });
  assert.equal(result.prize.key, 'role:cadet');
  assert.equal(result.duplicate, true);
  assert.ok(result.compensation >= 50);
  assert.equal(rpg.listCollectibles(G, 'u5').filter((row) => row.item_key === 'role:cadet').length, 1);
});

await check('market transfers a role and a rank card without duplicating either', () => {
  // Fund the seller from the live catalogue so shop price changes do not make
  // this logic check fail.
  const sellerBudget =
    catalog.resolveItem('role:scout').price + catalog.resolveItem('cards:bronze').price;
  rpg.creditBalance(G, 'seller', sellerBudget, { kind: 'test' });
  rpg.creditBalance(G, 'buyer', 3000, { kind: 'test' });
  rpg.purchaseCatalogItem({ guildId: G, userId: 'seller', itemKey: 'role:scout' });
  rpg.purchaseCatalogItem({ guildId: G, userId: 'seller', itemKey: 'cards:bronze' });

  const roleListing = rpg.createMarketListing({ guildId: G, userId: 'seller', itemRef: 'role:scout', price: 2000 });
  const boughtRole = rpg.buyMarketListing({ guildId: G, buyerId: 'buyer', listingId: roleListing.id });
  assert.equal(boughtRole.balance, 1000);
  assert.ok(rpg.getCollectible(G, 'buyer', 'role:scout'));
  assert.equal(rpg.getCollectible(G, 'seller', 'role:scout'), null);

  const cardListing = rpg.createMarketListing({ guildId: G, userId: 'seller', itemRef: 'cards:bronze', price: 400 });
  const beforeBuyerCard = rpg.listInventory(G, 'buyer').find((row) => row.item_key === 'cards:bronze')?.quantity || 0;
  rpg.buyMarketListing({ guildId: G, buyerId: 'buyer', listingId: cardListing.id });
  const afterBuyerCard = rpg.listInventory(G, 'buyer').find((row) => row.item_key === 'cards:bronze')?.quantity || 0;
  assert.equal(afterBuyerCard, beforeBuyerCard + 1);
  assert.equal(rpg.listMarket(G).length, 0);
});

await check('bracket sale removes the item and pays the quoted amount', () => {
  rpg.creditBalance(G, 'u6', catalog.resolveItem('cards:silver').price, { kind: 'test' });
  rpg.purchaseCatalogItem({ guildId: G, userId: 'u6', itemKey: 'cards:silver' });
  const quote = rpg.bracketQuote(G, 'u6', 'cards:silver');
  const before = rpg.getRpgUser(G, 'u6').balance;
  const sale = rpg.sellToBot({ guildId: G, userId: 'u6', itemRef: 'cards:silver' });
  assert.equal(sale.payout, quote.payout);
  assert.equal(sale.balance, before + quote.payout);
  assert.equal(rpg.listInventory(G, 'u6').some((row) => row.item_key === 'cards:silver'), false);
});

await check('robbery transfers only on success and respects protection', () => {
  rpg.creditBalance(G, 'victim', 1000, { kind: 'test' });
  rpg.creditBalance(G, 'thief', 100, { kind: 'test' });
  const success = rpg.robUser({ guildId: G, robberId: 'thief', targetId: 'victim', random: () => 0 });
  assert.equal(success.success, true);
  assert.equal(success.amount, 50);
  assert.equal(rpg.getRpgUser(G, 'victim').balance, 950);
  assert.equal(rpg.getRpgUser(G, 'thief').balance, 150);

  db.getDb().prepare('UPDATE rpg_users SET protection_until = ? WHERE guild_id = ? AND user_id = ?').run(
    Math.floor(Date.now() / 1000) + 3600,
    G,
    'victim',
  );
  const protectedAttempt = rpg.robUser({ guildId: G, robberId: 'other', targetId: 'victim', random: () => 0 });
  assert.equal(protectedAttempt.reason, 'protected');
});

await check('a failed robbery fines the robber without making a negative balance', () => {
  const before = rpg.getRpgUser(G, 'thief').balance;
  const failed = rpg.robUser({ guildId: G, robberId: 'thief', targetId: 'victim', random: () => 0.99 });
  assert.equal(failed.reason, 'cooldown');
  // A fresh robber exercises the failure path.
  rpg.creditBalance(G, 'thief2', 10, { kind: 'test' });
  rpg.creditBalance(G, 'victim2', 500, { kind: 'test' });
  const result = rpg.robUser({ guildId: G, robberId: 'thief2', targetId: 'victim2', random: () => 0.99 });
  assert.equal(result.success, false);
  assert.ok(result.penalty >= 0);
  assert.ok(rpg.getRpgUser(G, 'thief2').balance >= 0);
  assert.ok(before >= 0);
});

await check('a drop can only be claimed once', () => {
  const drop = rpg.createDrop({ guildId: G, channelId: 'c1', amount: 90 });
  assert.equal(drop.amount, 90);
  const first = rpg.claimDrop({ guildId: G, userId: 'u7' });
  assert.equal(first.ok, true);
  assert.equal(first.amount, 90);
  const second = rpg.claimDrop({ guildId: G, userId: 'u8' });
  assert.equal(second.ok, false);
});

await check('owner grants add Shards, cards, role cards and gear without charging', () => {
  const userId = 'owner-grant-user';
  const before = rpg.getRpgUser(G, userId).balance;
  const credited = rpg.creditBalance(G, userId, 1234, { kind: 'owner_grant' });
  assert.equal(credited.balance, before + 1234);

  assert.equal(catalog.findCatalogItem('Gold Rank Card')?.key, 'cards:gold');
  const card = rpg.grantCatalogItem({ guildId: G, userId, itemKey: 'cards:bronze', quantity: 2 });
  assert.equal(card.duplicate, false);
  assert.equal(card.quantity, 2);
  assert.equal(rpg.listInventory(G, userId).find((row) => row.item_key === 'cards:bronze')?.quantity, 2);

  const role = rpg.grantCatalogItem({ guildId: G, userId, itemKey: 'role:cadet' });
  assert.equal(role.duplicate, false);
  assert.ok(rpg.listCollectibles(G, userId).some((row) => row.item_key === 'role:cadet'));
  const duplicate = rpg.grantCatalogItem({ guildId: G, userId, itemKey: 'role:cadet' });
  assert.equal(duplicate.duplicate, true);

  const gear = rpg.grantCatalogItem({ guildId: G, userId, itemKey: 'gear:sword:5' });
  assert.equal(gear.type, 'gear');
  assert.ok(rpg.listGear(G, userId, 'sword').some((row) => row.class === 5));
  assert.throws(() => rpg.grantCatalogItem({ guildId: G, userId, itemKey: 'gear:sword:5', quantity: 2 }), /one at a time/);
});

await check('balances and cooldowns survive a database restart', () => {
  const beforeUser = rpg.getRpgUser(G, 'u1');
  const beforeCooldown = rpg.getCooldown(G, 'u1', 'work');
  db.closeDatabase();
  db.openDatabase();
  const afterUser = rpg.getRpgUser(G, 'u1');
  const afterCooldown = rpg.getCooldown(G, 'u1', 'work');
  assert.equal(afterUser.balance, beforeUser.balance);
  assert.equal(afterUser.total_earned, beforeUser.total_earned);
  assert.equal(afterCooldown.ready_at, beforeCooldown.ready_at);
});

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} RPG checks passed`);
if (failed) process.exit(1);
