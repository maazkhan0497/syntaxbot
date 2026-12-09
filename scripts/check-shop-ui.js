#!/usr/bin/env node
/** Shop and bracket component checks. No Discord token needed. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-shop-ui.db');
process.env.DATABASE_PATH = './data/check-shop-ui.db';
process.env.IMAGE_CACHE_DIR = './data/check-shop-ui-images';
process.env.LOG_LEVEL = 'warn';
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const rpg = await import('../src/lib/rpg-db.js');
const ui = await import('../src/lib/rpg-ui.js');
const catalog = await import('../src/lib/rpg-catalog.js');
const roleCards = await import('../src/lib/rpg-roles.js');

const G = 'shop-test-guild';
const USER = 'buyer';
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

function makeInteraction(customId, values, userId = USER, extra = {}) {
  const calls = { update: [], reply: [] };
  return {
    call: {
      ...extra,
      customId,
      user: { id: userId },
      guildId: G,
      values,
      isButton: () => !values,
      isStringSelectMenu: () => Boolean(values),
      deferred: false,
      update: async (payload) => calls.update.push(payload),
      editReply: async (payload) => calls.update.push(payload),
      deferUpdate: async function deferUpdate() { this.deferred = true; },
      reply: async (payload) => calls.reply.push(payload),
      followUp: async (payload) => calls.reply.push(payload),
    },
    calls,
  };
}

function componentIds(payload) {
  return (payload.components || []).flatMap((row) =>
    row.toJSON().components.map((component) => component.custom_id),
  );
}

function embedJson(embed) {
  const json = embed.toJSON();
  assert.ok((json.title || '').length <= 256);
  assert.ok((json.description || '').length <= 4096);
  for (const field of json.fields || []) assert.ok(field.value.length <= 1024);
  return json;
}

await check('every shop page fits Discord limits and every custom id fits 100 characters', async () => {
  for (const category of catalog.SHOP_CATEGORIES) {
    const first = ui.shopPayload({ user: { id: USER } }, category.key, 0);
    assert.ok(first, category.key);
    embedJson(first.embeds[0]);
    const pageCount = Math.ceil(catalog.shopItems(category.key).length / ui.SHOP_PAGE_SIZE);
    for (let page = 0; page < pageCount; page += 1) {
      const payload = ui.shopPayload({ user: { id: USER } }, category.key, page);
      embedJson(payload.embeds[0]);
      for (const id of componentIds(payload)) assert.ok(id.length <= 100, `${id} is ${id.length}`);
      const select = payload.components[0].toJSON().components[0];
      for (const option of select.options) assert.ok(option.value.length <= 100);
    }
  }
});

await check('browsing roles → item → buy → confirm debits once and grants the item', async () => {
  rpg.creditBalance(G, USER, 5000, { kind: 'test' });
  const price = catalog.resolveItem('role:cadet').price;
  const start = rpg.getRpgUser(G, USER).balance;
  const shop = ui.shopPayload({ user: { id: USER } }, 'roles', 0);
  const selectId = shop.components[0].toJSON().components[0].custom_id;

  const pick = makeInteraction(selectId, ['role:cadet']);
  assert.equal(await ui.handleRpgComponent(pick.call), true);
  assert.equal(pick.calls.update.length, 1);
  const detail = embedJson(pick.calls.update[0].embeds[0]);
  assert.match(detail.title, /Survey Corps Cadet/);
  assert.match(detail.fields.find((field) => field.name === 'Price').value, new RegExp(price.toLocaleString('en-US')));

  const buyId = componentIds(pick.calls.update[0])[0];
  const buy = makeInteraction(buyId);
  assert.equal(await ui.handleRpgComponent(buy.call), true);
  assert.match(embedJson(buy.calls.update[0].embeds[0]).title, /Confirm purchase/);
  const confirmId = componentIds(buy.calls.update[0])[0];

  const confirm = makeInteraction(confirmId);
  assert.equal(await ui.handleRpgComponent(confirm.call), true);
  assert.match(embedJson(confirm.calls.update[0].embeds[0]).title, /Purchase complete/);
  assert.equal(rpg.getRpgUser(G, USER).balance, start - price);
  assert.ok(rpg.getCollectible(G, USER, 'role:cadet'));

  const replay = makeInteraction(confirmId);
  assert.equal(await ui.handleRpgComponent(replay.call), true);
  assert.match(embedJson(replay.calls.update[0].embeds[0]).title, /Purchase failed/);
  assert.equal(rpg.getRpgUser(G, USER).balance, start - price);
});

await check('buying a role card creates the Discord role and puts it on the buyer', async () => {
  rpg.creditBalance(G, USER, 20000, { kind: 'test' });
  const roles = new Map();
  const created = [];
  const added = [];
  let nextId = 900;
  const guild = {
    id: G,
    roles: {
      cache: roles,
      fetch: async (id) => roles.get(id) || null,
      create: async (options) => {
        const role = { id: String(nextId++), name: options.name, color: options.color, managed: false, position: 1 };
        roles.set(role.id, role);
        created.push(role);
        return role;
      },
    },
    members: {
      me: {
        permissions: { has: () => true },
        roles: { highest: { position: 10, comparePositionTo: (role) => 10 - (role?.position ?? 0) } },
      },
    },
  };
  const member = {
    id: USER,
    roles: { add: async (role) => { added.push(role); }, remove: async () => {} },
  };

  const shop = ui.shopPayload({ user: { id: USER } }, 'roles', 0);
  const selectId = shop.components[0].toJSON().components[0].custom_id;
  const pick = makeInteraction(selectId, ['role:guard']);
  await ui.handleRpgComponent(pick.call);
  const buyId = componentIds(pick.calls.update[0])[0];
  const buy = makeInteraction(buyId);
  await ui.handleRpgComponent(buy.call);
  const confirmId = componentIds(buy.calls.update[0])[0];

  const confirm = makeInteraction(confirmId, undefined, USER, { guild, member });
  assert.equal(await ui.handleRpgComponent(confirm.call), true);
  const success = embedJson(confirm.calls.update[0].embeds[0]);
  assert.match(success.title, /Purchase complete/);
  assert.match(success.description, /is now on your profile/);
  assert.equal(created.length, 1);
  assert.equal(created[0].name, 'Wall Guard');
  assert.equal(added.length, 1);
  assert.equal(added[0].id, created[0].id);
  const owned = rpg.getCollectible(G, USER, 'role:guard');
  assert.equal(owned.equipped, 1);
  assert.equal(owned.role_id, created[0].id);

  // Syncing fills in every other advertised role and never duplicates one.
  const first = await roleCards.syncCardRoles(guild);
  assert.equal(first.created.length, catalog.ROLE_ITEMS.length - 1);
  const second = await roleCards.syncCardRoles(guild);
  assert.equal(second.created.length, 0);
  assert.equal(second.existing.length, catalog.ROLE_ITEMS.length);
  assert.equal(roles.size, catalog.ROLE_ITEMS.length);
});

await check('pagination moves next and previous without leaving the category', async () => {
  const page0 = ui.shopPayload({ user: { id: USER } }, 'equipment', 0);
  const buttons = page0.components[1].toJSON().components;
  const next = makeInteraction(buttons[1].custom_id);
  assert.equal(await ui.handleRpgComponent(next.call), true);
  const page1 = next.calls.update[0];
  assert.match(embedJson(page1.embeds[0]).description, /Page 2\//);
  const backButton = page1.components[1].toJSON().components[0];
  const prev = makeInteraction(backButton.custom_id);
  assert.equal(await ui.handleRpgComponent(prev.call), true);
  assert.match(embedJson(prev.calls.update[0].embeds[0]).description, /Page 1\//);
});

await check('bracket confirmation sells a spare rank card for the quoted amount', async () => {
  rpg.creditBalance(G, USER, 20000, { kind: 'test' });
  rpg.purchaseCatalogItem({ guildId: G, userId: USER, itemKey: 'cards:bronze' });
  const before = rpg.getRpgUser(G, USER).balance;
  const interaction = { guildId: G, user: { id: USER } };
  const quote = rpg.bracketQuote(G, USER, 'cards:bronze');
  const payload = ui.bracketPayload(interaction, 'cards:bronze');
  assert.match(embedJson(payload.embeds[0]).description, new RegExp(String(quote.payout)));

  const confirmId = componentIds(payload)[0];
  const confirm = makeInteraction(confirmId);
  assert.equal(await ui.handleRpgComponent(confirm.call), true);
  assert.match(embedJson(confirm.calls.update[0].embeds[0]).title, /Sale complete/);
  assert.equal(rpg.getRpgUser(G, USER).balance, before + quote.payout);
  assert.throws(() => rpg.bracketQuote(G, USER, 'cards:bronze'), /do not own/i);
});

await check('another member cannot open shop controls and old controls expire', async () => {
  const shop = ui.shopPayload({ user: { id: USER } }, 'roles', 0);
  const selectId = shop.components[0].toJSON().components[0].custom_id;
  const intruder = makeInteraction(selectId, ['role:cadet'], 'intruder');
  assert.equal(await ui.handleRpgComponent(intruder.call), true);
  assert.equal(intruder.calls.update.length, 0);
  assert.match(intruder.calls.reply[0].content, /belongs to/);

  const [prefix, action, userId, , category, page] = selectId.split(':');
  const expiredId = [prefix, action, userId, String(Date.now() - 60 * 60 * 1000), category, page].join(':');
  const expired = makeInteraction(expiredId, ['role:cadet']);
  assert.equal(await ui.handleRpgComponent(expired.call), true);
  assert.equal(expired.calls.update.length, 0);
  assert.match(expired.calls.reply[0].content, /expired/i);
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} shop checks passed`);
if (failed) process.exit(1);
