#!/usr/bin/env node
/**
 * Checks for the complete PDF value database and the `/values` browser.
 *
 * No Discord token or network: the component handler is driven with mocked
 * interactions, every PDF record is compared field-by-field against the
 * supplied value list, and every referenced family/category image is checked
 * on disk.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  VALUE_CATEGORIES,
  VALUE_ITEMS,
  VALUE_ITEM_INDEX,
  displayDemand,
  displayExtra,
  displayTax,
  displayTrend,
  displayValue,
  findValueItem,
  itemsOf,
  sortedItems,
  valueDbCounts,
  valueToNumber,
} from '../src/lib/aotr-value-db.js';
import {
  VALUE_PAGE_SIZE,
  categoryEmbed,
  handleValueComponent,
  itemEmbed,
  mainMenuEmbed,
  valueBrowserPayload,
} from '../src/lib/aotr-values-ui.js';
import { tradingAnswer } from '../src/lib/aotr-answers.js';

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

function embedLimits(embed, label) {
  const json = embed.toJSON();
  assert.ok((json.title || '').length <= 256, `${label} title too long`);
  assert.ok((json.description || '').length <= 4096, `${label} description too long`);
  assert.ok((json.fields || []).length <= 25, `${label} has too many fields`);
  for (const field of json.fields || []) {
    assert.ok(field.name.length <= 256, `${label} field name too long`);
    assert.ok(field.value.length <= 1024, `${label} field value too long`);
  }
  assert.ok((json.footer?.text || '').length <= 2048, `${label} footer too long`);
  return json;
}

const IMAGE_ROOT = path.resolve(process.cwd(), 'assets', 'values');

/* ------------------------------------------------------------- PDF records */

await check('PDF totals are exactly 291 records across all 11 categories', () => {
  assert.deepEqual(valueDbCounts(), {
    families: 13,
    perks: 38,
    vessels: 11,
    fragments: 4,
    shards: 5,
    serums: 5,
    potions: 9,
    accessories: 106,
    gamepasses: 12,
    other: 73,
    leaderboards: 15,
    total: 291,
  });
  assert.deepEqual(
    VALUE_CATEGORIES.map((category) => category.key),
    ['families', 'perks', 'vessels', 'fragments', 'shards', 'serums', 'potions', 'accessories', 'gamepasses', 'other', 'leaderboards'],
  );
});

await check('every record has unique id, name, category and rarity', () => {
  const ids = new Set();
  const labels = new Set(VALUE_CATEGORIES.map((category) => category.label));
  const notListedRarity = new Set(["Maiden's Hat", "Kenny's Hat"]);
  for (const item of VALUE_ITEM_INDEX) {
    assert.ok(item.name && item.name.trim(), 'empty name');
    assert.ok(item.rarity || notListedRarity.has(item.name), `${item.name} has no rarity`);
    assert.ok(labels.has(item.category), `${item.name} bad category`);
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
  }
  assert.equal(ids.size, 291);
});

await check('family values match the PDF notation', () => {
  const expected = {
    Reiss: ['Legendary', '30', 'Stable', '4/10', '12k'],
    Helos: ['Mythic', '2.4K', 'Stable', '5/10', '40k'],
    Fritz: ['Mythic', '2K', 'Stable', '6/10', '40k'],
    Ackerman: ['Legendary', '135', 'Stable', 'Not listed', 'Not listed'],
    Yeager: ['Legendary', '45', 'Stable', 'Not listed', 'Not listed'],
    Zoe: ['Epic', '5', 'Stable', 'Not listed', 'Not listed'],
  };
  for (const [name, fields] of Object.entries(expected)) {
    const item = VALUE_ITEMS.families.find((entry) => entry.name === name);
    assert.ok(item, `${name} missing`);
    assert.deepEqual(
      [item.rarity, displayValue(item.value), displayTrend(item.trend), displayDemand(item.demand), displayTax(item.tax)],
      fields,
    );
  }
});

