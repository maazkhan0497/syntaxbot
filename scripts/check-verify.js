#!/usr/bin/env node
/**
 * Functional check for the verification message: the editable wording is stored
 * per guild, round-trips through the database, and renders the embed + button
 * payload the command posts.
 */
import assert from 'node:assert/strict';
import { openDatabase } from '../src/lib/db.js';
import {
  VERIFY_DEFAULTS, getVerifySettings, updateVerifySettings, verifyColor, verifyPayload, verifyUrl,
} from '../src/lib/verify.js';

openDatabase(':memory:');

const guildId = '111111111111111111';

const fresh = getVerifySettings(guildId);
assert.equal(fresh.title, VERIFY_DEFAULTS.title, 'default title');
assert.equal(fresh.description, VERIFY_DEFAULTS.description, 'default description');
assert.equal(fresh.button_label, VERIFY_DEFAULTS.button_label, 'default button label');
assert.equal(verifyColor(fresh.color), 0x5865f2, 'default colour is blurple');
assert.equal(fresh.role_id, null, 'no role before it is set');

const saved = updateVerifySettings(guildId, {
  role_id: '222222222222222222',
  channel_id: '333333333333333333',
  title: 'RoVer Verification',
  description: 'This server uses a Roblox verification system.',
  button_label: 'Update my roles',
  color: '#5865f2',
});
assert.equal(saved.title, 'RoVer Verification');
assert.equal(saved.button_label, 'Update my roles');
assert.equal(saved.color, '#5865f2', 'colour round-trips');
assert.equal(verifyColor('#5865F2'), 0x5865f2, 'colour parsing ignores case');
assert.equal(getVerifySettings(guildId).description, 'This server uses a Roblox verification system.', 'persisted');

const payload = verifyPayload(guildId, saved);
const embed = payload.embeds[0].toJSON();
const row = payload.components[0].toJSON();
const button = row.components[0];

assert.equal(embed.title, 'RoVer Verification');
assert.equal(embed.description, 'This server uses a Roblox verification system.');
assert.equal(embed.color, 0x5865f2);
assert.equal(button.label, 'Update my roles');
assert.equal(button.style, 5, 'link button opens Discord OAuth');
assert.equal(button.url, verifyUrl(guildId), 'button carries the guild id in the OAuth URL');
assert.match(button.url, /\/verify\/start\?guild=/);
assert.deepEqual(payload.allowedMentions, { parse: [], roles: [] });

const reset = updateVerifySettings(guildId, { title: '', description: '', button_label: '', color: '#57f287' });
assert.equal(reset.title, VERIFY_DEFAULTS.title, 'empty title falls back');
assert.equal(verifyColor(reset.color), 0x57f287);

console.log('verify check passed');
console.log(JSON.stringify({ embed, components: row }, null, 2));
