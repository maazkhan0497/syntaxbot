#!/usr/bin/env node
/**
 * Earning rotation checks: after one earning command, the embed should point at
 * the next one — preferring something that is ready now, and falling back to
 * whichever comes back soonest.
 */
import assert from 'node:assert/strict';
import { openDatabase } from '../src/lib/db.js';
import { EARNING_ORDER, EARNINGS } from '../src/lib/rpg-config.js';
import { setCooldown, listCooldowns } from '../src/lib/rpg-db.js';
import { getGuildSettings } from '../src/lib/store.js';
import { nextEarning, nextEarningLabel } from '../src/lib/rpg-actions.js';

openDatabase(':memory:');
const guildId = '111111111111111111';
const userId = '222222222222222222';
const now = Math.floor(Date.now() / 1000);

/* ------------------------------------------------------------- the rotation */

assert.deepEqual(
  EARNING_ORDER,
  Object.keys(EARNINGS),
  'the rotation and the earning catalogue list the same commands in the same order',
);
assert.ok(EARNING_ORDER.length >= 5, 'there are several earning commands to rotate');

/* --------------------------------------------------------- nothing on cooldown */

assert.equal(nextEarning(guildId, userId, 'hunt', now).key, 'mine', 'after hunt comes mine');
assert.equal(nextEarning(guildId, userId, 'fish', now).key, 'hunt', 'after fish comes hunt');
assert.equal(nextEarning(guildId, userId, 'daily', now).key, 'work', 'after daily comes work');
assert.equal(nextEarning(guildId, userId, 'scavenge', now).key, 'daily', 'the rotation wraps around');
assert.equal(nextEarning(guildId, userId, 'not-a-command', now).key, 'daily', 'an unknown command starts at the top');
assert.equal(nextEarning(guildId, userId, 'hunt', now).ready, true, 'a ready command is reported as ready');

/* ------------------------------------------------------------ skipping cooldowns */

setCooldown(guildId, userId, 'mine', 30 * 60);
assert.equal(nextEarning(guildId, userId, 'hunt', now).key, 'beg', 'a command on cooldown is skipped');
setCooldown(guildId, userId, 'beg', 20 * 60);
assert.equal(nextEarning(guildId, userId, 'hunt', now).key, 'crime', 'two busy commands are skipped');

/* ------------------------------------------- everything busy: soonest wins */

for (const key of EARNING_ORDER) setCooldown(guildId, userId, key, 60 * 60);
setCooldown(guildId, userId, 'explore', 5 * 60); // soonest
setCooldown(guildId, userId, 'crime', 40 * 60);

const busy = nextEarning(guildId, userId, 'hunt', now);
assert.equal(busy.ready, false, 'nothing is ready when every earning command is on cooldown');
assert.equal(busy.key, 'explore', 'the command that returns soonest is suggested');
assert.ok(busy.readyAt > now, 'the suggested command carries its ready time');

/* ------------------------------------------------------------------- labels */

const prefix = getGuildSettings(guildId)?.prefix;
assert.equal(
  nextEarningLabel(guildId, 'mine'),
  prefix ? `${prefix}mine` : '/mine',
  'the suggestion uses the command form this server actually types',
);
assert.ok(listCooldowns(guildId, userId).length >= EARNING_ORDER.length, 'cooldowns were stored');

console.log(`earning rotation checks passed (${EARNING_ORDER.length} commands)`);
