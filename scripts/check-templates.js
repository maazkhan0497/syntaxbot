#!/usr/bin/env node
/**
 * Two-template checks — both template choice lists, the Member Rush 1 role
 * ladder, its category/channel structure, and its permission gating, all
 * without touching Discord.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATABASE_PATH = './data/check-templates.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'error';

const dbFile = path.join(root, 'data', 'check-templates.db');
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

await import('../src/lib/db.js').then((db) => db.openDatabase());

const {
  MEMBER_RUSH_STAFF_ROLE_SPECS, STAFF_ROLE_SPECS, TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH,
  getStaffRoleSpecs, permissionNames, planStaffRoles,
} = await import('../src/lib/staff-roles.js');
const {
  AOTR_CATEGORY_SPECS, MEMBER_RUSH_CATEGORY_SPECS, countsFor, getCategorySpecs,
  designTemplates, TEMPLATE_DESIGN_PREFIX,
} = await import('../src/lib/server-structure.js');
const {
  getStaffChannelMinRank, getStaffOnlyCategories, getStaffRanks,
} = await import('../src/lib/server-permissions.js');
const { commandPayload } = await import('../src/commands/index.js');

/* ------------------------------------------------------------ template choice */

const SETUP_COMMANDS = ['setupstaffroles', 'setuppermissions'];
for (const name of SETUP_COMMANDS) {
  const payload = commandPayload.find((command) => command.name === name);
  assert.ok(payload, `/${name} is registered`);
  const option = (payload.options || []).find((candidate) => candidate.name === 'template');
  assert.ok(option, `/${name} offers a template option`);
  const values = (option.choices || []).map((choice) => choice.value);
  assert.deepEqual(values, [TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH], `/${name} lists both templates in order`);
  const labels = (option.choices || []).map((choice) => choice.name);
  assert.deepEqual(labels, ['⚔️ AOTR Type 1', '🌊 Member Rush 1'], `/${name} labels both templates`);
}

// /setupchannels carries the two built-in templates plus every saved design.
{
  const payload = commandPayload.find((command) => command.name === 'setupchannels');
  assert.ok(payload, '/setupchannels is registered');
  const option = (payload.options || []).find((candidate) => candidate.name === 'template');
  assert.ok(option, '/setupchannels offers a template option');
  const choices = option.choices || [];
  assert.deepEqual(
    choices.slice(0, 2).map((choice) => choice.value),
    [TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH],
    '/setupchannels keeps AOTR + Member Rush first',
  );
  assert.deepEqual(
    choices.slice(0, 2).map((choice) => choice.name),
    ['⚔️ AOTR Type 1', '🌊 Member Rush 1'],
    '/setupchannels labels the two built-in templates',
  );
  const designChoices = choices.filter((choice) => String(choice.value).startsWith(TEMPLATE_DESIGN_PREFIX));
  assert.equal(designChoices.length, 10, '/setupchannels lists all ten designs');
  assert.equal(choices.length, 12, '/setupchannels offers 12 templates in total');
  assert.deepEqual(
    designChoices.map((choice) => choice.value),
    designTemplates().map((design) => design.template),
    '/setupchannels lists each design under design:<key>',
  );
}

/* ------------------------------------------------------------- role ladders */

assert.equal(STAFF_ROLE_SPECS.length, 13, 'AOTR keeps its 13 roles');
assert.equal(MEMBER_RUSH_STAFF_ROLE_SPECS.length, 11, 'Member Rush 1 has 11 roles');
assert.equal(getStaffRoleSpecs(TEMPLATE_AOTR), STAFF_ROLE_SPECS, 'AOTR resolves to its own ladder');
assert.equal(getStaffRoleSpecs(TEMPLATE_MEMBER_RUSH), MEMBER_RUSH_STAFF_ROLE_SPECS, 'Member Rush resolves to its own ladder');

