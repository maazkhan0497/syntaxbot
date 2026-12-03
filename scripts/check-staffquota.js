#!/usr/bin/env node
/**
 * Staff quota checks: every moderation role is discovered, Owner and Co-Owner
 * are exempt, per-rank targets survive, the weekly two-invite duty is counted
 * from verified joins only, and a completed period cannot strike twice.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PermissionsBitField } from 'discord.js';

const dataDir = mkdtempSync(join(tmpdir(), 'syntaxbot-quota-'));
process.env.DATABASE_PATH = join(dataDir, 'quota.db');

const { getDb } = await import('../src/lib/db.js');
const {
  ensureQuotaRanks, evaluateQuotaPeriod, quotaSnapshot, recordStaffInvite, recordVerifiedInvite, recentStrikes,
  sweepGuildStrikes,
} = await import('../src/lib/staff-quota.js');
const { listStaffRanks, logStaffTickets, quotaPeriod, setStaffRank } = await import('../src/lib/staff.js');

const role = (id, name, permissions = []) => ({
  id, name, position: Number(id), managed: false,
  permissions: new PermissionsBitField(permissions),
});
const roles = {
  owner: role('400', 'Owner', [PermissionsBitField.Flags.Administrator]),
  coowner: role('401', 'Co-Owner', [PermissionsBitField.Flags.Administrator]),
  mod: role('402', 'Moderator', [PermissionsBitField.Flags.ManageMessages]),
  head: role('403', 'Head Moderator', [PermissionsBitField.Flags.KickMembers]),
  trial: role('404', 'Trial Moderator', [PermissionsBitField.Flags.ModerateMembers]),
  member: role('405', 'Member'),
};

function makeMember(id, displayName, held) {
  return {
    id,
    displayName,
    user: { id, username: displayName.toLowerCase(), bot: false },
    roles: { cache: new Map(held.map((entry) => [entry.id, entry])) },
    toString() { return `<@${id}>`; },
  };
}
const owner = makeMember('1', 'Owner', [roles.owner, roles.mod]);
const coowner = makeMember('2', 'Co Owner', [roles.coowner, roles.head]);
const good = makeMember('3', 'Good Mod', [roles.mod]);
const behind = makeMember('4', 'Behind Mod', [roles.mod]);
const trial = makeMember('5', 'Trial Mod', [roles.trial]);
const plain = makeMember('6', 'Plain Member', [roles.member]);

const guild = {
  id: '100',
  name: 'Quota Guild',
  ownerId: owner.id,
  systemChannelId: null,
  roles: { cache: new Map(Object.values(roles).map((entry) => [entry.id, entry])) },
  members: {
    cache: new Map([owner, coowner, good, behind, trial, plain].map((entry) => [entry.id, entry])),
    fetch: async () => new Map([owner, coowner, good, behind, trial, plain].map((entry) => [entry.id, entry])),
    me: { id: '999', permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageRoles) },
  },
  channels: { fetch: async () => null, cache: new Map() },
};

const detected = ensureQuotaRanks(guild);
assert.equal(detected.length, 3, 'every moderation role is discovered, Owner and Co-Owner are not');
assert.deepEqual(
  detected.map((row) => row.role_id).sort(),
  [roles.mod.id, roles.head.id, roles.trial.id].sort(),
  'only moderation-capable roles become staff ranks',
);
assert.ok(detected.every((row) => row.weekly_invite_quota === 2), 'new ranks default to two invites a week');
assert.ok(detected.some((row) => row.role_id === roles.head.id && row.monthly_quota > 0), 'senior ranks get their own targets');

/* The Titan Ghouls ladder is seeded explicitly, including roles without perms. */
const titanRole = (id, name, permissions = []) => ({ id, name, position: Number(id), managed: false, permissions: new PermissionsBitField(permissions) });
const titanRoles = [
  titanRole('1544364444392493096', '୧・👑 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗', [PermissionsBitField.Flags.Administrator]),
  titanRole('1544347128753819738', '୧・⚜️ 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗', [PermissionsBitField.Flags.Administrator]),
  titanRole('1576463537071591666', '୧・⚜️ 𝐀𝐬𝐬𝐢𝐬𝐭𝐚𝐧𝐭 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗ copy'),
  titanRole('1576460326877003909', '🛠 𝐂𝐨𝐦𝐦𝐮𝐧𝐢𝐭𝐲 𝐌𝐚𝐧𝐚𝐠𝐞𝐫'),
  titanRole('1576460130361544784', '🛠 𝐒𝐭𝐚𝐟𝐟 𝐌𝐚𝐧𝐚𝐠𝐞𝐫'),
  titanRole('1559604669788196986', 'Management'),
  titanRole('1516452217803112578', '🪽 𝐀𝐃𝐌𝐈𝐍𝐒'),
  titanRole('1576462500147363870', '° [⛊] 𝐒𝐞𝐧𝐢𝐨𝐫 𝐌𝐨𝐝𝐞𝐫𝐚𝐭𝐨𝐫 ´._=°'),
  titanRole('1544394143852142752', '° [⛉] 𝐌𝐎𝐃 ´._=°'),
  titanRole('1576462905056956546', '° [⌛︎] 𝐓𝐫𝐢𝐚𝐥 𝐌𝐨𝐝𝐞𝐫𝐚𝐭𝐨𝐫 ´._=° copy'),
  titanRole('1516451911098826813', '୧・[⛨] 𝐇𝐄𝐋𝐏𝐄𝐑𝐒 ˎˊ˗'),
  titanRole('1516451608915869936', '୧・[★] 𝐒𝐓𝐀𝐅𝐅 ˎˊ˗'),
  titanRole('1576453876146511973', 'Sergeant Major Of The Army'),
  titanRole('1575774019091701770', 'Question helper'),
  titanRole('1548676456023072908', 'Retired staff'),
  titanRole('1543349295426572480', 'Partnership Manager'),
];
const titanGuild = {
  id: '1516423038516858971',
  name: 'The Titan Ghouls',
  roles: { cache: new Map(titanRoles.map((entry) => [entry.id, entry])) },
};
setStaffRank(titanGuild.id, {
  roleId: titanRoles[0].id, label: titanRoles[0].name, position: titanRoles[0].position,
  weeklyQuota: 100, monthlyQuota: 400, monthlyTicketQuota: 5, weeklyInviteQuota: 1,
});
const seeded = ensureQuotaRanks(titanGuild);
assert.equal(seeded.length, 14, 'all staff roles except Owner and Co-Owner are seeded');
assert.ok(!seeded.some((row) => row.role_id === titanRoles[0].id), 'Owner is exempt even with a stylized name');
assert.ok(!seeded.some((row) => row.role_id === titanRoles[1].id), 'Co-Owner is exempt even with a stylized name');
assert.ok(!listStaffRanks(titanGuild.id).some((row) => row.role_id === titanRoles[0].id), 'a stale Owner quota row is removed');
assert.equal(seeded.find((row) => row.role_id === '1559604669788196986').weekly_quota, 150, 'management quota is explicit');
assert.equal(seeded.find((row) => row.role_id === '1576462905056956546').weekly_quota, 60, 'trial moderator quota is explicit');
assert.equal(seeded.find((row) => row.role_id === '1548676456023072908').weekly_quota, 0, 'retired staff carries no active quota');
setStaffRank(titanGuild.id, {
  roleId: '1559604669788196986', label: 'Management', position: 93,
  weeklyQuota: 999, monthlyQuota: 600, monthlyTicketQuota: 10, weeklyInviteQuota: 2,
});
ensureQuotaRanks(titanGuild);
assert.equal(listStaffRanks(titanGuild.id).find((row) => row.role_id === '1559604669788196986').weekly_quota, 999, 'a later administrator edit is not overwritten');

