#!/usr/bin/env node
/**
 * Level-role checks: the ten screenshot rungs resolve by name, seeding stores
 * real role IDs once, re-running never duplicates a reward, colours are left
 * alone, and rewards can be added beyond level 100.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PermissionsBitField } from 'discord.js';

const dataDir = mkdtempSync(join(tmpdir(), 'syntaxbot-levels-'));
process.env.DATABASE_PATH = join(dataDir, 'levels.db');

const {
  INITIAL_LEVEL_ROLES, grantLevelRewards, normalizeRoleName, referenceRoleName, resolveLevelRole, seedInitialLevelRewards,
} = await import('../src/lib/level-roles.js');
const {
  deleteLevelReward, levelForXP, listLevelRewards, rewardsBetweenLevels, setLevelReward, xpProgress,
} = await import('../src/lib/xp.js');
const { announceLevelUp } = await import('../src/lib/level-up.js');

const roles = INITIAL_LEVEL_ROLES.map((entry, index) => ({
  id: String(1000 + index),
  name: referenceRoleName(entry.name, entry.level),
  position: index + 1,
  managed: false,
  color: 0x112233 + index,
  renamed: null,
  async setName(name) { this.name = name; this.renamed = name; },
}));
const guild = {
  id: '100',
  name: 'Level Guild',
  roles: { cache: new Map(roles.map((role) => [role.id, role])) },
};

assert.equal(INITIAL_LEVEL_ROLES.length, 10, 'ten initial rungs');
assert.deepEqual(
  INITIAL_LEVEL_ROLES.map((entry) => [entry.level, entry.name]),
  [[5, 'Trainee'], [10, 'Recruit'], [20, 'Soldier'], [30, 'Veteran'], [40, 'Fearless'],
    [50, 'wall guardian'], [60, 'Eldian warrior'], [70, 'Titan hunter'], [80, 'Hardening'], [100, 'Pathwalker']],
  'the screenshot mapping is exact',
);
assert.equal(referenceRoleName('Trainee', 5), 'ℇ • Trainee — Level 5');
assert.equal(normalizeRoleName('ℇ • Trainee — Level 5'), 'trainee');
assert.equal(normalizeRoleName('LEVEL 5 TRAINEE'), 'trainee');

const first = seedInitialLevelRewards(guild);
assert.equal(first.seeded.length, 10, 'all ten rewards are stored');
assert.equal(first.missing.length, 0, 'no role is missing');
assert.deepEqual(
  listLevelRewards(guild.id).map((row) => row.level),
  [5, 10, 20, 30, 40, 50, 60, 70, 80, 100],
  'stored levels are the initial mapping',
);
for (const role of roles) assert.ok(role.color, 'seeding does not touch role colours');
assert.ok(roles.every((role) => role.renamed === null), 'seeding alone does not rename roles');

const second = seedInitialLevelRewards(guild);
assert.equal(second.seeded.length, 0, 're-running setup adds nothing');
assert.equal(listLevelRewards(guild.id).length, 10, 'no duplicate rewards');

const exact = resolveLevelRole(guild, 'wall guardian', 50);
assert.equal(exact.id, '1005', 'the prefixed reference name wins when a plain duplicate exists');
const fuzzyGuild = {
  id: '101',
  roles: { cache: new Map([['4000', { id: '4000', name: 'ℇ • Recruit — Level 10', position: 1, managed: false }]]) },
};
assert.equal(resolveLevelRole(fuzzyGuild, 'Recruit', 10).id, '4000', 'the prefixed reference name resolves');

/* Adding ahead of level 100 is supported and persists. */
const extra = { id: '3000', name: 'ℇ • Pathwalker — Level 120', position: 12, managed: false };
guild.roles.cache.set(extra.id, extra);
setLevelReward(guild.id, 120, extra.id);
assert.equal(listLevelRewards(guild.id).find((row) => row.level === 120)?.role_id, '3000', 'a reward beyond level 100 is stored');
assert.deepEqual(
  rewardsBetweenLevels(guild.id, 1, 25).map((row) => row.level),
  [5, 10, 20],
  'a multi-level jump only grants the rungs it crossed',
);

deleteLevelReward(guild.id, 120);
assert.equal(listLevelRewards(guild.id).some((row) => row.level === 120), false, 'rewards can be removed');

/* Automatic role assignment is testable without a live Discord client. */
const grantRole = roles[0];
const grantGuild = {
  id: guild.id,
  roles: { fetch: async (id) => (id === grantRole.id ? grantRole : null) },
  members: {
    me: {
      permissions: new PermissionsBitField([PermissionsBitField.Flags.ManageRoles]),
      roles: { highest: { comparePositionTo: () => 1 } },
    },
  },
};
const grantedMember = {
  id: '9000',
  roles: {
    cache: new Map(),
    async add(role) { this.cache.set(role.id, role); },
  },
};
const granted = await grantLevelRewards({ guild: grantGuild, member: grantedMember, fromLevel: 0, toLevel: 5 });
assert.equal(granted.granted.length, 1, 'crossing level 5 grants Trainee');
assert.equal(granted.errors.length, 0);
assert.equal(grantedMember.roles.cache.has(grantRole.id), true);

