#!/usr/bin/env node
/**
 * Giveaway checks: duration/args parsing, winner drawing, stored rows,
 * bonus entries, prize codes and the giveaway studio panel.
 */
import assert from 'node:assert/strict';
import { openDatabase, getDb } from '../src/lib/db.js';
import {
  buildGiveawayEmbed,
  canManageGiveaways,
  countEntries,
  entryWeight,
  finishGiveaway,
  getGiveaway,
  handleGiveawayMessage,
  parseDuration,
  parseMessageId,
  parseStartArgs,
  pickWinners,
  setBonusEntries,
  setPrewinner,
  setPrizeCode,
} from '../src/lib/giveaway.js';
import { giveawayPanelPayload, requirementFlags } from '../src/lib/giveaway-panel.js';

openDatabase(':memory:');

assert.equal(parseDuration('1h'), 3600);
assert.equal(parseDuration('1h30m'), 5400);
assert.equal(parseDuration('2d'), 172800);
assert.equal(parseDuration('45s'), 45);
assert.equal(parseDuration('5s'), 0, 'too short is rejected');
assert.equal(parseDuration('nope'), 0, 'garbage is rejected');

assert.equal(parseMessageId('https://discord.com/channels/1/2/123456789012345678'), '123456789012345678');
assert.equal(parseMessageId('123456789012345678'), '123456789012345678');
assert.equal(parseMessageId('nothing'), null);

const channelId = '111111111111111111';
const guild = { channels: { cache: new Map([[channelId, { id: channelId, name: 'giveaways' }]]) } };

const parsed = parseStartArgs(`<#${channelId}> 1h 2 Nitro --role <@&222222222222222222> --level 5`, guild);
assert.ok(parsed, 'the full syntax parses');
assert.equal(parsed.duration, 3600);
assert.equal(parsed.winners, 2);
assert.equal(parsed.prize, 'Nitro');
assert.equal(parsed.requiredRoleId, '222222222222222222');
assert.equal(parsed.requiredLevel, 5);

const minimal = parseStartArgs(`<#${channelId}> 30m Discord Nitro Classic`, guild);
assert.ok(minimal, 'winners default to one');
assert.equal(minimal.winners, 1);

const withCode = parseStartArgs(`<#${channelId}> 1h 1 Nitro --code NITRO-ABC-123`, guild);
assert.equal(withCode.prize, 'Nitro', 'the code is not part of the prize name');
assert.equal(withCode.prizeCode, 'NITRO-ABC-123', 'the code is captured');

assert.equal(parseStartArgs(`<#${channelId}> soon Prize`, guild), null, 'a bad duration is rejected');
assert.equal(parseStartArgs(`<#${channelId}> 1h`, guild), null, 'a missing prize is rejected');

const winners = pickWinners(['a', 'b', 'c', 'd'], 2, new Set(['a']));
assert.equal(winners.length, 2);
assert.ok(!winners.includes('a'), 'excludes previous winners');
assert.deepEqual(pickWinners([], 2), [], 'no entries means no winners');

const now = Math.floor(Date.now() / 1000);
getDb().prepare(`
  INSERT INTO giveaways (message_id, guild_id, channel_id, host_id, prize, winners, ends_at, created_at, status, paused, required_role_id, required_level, winner_ids)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, '')
`).run('333333333333333333', '444444444444444444', channelId, '555555555555555555', 'Nitro', 1, now + 600, now, null, 0);

assert.equal(getGiveaway('333333333333333333').prize, 'Nitro');
assert.equal(countEntries('333333333333333333'), 0);

getDb().prepare('INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at) VALUES (?, ?, ?, ?)')
  .run('333333333333333333', '444444444444444444', '666666666666666666', now);
assert.equal(countEntries('333333333333333333'), 1, 'a member is one entry');

const activeEmbed = buildGiveawayEmbed(getGiveaway('333333333333333333')).toJSON();
assert.equal(activeEmbed.title, '🎉 Nitro');
assert.ok(activeEmbed.description.includes('**Entries:** 1'));
assert.ok(activeEmbed.description.includes('**Requirements:** None'));

setBonusEntries('333333333333333333', '444444444444444444', '666666666666666666', 3);
assert.equal(entryWeight('333333333333333333'), 4, 'three bonus entries make four chances');
assert.equal(setBonusEntries('333333333333333333', '444444444444444444', '666666666666666666', 99), 20, 'bonuses cap at 20');

setPrizeCode('333333333333333333', 'NITRO-SECRET-999');
assert.equal(getGiveaway('333333333333333333').prize_code, 'NITRO-SECRET-999');
const coded = JSON.stringify(buildGiveawayEmbed(getGiveaway('333333333333333333')).toJSON());
assert.ok(!coded.includes('NITRO-SECRET-999'), 'the code never appears in the public embed');
assert.ok(/redeem code/i.test(coded), 'the embed says a code is attached');

