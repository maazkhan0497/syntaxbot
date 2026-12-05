#!/usr/bin/env node
/**
 * Offline checks for the ten staff-role designs: names, permission tiers, the
 * ladder plan and the `/setupstaffroles` payload that exposes them.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATABASE_PATH = './data/check-staffrole-designs.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'error';

const dbFile = path.join(root, 'data', 'check-staffrole-designs.db');
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
await import('../src/lib/db.js').then((db) => db.openDatabase());

const {
  STAFF_ROLE_DESIGNS, TEMPLATE_STAFF_DESIGN_PREFIX, staffDesignTemplates, getStaffDesign,
  designRoleSpecs, planDesignRoles,
} = await import('../src/lib/staff-role-designs.js');
const { permissionNames, TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH } = await import('../src/lib/staff-roles.js');
const { commandPayload } = await import('../src/commands/index.js');

/* ------------------------------------------------------------------ designs */

assert.equal(STAFF_ROLE_DESIGNS.length, 10, 'ten staff-role designs are saved');
assert.equal(new Set(STAFF_ROLE_DESIGNS.map((design) => design.key)).size, 10, 'every design has its own key');
assert.equal(new Set(STAFF_ROLE_DESIGNS.map((design) => design.label)).size, 10, 'every design has its own label');

const expectedCounts = {
  royal: 12, gothic: 12, 'minimal-luxury': 11, 'dark-anime': 11, celestial: 11,
  'ancient-order': 10, crimson: 10, 'secret-society': 9, medieval: 9, phantom: 8,
};
for (const design of STAFF_ROLE_DESIGNS) {
  assert.equal(design.roles.length, expectedCounts[design.key], `${design.label} has every role`);
  assert.equal(new Set(design.roles).size, design.roles.length, `${design.label} role names are unique`);
  for (const name of design.roles) {
    assert.ok(name.length > 0 && name.length <= 100, `${design.label}: ${name} fits Discord's 100 character limit`);
  }
}

/* --------------------------------------------------------- specs and tiers */

for (const design of STAFF_ROLE_DESIGNS) {
  const template = `${TEMPLATE_STAFF_DESIGN_PREFIX}${design.key}`;
  const specs = designRoleSpecs(template);
  assert.equal(specs.length, design.roles.length, `${design.label} builds a spec per role`);
  assert.deepEqual(specs.map((spec) => spec.name), design.roles, `${design.label} keeps the supplied order`);
  assert.equal(specs[0].permissions.includes('ManageGuild'), true, `${design.label} owner can manage the server`);
  assert.ok(!specs.some((spec) => permissionNames(spec).includes('Administrator')), `${design.label} never grants Administrator`);
  assert.ok(specs[specs.length - 1].permissions.length <= specs[0].permissions.length, `${design.label} tapers permissions down the ladder`);
  assert.equal(new Set(specs.map((spec) => spec.key)).size, specs.length, `${design.label} keys are unique`);
}

assert.equal(getStaffDesign('aotr'), null, 'the hand-written templates are not designs');
assert.equal(getStaffDesign('roles:nope'), null, 'an unknown design resolves to nothing');
assert.deepEqual(designRoleSpecs('roles:nope'), [], 'an unknown design has no specs');

/* --------------------------------------------------------------------- plan */

const plan = planDesignRoles({ roles: [], botHighestPosition: 20, template: 'roles:royal' });
assert.equal(plan.ok, true, 'Royal plans cleanly');
assert.equal(plan.actions.length, 12, 'every rung is planned');
assert.deepEqual(
  plan.actions.map((action) => action.position),
  [19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8],
  'positions descend from just below the bot',
);

assert.equal(
  planDesignRoles({ roles: [], botHighestPosition: 6, template: 'roles:royal' }).ok,
  false,
  'a ladder that cannot fit is refused',
);
assert.equal(
  planDesignRoles({ roles: [], botHighestPosition: 9, template: 'roles:phantom' }).ok,
  true,
  'the shortest design needs less room',
);

const existing = [{ name: '♛・𝐎𝐖𝐍𝐄𝐑', position: 12 }];
const withExisting = planDesignRoles({ roles: existing, botHighestPosition: 20, template: 'roles:royal' });
assert.equal(withExisting.actions[0].role, existing[0], 'an existing role is reused instead of duplicated');
assert.ok(withExisting.actions.slice(1).every((action) => !action.role), 'the other rungs are created');

const managedPlan = planDesignRoles({
  roles: [{ name: '♛・𝐎𝐖𝐍𝐄𝐑', position: 12, managed: true }],
  botHighestPosition: 20,
  template: 'roles:royal',
});
assert.equal(managedPlan.ok, false, 'integration-managed roles are refused');

/* ------------------------------------------------------------------ payload */

const payload = commandPayload.find((command) => command.name === 'setupstaffroles');
assert.ok(payload, '/setupstaffroles is registered');
const templateOption = payload.options.find((option) => option.name === 'template');
assert.deepEqual(templateOption.choices.map((choice) => choice.value), [TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH], 'the two templates stay as they were');
const designOption = payload.options.find((option) => option.name === 'design');
assert.ok(designOption, '/setupstaffroles offers a design option');
assert.deepEqual(
  designOption.choices.map((choice) => choice.value),
  staffDesignTemplates().map((design) => design.template),
  'every design is listed as roles:<key>',
);
assert.equal(designOption.choices.length, 10, 'ten designs are offered');

console.log('staff role design checks passed (10 designs, tiers, plan, payload)');
