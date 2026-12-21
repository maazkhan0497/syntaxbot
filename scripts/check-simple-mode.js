#!/usr/bin/env node
/**
 * Simple mode checks: the setting saves per guild, the Discord payload keeps
 * only the small core list when simple mode is on, /help becomes one clean
 * embed with no secret buttons, and off restores the full list.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-simple-mode.db');
process.env.DATABASE_PATH = './data/check-simple-mode.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
delete process.env.SIMPLE_MODE;

for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();

const { updateGuildSettings, getGuildSettings } = await import('../src/lib/store.js');
const { isSimpleMode, isSimpleCommand, SIMPLE_COMMANDS } = await import('../src/lib/simple-mode.js');
const { commandsForGuild, commands, commandPayload } = await import('../src/commands/index.js');
const { helpMenuPayload, helpCategoryEmbed } = await import('../src/lib/help-menu.js');

const ON = '900001';
const OFF = '900002';

/* --------------------------------------------------------------- setting */

assert.equal(isSimpleMode(ON), false, 'simple mode is off by default');
updateGuildSettings(ON, { simple_mode: 1 });
assert.equal(getGuildSettings(ON).simple_mode, 1, 'the setting is saved');
assert.equal(isSimpleMode(ON), true, 'simple mode reads the guild setting');
assert.equal(isSimpleMode(OFF), false, 'simple mode is per guild');
updateGuildSettings(ON, { simple_mode: 0 });
assert.equal(isSimpleMode(ON), false, 'simple mode can be turned off again');
updateGuildSettings(ON, { simple_mode: 1 });

/* --------------------------------------------------------- command list */

for (const name of SIMPLE_COMMANDS) {
  assert.ok(isSimpleCommand(name), `${name} is a simple command`);
  assert.ok(commands.has(name), `/${name} is a real command`);
}
for (const name of ['roll', 'uwulock', 'snipe', 'afk', 'autogen']) {
  assert.equal(isSimpleCommand(name), false, `${name} is hidden in simple mode`);
}

const full = commandsForGuild(OFF);
const simplePayload = commandsForGuild(ON);
assert.equal(full.length, commandPayload.length, 'simple mode off keeps the full payload');
assert.equal(simplePayload.length, SIMPLE_COMMANDS.length, 'simple mode on keeps exactly the simple list');
for (const json of simplePayload) {
  assert.ok(isSimpleCommand(json.name), `/${json.name} is kept in simple mode`);
}
for (const json of full) {
  if (isSimpleCommand(json.name)) continue;
  assert.ok(!simplePayload.some((kept) => kept.name === json.name), `/${json.name} is hidden in simple mode`);
}
assert.ok(simplePayload.some((json) => json.name === 'config'), '/config stays so simple mode can be switched');
assert.ok(simplePayload.some((json) => json.name === 'help'), '/help stays');

/* -------------------------------------------------------------- help menu */

const simpleHelp = helpMenuPayload(ON);
assert.equal(simpleHelp.embeds.length, 1, 'simple mode help is one clean embed');
assert.equal(simpleHelp.components.length, 0, 'simple mode help has no menu or secret buttons');
const simpleJson = simpleHelp.embeds[0].toJSON();
assert.equal(simpleJson.author.name, 'PATHS Help Menu · Simple mode');
assert.ok(!simpleJson.description.includes('Secret commands'), 'simple mode help hides secret commands');
for (const name of ['help', 'balance', 'work', 'shop', 'ban', 'kick', 'warn', 'timeout', 'welcome', 'role', 'ticket', 'protection', 'rank', 'xp', 'config']) {
  assert.ok(simpleJson.description.includes(`/${name}`), `simple help shows /${name}`);
}
for (const name of ['roll', 'uwulock', 'snipe', 'afk']) {
  assert.ok(!simpleJson.description.includes(`/${name} `), `simple help hides /${name}`);
}
assert.equal(helpCategoryEmbed('economy', ON).toJSON().author.name, 'PATHS Help Menu · Simple mode', 'an old category menu falls back to simple help');

const fullHelp = helpMenuPayload(OFF);
assert.ok(fullHelp.embeds.length >= 1, 'simple mode off keeps the full help menu');
assert.ok(fullHelp.components.length >= 1, 'simple mode off keeps the category menu');
assert.equal(fullHelp.embeds[0].toJSON().author.name, 'PATHS Help Menu', 'simple mode off shows the normal help');

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
console.log(`simple mode OK · ${simplePayload.length} commands kept out of ${full.length}`);