await check('perk values match the PDF notation, including duplicate names and levels', () => {
  const items = VALUE_ITEMS.perks;
  assert.equal(items.length, 38);
  const ymir = items.find((item) => item.name === 'Avatar of Ymir');
  assert.deepEqual([ymir.rarity, ymir.value, ymir.trend, ymir.demand, ymir.tax], [
    'Divine', '450', 'Not listed', '10/10', '1.2m',
  ]);
  assert.equal(displayExtra(ymir.extra), 'Perk +0');
  const founders = items.filter((item) => item.name === "Founder's Blessing");
  assert.equal(founders.length, 2, 'both PDF Founder’s Blessing rows must survive');
  assert.deepEqual(founders.map((item) => item.value).sort(), ['20', '35']);
  assert.notEqual(founders[0].id, founders[1].id);
  const kengo = items.filter((item) => item.name === 'Kengo');
  assert.equal(kengo.length, 2);
  assert.equal(items.find((item) => item.name === 'Perfect Form').value, '7');
  assert.equal(items.filter((item) => item.extra === 'Perk +10').length, 15);
});

await check('vessel, fragment, shard, serum, potion, accessory, gamepass and other values are present', () => {
  assert.equal(VALUE_ITEMS.vessels.length, 11);
  assert.equal(VALUE_ITEMS.fragments.length, 4);
  assert.equal(VALUE_ITEMS.shards.length, 5);
  assert.equal(VALUE_ITEMS.serums.length, 5);
  assert.equal(VALUE_ITEMS.potions.length, 9);
  assert.equal(VALUE_ITEMS.accessories.length, 106);
  assert.equal(VALUE_ITEMS.gamepasses.length, 12);
  assert.equal(VALUE_ITEMS.other.length, 73);
  assert.ok(VALUE_ITEMS.accessories.some((item) => item.name === 'Farmer Hat'), 'Farmer Hat is required');
  assert.ok(VALUE_ITEMS.other.some((item) => item.name === 'Deus Ex Machina'));
  assert.ok(VALUE_ITEMS.gamepasses.every((item) => item.value));
});

await check('leaderboard values match the PDF notation including generations', () => {
  const items = VALUE_ITEMS.leaderboards;
  assert.equal(items.length, 15);
  const matrix = items.find((item) => item.name === 'Matrix');
  assert.deepEqual([matrix.rarity, matrix.value, matrix.demand, matrix.tax, matrix.extra], [
    'Legendary', '60.8K', '4/10', '80k', '2nd Generation',
  ]);
  const excalibur = items.find((item) => item.name === 'Excalibur Morgan');
  assert.deepEqual([excalibur.value, displayDemand(excalibur.demand), displayTax(excalibur.tax), excalibur.extra], [
    'O/C', 'N/A', 'Not listed', 'Exclusive',
  ]);
  const kamish = items.filter((item) => item.name.includes("Kamish's Wrath"));
  assert.equal(kamish.length, 2, 'left and right Kamish’s Wrath are separate records');
  assert.equal(items.find((item) => item.name === 'Seraphic').value, '94.5K');
  assert.equal(items.filter((item) => item.extra === 'Generation 0').length, 3);
});

await check('every missing field renders as “Not listed”', () => {
  assert.equal(displayValue(null), 'Not listed');
  assert.equal(displayDemand(null), 'Not listed');
  assert.equal(displayTax(undefined), 'Not listed');
  assert.equal(displayExtra(null), 'Not listed');
  assert.equal(displayTrend('NOT LISTED'), 'Not listed');
  assert.equal(displayTrend('STABLE'), 'Stable');
  const arlert = VALUE_ITEMS.families.find((item) => item.name === 'Arlert');
  assert.equal(displayDemand(arlert.demand), 'Not listed');
  assert.equal(displayTax(arlert.tax), 'Not listed');
});

await check('value sorting keeps unpriced rows at the end', () => {
  const sorted = sortedItems('perks');
  assert.equal(sorted[0].value, '450');
  assert.equal(sorted[sorted.length - 1].value, '2');
  const families = sortedItems('families');
  assert.equal(families[0].name, 'Helos');
  assert.equal(valueToNumber('2.4K'), 2400);
  assert.equal(valueToNumber('1.2m'), 1200000);
  assert.equal(valueToNumber('O/C'), null);
});

await check('strict lookup never guesses and still handles short names', () => {
  assert.equal(findValueItem('helo')?.name, 'Helos');
  assert.equal(findValueItem('reiss')?.name, 'Reiss');
  assert.equal(findValueItem('avatar of ymir')?.name, 'Avatar of Ymir');
  assert.equal(findValueItem('farmer hat')?.name, 'Farmer Hat');
  assert.equal(findValueItem('xyzzy'), null);
});

