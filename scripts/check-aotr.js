#!/usr/bin/env node
/**
 * Focused checks for the AOTR help desk and the ping trigger — the parts that
 * decide whether pinging the bot answers and whether every guide fits in a
 * Discord embed. Needs no Discord token and touches no database.
 */
import assert from 'node:assert/strict';
import {
  AOTR_HELP_COOLDOWN_MS, botWasPinged, claimAotrHelpCooldown, resetAotrHelpCooldowns,
} from '../src/lib/ping.js';
import { AOTR_MENU_ID, AOTR_TOPICS, helpPayload, topicEmbed } from '../src/lib/aotr-help.js';
import { calculateTrade, searchItems, topItems, tradeVerdict } from '../src/lib/aotr.js';
import { commandPayload } from '../src/commands/index.js';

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

const BOT_ID = '999000111';
const client = { user: { id: BOT_ID } };
const guild = (roles) => ({ id: 'g1', members: { me: { roles: { cache: new Set(roles) } } } });

check('ping detects a direct bot mention', () => {
  assert.equal(botWasPinged({ guild: guild([]), mentions: { users: new Map([[BOT_ID, {}]]) } }, client), true);
});
check('ping detects a reply to the bot', () => {
  assert.equal(botWasPinged({ guild: guild([]), mentions: { repliedUser: { id: BOT_ID } } }, client), true);
});
check('ping detects raw mention text', () => {
  assert.equal(botWasPinged({ guild: guild([]), content: `hey <@!${BOT_ID}> what is a Helos worth` }, client), true);
});
check('ping ignores a plain message', () => {
  assert.equal(botWasPinged({ guild: guild([]), content: 'nothing to see here', mentions: {} }, client), false);
});
check('ping detects a role the bot holds but not @everyone', () => {
  assert.equal(
    botWasPinged({ guild: guild(['r1']), mentions: { roles: new Map([['r1', { id: 'r1' }]]) } }, client),
    true,
  );
  assert.equal(
    botWasPinged({ guild: guild(['g1']), mentions: { roles: new Map([['g1', { id: 'g1' }]]) } }, client),
    false,
  );
});
check('ping cooldown allows once, blocks twice, expires', () => {
  resetAotrHelpCooldowns();
  const t = Date.now();
  assert.equal(claimAotrHelpCooldown('g1', 'u1', t), true);
  assert.equal(claimAotrHelpCooldown('g1', 'u1', t + 1000), false);
  assert.equal(claimAotrHelpCooldown('g1', 'u1', t + AOTR_HELP_COOLDOWN_MS + 1), true);
  assert.equal(claimAotrHelpCooldown('g1', 'u2', t + 1000), true);
  resetAotrHelpCooldowns();
});
check('ping reply has one embed and a 13-option menu', () => {
  const payload = helpPayload();
  assert.equal(payload.embeds.length, 1);
  assert.equal(payload.components.length, 1);
  const row = payload.components[0].toJSON();
  assert.equal(row.components[0].custom_id, AOTR_MENU_ID);
  assert.equal(row.components[0].options.length, 13);
});
check('every AOTR topic builds within Discord embed limits', () => {
  assert.equal(AOTR_TOPICS.length, 13);
  for (const topic of AOTR_TOPICS) {
    const embed = topicEmbed(topic.id);
    assert.ok(embed, `topic ${topic.id} did not build`);
    const json = embed.toJSON();
    assert.ok(json.title.length <= 256, `${topic.id} title too long`);
    assert.ok((json.description || '').length <= 4096, `${topic.id} description too long`);
    assert.ok((json.fields || []).length <= 25, `${topic.id} has too many fields`);
    for (const field of json.fields || []) {
      assert.ok(field.name.length <= 256, `${topic.id} field name too long`);
      assert.ok(field.value.length <= 1024, `${topic.id} field value too long`);
    }
    assert.ok((json.footer?.text || '').length <= 2048, `${topic.id} footer too long`);
  }
});
check('/aotr is registered with all five subcommands', () => {
  const command = commandPayload.find((entry) => entry.name === 'aotr');
  assert.ok(command, '/aotr missing from the payload');
  assert.deepEqual(command.options.map((option) => option.name).sort(), ['guide', 'search', 'top', 'trade', 'value']);
});
check('trade check prices both sides and flags the verdict', () => {
  const trade = calculateTrade('Third Eye', 'Helos');
  assert.ok(trade.offer.total > 0, 'offer not priced');
  assert.ok(trade.want.total > 0, 'want not priced');
  assert.ok(['WIN', 'FAIR', 'LOSS'].includes(trade.verdict));
  assert.equal(calculateTrade('Third Eye', 'Third Eye').verdict, 'FAIR');
  assert.match(tradeVerdict(trade), /Fair|Loss|Win/);
});
check('search and the top list return priced items', () => {
  assert.ok(searchItems('third eye', 5).length > 0);
  assert.ok(topItems(10).every((item) => item.value > 0));
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} AOTR checks passed`);
if (failed) process.exit(1);
