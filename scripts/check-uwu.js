#!/usr/bin/env node
/**
 * UwU Lock checks: the text transformer, lock storage/expiry, and that both
 * commands are wired as bot-owner-only.
 */
import assert from 'node:assert/strict';
import { openDatabase } from '../src/lib/db.js';
import { commands } from '../src/commands/index.js';
import {
  MAX_LOCK_SECONDS,
  applyUwuRewrite,
  getLock,
  humanDuration,
  isLocked,
  listLocks,
  lockMember,
  lockTargetError,
  unlockAll,
  unlockMember,
  uwuify,
} from '../src/lib/uwu-lock.js';
import { listOwnerOnlyCommands, requiresBotOwner, setOwnerOnlyCommands } from '../src/lib/owners.js';
import { lispify, mockify, shakeify } from '../src/lib/text-effects.js';

openDatabase(':memory:');

const guildId = '111111111111111111';
const userId = '222222222222222222';
const ownerId = '333333333333333333';
const fixed = () => 0.5; // deterministic: stutter on, suffix ">w<"

/* -------------------------------------------------------------- transform */

const sample = uwuify('Hello, how are you?', fixed);
assert.match(sample, /^H-hewwo/, 'hello is stuttered into hewwo');
assert.match(sample, /awe/, 'are becomes awe');
assert.match(sample, /chu/, 'you becomes chu');
assert.match(sample, /(?:>w<|uwu|owo|\^w\^)$/, 'the sample ends with an uwu suffix');
assert.equal(sample, 'H-hewwo, how awe chu? owo', 'the sample reads as the documented UwU');
assert.equal(uwuify('text', () => 0.99), 'text', 'no stutter or suffix when the dice say no');

assert.equal(uwuify('Hello', () => 0.99), 'Hewwo', 'capital letters keep their case');
assert.match(uwuify('really lovely', () => 0.99), /weawwy wovewy/, 'r and l become w');
assert.match(uwuify('no way', () => 0.99), /nyo/, 'n before a vowel grows a y');
assert.equal(uwuify('', fixed), '', 'empty text stays empty');
assert.equal(uwuify('   ', fixed), '   ', 'whitespace is untouched');

const mention = '<@123456789012345678>';
const link = 'https://example.com/some/link';
assert.ok(uwuify(`hey ${mention} look ${link}`, () => 0.99).includes(mention), 'mentions are preserved');
assert.ok(uwuify(`hey ${mention} look ${link}`, () => 0.99).includes(link), 'links are preserved');
assert.ok(uwuify('```const r = 1;```', () => 0.99).includes('```const r = 1;```'), 'code blocks are preserved');
assert.ok(uwuify('<:kek:123456789012345678> hi', () => 0.99).includes('<:kek:123456789012345678>'), 'custom emoji are preserved');
assert.ok(uwuify('word '.repeat(600), fixed).length <= 2000, 'long messages stay inside the Discord limit');

assert.equal(lispify('Sasha says'), 'Thatha thayth', 's, sh and z become th');
assert.ok(lispify(`hey ${mention} ${link}`).includes(mention), 'lisp keeps mentions');
assert.ok(lispify(`hey ${link}`).includes(link), 'lisp keeps links');
assert.equal(lispify('safe `s` code'), 'thafe `s` code', 'lisp leaves inline code alone');

assert.equal(shakeify('Hi'), 'H\u0330i\u0330', 'shaky text puts a mark under each letter');
assert.ok(shakeify(`hey ${mention}`).includes(mention), 'shaky text keeps mentions');
assert.ok(shakeify('word '.repeat(600)).length <= 2000, 'shaky text stays inside the Discord limit');

assert.equal(mockify('mock me'), 'MoCk Me', 'mocking alternates the case of letters');
assert.ok(mockify(`hey ${mention} ${link}`).includes(mention), 'mocking keeps mentions');
assert.ok(mockify(`hey ${link}`).includes(link), 'mocking keeps links');
assert.equal(mockify('`code`'), '`code`', 'mocking leaves code alone');

/* ------------------------------------------------------------------ locks */

assert.equal(isLocked(guildId, userId), false, 'a member starts unlocked');
const expiresAt = lockMember(guildId, userId, 90, ownerId);
assert.ok(expiresAt > Math.floor(Date.now() / 1000) + 80, 'the expiry is stored in the future');
assert.equal(isLocked(guildId, userId), true, 'the member is locked');

const lock = getLock(guildId, userId);
assert.equal(lock.user_id, userId);
assert.equal(lock.locked_by, ownerId);
assert.ok(lock.remaining >= 88 && lock.remaining <= 90, 'remaining time is about 90 seconds');

lockMember(guildId, userId, 3600, ownerId);
assert.equal(getLock(guildId, userId).remaining > 3500, true, 'locking again extends the lock');

assert.equal(listLocks(guildId).length, 1, 'the guild lists one lock');
assert.equal(humanDuration(93784), '1d 2h 3m 4s', 'durations read back clearly');
assert.equal(humanDuration(0), '0s');