/* Explicit targets, including a zero-invite rank, must survive a re-run. */
setStaffRank(guild.id, {
  roleId: roles.mod.id, label: 'Moderator', position: 2,
  weeklyQuota: 5, monthlyQuota: 10, monthlyTicketQuota: 1, weeklyInviteQuota: 2,
});
setStaffRank(guild.id, {
  roleId: roles.trial.id, label: 'Trial Moderator', position: 1,
  weeklyQuota: 2, monthlyQuota: 4, monthlyTicketQuota: 0, weeklyInviteQuota: 0,
});
ensureQuotaRanks(guild);
const modRank = listStaffRanks(guild.id).find((row) => row.role_id === roles.mod.id);
assert.equal(modRank.weekly_quota, 5, 'an administrator target is not overwritten by detection');
assert.equal(modRank.weekly_invite_quota, 2);

const period = quotaPeriod(guild.id, 'weekly').range;
const db = getDb();
const day = new Date().toISOString().slice(0, 10);
const insertMessages = db.prepare('INSERT INTO message_counts (guild_id,user_id,day,count) VALUES (?,?,?,?)');
insertMessages.run(guild.id, good.id, day, 10);
insertMessages.run(guild.id, behind.id, day, 1);
insertMessages.run(guild.id, owner.id, day, 0);
insertMessages.run(guild.id, trial.id, day, 2);
logStaffTickets({ guildId: guild.id, userId: good.id, amount: 1, now: new Date(`${day}T12:00:00Z`).getTime() });
recordStaffInvite({ guildId: guild.id, inviterId: good.id, inviteeId: '9001', now: new Date(`${day}T12:00:00Z`).getTime() });
recordStaffInvite({ guildId: guild.id, inviterId: good.id, inviteeId: '9002', now: new Date(`${day}T12:00:00Z`).getTime() });
db.prepare("INSERT INTO meta (key,value) VALUES (?, '1') ON CONFLICT(key) DO UPDATE SET value='1'")
  .run(`invite_tracking:${guild.id}`);

