#!/usr/bin/env node
/** AOTR build data and `/builds` browser checks. No Discord token needed. */
import assert from 'node:assert/strict';
import {
  BUILDS,
  BUILD_FAMILIES,
  buildById,
  display,
  buildsOfFamily,
} from '../src/lib/builds-data.js';
import {
  buildBrowserPayload,
  buildEmbed,
  familyEmbed,
  handleBuildComponent,
} from '../src/lib/builds-ui.js';

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

const EXPECTED = {
  '001': {
    purpose: 'General Raids',
    skills: ['Avenging Execution', 'Order: Revolution', 'Black Flare', 'Order: Rage', 'Kingslayer'],
    perks: ['Black Flash', 'Kengo', 'Perfect Form', 'Immortal', 'Font of Inspiration', 'Courage Catalyst'],
    scrolls: ['Quakestrike', 'Afterimages', 'Tactician', 'Gambler'],
    artifacts: [['Scars', 'ODM Damage'], ['Hoodie', 'ODM Damage']],
    tree: ['Right', 'Left', 'Right'],
  },
  '002': {
    purpose: 'Female Raid',
    skills: ['Avenging Execution', 'Order: Revolution', 'Black Flare', 'Order: Rage', 'Kingslayer'],
    perks: ['Black Flash', 'Kengo', 'Unparalleled Strength', 'Immortal', 'Font of Inspiration', 'Courage Catalyst'],
    scrolls: ['Crescendo', 'Flashstep', 'Tactician', 'Gambler'],
    artifacts: [['Scars', 'ODM Damage'], ['Scarf', 'ODM Damage']],
    tree: ['Right', 'Right', 'Left'],
  },
  '003': {
    purpose: 'Missions',
    skills: ['Order: Advance', 'Order: Revolution', 'Black Flare', 'Lethal Tempo', 'Kingslayer'],
    perks: ['Tatsujin', 'Kengo', 'Black Flash', 'Adaptation', 'Font of Inspiration', 'Soulfeed'],
    scrolls: ['Gem Fiend', 'Aegisurge', 'Flashstep', 'Life Feed'],
    artifacts: [['Scars', 'ODM Speed'], ['Scarf', 'ODM Speed']],
    tree: ['Right', 'Left', 'Right'],
  },
};

function makeInteraction({ customId, userId = 'u1', values, kind = 'button' }) {
  const calls = { update: [], reply: [], followUp: [] };
  const interaction = {
    customId,
    user: { id: userId },
    values,
    replied: false,
    deferred: false,
    isButton: () => kind === 'button',
    isStringSelectMenu: () => kind === 'select',
    update: async (payload) => calls.update.push(payload),
    reply: async (payload) => calls.reply.push(payload),
    followUp: async (payload) => calls.followUp.push(payload),
  };
  return { interaction, calls };
}

function embedLimits(embed) {
  const json = embed.toJSON();
  assert.ok((json.title || '').length <= 256);
  assert.ok((json.description || '').length <= 4096);
  assert.ok((json.fields || []).length <= 25);
  for (const field of json.fields || []) {
    assert.ok(field.name.length <= 256);
    assert.ok(field.value.length <= 1024, `${field.name} is over 1024 characters`);
  }
  return json;
}

await check('exactly three builds exist in one Helos family and no Build 004+', () => {
  assert.equal(BUILDS.length, 3);
  assert.deepEqual(BUILDS.map((entry) => entry.id), ['001', '002', '003']);
  assert.equal(BUILD_FAMILIES.length, 1);
  assert.equal(BUILD_FAMILIES[0].name, 'Helos');
  assert.equal(buildsOfFamily('helos').length, 3);
  assert.ok(!buildById('004'));
});

await check('each build matches the supplied skills, perks, scrolls, artifacts and tree', () => {
  for (const [id, expected] of Object.entries(EXPECTED)) {
    const entry = buildById(id);
    assert.ok(entry, `build ${id} missing`);
    assert.equal(entry.family, 'Helos');
    assert.equal(entry.weapon, 'ODM');
    assert.equal(entry.purpose, expected.purpose);
    assert.deepEqual(entry.skills.map((item) => item.name), expected.skills);
    assert.deepEqual(entry.perks.map((item) => item.name), expected.perks);
    assert.deepEqual(entry.scrolls.map((item) => item.name), expected.scrolls);
    assert.deepEqual(entry.artifacts.map((item) => [item.name, item.stat]), expected.artifacts);
    assert.deepEqual(
      [entry.skillTree.support, entry.skillTree.offense, entry.skillTree.defense],
      expected.tree,
    );
  }
});

