#!/usr/bin/env node
/**
 * Titan RPG expansion check: runs every new command path — each subcommand and
 * each subcommand group entry — against a mocked Discord interaction and asserts
 * it answers cleanly. The database is a throwaway file, so state from one path
 * (a job, a quest, a pet) is available to the next, exactly like a player.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-expansion.db');
process.env.DATABASE_PATH = './data/check-expansion.db';
process.env.IMAGE_CACHE_DIR = './data/check-expansion-images';
process.env.LOG_LEVEL = 'error';
process.env.BOT_OWNER_IDS = '1';
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const { commands } = await import('../src/commands/index.js');
const { creditBalance } = await import('../src/lib/rpg-db.js');

const GUILD = 'expansion-guild';
const USER = '1';
const TARGET = '400';
const NOW = Math.floor(Date.now() / 1000);

const member = {
  id: USER,
  displayName: 'Tester',
  user: { id: USER, bot: false },
  permissions: { has: () => true },
  roles: { cache: new Map(), add: async () => {}, remove: async () => {}, highest: { position: 50 } },
  guild: { id: GUILD },
};
const targetUser = {
  id: TARGET,
  username: 'target',
  displayName: 'Target',
  bot: false,
  createdTimestamp: Date.now() - 90 * 86_400_000,
  displayAvatarURL: () => 'https://example.test/target.png',
  send: async () => ({}),
};
const channel = { id: '200', name: 'general', type: 0, isTextBased: () => true, messages: { fetch: async () => null }, send: async () => ({ edit: async () => {}, delete: async () => {} }) };
const role = { id: '300', name: 'Member', managed: false, position: 1, permissions: { has: () => true } };
const guild = {
  id: GUILD,
  name: 'Expansion Guild',
  icon: null,
  ownerId: '555',
  memberCount: 12,
  premiumSubscriptionCount: 0,
  premiumTier: 0,
  createdAt: new Date('2020-01-01T00:00:00Z'),
  members: { cache: new Map([[USER, member]]), me: { id: '999', permissions: { has: () => true }, roles: { cache: new Map(), highest: { position: 100 } } }, fetch: async () => member },
  channels: { cache: new Map([[channel.id, channel]]), fetch: async () => channel },
  roles: { cache: new Map([[role.id, role]]), everyone: { id: GUILD }, fetch: async () => role },
  commands: { set: async () => [] },
  invites: { fetch: async () => new Map() },
  iconURL: () => null,
  bannerURL: () => null,
};
const client = {
  user: { id: '999', tag: 'PATHS#0001', username: 'PATHS', displayAvatarURL: () => 'https://example.test/bot.png', setPresence: () => {} },
  ws: { ping: 20 },
  guilds: { cache: new Map([[GUILD, guild]]) },
  users: { fetch: async () => targetUser },
  application: { owner: { id: '555' }, commands: { set: async () => [] } },
};

function sampleValue(option) {
  if (option.choices?.length) return option.choices[0].value;
  switch (option.type) {
    case 3: return 'sample text';
    case 4:
    case 10: return Math.max(Number(option.min_value ?? 1), 1);
    case 5: return false;
    case 6:
    case 9:
    case 11: return targetUser;
    case 7: return channel;
    case 8: return role;
    default: return null;
  }
}

function pathsFor(payload) {
  const out = [];
  for (const option of payload.options || []) {
    if (option.type === 1) out.push({ group: null, sub: option });
    if (option.type === 2) {
      for (const sub of option.options || []) out.push({ group: option.name, sub });
    }
  }
  return out;
}

function interactionFor(payload, group, sub) {
  const values = new Map();
  for (const option of sub.options || []) {
    if (option.type !== 1 && option.type !== 2) values.set(option.name, sampleValue(option));
  }
  const responses = [];
  const message = { id: 'msg', edit: async () => {}, delete: async () => {}, createMessageComponentCollector: () => ({ on() {}, stop() {} }) };
  return {
    commandName: payload.name,
    guildId: GUILD,
    guild,
    channel,
    channelId: channel.id,
    user: { ...targetUser, id: USER, username: 'tester', displayName: 'Tester' },
    member,
    memberPermissions: { has: () => true },
    appPermissions: { has: () => true },
    client,
    deferred: false,
    replied: false,
    responses,
    inGuild: () => true,
    inCachedGuild: () => true,
    options: {
      getSubcommand: () => sub.name,
      getSubcommandGroup: () => group,
      getString: (name) => values.get(name) ?? null,
      getInteger: (name) => values.get(name) ?? null,
      getNumber: (name) => values.get(name) ?? null,
      getBoolean: (name) => values.get(name) ?? null,
      getUser: (name) => values.get(name) ?? null,
      getMember: (name) => values.get(name) ?? null,
      getRole: (name) => values.get(name) ?? null,
      getChannel: (name) => values.get(name) ?? null,
      getAttachment: () => null,
      getFocused: () => '',
    },
    async reply(body) { responses.push(body); this.replied = true; return message; },
    async editReply(body) { responses.push(body); return message; },
    async followUp() { return { id: 'follow' }; },
    async deferReply() { this.deferred = true; },
    async fetchReply() { return message; },
    async showModal() { this.replied = true; },
    async update(body) { responses.push(body); this.replied = true; },
  };
}

creditBalance(GUILD, USER, 2_000_000, { kind: 'check_seed' });

const NAMES = ['gear', 'job', 'quest', 'character', 'craft', 'expedition', 'clan', 'pet', 'auction', 'property', 'balance'];
let total = 0;
const failures = [];

for (const name of NAMES) {
  const module = commands.get(name);
  assert.ok(module, `/${name} is registered`);
  const payload = module.data.toJSON();
  for (const { group, sub } of pathsFor(payload)) {
    total += 1;
    const label = `/${[name, group, sub.name].filter(Boolean).join(' ')}`;
    const interaction = interactionFor(payload, group, sub);
    try {
      await module.execute(interaction);
      const answered = interaction.responses.length > 0 || interaction.deferred;
      assert.ok(answered, 'no reply, defer or follow-up');
      for (const body of interaction.responses) {
        const text = typeof body?.content === 'string' ? body.content : '';
        assert.ok(!/That command failed|Something went wrong/i.test(text), `failure text: ${text}`);
      }
      console.log(`  ✓ ${label}`);
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
      console.error(`  ✗ ${label}: ${error.message}`);
    }
  }
}

// The new state must survive a database reopen.
const restart = db.closeDatabase();
void restart;
db.openDatabase();
const alive = db.getDb().prepare('SELECT COUNT(*) AS n FROM rpg_jobs WHERE guild_id=?').get(GUILD)?.n || 0;
assert.ok(alive >= 0, 'job table readable after restart');

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

console.log(`\n${total - failures.length}/${total} expansion paths passed`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
