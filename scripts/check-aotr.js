#!/usr/bin/env node
/**
 * Focused checks for the parts that decide whether the bot answers correctly:
 * the AOTR help desk and ping trigger, AOTR pricing/trade maths, the owner-only
 * gate and the vouch rules. Needs no Discord token; the vouch checks use an
 * in-memory database.
 */
import assert from 'node:assert/strict';
import {
  AOTR_HELP_COOLDOWN_MS, botWasPinged, claimAotrHelpCooldown, resetAotrHelpCooldowns,
} from '../src/lib/ping.js';
import { AOTR_MENU_ID, AOTR_TOPICS, helpPayload, topicEmbed } from '../src/lib/aotr-help.js';
import {
  calculateTrade, findItem, findItemStrict, priceTradeSide, searchItems, topItems, tradeVerdict,
} from '../src/lib/aotr.js';
import {
  addBotOwner, isBotOwner, listOwnerOnlyCommands, removeBotOwner, requiresBotOwner, setOwnerOnlyCommands,
} from '../src/lib/owners.js';
import { commandPayload } from '../src/commands/index.js';
import { openDatabase, closeDatabase } from '../src/lib/db.js';

// Owner checks read the runtime owner-command list, so use a throwaway database
// instead of the real data/syntaxbot.db.
openDatabase(':memory:');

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