const snapshot = await quotaSnapshot(guild);
assert.deepEqual(
  snapshot.rows.map((row) => row.member.id).sort(),
  [good.id, behind.id, trial.id].sort(),
  'Owner, Co-Owner and non-staff members are excluded from the quota picture',
);
const goodRow = snapshot.rows.find((row) => row.member.id === good.id);
assert.equal(goodRow.messagesWeek, 10);
assert.equal(goodRow.invitesWeek, 2);
assert.equal(goodRow.ticketsMonth, 1);
assert.equal(goodRow.complete, true, 'a member who met every duty is complete');
const behindRow = snapshot.rows.find((row) => row.member.id === behind.id);
assert.equal(behindRow.complete, false, 'a member behind on duties is incomplete');
assert.ok(behindRow.percent < 100);

const dry = await evaluateQuotaPeriod(guild, { kind: 'weekly', range: period, refresh: true, dryRun: true });
assert.equal(dry.failures.length, 1, 'only the member below quota fails');
assert.equal(dry.failures[0].member.id, behind.id);
assert.equal(dry.issued.length, 0, 'a dry run records nothing');

const issued = await evaluateQuotaPeriod(guild, { kind: 'weekly', range: period, refresh: true });
assert.equal(issued.issued.length, 1, 'the missed weekly period records one strike');
assert.equal(recentStrikes(guild.id).length, 1, 'the strike is persistent');
assert.equal(recentStrikes(guild.id)[0].strike_number, 1);
assert.equal(recentStrikes(guild.id)[0].required_invites, 2);
assert.equal(recentStrikes(guild.id)[0].actual_invites, 0);

const again = await evaluateQuotaPeriod(guild, { kind: 'weekly', range: period, refresh: true });
assert.equal(again.issued.length, 0, 're-running the same period cannot duplicate a strike');
assert.equal(recentStrikes(guild.id).length, 1);

/* An unverifiable invite snapshot must never create an invite strike. */
db.prepare("UPDATE meta SET value='0' WHERE key=?").run(`invite_tracking:${guild.id}`);
const unverified = await evaluateQuotaPeriod(guild, {
  kind: 'weekly', range: quotaPeriod(guild.id, 'weekly', new Date(`${day}T12:00:00Z`).getTime() - 7 * 86400000).range,
  refresh: true, dryRun: true,
});
assert.equal(unverified.unverifiedInvites, true, 'the result flags that invite data was unverified');
assert.ok(unverified.failures.every((failure) => !failure.reason.includes('invite quota')), 'no invite strike without verified data');

/* Verified attribution only. */
assert.equal(recordVerifiedInvite({ verified: true, inviterId: '3' }, { id: '3', guild: { id: guild.id } }), false, 'self invites never count');
assert.equal(recordVerifiedInvite({ verified: false, inviterId: '3' }, { id: '9003', guild: { id: guild.id } }), false, 'unverified joins never count');
assert.equal(recordVerifiedInvite({ verified: true, inviterId: '3' }, { id: '9004', guild: { id: guild.id } }), true, 'a verified join counts');
assert.equal(recordVerifiedInvite({ verified: true, inviterId: '3' }, { id: '9005', user: { bot: true }, guild: { id: guild.id } }), false, 'bot accounts do not count as invites');
assert.equal(recordVerifiedInvite({ verified: true, inviterId: '3' }, { id: '9004', guild: { id: guild.id } }), false, 'the same join cannot count twice');

/* A fresh install records a baseline instead of retroactively striking. */
const beforeSweep = recentStrikes(guild.id).length;
db.prepare("DELETE FROM meta WHERE key LIKE ?").run(`%${guild.id}%`);
assert.equal((await sweepGuildStrikes(guild)).length, 0, 'the first sweep only records a baseline');
assert.equal((await sweepGuildStrikes(guild)).length, 0, 'the same period is not evaluated twice');
assert.equal(recentStrikes(guild.id).length, beforeSweep, 'the baseline sweep issues no strikes');

rmSync(dataDir, { recursive: true, force: true });
console.log('staff quota checks passed');