assert.throws(() => lockMember(guildId, userId, 0, ownerId), /at least one second/);
assert.throws(() => lockMember(guildId, userId, MAX_LOCK_SECONDS + 1, ownerId), /one-year maximum/);

assert.equal(isLocked(guildId, userId, Date.now() + 2 * 3600 * 1000), false, 'an expired lock is dropped on read');
assert.equal(getLock(guildId, userId), null, 'the expired row is cleaned up');

lockMember(guildId, userId, 60, ownerId);
assert.equal(unlockMember(guildId, userId), true);
assert.equal(isLocked(guildId, userId), false, 'unlock releases the member');
assert.equal(unlockMember(guildId, userId), false, 'unlocking twice reports nothing to do');

lockMember(guildId, 'a', 60, ownerId);
lockMember(guildId, 'b', 60, ownerId);
assert.equal(unlockAll(guildId), 2, 'unlock-all clears every lock');
assert.equal(listLocks(guildId).length, 0);

lockMember(guildId, userId, 60, ownerId, Date.now(), 'lisp');
assert.equal(getLock(guildId, userId).style, 'lisp', 'the lisp style is stored on the lock');
assert.equal(listLocks(guildId, Date.now(), 'lisp').length, 1, 'lisp locks can be listed on their own');
assert.equal(listLocks(guildId, Date.now(), 'uwu').length, 0, 'lisp locks do not appear in the UwU list');
unlockMember(guildId, userId);

/* --------------------------------------------------------------- commands */

assert.ok(commands.has('uwulock'), '/uwulock is registered');
assert.ok(commands.has('lisplock'), '/lisplock is registered');
assert.ok(commands.has('shakelock'), '/shakelock is registered');
assert.ok(commands.has('mock'), '/mock is registered');
assert.ok(commands.has('unlock'), '/unlock is registered');

for (const name of ['lisplock', 'shakelock']) {
  const command = commands.get(name).data.toJSON();
  assert.deepEqual(command.options.map((option) => option.name).slice(1).sort(), ['days', 'hours', 'minutes', 'seconds'], `/${name} takes days/hours/minutes/seconds`);
  assert.equal(command.options[0].name, 'member');
}

const uwulock = commands.get('uwulock').data.toJSON();
const optionNames = uwulock.options.map((option) => option.name);
assert.deepEqual(optionNames.slice(1).sort(), ['days', 'hours', 'minutes', 'seconds'], 'the lock takes days/hours/minutes/seconds');
assert.equal(uwulock.options[0].name, 'member');

/* ------------------------------------------------- owner-vs-owner rules */

const perms = { isOwner: (id) => ['main', 'second', 'other-owner'].includes(id), isPrimary: (id) => id === 'main' };
assert.equal(lockTargetError('main', 'main', perms), null, 'the main owner can lock himself');
assert.equal(lockTargetError('second', 'second', perms), null, 'an added owner can lock himself');
assert.equal(lockTargetError('main', 'second', perms), null, 'the main owner can lock another bot owner');
assert.match(lockTargetError('second', 'main', perms) || '', /main bot owner/, 'an added owner cannot lock the main owner');
assert.match(lockTargetError('second', 'other-owner', perms) || '', /main bot owner/, 'an added owner cannot lock another owner');
assert.equal(lockTargetError('second', 'member', perms), null, 'an added owner can lock an ordinary member');

assert.equal(requiresBotOwner('uwulock'), true, '/uwulock is owner-only by default');
assert.equal(requiresBotOwner('lisplock'), true, '/lisplock is owner-only by default');
assert.equal(requiresBotOwner('shakelock'), true, '/shakelock is owner-only by default');
assert.equal(requiresBotOwner('unlock'), true, '/unlock is owner-only by default');
setOwnerOnlyCommands([]);
assert.equal(requiresBotOwner('uwulock'), true, '/uwulock stays owner-only when the owner list is emptied');
assert.equal(requiresBotOwner('lisplock'), true, '/lisplock stays owner-only when the owner list is emptied');
assert.equal(requiresBotOwner('shakelock'), true, '/shakelock stays owner-only when the owner list is emptied');
assert.equal(requiresBotOwner('unlock'), true, '/unlock stays owner-only when the owner list is emptied');
assert.ok(listOwnerOnlyCommands().includes('uwulock'));
assert.ok(listOwnerOnlyCommands().includes('lisplock'));
assert.ok(listOwnerOnlyCommands().includes('shakelock'));

// A non-locked message is never touched, and nothing is sent to Discord.
let touched = false;
const untouched = await applyUwuRewrite({
  guild: { id: guildId, members: { me: { permissions: { has: () => { touched = true; return true; } } } } },
  author: { id: 'not-locked', bot: false },
  content: 'hello',
  system: false,
  attachments: { size: 0 },
});
assert.equal(untouched, false, 'unlocked members are left alone');
assert.equal(touched, false, 'no permission checks run for unlocked members');

console.log('uwu lock checks passed');