const duplicateGrant = await grantLevelRewards({ guild: grantGuild, member: grantedMember, fromLevel: 0, toLevel: 5 });
assert.equal(duplicateGrant.granted.length, 0, 'the same role is never assigned twice');

const missingGuild = { ...grantGuild, roles: { fetch: async () => null } };
const missingGrant = await grantLevelRewards({ guild: missingGuild, member: grantedMember, fromLevel: 5, toLevel: 10 });
assert.equal(missingGrant.granted.length, 0);
assert.match(missingGrant.errors[0], /no longer exists/, 'a deleted role is reported, not silently skipped');

const noPermissionGuild = {
  ...grantGuild,
  members: { me: { permissions: new PermissionsBitField([]), roles: { highest: { comparePositionTo: () => 1 } } } },
};
const noPermission = await grantLevelRewards({ guild: noPermissionGuild, member: { id: '9001', roles: { cache: new Map(), add: async () => {} } }, fromLevel: 0, toLevel: 5 });
assert.equal(noPermission.granted.length, 0);
assert.match(noPermission.errors[0], /cannot assign/, 'missing Manage Roles is reported');

/* The unified rank card math. */
assert.equal(levelForXP(0), 0);
assert.equal(levelForXP(2500), 5);
assert.equal(levelForXP(2499), 4);
const progress = xpProgress(2600);
assert.equal(progress.level, 5);
assert.equal(progress.start, 2500);
assert.equal(progress.next, 3600);
assert.equal(progress.inLevel, 100);
assert.equal(progress.span, 1100);

/* Level-up announcements go out once, mention the member and show the level. */
const sent = [];
const levelChannel = { id: '500', isTextBased: () => true, send: async (payload) => { sent.push(payload); } };
const announceGuild = {
  id: guild.id,
  name: 'Level Guild',
  channels: { fetch: async (id) => (id === '500' ? levelChannel : null) },
};
const announceUser = {
  id: '9000', username: 'member', displayName: 'Member', displayAvatarURL: () => null,
};
const announceMember = { displayName: 'Member', user: announceUser };
const rewardRole = { toString: () => '<@&123>' };
const loggerCalls = { warn: [], error: [] };
const logger = {
  warn: (message) => loggerCalls.warn.push(message),
  error: (message) => loggerCalls.error.push(message),
};

const announced = await announceLevelUp({
  guild: announceGuild,
  member: announceMember,
  user: announceUser,
  previousLevel: 4,
  level: 5,
  totalXP: 2600,
  settings: { level_channel_id: '500' },
  grantLevelRewards: async () => ({ granted: [rewardRole], errors: [] }),
  logger,
});
assert.equal(announced.sent, true, 'the configured level channel receives the announcement');
assert.equal(sent.length, 1, 'exactly one announcement is sent');
assert.equal(sent[0].content, '<@9000>', 'the member is mentioned');
assert.match(sent[0].embeds[0].data.description, /reached \*\*level 5\*\*/);
assert.match(sent[0].embeds[0].data.description, /<@&123>/, 'new level roles are shown');
assert.equal(sent[0].allowedMentions.users[0], '9000');

sent.length = 0;
const multi = await announceLevelUp({
  guild: announceGuild,
  member: announceMember,
  user: announceUser,
  previousLevel: 1,
  level: 12,
  totalXP: 14400,
  settings: { level_channel_id: '500' },
  grantLevelRewards: async () => ({ granted: [], errors: ['level 10: missing role'] }),
  logger,
});
assert.equal(multi.sent, true);
assert.match(sent[0].embeds[0].data.title, /11 levels/, 'multi-level jumps are announced once');
assert.match(sent[0].embeds[0].data.description, /from level 1/);
assert.match(loggerCalls.warn.join(' '), /missing role/, 'role failures are logged');

sent.length = 0;
const fallbackChannel = { id: '600', isTextBased: () => true, send: async (payload) => { sent.push(payload); } };
const fallback = await announceLevelUp({
  guild: announceGuild,
  member: announceMember,
  user: announceUser,
  previousLevel: 9,
  level: 10,
  totalXP: 10000,
  fallbackChannel,
  settings: { level_channel_id: null },
  grantLevelRewards: async () => ({ granted: [], errors: [] }),
  logger,
});
assert.equal(fallback.sent, true, 'without a configured channel the triggering channel is used');
assert.equal(fallback.channelId, '600');

const failedChannel = { id: '700', isTextBased: () => true, send: async () => { throw new Error('missing access'); } };
const failed = await announceLevelUp({
  guild: announceGuild,
  member: announceMember,
  user: announceUser,
  previousLevel: 9,
  level: 10,
  totalXP: 10000,
  fallbackChannel: failedChannel,
  settings: { level_channel_id: null },
  grantLevelRewards: async () => ({ granted: [], errors: [] }),
  logger,
});
assert.equal(failed.sent, false, 'a send failure is reported');
assert.match(loggerCalls.error.join(' '), /could not post/, 'a send failure is logged, not silent');

rmSync(dataDir, { recursive: true, force: true });
console.log('level checks passed');
