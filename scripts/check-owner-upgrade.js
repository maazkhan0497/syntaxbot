#!/usr/bin/env node
/**
 * Focused checks for the owner upgrade: monthly ticket quotas, owner command
 * renames and the runtime guild allowlist used by /botjoin.
 */
import assert from 'node:assert/strict';
import { closeDatabase, openDatabase } from '../src/lib/db.js';
import { config } from '../src/lib/config.js';

openDatabase(':memory:');

const staff = await import('../src/lib/staff.js');
const commandNames = await import('../src/lib/command-names.js');
const access = await import('../src/lib/guild-access.js');
const registry = await import('../src/commands/index.js');
const { listOwnerOnlyCommands } = await import('../src/lib/owners.js');

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

const GUILD = '900000000000000001';
const DAY = Date.UTC(2026, 10, 15, 12);

check('tickets add, subtract and clamp at zero', () => {
  assert.equal(staff.logStaffTickets({ guildId: GUILD, userId: 'u1', amount: 3, now: DAY }), 3);
  assert.equal(staff.logStaffTickets({ guildId: GUILD, userId: 'u1', amount: 2, now: DAY }), 5);
  assert.equal(staff.logStaffTickets({ guildId: GUILD, userId: 'u1', amount: -99, now: DAY }), 0);
  assert.equal(staff.logStaffTickets({ guildId: GUILD, userId: 'u1', amount: 4, now: DAY }), 4);
  assert.equal(staff.staffTicketTotal(GUILD, 'u1', '2026-11-01', '2026-11-30'), 4);
});

check('monthly ticket activity groups by member', () => {
  staff.logStaffTickets({ guildId: GUILD, userId: 'u2', amount: 7, now: DAY });
  const activity = staff.staffTicketActivity(GUILD, '2026-11-01', '2026-11-30');
  assert.equal(activity.get('u1'), 4);
  assert.equal(activity.get('u2'), 7);
});

check('a rank stores monthly message and ticket quotas', () => {
  staff.setStaffRank(GUILD, {
    roleId: 'r1', label: 'Moderator', position: 1, weeklyQuota: 50, monthlyQuota: 400, monthlyTicketQuota: 25,
  });
  const [rank] = staff.listStaffRanks(GUILD);
  assert.equal(rank.monthly_quota, 400);
  assert.equal(rank.monthly_ticket_quota, 25);
});

check('new owner commands are always owner-only', () => {
  const list = listOwnerOnlyCommands();
  assert.ok(list.includes('botjoin'), 'botjoin missing from owner-only list');
  assert.ok(list.includes('grant'), 'grant missing from owner-only list');
  assert.ok(list.includes('renamecommand'), 'renamecommand missing from owner-only list');
  assert.ok(list.includes('botowner'), 'botowner must stay owner-only');
});

check('a command can be renamed, resolved and reset', () => {
  commandNames.applyCommandRenames();
  registry.refreshCommandPayload();
  const before = registry.commandPayload.find((entry) => entry.name === 'values');
  assert.ok(before, 'values command missing before rename');

  commandNames.setCommandRename('values', 'prices', registry.canonicalCommandNames);
  registry.refreshCommandPayload();
  assert.equal(registry.commandPayload.some((entry) => entry.name === 'values'), false);
  assert.ok(registry.commandPayload.some((entry) => entry.name === 'prices'), 'renamed payload missing');
  assert.equal(commandNames.canonicalCommandName('prices'), 'values');
  assert.equal(registry.getCommand('prices').data.toJSON().name, 'values');

  assert.equal(commandNames.clearCommandRename('values'), true);
  registry.refreshCommandPayload();
  assert.ok(registry.commandPayload.some((entry) => entry.name === 'values'), 'original name not restored');
});

check('rename validation rejects collisions, bad names and unknown commands', () => {
  assert.throws(() => commandNames.setCommandRename('values', 'bad name', registry.canonicalCommandNames), /lowercase/);
  assert.throws(() => commandNames.setCommandRename('values', 'help', registry.canonicalCommandNames), /another command/);
  assert.throws(() => commandNames.setCommandRename('notacommand', 'thing', registry.canonicalCommandNames), /does not exist/);
  commandNames.setCommandRename('help', 'commands', registry.canonicalCommandNames);
  assert.throws(() => commandNames.setCommandRename('values', 'commands', registry.canonicalCommandNames), /already used/);
  commandNames.clearCommandRename('help');
});

check('runtime guild allowlist adds and removes servers', () => {
  const saved = [...config.allowedGuildIds];
  config.allowedGuildIds.length = 0;
  config.allowedGuildIds.push('111111111111111111');
  try {
    assert.equal(access.isGuildAllowed('222222222222222222'), false);
    const added = access.addAllowedGuild('222222222222222222');
    assert.equal(added.added, true);
    assert.equal(access.isGuildAllowed('222222222222222222'), true);
    assert.ok(access.allowedGuildIds().includes('222222222222222222'));
    assert.equal(access.addAllowedGuild('222222222222222222').added, false);
    assert.equal(access.removeAllowedGuild('222222222222222222'), true);
    assert.equal(access.isGuildAllowed('222222222222222222'), false);
    assert.throws(() => access.addAllowedGuild('not-a-server'), /digits/);
  } finally {
    config.allowedGuildIds.length = 0;
    config.allowedGuildIds.push(...saved);
  }
});

closeDatabase();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} owner-upgrade checks passed`);
if (failed) process.exit(1);