await check('unsupplied effects, serum, rolls and damage stay null and render “Not provided”', () => {
  for (const entry of BUILDS) {
    assert.equal(entry.familyEffects, null);
    assert.equal(entry.serum.name, null);
    assert.equal(entry.serum.skills, null);
    assert.equal(entry.serum.effects, null);
    assert.ok(entry.skills.every((item) => item.effect === null));
    assert.ok(entry.perks.every((item) => item.level10 === null && item.explanation === null));
    assert.ok(entry.scrolls.every((item) => item.buffs === null));
    assert.ok(entry.artifacts.every((item) => item.roll === null));
    assert.ok(Object.values(entry.damage).every((value) => value === null));
    assert.equal(display(null), 'Not provided');
  }
});

await check('every build card fits Discord limits and contains all eight sections', () => {
  for (const entry of BUILDS) {
    const json = embedLimits(buildEmbed(entry.id));
    const names = json.fields.map((field) => field.name);
    for (const section of [
      'BUILD INFORMATION',
      'FAMILY EFFECTS',
      'SERUM AND SKILLS',
      'PERKS',
      'MEMORY SCROLLS',
      'ARTIFACTS',
      'SKILL TREE',
      'DAMAGE REPORT',
    ]) {
      assert.ok(names.some((name) => name.includes(section)), `${entry.id} missing ${section}`);
    }
    assert.match(json.title, new RegExp(`Build ${entry.id}`));
    assert.match(json.fields.map((field) => field.value).join('\n'), /Not provided/);
  }
});

await check('the main menu offers the Helos family and is owned by the caller', () => {
  const payload = buildBrowserPayload({ user: { id: 'u1' } });
  assert.equal(payload.embeds.length, 1);
  const select = payload.components[0].toJSON().components[0];
  assert.equal(select.options.length, 1);
  assert.equal(select.options[0].value, 'helos');
  assert.match(select.custom_id, /:u1:/);
});

await check('family → build → back → home works without losing ownership', async () => {
  const payload = buildBrowserPayload({ user: { id: 'u1' } });
  const familyId = payload.components[0].toJSON().components[0].custom_id;
  const family = makeInteraction({ customId: familyId, values: ['helos'], kind: 'select' });
  assert.equal(await handleBuildComponent(family.interaction), true);
  assert.equal(family.calls.update.length, 1);
  assert.match(family.calls.update[0].embeds[0].toJSON().title, /Helos builds/);

  const buildSelect = family.calls.update[0].components[0].toJSON().components[0];
  assert.equal(buildSelect.options.length, 3);
  const build = makeInteraction({
    customId: buildSelect.custom_id,
    values: [buildSelect.options[0].value],
    kind: 'select',
  });
  assert.equal(await handleBuildComponent(build.interaction), true);
  assert.match(build.calls.update[0].embeds[0].toJSON().title, /Build 001/);

  const [back, home] = build.calls.update[0].components[0].toJSON().components;
  const backInteraction = makeInteraction({ customId: back.custom_id, kind: 'button' });
  assert.equal(await handleBuildComponent(backInteraction.interaction), true);
  assert.match(backInteraction.calls.update[0].embeds[0].toJSON().title, /Helos builds/);

  const homeInteraction = makeInteraction({ customId: home.custom_id, kind: 'button' });
  assert.equal(await handleBuildComponent(homeInteraction.interaction), true);
  assert.match(homeInteraction.calls.update[0].embeds[0].toJSON().title, /AOTR Build Database/);
});

await check('another member cannot drive the menu and stale menus answer as expired', async () => {
  const payload = buildBrowserPayload({ user: { id: 'owner' } });
  const selectId = payload.components[0].toJSON().components[0].custom_id;
  const intruder = makeInteraction({ customId: selectId, userId: 'intruder', values: ['helos'], kind: 'select' });
  assert.equal(await handleBuildComponent(intruder.interaction), true);
  assert.equal(intruder.calls.update.length, 0);
  assert.match(intruder.calls.reply[0].content, /belongs to/);

  const [, action, userId, , ...rest] = selectId.split(':');
  const expiredId = ['bld', action, userId, String(Date.now() - 60 * 60 * 1000), ...rest].join(':');
  const expired = makeInteraction({ customId: expiredId, userId, values: ['helos'], kind: 'select' });
  assert.equal(await handleBuildComponent(expired.interaction), true);
  assert.equal(expired.calls.update.length, 0);
  assert.match(expired.calls.reply[0].content, /expired/i);
});

await check('foreign and malformed components are ignored', async () => {
  const foreign = makeInteraction({ customId: 'rpg:page:u1:1:roles:0', kind: 'button' });
  assert.equal(await handleBuildComponent(foreign.interaction), false);
  const malformed = makeInteraction({ customId: 'bld:build:u1', kind: 'button' });
  assert.equal(await handleBuildComponent(malformed.interaction), false);
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} build checks passed`);
if (failed) process.exit(1);