async function checkAsync(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

const BOT_ID = '999000111';
const client = { user: { id: BOT_ID } };
const pingGuild = (roles) => ({ id: 'g1', members: { me: { roles: { cache: new Set(roles) } } } });

/* ------------------------------------------------------------------- pings */

check('ping detects a direct bot mention', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), mentions: { users: new Map([[BOT_ID, {}]]) } }, client), true);
});
check('ping detects a reply to the bot', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), mentions: { repliedUser: { id: BOT_ID } } }, client), true);
});
check('ping detects raw mention text', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), content: `hey <@!${BOT_ID}> what is a Helos worth` }, client), true);
});
check('ping ignores a plain message', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), content: 'nothing to see here', mentions: {} }, client), false);
});
check('ping detects a role the bot holds but not @everyone', () => {
  assert.equal(
    botWasPinged({ guild: pingGuild(['r1']), mentions: { roles: new Map([['r1', { id: 'r1' }]]) } }, client),
    true,
  );
  assert.equal(
    botWasPinged({ guild: pingGuild(['g1']), mentions: { roles: new Map([['g1', { id: 'g1' }]]) } }, client),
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

/* -------------------------------------------------------------- help desk */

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

/* ------------------------------------------------------------------- AOTR */

check('/aotr is registered with all five subcommands', () => {
  const command = commandPayload.find((entry) => entry.name === 'aotr');
  assert.ok(command, '/aotr missing from the payload');
  assert.deepEqual(command.options.map((option) => option.name).sort(), ['guide', 'search', 'top', 'trade', 'value']);
});
check('junk queries match no item', () => {
  for (const query of ['a', 'x', '2', 'the', 'asdf', 'zzzznotanitem']) {
    assert.equal(findItem(query), null, `"${query}" matched ${findItem(query)?.name}`);
  }
});
check('short but real queries still match', () => {
  assert.equal(findItem('ad')?.name, 'Ad Astra');
  assert.equal(findItem('eye')?.name, 'Third Eye');
  assert.equal(findItem('helo')?.name, 'Helos');
  assert.equal(findItem('third eye')?.name, 'Third Eye');
});
check('trade pricing only accepts confident matches', () => {
  assert.equal(findItemStrict('the'), null);
  assert.equal(priceTradeSide('the').total, 0);
  assert.equal(priceTradeSide('the').unknown.length, 1);
  assert.ok(priceTradeSide('2 helos').total > 0);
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

/* ----------------------------------------------------------------- owners */

check('/deploy exists and the owner gate has the right exceptions', () => {
  assert.ok(commandPayload.some((command) => command.name === 'deploy'), '/deploy missing from the payload');
  assert.equal(requiresBotOwner('deploy'), true);
  assert.equal(requiresBotOwner('wipe'), true);
  assert.equal(requiresBotOwner('botowner', 'add'), true);
  assert.equal(requiresBotOwner('premium'), true);
  assert.equal(requiresBotOwner('premium', 'redeem'), false);
  assert.equal(requiresBotOwner('vouch'), false);
  assert.equal(requiresBotOwner('vouches'), false);
});

check('owners can change which commands are owner-only', () => {
  assert.deepEqual(listOwnerOnlyCommands(), ['botjoin', 'botowner', 'deploy', 'premium', 'renamecommand', 'wipe']);
  setOwnerOnlyCommands(['advanced-test', 'botowner', 'premium']);
  assert.deepEqual(listOwnerOnlyCommands(), ['advanced-test', 'botjoin', 'botowner', 'premium', 'renamecommand']);
  assert.equal(requiresBotOwner('advanced-test'), true);
  assert.equal(requiresBotOwner('deploy'), false);
  // /botowner stays guarded even when the form leaves it out.
  setOwnerOnlyCommands(['premium']);
  assert.ok(listOwnerOnlyCommands().includes('botowner'), '/botowner must always stay owner-only');
  // Junk names are dropped rather than stored.
  setOwnerOnlyCommands(['<script>', 'UPPER', 'ok-name']);
  assert.deepEqual(listOwnerOnlyCommands(), ['botjoin', 'botowner', 'ok-name', 'renamecommand']);
  setOwnerOnlyCommands(['botowner', 'deploy', 'premium', 'wipe']);
  assert.equal(requiresBotOwner('advanced-test'), false);
});

/* ----------------------------------------------------------------- vouches */

const vouches = await import('../src/lib/vouches.js');

const vouchChannel = {
  id: 'c1',
  isTextBased: () => true,
  send: async () => ({ id: 'm1', url: 'https://discord.com/channels/1/2/3' }),
};
const vouchGuild = {
  id: 'g1',
  name: 'Smoke Guild',
  channels: { fetch: async () => vouchChannel },
  members: { fetch: async () => ({ displayName: 'Target' }) },
};
const vouchAuthor = { id: 'u1', username: 'author', createdTimestamp: Date.now() - 90 * 86_400_000 };
const vouchMember = { displayName: 'Author', roles: { cache: new Set() } };
const vouchTarget = {
  id: 'u2',
  bot: false,
  username: 'target',
  displayName: 'Target',
  displayAvatarURL: () => 'https://cdn.example/avatar.png',
};
const vouchSettings = { ...vouches.getVouchSettings('g1'), cooldown_hours: 0 };
const submit = (reason) => vouches.submitVouch({
  guild: vouchGuild,
  author: vouchAuthor,
  member: vouchMember,
  target: vouchTarget,
  reason,
  settings: vouchSettings,
  channel: vouchChannel,
  sourceChannelId: 'c1',
});

await checkAsync('first vouch is accepted', async () => {
  const first = await submit('Trusted trader, fast deal');
  assert.equal(first.ok, true, first.error);
  assert.equal(vouches.countVouches('g1', 'u2'), 1);
});
await checkAsync('a duplicate vouch from the same member is rejected', async () => {
  const duplicate = await submit('Vouching again for the same person');
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /already vouched/i);
  assert.equal(vouches.countVouches('g1', 'u2'), 1);
});
await checkAsync('a removed vouch stops counting and can be replaced', async () => {
  const [first] = vouches.recentVouches('g1', 'u2', 1);
  assert.ok(vouches.markVouchRemoved('g1', first.id, 'staff', 'test removal'));
  assert.equal(vouches.countVouches('g1', 'u2'), 0);
  const again = await submit('Re-vouched after a removal');
  assert.equal(again.ok, true, again.error);
  assert.equal(vouches.countVouches('g1', 'u2'), 1);
});
await checkAsync('self-vouches are blocked for members', async () => {
  const self = await vouches.submitVouch({
    guild: vouchGuild,
    author: vouchAuthor,
    member: vouchMember,
    target: { ...vouchTarget, id: 'u1' },
    reason: 'I am great, trust me',
    settings: vouchSettings,
    channel: vouchChannel,
    sourceChannelId: 'c1',
  });
  assert.equal(self.ok, false);
  assert.match(self.error, /bot owner/i);
  assert.equal(vouches.countVouches('g1', 'u1'), 0);
});

await checkAsync('the bot owner can self-vouch', async () => {
  addBotOwner('u1', 'test owner');
  assert.equal(isBotOwner('u1'), true);
  try {
    const ownerSelf = await vouches.submitVouch({
      guild: vouchGuild,
      author: vouchAuthor,
      member: vouchMember,
      target: { ...vouchTarget, id: 'u1' },
      reason: 'Owner reputation, verified',
      settings: vouchSettings,
      channel: vouchChannel,
      sourceChannelId: 'c1',
    });
    assert.equal(ownerSelf.ok, true, ownerSelf.error);
    assert.equal(vouches.countVouches('g1', 'u1'), 1);
  } finally {
    removeBotOwner('u1');
  }
});
closeDatabase();

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} feature checks passed`);
if (failed) process.exit(1);