await check('all family and category artwork exists on disk', () => {
  const familyArt = new Set();
  for (const item of VALUE_ITEMS.families) {
    assert.match(item.image, /^families\/[a-z]+\.webp$/, `${item.name} family image path`);
    assert.ok(existsSync(path.resolve(IMAGE_ROOT, item.image)), `${item.name} image missing`);
    familyArt.add(item.image);
  }
  assert.equal(familyArt.size, 13, 'each family needs unique artwork');
  for (const category of VALUE_CATEGORIES.filter((entry) => entry.key !== 'families')) {
    const images = new Set(itemsOf(category.key).map((item) => item.image));
    assert.equal(images.size, 1, `${category.label} should use one category image`);
    const [image] = images;
    assert.match(image, new RegExp(`^categories/${category.key}\\.`), `${category.label} image path`);
    assert.ok(existsSync(path.resolve(IMAGE_ROOT, image)), `${category.label} image missing`);
  }
});

/* ------------------------------------------------------------------ embeds */

await check('every one of the 291 item cards fits Discord limits and attaches artwork', () => {
  for (const item of VALUE_ITEM_INDEX) {
    const embed = itemEmbed(item);
    assert.ok(embed, `${item.name} did not build`);
    const json = embedLimits(embed, item.name);
    const names = (json.fields || []).map((field) => field.name);
    for (const expected of ['Trend', 'Tax', 'Buffs']) {
      assert.ok(names.includes(expected), `${item.name} missing ${expected} field`);
    }
    if (item.extra) {
      const extraNames = ['Level / generation', 'Perk level', 'Generation'];
      assert.ok(names.some((name) => extraNames.includes(name)), `${item.name} missing extra field`);
    }
    assert.match(json.description, /Value:/);
    assert.match(json.description, /Demand:/);
    // One item per page, with the artwork as the card's main image.
    assert.match(json.image?.url || '', /^attachment:\/\//, `${item.name} has no attached image`);
    assert.equal(json.thumbnail, undefined, `${item.name} should not use a thumbnail`);
  }
});

await check('category pages paginate, fit Discord limits and attach category art', () => {
  for (const key of VALUE_CATEGORIES.map((category) => category.key)) {
    const pages = Math.ceil(itemsOf(key).length / VALUE_PAGE_SIZE);
    for (let page = 0; page < pages; page += 1) {
      const embed = categoryEmbed(key, page);
      assert.ok(embed, `${key} page ${page} did not build`);
      const json = embedLimits(embed, `${key} page ${page}`);
      assert.match(json.title, new RegExp(`page ${page + 1}/${pages}`));
      assert.match(json.thumbnail?.url || '', /^attachment:\/\//, `${key} page ${page} has no category art`);
    }
  }
  assert.equal(Math.ceil(itemsOf('accessories').length / VALUE_PAGE_SIZE), 11);
});

await check('main menu lists all eleven categories', () => {
  const json = embedLimits(mainMenuEmbed(), 'main');
  for (const category of VALUE_CATEGORIES) {
    assert.match(json.description, new RegExp(category.label), `${category.label} missing from menu`);
  }
  assert.match(json.description, /291 records/);
});

/* ------------------------------------------------------------- interactions */

function selectId(payload, index = 0) {
  return payload.components[index].toJSON().components[0].custom_id;
}
function buttonIds(payload) {
  return payload.components[1].components.map((button) => button.toJSON());
}

function makeInteraction({ customId, userId, values, kind }) {
  const calls = { update: [], reply: [], followUp: [] };
  const interaction = {
    customId,
    user: { id: userId },
    values,
    replied: false,
    deferred: false,
    isStringSelectMenu: () => kind === 'select',
    isButton: () => kind === 'button',
    update: async (payload) => {
      calls.update.push(payload);
    },
    reply: async (payload) => {
      calls.reply.push(payload);
    },
    followUp: async (payload) => {
      calls.followUp.push(payload);
    },
  };
  return { interaction, calls };
}

await check('/values builds a main menu owned by the caller with all categories', () => {
  const payload = valueBrowserPayload({ user: { id: 'u1' } });
  assert.equal(payload.embeds.length, 1);
  assert.equal(payload.components.length, 1);
  const json = payload.components[0].toJSON();
  assert.equal(json.components[0].options.length, 11);
  assert.ok(json.components[0].custom_id.includes('u1'), 'owner id missing from the id');
});

await check('category → item → back → main menu works end to end with images', async () => {
  const userId = 'u1';
  const payload = valueBrowserPayload({ user: { id: userId } });
  const catId = selectId(payload);

  const cat = makeInteraction({ customId: catId, userId, values: ['perks'], kind: 'select' });
  assert.equal(await handleValueComponent(cat.interaction), true);
  assert.equal(cat.calls.update.length, 1);
  const list = cat.calls.update[0];
  assert.match(list.embeds[0].toJSON().title, /Perks · page 1\/4/);
  assert.equal(list.components.length, 2, 'list needs an item select and a button row');
  assert.equal(list.files?.length, 1, 'category page must attach artwork');

  const itemId = selectId(list);
  const firstItem = list.components[0].toJSON().components[0].options[0];
  const item = makeInteraction({ customId: itemId, userId, values: [firstItem.value], kind: 'select' });
  assert.equal(await handleValueComponent(item.interaction), true);
  const card = item.calls.update[0];
  assert.match(card.embeds[0].toJSON().title, /Avatar of Ymir/);
  assert.equal(card.files?.length, 1, 'item card must attach artwork');

  const [back, home] = card.components[0].toJSON().components.map((button) => button.custom_id);
  const backInteraction = makeInteraction({ customId: back, userId, kind: 'button' });
  assert.equal(await handleValueComponent(backInteraction.interaction), true);
  assert.match(backInteraction.calls.update[0].embeds[0].toJSON().title, /Perks · page 1\/4/);

  const homeInteraction = makeInteraction({ customId: home, userId, kind: 'button' });
  assert.equal(await handleValueComponent(homeInteraction.interaction), true);
  assert.match(homeInteraction.calls.update[0].embeds[0].toJSON().title, /AOTR Value Database/);
});

await check('pagination moves between pages and stops at the edges', async () => {
  const userId = 'u1';
  const payload = valueBrowserPayload({ user: { id: userId } });
  const catId = selectId(payload);
  const cat = makeInteraction({ customId: catId, userId, values: ['perks'], kind: 'select' });
  await handleValueComponent(cat.interaction);
  const list = cat.calls.update[0];
  const buttons = buttonIds(list);
  assert.equal(buttons[0].disabled, true, 'Prev must be disabled on page 1');
  assert.equal(buttons[1].disabled, false);

  const next = makeInteraction({ customId: buttons[1].custom_id, userId, kind: 'button' });
  assert.equal(await handleValueComponent(next.interaction), true);
  assert.match(next.calls.update[0].embeds[0].toJSON().title, /page 2\/4/);
  const nextButtons = buttonIds(next.calls.update[0]);
  assert.equal(nextButtons[0].disabled, false, 'Prev must work on page 2');

  // Last page: Next disabled.
  let page = next.calls.update[0];
  for (let i = 0; i < 5; i += 1) {
    const btns = buttonIds(page);
    if (btns[1].disabled) break;
    const step = makeInteraction({ customId: btns[1].custom_id, userId, kind: 'button' });
    await handleValueComponent(step.interaction);
    page = step.calls.update[0];
  }
  assert.match(page.embeds[0].toJSON().title, /page 4\/4/);
  assert.equal(buttonIds(page)[1].disabled, true, 'Next must be disabled on the last page');
});

await check('another member cannot drive someone else’s menu', async () => {
  const payload = valueBrowserPayload({ user: { id: 'owner' } });
  const catId = selectId(payload);
  const intruder = makeInteraction({ customId: catId, userId: 'intruder', values: ['families'], kind: 'select' });
  assert.equal(await handleValueComponent(intruder.interaction), true);
  assert.equal(intruder.calls.update.length, 0, 'the message must not be edited');
  assert.equal(intruder.calls.reply.length, 1);
  assert.match(intruder.calls.reply[0].content, /belongs to <@owner>/);
});

await check('an expired menu answers instead of editing', async () => {
  const payload = valueBrowserPayload({ user: { id: 'u1' } });
  const catId = selectId(payload);
  const [prefix, action, userId, , ...rest] = catId.split(':');
  const expiredId = [prefix, action, userId, String(Date.now() - 60 * 60 * 1000), ...rest].join(':');
  const expired = makeInteraction({ customId: expiredId, userId, values: ['families'], kind: 'select' });
  assert.equal(await handleValueComponent(expired.interaction), true);
  assert.equal(expired.calls.update.length, 0);
  assert.match(expired.calls.reply[0].content, /expired/i);
});

await check('foreign and malformed components are ignored', async () => {
  const foreign = makeInteraction({ customId: 'something:else', userId: 'u1', kind: 'button' });
  assert.equal(await handleValueComponent(foreign.interaction), false);
  const malformed = makeInteraction({ customId: 'vdb:h', userId: 'u1', kind: 'button' });
  assert.equal(await handleValueComponent(malformed.interaction), false);
});

await check('two members can browse at the same time without crossing ids', async () => {
  const a = valueBrowserPayload({ user: { id: 'a' } });
  const b = valueBrowserPayload({ user: { id: 'b' } });
  const aCat = makeInteraction({ customId: selectId(a), userId: 'a', values: ['families'], kind: 'select' });
  const bCat = makeInteraction({ customId: selectId(b), userId: 'b', values: ['leaderboards'], kind: 'select' });
  await Promise.all([handleValueComponent(aCat.interaction), handleValueComponent(bCat.interaction)]);
  assert.match(aCat.calls.update[0].embeds[0].toJSON().title, /Families/);
  assert.match(bCat.calls.update[0].embeds[0].toJSON().title, /Leaderboards/);
  assert.ok(aCat.calls.update[0].components[1].toJSON().components[0].custom_id.includes(':a:'));
  assert.ok(bCat.calls.update[0].components[1].toJSON().components[0].custom_id.includes(':b:'));
});

await check('leaderboard cards expose generation text and artwork', () => {
  const matrix = VALUE_ITEMS.leaderboards.find((item) => item.name === 'Matrix');
  const json = itemEmbed(matrix).toJSON();
  const extra = (json.fields || []).find((field) => field.name === 'Generation');
  assert.equal(extra?.value, '2nd Generation');
  assert.equal(json.image?.url, 'attachment://leaderboards.webp');
});

await check('one value system: /aotr prices are the same PDF records as /values', async () => {
  const { ITEM_INDEX, findItem, calculateTrade } = await import('../src/lib/aotr.js');
  const { itemCardPayload } = await import('../src/lib/aotr-card.js');
  assert.equal(ITEM_INDEX.length, VALUE_ITEM_INDEX.length, 'every priced item comes from the PDF database');
  for (const item of ITEM_INDEX) {
    const source = VALUE_ITEM_INDEX.find((entry) => entry.id === item.id);
    assert.ok(source, `${item.name} is not a PDF record`);
    assert.equal(item.quoted, displayValue(source.value), `${item.name} quote drifted from the PDF`);
    assert.equal(item.image, source.image, `${item.name} lost its artwork`);
  }
  const helos = findItem('helos');
  assert.equal(helos.quoted, '2.4K');
  assert.equal(helos.value, 2400);
  assert.equal(findItem('harugon').quoted, '473K');

  const card = itemCardPayload(helos).embeds[0].toJSON();
  assert.match(card.description, /2\.4K/);
  assert.equal(card.image?.url, 'attachment://helos.webp');
  const buffs = (card.fields || []).find((field) => field.name === 'Buffs');
  assert.match(buffs.value, /ODM/, 'family cards must show their buffs');

  // Trade maths uses the same numbers: 2 Helos = 4.8K.
  const trade = calculateTrade('2 Helos', 'Fritz');
  assert.equal(trade.offer.total, 4800);
  assert.equal(trade.want.total, 2000);
});

/* -------------------------------------------------------------- AI answers */

await check('a value question gets one short reply with the PDF number', () => {
  const answer = tradingAnswer('<@999> what is a Reiss worth');
  assert.ok(answer);
  assert.ok(answer.length < 220, `answer too long: ${answer.length} chars`);
  assert.match(answer, /Reiss/);
  assert.match(answer, /30/);
  assert.match(answer, /demand 4\/10/);
});

await check('a bare item ping answers, a plain ping does not', () => {
  assert.match(tradingAnswer('<@999> Helos'), /Helos/);
  assert.equal(tradingAnswer('<@999> hello there friend'), null);
  assert.equal(tradingAnswer('<@999> how are you'), null);
});

await check('two items get a short comparison', () => {
  const answer = tradingAnswer('<@999> is Helos worth more than Reiss');
  assert.ok(answer);
  assert.match(answer, /Helos/);
  assert.match(answer, /Reiss/);
  assert.ok((answer.match(/[.!?](\s|$)/g) || []).length <= 2, 'too many sentences');
  assert.ok(answer.length < 200, 'answer too long');
});

await check('an unlisted item says so instead of inventing a value', () => {
  const answer = tradingAnswer('<@999> how much is the Zorblax Blade worth');
  assert.match(answer, /not listed/i);
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} value-database checks passed`);
if (failed) process.exit(1);
