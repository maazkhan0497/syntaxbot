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
  entryWeight,
  finishGiveaway,
  getGiveaway,
  handleGiveawayMessage,
  hasEntered,
  listActiveGiveaways,
  listEntryRows,
  markCodeClaimed,
  parseDuration,
  parseMessageId,
  parseStartArgs,
  pickWinners,
  setBonusEntries,
  setPrizeCode,
} from '../src/lib/giveaway.js';
import {
  giveawayPanelPayload, handleGiveawayPanelComponent, handleGiveawayPanelMessage, requirementFlags,
} from '../src/lib/giveaway-panel.js';
import { SECRET_COMMANDS, helpCategoryEmbed } from '../src/lib/help-menu.js';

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

const withCode = parseStartArgs(`<#${channelId}> 1h 1 Nitro --code NITRO-ABC-123`, guild);
assert.ok(withCode, 'a prize code parses');
assert.equal(withCode.prize, 'Nitro', 'the code is not part of the prize name');
assert.equal(withCode.prizeCode, 'NITRO-ABC-123', 'the code is captured');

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

const secretEmbed = helpCategoryEmbed('secret').toJSON();
assert.ok(secretEmbed, 'the bare-text commands keep their own help category');
const secretText = [secretEmbed.description, ...secretEmbed.fields.map((field) => field.value)].join('\n');
for (const [usage] of SECRET_COMMANDS) {
  assert.ok(secretText.includes(usage), `help lists the secret command ${usage}`);
}
for (const [usage] of GIVEAWAY_COMMAND_HELP) {
  assert.ok(secretText.includes(usage), `help lists the giveaway command ${usage}`);
}
assert.equal(GIVEAWAY_COMMAND_HELP.length, 11, 'eleven giveaway commands are documented');
for (const field of secretEmbed.fields) {
  assert.ok(field.value.length <= 1024, `${field.name} fits an embed field`);
}

/* ------------------------------------------------- bonus entries & codes */

setBonusEntries('333333333333333333', '444444444444444444', '666666666666666666', 3);
assert.equal(countEntries('333333333333333333'), 1, 'one member is still one entry');
assert.equal(entryWeight('333333333333333333'), 4, 'three bonus entries make four chances');
assert.equal(listEntryRows('333333333333333333')[0].bonus, 3, 'the bonus is stored');
assert.equal(setBonusEntries('333333333333333333', '444444444444444444', '666666666666666666', 99), 20, 'bonus entries are capped at 20');
assert.equal(setBonusEntries('333333333333333333', '444444444444444444', '666666666666666666', 0), 0, 'a zero clears the bonus');

const heavy = pickWinners([{ id: 'aaa', weight: 1 }, { id: 'bbb', weight: 50 }], 1);
assert.equal(heavy.length, 1, 'a weighted draw still picks one winner');
assert.ok(['aaa', 'bbb'].includes(heavy[0]), 'the winner comes from the entry pool');
const unique = pickWinners([{ id: 'aaa', weight: 5 }, { id: 'bbb', weight: 5 }], 5);
assert.equal(new Set(unique).size, unique.length, 'a member never wins twice in one draw');

setPrizeCode('333333333333333333', 'NITRO-SECRET-999');
assert.equal(getGiveaway('333333333333333333').prize_code, 'NITRO-SECRET-999', 'the code is stored');
const codedEmbed = JSON.stringify(buildGiveawayEmbed(getGiveaway('333333333333333333')).toJSON());
assert.ok(!codedEmbed.includes('NITRO-SECRET-999'), 'the code never appears in the public embed');
assert.ok(/redeem code is attached/i.test(codedEmbed), 'the embed says a code is attached');
markCodeClaimed('333333333333333333', '666666666666666666');
assert.ok(getGiveaway('333333333333333333').code_claimed_by.includes('666666666666666666'), 'a claim is recorded');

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
  guild: null,
  isTextBased: () => true,
  permissionsFor: () => ({ has: () => true }),
  messages: { fetch: async () => ({ edit: async () => {} }) },
  send: async (payload) => { postedEmbeds.push(payload); return { ...posted, react: async () => {} }; },
};
const fakeGuild = {
  id: '444444444444444444',
  name: 'Giveaway Guild',
  channels: { cache: new Map([[channelId, targetChannel]]) },
  roles: { cache: new Map() },
  members: { me: { id: '123123123123123123' } },
};
targetChannel.guild = fakeGuild;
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

/* ------------------------------------------- code delivery on win */