const manager = { id: '888888888888888888', permissions: { has: (flag) => flag === 32n || String(flag) === '32' }, roles: { cache: new Map() } };
const bystander = { id: '999999999999999999', permissions: { has: () => false }, roles: { cache: new Map() } };
assert.ok(canManageGiveaways({ roles: { cache: new Map([['1', { name: 'Giveaway Host' }]]) }, permissions: { has: () => false } }), 'a Giveaway Host role may host');
assert.ok(!canManageGiveaways({ roles: { cache: new Map([['1', { name: 'Giveaway Ping' }]]) }, permissions: { has: () => false } }), 'an unrelated role may not host');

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
  client: { channels: { fetch: async (cid) => fakeGuild.channels.cache.get(cid) || null } },
  reply: async (payload) => { replied.push(payload); },
});

assert.equal(await handleGiveawayMessage(fakeMessage(`gstart <#${channelId}> 1h 2 Nitro`, bystander)), false, 'members without a hosting role are ignored');
assert.equal(replied.length, 0);
assert.equal(await handleGiveawayMessage(fakeMessage(`gstart <#${channelId}> 1h 2 Nitro`, manager)), true, 'a manager starts a giveaway');
assert.ok(getGiveaway(posted.id), 'the giveaway is stored under the posted message');
assert.equal(postedEmbeds.length, 1);

fakeGuild.members.fetch = async (id) => (id === '121212121212121212' ? { id } : null);
assert.equal(await handleGiveawayMessage(fakeMessage(`gwinner ${posted.id} <@121212121212121212>`, manager)), true, 'a manager can choose the winner');
const chosen = getGiveaway(posted.id);
assert.equal(chosen.status, 'ended', 'choosing a winner ends the giveaway');
assert.equal(chosen.winner_ids, '121212121212121212', 'the chosen member is stored as the winner');
assert.equal(chosen.host_id, manager.id, 'the host stays unchanged');
const chosenEmbed = buildGiveawayEmbed(chosen, { winners: ['121212121212121212'] }).toJSON();
assert.ok(chosenEmbed.description.includes('<@121212121212121212>'), 'the card shows the chosen winner');

// Hidden pre-picked winner: wins first even without an entry, extra slots drawn.
const preId = '999999999999999999';
const preNow = Math.floor(Date.now() / 1000);
getDb().prepare(`
  INSERT INTO giveaways (message_id, guild_id, channel_id, host_id, prize, winners, ends_at, created_at, status, paused, required_role_id, required_level, winner_ids)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, NULL, 0, '')
`).run(preId, '444444444444444444', channelId, manager.id, 'Pre-picked prize', 2, preNow + 600, preNow);
getDb().prepare('INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at) VALUES (?, ?, ?, ?)')
  .run(preId, '444444444444444444', 'aaaaaaaaaaaaaaaaaaaa', preNow);
getDb().prepare('INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at) VALUES (?, ?, ?, ?)')
  .run(preId, '444444444444444444', 'bbbbbbbbbbbbbbbbbbbb', preNow);
setPrewinner(preId, '121212121212121212');
assert.equal(getGiveaway(preId).prewinner_id, '121212121212121212', 'the hidden winner is stored');
assert.ok(!JSON.stringify(buildGiveawayEmbed(getGiveaway(preId)).toJSON()).includes('121212121212121212'), 'the hidden winner is not shown while running');
const preDone = await finishGiveaway(fakeMessage('x', manager).client, preId);
assert.equal(preDone.ok, true, 'the giveaway ends');
assert.equal(preDone.winners[0], '121212121212121212', 'the hidden winner wins first');
assert.equal(preDone.winners.length, 2, 'the extra winner slot is filled by a draw');
assert.ok(preDone.winners[1] === 'aaaaaaaaaaaaaaaaaaaa' || preDone.winners[1] === 'bbbbbbbbbbbbbbbbbbbb', 'the extra slot comes from the entries');
setPrewinner(preId, null);
assert.equal(getGiveaway(preId).prewinner_id, null, 'the hidden winner can be cleared');

const panel = giveawayPanelPayload();
const panelButtons = panel.components[0].toJSON().components;
assert.deepEqual(panelButtons.map((button) => button.label), ['Start', 'End', 'List', 'Delete']);
assert.deepEqual(panelButtons.map((button) => button.style), [3, 2, 1, 4], 'green, grey, blurple and red');

const roleGuild = { roles: { cache: new Map([['222222222222222222', { id: '222222222222222222', name: 'Boosters' }]]) } };
assert.equal(requirementFlags('<@&222222222222222222> level 5', roleGuild), '--role <@&222222222222222222> --level 5');
assert.equal(requirementFlags('Boosters level 3', roleGuild), '--role <@&222222222222222222> --level 3');
assert.equal(requirementFlags('', roleGuild), '');

console.log('giveaway checks passed');
