#!/usr/bin/env node
/**
 * `/serverinfo` panel checks: the overview reads live guild numbers, every
 * guideline button has its own embed, and the button handler only answers its
 * own custom ids. No Discord token needed.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-serverinfo.db');
process.env.DATABASE_PATH = './data/check-serverinfo.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
process.env.PUBLIC_URL = 'https://example.test';
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const { economySummary } = await import('../src/lib/rpg-db.js');
const {
  serverInfoEmbed,
  serverInfoPayload,
  sectionEmbed,
  handleServerInfoComponent,
  SECTIONS,
} = await import('../src/lib/server-info.js');
const { config } = await import('../src/lib/config.js');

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

/* --------------------------------------------------------------- fake guild */

const TEXT = 0;
const VOICE = 2;
const CATEGORY = 4;
const FORUM = 15;

const guild = {
  id: '100',
  name: 'The Titan Ghouls',
  ownerId: '111',
  memberCount: 1234,
  premiumSubscriptionCount: 7,
  premiumTier: 2,
  verificationLevel: 2,
  createdTimestamp: Date.UTC(2024, 0, 15),
  iconURL: () => 'https://cdn.example/icon.png',
  bannerURL: () => null,
  channels: {
    cache: new Map([
      ['1', { id: '1', type: TEXT }],
      ['2', { id: '2', type: TEXT }],
      ['3', { id: '3', type: VOICE }],
      ['4', { id: '4', type: CATEGORY }],
      ['5', { id: '5', type: FORUM }],
    ]),
  },
  roles: {
    cache: new Map([
      ['100', { id: '100', name: '@everyone' }],
      ['201', { id: '201', name: 'Staff' }],
      ['202', { id: '202', name: 'Survey Corps Cadet' }],
    ]),
  },
  emojis: { cache: new Map([['1', { id: '1' }], ['2', { id: '2' }]]) },
};

const json = (embed) => embed.toJSON();

await check('the overview embed reads the live guild numbers', async () => {
  const embed = json(serverInfoEmbed(guild));
  assert.match(embed.title, /The Titan Ghouls/);
  const fields = Object.fromEntries(embed.fields.map((field) => [field.name, field.value]));
  assert.match(fields['👥 Members'], /1,234/);
  assert.match(fields['🚀 Boosts'], /7 · Tier 2/);
  assert.match(fields['💬 Channels'], /2 text · 1 voice/);
  assert.equal(fields['🎭 Roles'], '2');
  assert.equal(fields['😄 Emojis'], '2');
  assert.match(fields['🛡️ Verification'], /Medium/);
  assert.match(fields['👑 Owner'], /<@111>/);
  assert.ok(fields['📅 Created'].includes('<t:'), 'created date should be a Discord timestamp');
  assert.ok(Object.keys(fields).some((name) => name.includes('Titan Shards')), 'currency line missing');
  assert.ok(embed.description.length <= 4096);
});

await check('the economy line matches the database', async () => {
  economySummary(guild.id);
  const before = economySummary(guild.id).shards;
  const embed = json(serverInfoEmbed(guild));
  const line = embed.fields.find((field) => field.name.includes('Titan Shards'));
  assert.ok(line, 'currency field missing');
  assert.ok(line.value.includes(before.toLocaleString('en-US')), `expected ${before} in ${line.value}`);
});

await check('the panel carries every guideline button plus the website link', async () => {
  const payload = serverInfoPayload(guild);
  const buttons = payload.components.flatMap((row) => row.toJSON().components);
  const customIds = buttons.map((button) => button.custom_id).filter(Boolean);
  assert.equal(customIds.length, SECTIONS.length, 'one button per section');
  for (const section of SECTIONS) assert.ok(customIds.includes(`sinfo:${section.key}`), `${section.key} missing`);
  const link = buttons.find((button) => button.style === 5);
  assert.ok(link, 'website link button missing');
  assert.equal(link.url, config.publicUrl);
  assert.ok(payload.components.length <= 5, 'Discord allows five action rows');
});

await check('every section renders a titled embed inside Discord limits', async () => {
  for (const section of SECTIONS) {
    const embed = json(sectionEmbed(section.key, guild));
    assert.ok(embed.title && embed.title.length <= 256, `${section.key} title`);
    assert.ok(embed.description && embed.description.length <= 4096, `${section.key} description`);
    assert.ok((embed.fields || []).length <= 25);
    assert.ok(embed.footer?.text?.length <= 2048);
  }
  assert.equal(sectionEmbed('nope', guild), null);
});

await check('the button handler answers only its own ids and replies privately', async () => {
  const replies = [];
  const interaction = {
    customId: 'sinfo:rules',
    guild,
    isButton: () => true,
    message: { flags: { has: () => false } },
    reply: async (payload) => replies.push(payload),
  };
  assert.equal(await handleServerInfoComponent(interaction), true);
  assert.equal(replies.length, 1);
  assert.match(json(replies[0].embeds[0]).title, /Server rules/);
  assert.ok(replies[0].flags && replies[0].flags !== 0, 'the private reply must be ephemeral');

  const foreign = { customId: 'bld:home', isButton: () => true, reply: async () => {} };
  assert.equal(await handleServerInfoComponent(foreign), false);

  const unknown = {
    customId: 'sinfo:missing',
    guild,
    isButton: () => true,
    message: { flags: { has: () => false } },
    reply: async (payload) => replies.push(payload),
  };
  assert.equal(await handleServerInfoComponent(unknown), true);
});

await check('pressing a button on the private copy edits it instead of stacking', async () => {
  const updates = [];
  const interaction = {
    customId: 'sinfo:trading',
    guild,
    isButton: () => true,
    message: { flags: { has: () => true } },
    update: async (payload) => updates.push(payload),
    reply: async () => {},
  };
  assert.equal(await handleServerInfoComponent(interaction), true);
  assert.equal(updates.length, 1);
  assert.match(json(updates[0].embeds[0]).title, /Trading guidelines/);
});

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} server-info checks passed`);
if (failed) process.exit(1);