const dms = [];
fakeGuild.members.fetch = async () => ({ id: '666666666666666666', send: async (payload) => { dms.push(payload); return { id: 'dm' }; } });
fakeGuild.channels.cache.get(channelId).messages.fetch = async () => ({ edit: async () => {} });
setPrizeCode(posted.id, 'CODE-777-SECRET');
getDb().prepare('INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at) VALUES (?, ?, ?, ?)')
  .run(posted.id, fakeGuild.id, '666666666666666666', Math.floor(Date.now() / 1000));
const fakeClient = { channels: { fetch: async () => targetChannel } };
const finished = await finishGiveaway(fakeClient, posted.id);
assert.equal(finished.ok, true, 'the giveaway ends');
assert.deepEqual(finished.winners, ['666666666666666666'], 'the only entrant wins');
assert.equal(dms.length, 1, 'the winner is DM’d');
assert.ok(String(dms[0]?.content || '').includes('CODE-777-SECRET'), 'the DM contains the redeem code');
assert.ok(!JSON.stringify(postedEmbeds).includes('CODE-777-SECRET'), 'the code is never posted in the channel');

/* ---------------------------------------------------------- panel */

const panel = giveawayPanelPayload();
const panelButtons = panel.components[0].toJSON().components;
assert.deepEqual(panelButtons.map((button) => button.label), ['Start', 'End', 'List', 'Delete'], 'the panel has start, end, list and delete');
assert.deepEqual(panelButtons.map((button) => button.style), [3, 2, 1, 4], 'green, grey, blurple and red match the reference card');
assert.ok(panel.embeds[0].toJSON().description.includes('Giveaway Studio'), 'the card is titled');

const roleGuild = { roles: { cache: new Map([['222222222222222222', { id: '222222222222222222', name: 'Boosters' }]]) } };
assert.equal(requirementFlags('<@&222222222222222222> level 5', roleGuild), '--role <@&222222222222222222> --level 5', 'a mention and level become gstart flags');
assert.equal(requirementFlags('Boosters level 3', roleGuild), '--role <@&222222222222222222> --level 3', 'a role name resolves too');
assert.equal(requirementFlags('', roleGuild), '', 'no requirements means no flags');
assert.equal(requirementFlags('--level 7', roleGuild), '--level 7', 'explicit flags are passed through');

const shownModals = [];
assert.equal(await handleGiveawayPanelComponent({
  customId: 'gpanel:start', guild: fakeGuild, member: manager,
  isButton: () => true, isStringSelectMenu: () => false, isModalSubmit: () => false,
  showModal: async (modal) => { shownModals.push(modal); },
}), true, 'the start button belongs to the panel');
assert.equal(shownModals.length, 1, 'the start button opens its modal');
assert.equal(shownModals[0].data.custom_id, 'gpanel:start:modal', 'the modal has its own id');
assert.equal(shownModals[0].toJSON().components.length, 5, 'the modal fits five inputs');

// A modal submit must be acknowledged first: an unanswered dialog is what
// makes Discord show its generic “Something went wrong” error.
const modalSteps = [];
assert.equal(await handleGiveawayPanelComponent({
  customId: 'gpanel:start:modal', guild: fakeGuild, member: manager, user: { id: manager.id },
  isButton: () => false, isStringSelectMenu: () => false, isModalSubmit: () => true,
  fields: { getTextInputValue: () => '' },
  deferReply: async () => { modalSteps.push('acknowledged'); },
  editReply: async (payload) => { modalSteps.push(payload.content); },
}), true, 'the modal submit belongs to the panel');
assert.equal(modalSteps[0], 'acknowledged', 'the modal is acknowledged before anything else');
assert.ok(String(modalSteps[1]).startsWith('Check the channel'), 'an empty form gets a fix-it hint');

assert.equal(await handleGiveawayPanelComponent({
  customId: 'rpg:something', guild: fakeGuild, member: manager,
  isButton: () => true, isStringSelectMenu: () => false, isModalSubmit: () => false,
}), false, 'unrelated components are left to the other handlers');

const panelReplies = [];
const panelMessage = {
  guild: fakeGuild,
  member: manager,
  author: { id: manager.id, bot: false },
  content: 'giveaway',
  reply: async (payload) => { panelReplies.push(payload); return { id: 'panel' }; },
};
assert.equal(await handleGiveawayPanelMessage(panelMessage), true, 'a manager posts the panel');
assert.equal(panelReplies.length, 1, 'the panel is answered once');
assert.equal(panelReplies[0].components.length, 3, 'the panel carries its button rows');
let silent = true;
assert.equal(await handleGiveawayPanelMessage({
  ...panelMessage, member: bystander, reply: async () => { silent = false; },
}), false, 'members without a hosting role get nothing back');
assert.equal(silent, true, 'the panel stays silent for them');

console.log('giveaway checks passed');