assert.deepEqual(
  MEMBER_RUSH_STAFF_ROLE_SPECS.map((spec) => spec.name),
  [
    '!! Founder Justice .? ~.',
    '!! Co-Founder .? ~.',
    '!! Assistant Co-Founder .? ~.',
    '!! Senior Administrator .? ~.',
    '!! Administrator .? ~.',
    '!! Lead Moderator .? ~.',
    '!! Senior ModeratorZz .? ~.',
    '!! ModeratorZz .? ~.',
    '!! Junior Moderator .? ~.',
    '!! Trial Moderator .? ~.',
    '!! Staff Team .? ~.',
  ],
  'Member Rush role names and order match the supplied screenshots',
);
assert.equal(new Set(MEMBER_RUSH_STAFF_ROLE_SPECS.map((spec) => spec.key)).size, 11, 'every Member Rush rung has its own key');

const aotrNames = new Set(STAFF_ROLE_SPECS.map((spec) => spec.name));
for (const spec of MEMBER_RUSH_STAFF_ROLE_SPECS) {
  assert.ok(!aotrNames.has(spec.name), `${spec.name} is not shared with AOTR`);
  assert.ok(!permissionNames(spec).includes('Administrator'), `${spec.name} never receives Administrator`);
  assert.ok(permissionNames(spec).length > 0, `${spec.name} has permissions`);
}

const mrPlan = planStaffRoles({ roles: [], botHighestPosition: 30, template: TEMPLATE_MEMBER_RUSH });
assert.equal(mrPlan.ok, true, 'Member Rush plans cleanly');
assert.equal(mrPlan.actions.length, 11, 'Member Rush plans every rung');
assert.deepEqual(
  mrPlan.actions.map((action) => action.position),
  [29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19],
  'Member Rush positions descend from just below the bot',
);
assert.equal(
  planStaffRoles({ roles: [], botHighestPosition: 12, template: TEMPLATE_MEMBER_RUSH }).ok,
  true,
  'Member Rush needs less room than AOTR (12 positions is enough)',
);
assert.equal(
  planStaffRoles({ roles: [], botHighestPosition: 12, template: TEMPLATE_AOTR }).ok,
  false,
  'AOTR still needs 14 positions',
);

/* -------------------------------------------------------- channel structures */

assert.equal(countsFor(TEMPLATE_AOTR).categories, 7, 'AOTR has 7 categories');
assert.equal(countsFor(TEMPLATE_AOTR).channels, 45, 'AOTR has 45 channels');
assert.equal(countsFor(TEMPLATE_MEMBER_RUSH).categories, 11, 'Member Rush has 11 categories');
assert.equal(countsFor(TEMPLATE_MEMBER_RUSH).channels, 52, 'Member Rush has 52 channels');

assert.deepEqual(
  MEMBER_RUSH_CATEGORY_SPECS.map((category) => category.name),
  [
    '「 GET STARTED 」', '「 IMPORTANT 」', '「 COMMUNITY 」', '「 FREE MEMBERS 」', '「 SERVICES 」',
    '「 AUTO QUEST 」', '「 SUPPORT 」', '「 LOGS 」', '「 STAFF INFORMATION 」', '「 STAFF MANAGEMENT 」',
    '「 STAFF LOUNGE 」',
  ],
  'Member Rush categories match the supplied order',
);
assert.deepEqual(
  MEMBER_RUSH_CATEGORY_SPECS[1].channels.map((channel) => channel.name),
  ['🚫 do-not-type', '📢 announcement', '🚀 boosters', '🎉 giveaways', '📝 applications', '📢 gg / mr', '🤝 partner-reqs', '🤝 partners'],
  'Member Rush IMPORTANT channels keep their names and order',
);

/* ------------------------------------------------------- saved channel designs */

