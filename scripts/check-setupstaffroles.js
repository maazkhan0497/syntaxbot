#!/usr/bin/env node
/**
 * /setupstaffroles checks — the ladder definition, the pre-flight guard and the
 * create/update/position pass, all against mocked Discord roles.
 */
import assert from 'node:assert/strict';
import { PermissionsBitField } from 'discord.js';
import {
  SETUP_FAILED_MESSAGE, STAFF_ROLE_SPECS, applyStaffRolePlan, normalizeRoleName, permissionNames,
  permissionsForRole, planStaffRoles, setupEmbedFields,
} from '../src/lib/staff-roles.js';

const EXPECTED_NAMES = [
  '୧・👑 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗',
  '୧・⚜️ 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗',
  '୧・⚜️ 𝐀𝐬𝐬𝐢𝐬𝐭𝐚𝐧𝐭 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗',
  'Bots only',
  '🛠 𝐂𝐨𝐦𝐦𝐮𝐧𝐢𝐭𝐲 𝐌𝐚𝐧𝐚𝐠𝐞𝐫',
  '🛠 𝐒𝐭𝐚𝐟𝐟 𝐌𝐚𝐧𝐚𝐠𝐞𝐫',
  'Management',
  '🪽 𝐀𝐃𝐌𝐈𝐍𝐒',
  '° [⛊] 𝐒𝐞𝐧𝐢𝐨𝐫 𝐌𝐨𝐝𝐞𝐫𝐚𝐭𝐨𝐫 ´._=°',
  '° [⛉] 𝐌𝐎𝐃 ´._=°',
  '° [⌛︎] 𝐓𝐫𝐢𝐚𝐥 𝐌𝐨𝐝𝐞𝐫𝐚𝐭𝐨𝐫 ´._=°',
  '୧・[⛨] 𝐇𝐄𝐋𝐏𝐄𝐑𝐒 ˎˊ˗',
  '୧・[★] 𝐒𝐓𝐀𝐅𝐅 ˎˊ˗',
];

/* ------------------------------------------------------------------- ladder */

assert.equal(STAFF_ROLE_SPECS.length, 13, 'the ladder has 13 roles');
assert.deepEqual(STAFF_ROLE_SPECS.map((spec) => spec.name), EXPECTED_NAMES, 'names and order match the requested ladder');
assert.equal(new Set(STAFF_ROLE_SPECS.map((spec) => spec.key)).size, 13, 'every rung has its own key');

for (const spec of STAFF_ROLE_SPECS) {
  assert.ok(!permissionNames(spec).includes('Administrator'), `${spec.name} must never receive Administrator`);
  assert.ok(permissionNames(spec).length > 0, `${spec.name} has permissions`);
  assert.ok(spec.color >= 0 && spec.color <= 0xffffff, `${spec.name} has a valid colour`);
  assert.equal(typeof spec.hoist, 'boolean', `${spec.name} sets hoist`);
}

assert.ok(
  permissionNames(STAFF_ROLE_SPECS[0]).length > permissionNames(STAFF_ROLE_SPECS[12]).length,
  'the Owner has more permissions than ordinary staff',
);
assert.ok(
  permissionNames(STAFF_ROLE_SPECS[0]).includes('BanMembers')
    && !permissionNames(STAFF_ROLE_SPECS[12]).includes('BanMembers'),
  'moderation powers stay above ordinary staff',
);

/* --------------------------------------------------------- Administrator rule */

assert.equal(permissionsForRole(STAFF_ROLE_SPECS[12]).has('Administrator'), false, 'new staff roles never get Administrator');
assert.equal(
  permissionsForRole(STAFF_ROLE_SPECS[0], { permissions: new PermissionsBitField(['Administrator']) }).has('Administrator'),
  true,
  'a senior rung that already had Administrator keeps it',
);
assert.equal(
  permissionsForRole(STAFF_ROLE_SPECS[7], { permissions: new PermissionsBitField(['Administrator']) }).has('Administrator'),
  false,
  'an ordinary admin role loses Administrator',
);

/* --------------------------------------------------------------- name matching */

assert.equal(normalizeRoleName('👑 Owner'), normalizeRoleName('Owner'), 'emoji is ignored when matching');
assert.equal(normalizeRoleName('🛡️ MOD'), 'mod', 'symbols are stripped');
assert.equal(
  normalizeRoleName('୧・⚜️ 𝐀𝐬𝐬𝐢𝐬𝐭𝐚𝐧𝐭 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗ copy'),
  normalizeRoleName('୧・⚜️ 𝐀𝐬𝐬𝐢𝐬𝐭𝐚𝐧𝐭 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗'),
  'a duplicated role with a " copy" suffix is recognised as the same rung',
);

const existing = [
  { id: '1', name: '୧・👑 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗', position: 20, managed: false },
  { id: '2', name: '° [⛉] 𝐌𝐎𝐃 ´._=°', position: 12, managed: false },
  { id: '3', name: 'Something else', position: 5, managed: false },
];

/* --------------------------------------------------------------- the guard */

