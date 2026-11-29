#!/usr/bin/env node
/**
 * Functional check for the boost announcement wording and the booster role
 * commands: settings round-trip, placeholder rendering, colour parsing, the
 * announcement being skipped when no channel is configured, and that both
 * `/br` and `/booster` expose the role-icon subcommand.
 */
import assert from 'node:assert/strict';
import { openDatabase } from '../src/lib/db.js';
import {
  BOOST_MESSAGE_DEFAULTS, boostMessageColor, getBoostMessageSettings, renderBoostEmbed,
  renderBoostMessage, sendBoostAnnouncement, updateBoostMessageSettings,
} from '../src/lib/boost-message.js';

openDatabase(':memory:');

const guildId = '111111111111111111';
const member = {
  id: '222222222222222222',
  displayName: 'Torta',
  displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/x.png',
  guild: { id: guildId, name: 'The Titan Ghouls', premiumSubscriptionCount: 9 },
};

const fresh = getBoostMessageSettings(guildId);
assert.equal(fresh.title, BOOST_MESSAGE_DEFAULTS.title, 'default title');
assert.equal(fresh.enabled, 1, 'announcements default on');
assert.equal(fresh.channel_id, null, 'no channel initially');
assert.equal(boostMessageColor(fresh.color), 0xff73fa, 'default colour is boost pink');

const rendered = renderBoostMessage('Ty {user} ({name}) on {server} — {count} boosts', member);
assert.equal(rendered, 'Ty <@222222222222222222> (Torta) on The Titan Ghouls — 9 boosts');

const saved = updateBoostMessageSettings(guildId, {
  channel_id: '333333333333333333',
  title: 'New Boost 💜',
  description: '💜 Ty {user} for the new boost!',
  color: '#ff73fa',
});
assert.equal(saved.channel_id, '333333333333333333');
assert.equal(saved.title, 'New Boost 💜');

const embed = renderBoostEmbed(saved, member).toJSON();
assert.equal(embed.title, 'New Boost 💜');
assert.equal(embed.description, '💜 Ty <@222222222222222222> for the new boost!');
assert.equal(embed.color, 0xff73fa);
assert.equal(embed.thumbnail.url, 'https://cdn.discordapp.com/avatars/x.png', 'falls back to the booster avatar');

const custom = renderBoostEmbed(updateBoostMessageSettings(guildId, { thumbnail: 'https://example.com/boost.png' }), member).toJSON();
assert.equal(custom.thumbnail.url, 'https://example.com/boost.png', 'configured thumbnail wins');

assert.equal(await sendBoostAnnouncement({ guild: { id: '444444444444444444' } }), null, 'nothing posted without a channel');

const fakeChannel = {
  isTextBased: () => true,
  permissionsFor: () => ({ has: () => true }),
  send: async (payload) => ({ id: 'message-1', payload }),
};
const sendableGuild = {
  id: guildId,
  name: 'The Titan Ghouls',
  premiumSubscriptionCount: 9,
  channels: { fetch: async () => fakeChannel },
  members: { me: { id: '999999999999999999' } },
};
const sent = await sendBoostAnnouncement({ ...member, guild: sendableGuild });
assert.ok(sent, 'announcement posted when a channel is set');
assert.equal(sent.id, 'message-1');
assert.equal(sent.payload.embeds[0].toJSON().title, 'New Boost 💜');
assert.deepEqual(sent.payload.allowedMentions, { users: [member.id], parse: [] });

updateBoostMessageSettings(guildId, { enabled: 0 });
assert.equal(await sendBoostAnnouncement({ ...member, guild: sendableGuild }), null, 'disabled announcements are skipped');

const br = await import('../src/commands/br.js');
const brJson = br.data.toJSON();
assert.deepEqual(brJson.options.map((o) => o.name), ['rename', 'color', 'icon', 'create', 'delete', 'help']);

const booster = await import('../src/commands/booster.js');
const boosterJson = booster.data.toJSON();
const plain = boosterJson.options.filter((o) => o.type === 1).map((o) => o.name);
assert.ok(plain.includes('icon'), '/booster also exposes the icon subcommand');
assert.equal(typeof booster.createRole, 'function');
assert.equal(typeof booster.editRole, 'function');
assert.equal(typeof booster.deleteRole, 'function');

console.log('boost check passed');
console.log(JSON.stringify({ embed }, null, 2));
