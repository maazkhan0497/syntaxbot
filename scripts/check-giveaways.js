#!/usr/bin/env node
/**
 * Giveaway checks: duration/id parsing, the one-line `gstart` syntax, winner
 * drawing, the stored giveaway rows and the secret-commands help section.
 */
import assert from 'node:assert/strict';
import { openDatabase, getDb } from '../src/lib/db.js';
import {
  GIVEAWAY_COMMAND_HELP,
  buildGiveawayEmbed,
  canManageGiveaways,
  countEntries,
  getGiveaway,
  handleGiveawayMessage,
  hasEntered,
  listActiveGiveaways,
  parseDuration,
  parseMessageId,
  parseStartArgs,
  pickWinners,
} from '../src/lib/giveaway.js';
import { SECRET_COMMANDS, helpSecretEmbed, HELP_SECRET_ID, helpSecretRow } from '../src/lib/help-menu.js';

openDatabase(':memory:');

/* --------------------------------------------------------------- parsing */

assert.equal(parseDuration('1h'), 3600, 'hours');
assert.equal(parseDuration('1h30m'), 5400, 'combined units');
assert.equal(parseDuration('2d'), 172800, 'days');
assert.equal(parseDuration('45s'), 45, 'seconds');
assert.equal(parseDuration('5s'), 0, 'too short is rejected');
assert.equal(parseDuration('nope'), 0, 'garbage is rejected');

assert.equal(parseMessageId('https://discord.com/channels/1/2/123456789012345678'), '123456789012345678', 'jump link');
assert.equal(parseMessageId('123456789012345678'), '123456789012345678', 'bare id');
assert.equal(parseMessageId('nothing'), null, 'no id');

const channelId = '111111111111111111';
const guild = { channels: { cache: new Map([[channelId, { id: channelId, name: 'giveaways' }]]) } };

const parsed = parseStartArgs(`<#${channelId}> 1h 2 Nitro --role <@&222222222222222222> --level 5`, guild);
assert.ok(parsed, 'the full syntax parses');
assert.equal(parsed.channel.id, channelId);
assert.equal(parsed.duration, 3600);
assert.equal(parsed.winners, 2);
assert.equal(parsed.prize, 'Nitro');
assert.equal(parsed.requiredRoleId, '222222222222222222');
assert.equal(parsed.requiredLevel, 5);

const minimal = parseStartArgs(`<#${channelId}> 30m Discord Nitro Classic`, guild);
assert.ok(minimal, 'winners default to one');
assert.equal(minimal.winners, 1);
assert.equal(minimal.prize, 'Discord Nitro Classic');

assert.equal(parseStartArgs(`<#${channelId}> soon Prize`, guild), null, 'a bad duration is rejected');
assert.equal(parseStartArgs(`<#${channelId}> 1h`, guild), null, 'a missing prize is rejected');
assert.equal(parseStartArgs(`999999999999999999 1h Prize`, guild), null, 'an unknown channel is rejected');

/* --------------------------------------------------------------- winners */

const winners = pickWinners(['a', 'b', 'c', 'd'], 2, new Set(['a']));
assert.equal(winners.length, 2, 'draws the requested count');
assert.ok(!winners.includes('a'), 'excludes previous winners');
assert.equal(new Set(winners).size, winners.length, 'no duplicate winners');
assert.deepEqual(pickWinners([], 2), [], 'no entries means no winners');

/* ------------------------------------------------------------ storage */

const now = Math.floor(Date.now() / 1000);
getDb().prepare(`
  INSERT INTO giveaways (message_id, guild_id, channel_id, host_id, prize, winners, ends_at, created_at, status, paused, required_role_id, required_level, winner_ids)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, '')
`).run('333333333333333333', '444444444444444444', channelId, '555555555555555555', 'Nitro', 1, now + 600, now, null, 0);

assert.equal(getGiveaway('333333333333333333').prize, 'Nitro', 'stored giveaway is readable');
assert.equal(listActiveGiveaways('444444444444444444').length, 1, 'active list includes it');
assert.equal(countEntries('333333333333333333'), 0, 'no entries yet');

getDb().prepare('INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at) VALUES (?, ?, ?, ?)')
  .run('333333333333333333', '444444444444444444', '666666666666666666', now);
getDb().prepare(`INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at)
  VALUES (?, ?, ?, ?) ON CONFLICT(message_id, user_id) DO NOTHING`)
  .run('333333333333333333', '444444444444444444', '666666666666666666', now + 1);