const { listDesigns } = await import('../src/lib/channel-designs.js');
const designs = listDesigns();
assert.equal(designs.length, 10, 'ten saved channel designs are available');
for (const design of designs) {
  const template = `${TEMPLATE_DESIGN_PREFIX}${design.key}`;
  const specs = getCategorySpecs(template);
  assert.ok(specs.length >= 5, `${design.display} has its categories`);
  const channels = specs.flatMap((category) => category.channels);
  assert.ok(channels.length >= 40, `${design.display} keeps every channel`);
  assert.equal(new Set(specs.map((category) => category.name)).size, specs.length, `${design.display} category names are unique`);
  assert.equal(new Set(channels.map((channel) => channel.name)).size, channels.length, `${design.display} channel names are unique`);
  for (const channel of channels) {
    assert.ok(channel.name.length > 0 && channel.name.length <= 100, `${design.display}: ${channel.name} fits Discord's 100 character limit`);
    assert.equal(channel.type, 0, `${design.display}: ${channel.name} is a text channel`);
  }
  assert.equal(countsFor(template).categories, specs.length, `${design.display} counts its categories`);
  assert.equal(countsFor(template).channels, channels.length, `${design.display} counts its channels`);
}
assert.deepEqual(getCategorySpecs(`${TEMPLATE_DESIGN_PREFIX}not-a-design`), [], 'an unknown design resolves to nothing');

const aotrChannelNames = new Set(AOTR_CATEGORY_SPECS.flatMap((category) => category.channels.map((channel) => channel.name)));
const aotrCategoryNames = new Set(AOTR_CATEGORY_SPECS.map((category) => category.name));
const mrChannelNames = MEMBER_RUSH_CATEGORY_SPECS.flatMap((category) => category.channels.map((channel) => channel.name));
const mrCategoryNames = MEMBER_RUSH_CATEGORY_SPECS.map((category) => category.name);

assert.equal(new Set(mrChannelNames).size, mrChannelNames.length, 'Member Rush channel names are unique');
assert.equal(new Set(mrCategoryNames).size, mrCategoryNames.length, 'Member Rush category names are unique');
for (const name of mrCategoryNames) assert.ok(!aotrCategoryNames.has(name), `${name} is not an AOTR category`);
for (const name of mrChannelNames) assert.ok(!aotrChannelNames.has(name), `${name} is not an AOTR channel`);
assert.equal(getCategorySpecs(TEMPLATE_AOTR), AOTR_CATEGORY_SPECS, 'AOTR resolves to its own structure');
assert.equal(getCategorySpecs(TEMPLATE_MEMBER_RUSH), MEMBER_RUSH_CATEGORY_SPECS, 'Member Rush resolves to its own structure');
for (const category of MEMBER_RUSH_CATEGORY_SPECS) {
  for (const channel of category.channels) {
    assert.ok(typeof channel.type === 'number', `${channel.name} declares a Discord channel type`);
  }
}

/* ------------------------------------------------------------- permission map */

for (const template of [TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH]) {
  const channelNames = new Set(getCategorySpecs(template).flatMap((category) => category.channels.map((channel) => channel.name)));
  const categoryNames = new Set(getCategorySpecs(template).map((category) => category.name));
  const ranks = getStaffRanks(template);
  assert.ok(ranks.length >= 10, `${template} has a staff ladder`);
  const minRank = getStaffChannelMinRank(template);
  for (const [channel, index] of Object.entries(minRank)) {
    assert.ok(channelNames.has(channel), `${template}: gated channel ${channel} exists in the structure`);
    assert.ok(Number.isInteger(index) && index >= 0 && index < ranks.length, `${template}: ${channel} rank index is inside the ladder`);
  }
  const privateCategories = getStaffOnlyCategories(template);
  assert.ok(privateCategories.size > 0, `${template} keeps private staff categories`);
  for (const category of privateCategories) {
    assert.ok(categoryNames.has(category), `${template}: private category ${category} exists in the structure`);
  }
}

console.log('template checks passed (AOTR Type 1 + Member Rush 1 + 10 designs)');
