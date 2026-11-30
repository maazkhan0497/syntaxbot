#!/usr/bin/env node
/**
 * Help menu checks: every registered command appears in exactly one category,
 * the embeds and select menu stay inside Discord's limits, and the select/back
 * components update the message instead of replying with an error.
 */
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { config } from '../src/lib/config.js';
import {
  HELP_BACK_ID,
  HELP_CATEGORIES,
  HELP_SELECT_ID,
  HELP_SECRET_ID,
  handleHelpComponent,
  helpCategoryByKey,
  helpCategoryEmbed,
  helpCommandNames,
  helpMenuPayload,
  helpOverviewEmbed,
  helpSelectRow,
} from '../src/lib/help-menu.js';

/* ------------------------------------------------------------- categories */

assert.ok(HELP_CATEGORIES.length >= 5, 'the menu has several categories');
assert.ok(HELP_CATEGORIES.length <= 25, 'a select menu accepts at most 25 categories');
assert.equal(new Set(HELP_CATEGORIES.map((category) => category.key)).size, HELP_CATEGORIES.length, 'category keys are unique');

for (const category of HELP_CATEGORIES) {
  assert.ok(category.emoji, `${category.key} has an emoji`);
  assert.ok(category.label.length <= 100, `${category.key} label fits a select option`);
  assert.ok(category.description.length <= 100, `${category.key} description fits a select option`);
  assert.ok(category.entries.length > 0, `${category.key} lists commands`);
}

/* --------------------------------------------------- command coverage */

const listed = helpCommandNames();
assert.equal(new Set(listed).size, listed.length, 'no command is listed in two categories');

const registered = [...commands.keys()].sort();
const missing = registered.filter((name) => !listed.includes(name));
assert.deepEqual(missing, [], `every command needs a help category (missing: ${missing.join(', ') || 'none'})`);

const unknown = listed.filter((name) => !commands.has(name));
assert.deepEqual(unknown, [], `the menu only lists real commands (unknown: ${unknown.join(', ') || 'none'})`);

/* --------------------------------------------------------------- embeds */

const overview = helpOverviewEmbed().toJSON();
assert.equal(overview.author.name, 'PATHS Help Menu');
assert.ok(overview.description.includes('Learn more'), 'the overview explains itself');
assert.ok(overview.description.length <= 4096, 'the overview fits an embed');
for (const category of HELP_CATEGORIES) {
  assert.ok(overview.description.includes(`**${category.label}**`), `the overview lists ${category.label}`);
  const embed = helpCategoryEmbed(category.key).toJSON();
  assert.ok(embed.description.length <= 4096, `${category.key} fits an embed`);
  assert.ok(embed.description.startsWith(`**${category.emoji} ${category.label}**`), `${category.key} is titled with its label`);
  for (const [command] of category.entries) {
    assert.ok(embed.description.includes(`/${command}`), `${category.key} shows /${command}`);
  }
}

assert.equal(helpCategoryEmbed('nope'), null, 'an unknown category has no embed');
assert.equal(helpCategoryByKey('economy').label, 'Economy & earning');

const row = helpSelectRow().toJSON();
assert.equal(row.components[0].custom_id, HELP_SELECT_ID);
assert.equal(row.components[0].placeholder, 'Select a help category');
assert.equal(row.components[0].options.length, HELP_CATEGORIES.length);
assert.equal(helpMenuPayload().embeds.length, 2, 'the first screen shows the categories and the secret commands');
const secretSection = helpMenuPayload().embeds[1].toJSON();
assert.equal(secretSection.author.name, 'PATHS Help Menu · Secret commands', 'the secret section is labelled');
assert.ok(secretSection.fields.some((field) => field.value.includes('gstart')), 'the secret section lists the giveaway commands');
assert.ok(secretSection.fields.some((field) => field.value.includes('snipe')), 'the secret section lists the message tools');
const helpPayload = helpMenuPayload();
assert.equal(helpPayload.components.length, 3, 'the first screen has the select menu, the secret commands button and the dashboard link');
const secretButton = helpPayload.components[1].components[0];
assert.equal(secretButton.data.custom_id, HELP_SECRET_ID, 'the secret commands button is present');
assert.equal(secretButton.data.label, 'Secret commands', 'the button is clearly labelled');
const dashboardButton = helpPayload.components[2].components[0];
assert.equal(dashboardButton.data.label, 'Website Dashboard', 'the link is clearly labelled');
assert.equal(dashboardButton.data.url, `${config.publicUrl}/dashboard`, 'the link uses the configured website, not a placeholder');

/* ----------------------------------------------------------- components */

const updates = [];
const fakeInteraction = (overrides) => ({
  update: async (payload) => updates.push(payload),
  reply: async () => assert.fail('the menu should update, not reply'),
  ...overrides,
});

const handled = await handleHelpComponent({
  ...fakeInteraction({}),
  isStringSelectMenu: () => true,
  isButton: () => false,
  customId: HELP_SELECT_ID,
  values: ['shop'],
});
assert.equal(handled, true);
assert.equal(updates.length, 1);
assert.ok(updates[0].embeds[0].toJSON().description.includes('/shop'), 'picking a category shows its commands');
assert.equal(updates[0].components[0].toJSON().components[0].custom_id, HELP_BACK_ID, 'a category screen offers a back button');

const backHandled = await handleHelpComponent({
  ...fakeInteraction({}),
  isStringSelectMenu: () => false,
  isButton: () => true,
  customId: HELP_BACK_ID,
});
assert.equal(backHandled, true);
assert.equal(updates.length, 2);
assert.equal(updates[1].components[0].toJSON().components[0].custom_id, HELP_SELECT_ID, 'back returns to the category menu');

const ignored = await handleHelpComponent({
  ...fakeInteraction({}),
  isStringSelectMenu: () => false,
  isButton: () => false,
  customId: 'rpg:something',
});
assert.equal(ignored, false, 'unrelated components are left to other handlers');

console.log(`help menu checks passed (${HELP_CATEGORIES.length} categories, ${listed.length} commands)`);