assert.equal(countEntries('333333333333333333'), 1, 'a member can only enter once');
assert.ok(hasEntered('333333333333333333', '666666666666666666'), 'entry is recorded');

const activeEmbed = buildGiveawayEmbed(getGiveaway('333333333333333333')).toJSON();
assert.equal(activeEmbed.title, '🎉 Nitro');
assert.ok(activeEmbed.description.includes('React with 🎉'), 'the active embed asks for the reaction');
assert.ok(activeEmbed.description.includes('**Entries:** 1'), 'the active embed shows the entry count');
assert.ok(activeEmbed.description.includes('**Requirements:** None'), 'no requirements are shown as none');

getDb().prepare("UPDATE giveaways SET status='ended', winner_ids='666666666666666666' WHERE message_id=?")
  .run('333333333333333333');
const endedEmbed = buildGiveawayEmbed(getGiveaway('333333333333333333')).toJSON();
assert.ok(endedEmbed.description.includes('Giveaway ended'), 'the ended embed says so');
assert.ok(endedEmbed.description.includes('<@666666666666666666>'), 'the ended embed names the winner');

/* -------------------------------------------------------- help section */

assert.ok(HELP_SECRET_ID, 'the secret help button has an id');
assert.equal(helpSecretRow().components[0].data.custom_id, HELP_SECRET_ID, 'the button opens the secret section');
const secretEmbed = helpSecretEmbed().toJSON();
const secretText = [secretEmbed.description, ...secretEmbed.fields.map((field) => field.value)].join('\n');
for (const [usage] of SECRET_COMMANDS) {
  assert.ok(secretText.includes(usage), `help lists the secret command ${usage}`);
}
for (const [usage] of GIVEAWAY_COMMAND_HELP) {
  assert.ok(secretText.includes(usage), `help lists the giveaway command ${usage}`);
}
assert.equal(GIVEAWAY_COMMAND_HELP.length, 7, 'seven giveaway commands are documented');
for (const field of secretEmbed.fields) {
  assert.ok(field.value.length <= 1024, `${field.name} fits an embed field`);
}

/* ------------------------------------------------------------- dispatch */

const manager = {
  id: '888888888888888888',
  permissions: { has: (flag) => flag === 32n || String(flag) === String(32) },
  roles: { cache: new Map() },
};
const bystander = { id: '999999999999999999', permissions: { has: () => false }, roles: { cache: new Map() } };
assert.ok(canManageGiveaways({ roles: { cache: new Map([['1', { name: 'Giveaway Host' }]]) }, permissions: { has: () => false } }), 'a Giveaway Host role may host');
assert.ok(!canManageGiveaways({ roles: { cache: new Map([['1', { name: 'Giveaway Ping' }]]) }, permissions: { has: () => false } }), 'an unrelated role may not host');
assert.ok(!canManageGiveaways(null), 'no member means no access');

const posted = { id: '777777777777777777', url: 'https://discord.com/channels/444444444444444444/111111111111111111/777777777777777777' };
const postedEmbeds = [];
const targetChannel = {
  id: channelId,
  name: 'giveaways',
  permissionsFor: () => ({ has: () => true }),
  send: async (payload) => { postedEmbeds.push(payload); return { ...posted, react: async () => {} }; },
};
const fakeGuild = {
  id: '444444444444444444',
  channels: { cache: new Map([[channelId, targetChannel]]) },
  roles: { cache: new Map() },
  members: { me: { id: '123123123123123123' } },
};
const replied = [];
const fakeMessage = (content, member) => ({
  guild: fakeGuild,
  member,
  author: { id: member.id, bot: false },
  content,
  client: {},
  reply: async (payload) => { replied.push(payload); },
});

assert.equal(await handleGiveawayMessage(fakeMessage(`gstart <#${channelId}> 1h 2 Nitro`, bystander)), false, 'members without a hosting role are ignored');
assert.equal(replied.length, 0, 'the secret command stays silent for them');

assert.equal(await handleGiveawayMessage(fakeMessage(`gstart <#${channelId}> 1h 2 Nitro`, manager)), true, 'a manager starts a giveaway');
const started = getGiveaway(posted.id);
assert.ok(started, 'the giveaway is stored under the posted message');
assert.equal(started.prize, 'Nitro');
assert.equal(started.winners, 2);
assert.equal(postedEmbeds.length, 1, 'one giveaway embed is posted');
assert.ok(String(replied.at(-1)?.content || '').includes('started'), 'the host gets a confirmation');

console.log('giveaway checks passed');
