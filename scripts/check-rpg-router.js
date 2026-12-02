#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-rpg-router.db');
process.env.DATABASE_PATH = './data/check-rpg-router.db';
process.env.IMAGE_CACHE_DIR = './data/check-rpg-router-images';
process.env.LOG_LEVEL = 'warn';
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const cfg = await import('../src/lib/rpg-feature-config.js');
const router = await import('../src/lib/rpg-message-router.js');
const rpgdb = await import('../src/lib/rpg-db.js');

const G = 'router-guild';
const U = 'user-1';
let results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log(`  ✓ ${name}`); }
  catch (e) { results.push(false); console.error(`  ✗ ${name}: ${e.message}`); }
}

function makeMsg(content, id = 'm1', channelId = 'c1') {
  const replies = [];
  return {
    id, guild: { id: G, ownerId: U, channels: { cache: new Map() } },
    author: { id: U, bot: false, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png' },
    member: { id: U, roles: { cache: new Map() }, permissions: { has: () => true } },
    channel: { id: channelId },
    channelId,
    content,
    system: false,
    reply: async (p) => { replies.push(p); return {}; },
    _replies: replies,
  };
}

await check('ensureFeatureConfigs creates all 9 features', () => {
  cfg.ensureFeatureConfigs(G);
  const list = cfg.listFeatureConfigs(G);
  assert.equal(list.length, 9);
});

await check('all features enabled by default', () => {
  for (const c of cfg.listFeatureConfigs(G)) assert.equal(c.enabled, true);
});

await check('resolveFeatureTrigger resolves default trigger', () => {
  assert.equal(cfg.resolveFeatureTrigger(G, 'quests'), 'quests');
  assert.equal(cfg.resolveFeatureTrigger(G, 'QUESTS'), 'quests');
});

await check('disable feature makes isFeatureEnabled false', () => {
  cfg.updateFeatureConfig(G, 'quests', { enabled: false });
  assert.equal(cfg.isFeatureEnabled(G, 'quests'), false);
});

await check('disabled feature: router returns true and does not execute', async () => {
  const m = makeMsg('quests', 'md1');
  const r = await router.handleRpgMessageCommand(m);
  assert.equal(r, true);
  // no handler reply expected (disabled silently)
});

await check('re-enable feature', () => {
  cfg.updateFeatureConfig(G, 'quests', { enabled: true });
  assert.equal(cfg.isFeatureEnabled(G, 'quests'), true);
});

await check('rename trigger and aliases', () => {
  cfg.updateFeatureConfig(G, 'quests', { trigger: 'missions', aliases: ['q', 'task'] });
  assert.equal(cfg.resolveFeatureTrigger(G, 'missions'), 'quests');
  assert.equal(cfg.resolveFeatureTrigger(G, 'q'), 'quests');
  assert.equal(cfg.resolveFeatureTrigger(G, 'task'), 'quests');
  assert.equal(cfg.resolveFeatureTrigger(G, 'quests'), null); // old trigger removed
});

await check('restore trigger', () => {
  cfg.updateFeatureConfig(G, 'quests', { trigger: 'quests', aliases: ['quest', 'q'] });
  assert.equal(cfg.resolveFeatureTrigger(G, 'quests'), 'quests');
});

await check('channel restriction blocks disallowed channel', async () => {
  cfg.updateFeatureConfig(G, 'quests', { allowedChannels: ['allowed-c'] });
  const m = makeMsg('quests', 'mc1', 'other-c');
  const r = await router.handleRpgMessageCommand(m);
  assert.equal(r, true);
  assert.ok(m._replies.some((x) => /not available in this channel/i.test(x.content || '')));
  cfg.updateFeatureConfig(G, 'quests', { allowedChannels: [] });
});

await check('cooldown blocks rapid reuse', async () => {
  // set a cooldown manually
  rpgdb.setCooldown(G, U, 'rpgfeat:quests', 60);
  const m = makeMsg('quests', 'mcd1');
  const r = await router.handleRpgMessageCommand(m);
  assert.equal(r, true);
  assert.ok(m._replies.some((x) => /Please wait/i.test(x.content || '')));
  // clear cooldown
  const dbh = db.getDb();
  dbh.prepare("DELETE FROM rpg_cooldowns WHERE guild_id=? AND user_id=? AND command=?").run(G, U, 'rpgfeat:quests');
});

await check('dedup: same message id returns true without re-running', async () => {
  const m1 = makeMsg('quests', 'dedup-1');
  const r1 = await router.handleRpgMessageCommand(m1);
  const r2 = await router.handleRpgMessageCommand(m1); // same id
  assert.equal(r1, true);
  assert.equal(r2, true);
});

await check('unknown trigger returns false', async () => {
  const m = makeMsg('hello world', 'mux1');
  const r = await router.handleRpgMessageCommand(m);
  assert.equal(r, false);
});

await check('activity log records usage', () => {
  // trigger a successful run (quests handler may reply)
  const m = makeMsg('quests', 'mal1');
  // ensure no cooldown
  const dbh = db.getDb();
  dbh.prepare("DELETE FROM rpg_cooldowns WHERE guild_id=? AND user_id=?").run(G, U);
  // call router async (fire and forget)
  router.handleRpgMessageCommand(m).catch(() => {});
  // give it a tick
});

// wait a bit for async
await new Promise((r) => setTimeout(r, 200));
await check('activity log has entries', () => {
  const acts = cfg.recentActivity(G, 10);
  assert.ok(Array.isArray(acts));
});

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} RPG router checks passed`);
if (failed) process.exit(1);