const tooLow = planStaffRoles({ roles: existing, botHighestPosition: 10 });
assert.equal(tooLow.ok, false, 'a bot role with no room below fails');
assert.match(tooLow.error, /Setup Failed! Move the bot's highest role above all the staff roles/, 'the guard uses the exact wording');
assert.deepEqual(tooLow.actions, [], 'a failed guard plans no changes');

const blocked = planStaffRoles({ roles: [{ id: '1', name: '୧・👑 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗', position: 40, managed: false }], botHighestPosition: 30 });
assert.equal(blocked.ok, false, 'a staff role above the bot blocks the setup');
assert.match(blocked.error, /Setup Failed/, 'the block uses the failure wording');

const managed = planStaffRoles({ roles: [{ id: '1', name: '୧・[★] 𝐒𝐓𝐀𝐅𝐅 ˎˊ˗', position: 5, managed: true }], botHighestPosition: 30 });
assert.equal(managed.ok, false, 'managed roles cannot be edited');
assert.match(managed.error, /managed by an integration/, 'managed roles are explained');

/* ---------------------------------------------------------------- a real plan */

const plan = planStaffRoles({ roles: existing, botHighestPosition: 30 });
assert.equal(plan.ok, true, 'a healthy guild plans cleanly');
assert.equal(plan.actions.length, 13, 'every rung is planned');
assert.deepEqual(
  plan.actions.map((action) => action.position),
  [29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17],
  'positions descend from just below the bot',
);
assert.equal(plan.actions[0].role?.id, '1', 'an existing Owner role is reused, not duplicated');
assert.equal(plan.actions[1].role, null, 'a missing rung is created');
assert.equal(plan.actions[9].role?.id, '2', 'an existing MOD role is reused');

/* -------------------------------------------------------------- applying it */

function roleMock({ name, position, managed = false }) {
  return {
    id: name,
    name,
    position,
    managed,
    edits: [],
    moves: [],
    async edit(payload) { this.edits.push(payload); this.name = payload.name; },
    async setPosition(next) { this.moves.push(next); this.position = next; },
  };
}

const existingOwner = roleMock({ name: '୧・👑 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗', position: 20 });
const guild = {
  roles: {
    created: [],
    async fetch() { return { values: () => [existingOwner].values() }; },
    async create(payload) {
      const role = roleMock({ name: payload.name, position: 0 });
      role.payload = payload;
      this.created.push(role);
      return role;
    },
    },
};

const freshPlan = planStaffRoles({ roles: [existingOwner], botHighestPosition: 30 });
const results = await applyStaffRolePlan(guild, freshPlan);

assert.equal(results.length, 13, 'every rung is processed');
assert.equal(guild.roles.created.length, 12, '12 missing roles are created');
assert.equal(results.filter((result) => result.status === 'updated').length, 1, 'the existing role is updated, not recreated');
assert.equal(existingOwner.edits.length, 1, 'the existing role receives name, colour and permissions');
assert.ok(existingOwner.edits[0].permissions, 'permissions are applied');
assert.ok(!existingOwner.edits[0].permissions.has('Administrator'), 'Administrator is never applied');
assert.equal(results.filter((result) => result.status === 'failed').length, 0, 'no role fails in the happy path');
assert.ok(guild.roles.created.every((role) => role.moves.length === 1), 'every new role is moved into the ladder');
assert.deepEqual(
  results.map((result) => result.role.position),
  [29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17],
  'roles end up in the requested order',
);

const summary = setupEmbedFields(results);
assert.equal(summary.created, 12, 'the embed counts creations');
assert.equal(summary.updated, 1, 'the embed counts updates');
assert.equal(summary.failed, 0, 'the embed counts failures');
assert.match(summary.list, /𝐎𝐖𝐍𝐄𝐑/, 'the embed lists the roles');

/* ------------------------------------------------------------- a failed edit */

const broken = roleMock({ name: '୧・[★] 𝐒𝐓𝐀𝐅𝐅 ˎˊ˗', position: 5 });
broken.edit = async () => { throw new Error('Missing Permissions'); };
const brokenGuild = {
  roles: {
    async fetch() { return { values: () => [broken].values() }; },
    async create(payload) { return roleMock({ name: payload.name, position: 0 }); },
  },
};
const brokenResults = await applyStaffRolePlan(brokenGuild, planStaffRoles({ roles: [broken], botHighestPosition: 30 }));
assert.equal(brokenResults.filter((result) => result.status === 'failed').length, 1, 'a rejected edit is reported, not hidden');
const brokenSummary = setupEmbedFields(brokenResults);
assert.equal(brokenSummary.failed, 1, 'the failed role is counted');
assert.match(brokenSummary.list, /⚠️ \*\*୧・\[★\] 𝐒𝐓𝐀𝐅𝐅 ˎˊ˗\*\*/, 'the failed role is listed with a warning');

assert.match(SETUP_FAILED_MESSAGE, /^❌ Setup Failed!/, 'the failure message starts with the required emoji');

console.log('setupstaffroles checks passed (13 roles)');
