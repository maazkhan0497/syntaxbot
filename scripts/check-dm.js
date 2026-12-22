#!/usr/bin/env node
/**
 * DM support checks: economy and personal commands carry the BotDM context,
 * the DM command list holds no server-only command, a DM interaction gets the
 * shared DM scope, and /balance and /daily answer in a DM without creating a
 * fake server row.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-dm.db');
process.env.DATABASE_PATH = './data/check-dm.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';

for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();

const { commands, commandPayload, commandsForDm } = await import('../src/commands/index.js');
const { DM_COMMANDS, DM_SCOPE, isDmCommand, isDmScope, scopeInteraction } = await import('../src/lib/dm.js');
const { getDb } = await import('../src/lib/db.js');
const { getGuildSettings } = await import('../src/lib/store.js');

const BOT_DM = 1;
const GUILD = 0;

/* ---------------------------------------------------------- command list */

for (const name of DM_COMMANDS) {
  assert.ok(commands.has(name), `/${name} in DM_COMMANDS is a real command`);
  assert.ok(isDmCommand(name), `${name} is a DM command`);
}
for (const name of ['balance', 'daily', 'work', 'shop', 'inventory', 'give', 'help']) {
  assert.ok(isDmCommand(name), `/${name} works in a DM`);
}
for (const name of ['ban', 'kick', 'warn', 'config', 'welcome', 'role', 'ticket', 'rank', 'xp']) {
  assert.equal(isDmCommand(name), false, `/${name} stays server-only`);
}

const dmPayload = commandsForDm();
assert.equal(dmPayload.length, DM_COMMANDS.length, 'DM payload keeps exactly the DM list');
for (const json of dmPayload) {
  assert.ok((json.contexts || []).includes(BOT_DM), `/${json.name} carries the BotDM context`);
}
for (const json of commandPayload) {
  const wantsDm = isDmCommand(json.name);
  const hasDm = (json.contexts || []).includes(BOT_DM);
  assert.equal(hasDm, wantsDm, `/${json.name} DM context matches the DM list`);
  assert.ok((json.contexts || []).includes(GUILD), `/${json.name} still works in servers`);
}
assert.ok(!dmPayload.some((json) => json.name === 'ban'), 'server moderation is not registered for DMs');

/* ------------------------------------------------------------ DM scope */

assert.equal(isDmScope(DM_SCOPE), true);
assert.equal(isDmScope('123456789012345678'), false);

// getGuildSettings must not create a guild row for the DM scope.
getGuildSettings(DM_SCOPE);
const dmRow = getDb().prepare('SELECT guild_id FROM guilds WHERE guild_id = ?').get(DM_SCOPE);
assert.equal(dmRow, undefined, 'the DM scope does not create a server row');

/* ------------------------------------------------------- run in a DM */

function dmInteraction(commandName, { strings = {}, integers = {}, sub = null } = {}) {
  const responses = [];
  return {
    commandName,
    guildId: null,
    guild: null,
    member: null,
    channelId: 'dm-channel-1',
    user: { id: '700000000000000001', username: 'dmuser', bot: false },
    client: { user: { id: '999', username: 'SyntaxBot' } },
    deferred: false,
    replied: false,
    responses,
    inGuild: () => false,
    inCachedGuild: () => false,
    options: {
      getString: (name) => strings[name] ?? null,
      getInteger: (name) => integers[name] ?? null,
      getBoolean: () => null,
      getUser: () => null,
      getSubcommand: () => sub,
    },
    async reply(body) {
      responses.push(body);
      this.replied = true;
      return {};
    },
    async editReply(body) {
      responses.push(body);
      this.deferred = false;
      return {};
    },
    async followUp(body) {
      responses.push(body);
      return {};
    },
    async deferReply() {
      this.deferred = true;
    },
  };
}

for (const name of ['balance', 'daily', 'work']) {
  const interaction = dmInteraction(name, { integers: { amount: 50 } });
  assert.equal(scopeInteraction(interaction), true, 'a DM interaction gets the DM scope');
  assert.equal(interaction.guildId, DM_SCOPE, 'the DM interaction uses the DM scope');
  await commands.get(name).execute(interaction);
  assert.equal(interaction.responses.length, 1, `/${name} answers in a DM`);
  const text = JSON.stringify(interaction.responses[0]);
  assert.ok(!/failed|error/i.test(text), `/${name} has no failure text in a DM: ${text.slice(0, 200)}`);
}

const wallet = getDb()
  .prepare('SELECT balance FROM rpg_users WHERE guild_id = ? AND user_id = ?')
  .get(DM_SCOPE, '700000000000000001');
assert.ok(wallet, 'the DM wallet is stored under the DM scope');

// A guild interaction keeps its own guild id.
const guildInteraction = dmInteraction('balance');
guildInteraction.guildId = '123456789012345678';
assert.equal(scopeInteraction(guildInteraction), false, 'a guild interaction is not changed');
assert.equal(guildInteraction.guildId, '123456789012345678', 'the guild id is kept');

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
console.log(`DM OK · ${dmPayload.length} commands work in DMs out of ${commandPayload.length}`);
