#!/usr/bin/env node
/**
 * Focused checks for the parts that decide whether the bot answers correctly:
 * the AOTR help desk and ping trigger, AOTR pricing/trade maths, the owner-only
 * gate and the vouch rules. Needs no Discord token; the vouch checks use an
 * in-memory database.
 */
import assert from 'node:assert/strict';
import { PermissionsBitField } from 'discord.js';
import {
  AOTR_HELP_COOLDOWN_MS, botWasPinged, claimAotrHelpCooldown, resetAotrHelpCooldowns,
} from '../src/lib/ping.js';
import { AOTR_MENU_ID, AOTR_TOPICS, helpPayload, topicEmbed } from '../src/lib/aotr-help.js';
import { legacyPrefixes, matchPrefix } from '../src/lib/prefix.js';
import {
  calculateTrade, findItem, findItemStrict, priceTradeSide, searchItems, topItems, tradeVerdict,
} from '../src/lib/aotr.js';
import {
  addBotOwner, isBotOwner, listOwnerOnlyCommands, removeBotOwner, requiresBotOwner, setOwnerOnlyCommands,
} from '../src/lib/owners.js';
import { commandPayload } from '../src/commands/index.js';
import { assignableBotRole } from '../src/lib/owner-role.js';
import { INVITE_PERMISSIONS, botInviteUrl } from '../src/lib/invite.js';
import { openDatabase, closeDatabase } from '../src/lib/db.js';
import {
  addAutoReaction, addAutoResponder, clearAutoReactions, clearAutoResponders,
  listAutoReactions, listAutoResponders, removeAutoReaction, removeAutoResponder,
} from '../src/lib/store.js';
import {
  findAutoReactions, findAutoResponder, isValidAutoEmoji, normalizeAutoTrigger,
} from '../src/lib/auto.js';
import { renderWelcomeEmbed } from '../src/commands/welcome.js';
import { nukeGuild, nukePasswordMatches } from '../src/commands/the-worst.js';
import {
  buildHumanReply, claimChatCooldown, isHelpRequest, resetChatState, sendHumanReply, stripBotAddress,
} from '../src/lib/human-chat.js';
import {
  identifyInviteJoin, refreshInviteSnapshot, resetInviteSnapshots,
} from '../src/lib/invites.js';
import {
  PATHS_COOLDOWN_MS, claimPathsCooldown, isPathsMessage, pathsGreeting, resetPathsCooldowns,
} from '../src/lib/paths-help.js';
import { findServerFact } from '../src/lib/server-facts.js';
import { AI_MAX_REPLY, aiChatEnabled, aiChatReply } from '../src/lib/ai-chat.js';
import {
  COMMAND_HELP_COOLDOWN_MS, claimCommandHelpCooldown, commandHelpEmbed, commandHelpIndex,
  commandListPayload, commandUsage, findCommandQuestion, resetCommandHelpCooldowns,
} from '../src/lib/command-help.js';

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

/* ----------------------------------------------------------------- prefixes */

check('legacy prefixes accept , . ? and the historical P and p alongside the configured prefix', () => {
  assert.deepEqual(legacyPrefixes('!'), ['!', ',', '.', '?', 'P', 'p']);
  assert.equal(matchPrefix('!help', '!'), '!');
  assert.equal(matchPrefix(',help', '!'), ',');
  assert.equal(matchPrefix('.help', '!'), '.');
  assert.equal(matchPrefix('?help', '!'), '?');
  assert.equal(matchPrefix('Phelp', '!'), 'P');
  assert.equal(matchPrefix('phelp', '!'), 'p');
  assert.equal(matchPrefix('xhelp', '!'), null);
});

/* ------------------------------------------------------------------- pings */

check('ping detects a direct bot mention', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), mentions: { users: new Map([[BOT_ID, {}]]) } }, client), true);
});
check('ping ignores a reply without a direct mention', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), mentions: { repliedUser: { id: BOT_ID } } }, client), false);
});
check('ping detects raw mention text', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), content: `hey <@!${BOT_ID}> what is a Helos worth` }, client), true);
});
check('ping ignores a plain message', () => {
  assert.equal(botWasPinged({ guild: pingGuild([]), content: 'nothing to see here', mentions: {} }, client), false);
});
check('ping ignores role mentions and @everyone', () => {
  assert.equal(
    botWasPinged({ guild: pingGuild(['r1']), mentions: { roles: new Map([['r1', { id: 'r1' }]]) } }, client),
    false,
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
check('bot owners bypass the help-desk cooldown', () => {
  resetAotrHelpCooldowns();
  const t = Date.now();
  assert.equal(claimAotrHelpCooldown('g1', 'owner-u1', t, true), true);
  assert.equal(claimAotrHelpCooldown('g1', 'owner-u1', t + 1000, true), true);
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

check('no AOTR-only command is registered', () => {
  const names = commandPayload.map((entry) => entry.name);
  for (const removed of ['aotr', 'values', 'builds']) {
    assert.ok(!names.includes(removed), `/${removed} is still registered`);
  }
  assert.ok(names.includes('help'), '/help still registered');
  assert.ok(names.includes('welcome'), '/welcome still registered');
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
  const trade = calculateTrade('Helos', 'Fritz');
  assert.ok(trade.offer.total > 0, 'offer not priced');
  assert.ok(trade.want.total > 0, 'want not priced');
  assert.ok(['WIN', 'FAIR', 'LOSS'].includes(trade.verdict));
  assert.equal(calculateTrade('Helos', 'Helos').verdict, 'FAIR');
  assert.match(tradeVerdict(trade), /Fair|Loss|Win/);
  // The PDF lists Third Eye as "O/C" (offers only), so it has no fixed quote.
  assert.equal(priceTradeSide('Third Eye').total, 0);
  assert.match(findItem('Third Eye').quoted, /O\/C/);
});
check('search and the top list return priced items', () => {
  assert.ok(searchItems('third eye', 5).length > 0);
  assert.ok(topItems(10).every((item) => item.value > 0));
});

/* ----------------------------------------------------------------- owners */

check('/owner role is available and only picks a role it can assign', () => {
  const owner = commandPayload.find((command) => command.name === 'owner');
  assert.ok(owner?.options?.some((option) => option.name === 'role'), '/owner role missing');
  const highest = { id: 'bot', position: 100, managed: true };
  const me = {
    roles: {
      highest,
      cache: new Map([
        ['everyone', { id: 'guild', position: 0, managed: false }],
        ['equal', { id: 'equal', position: 100, managed: false }],
        ['managed', { id: 'managed', position: 90, managed: true }],
        ['custom', { id: 'custom', position: 50, managed: false }],
        ['low', { id: 'low', position: 10, managed: false }],
        ['bot', highest],
      ]),
    },
  };
  assert.equal(assignableBotRole(me, 'guild').id, 'custom');
  assert.equal(assignableBotRole({ roles: { highest, cache: new Map([['bot', highest]]) } }, 'guild'), null);
});

check('invite links ask for Manage Roles before joining', () => {
  assert.equal(
    INVITE_PERMISSIONS & PermissionsBitField.Flags.ManageRoles,
    PermissionsBitField.Flags.ManageRoles,
  );
  const url = new URL(botInviteUrl({ guildId: '123' }));
  assert.equal(url.searchParams.get('permissions'), String(INVITE_PERMISSIONS));
  assert.equal(url.searchParams.get('guild_id'), '123');
});

check('/owner deploy exists and the owner gate has the right exceptions', () => {
  const owner = commandPayload.find((command) => command.name === 'owner');
  assert.ok(owner?.options?.some((option) => option.name === 'deploy'), '/owner deploy missing');
  assert.equal(requiresBotOwner('deploy'), true);
  assert.equal(requiresBotOwner('grant'), true);
  assert.equal(requiresBotOwner('wipe'), true);
  assert.equal(requiresBotOwner('botowner', 'add'), true);
  assert.equal(requiresBotOwner('premium'), true);
  assert.equal(requiresBotOwner('premium', 'redeem'), false);
  assert.equal(requiresBotOwner('vouch'), false);
  assert.equal(requiresBotOwner('lisplock'), true);
  assert.equal(requiresBotOwner('shakelock'), true);
});

check('owners can change which commands are owner-only', () => {
  assert.deepEqual(listOwnerOnlyCommands(), ['botjoin', 'botowner', 'deploy', 'grant', 'lisplock', 'premium', 'renamecommand', 'shakelock', 'unlock', 'uwulock', 'wipe']);
  setOwnerOnlyCommands(['advanced-test', 'botowner', 'premium']);
  assert.deepEqual(listOwnerOnlyCommands(), ['advanced-test', 'botjoin', 'botowner', 'grant', 'lisplock', 'premium', 'renamecommand', 'shakelock', 'unlock', 'uwulock']);
  assert.equal(requiresBotOwner('advanced-test'), true);
  assert.equal(requiresBotOwner('deploy'), false);
  // /botowner stays guarded even when the form leaves it out.
  setOwnerOnlyCommands(['premium']);
  assert.ok(listOwnerOnlyCommands().includes('botowner'), '/botowner must always stay owner-only');
  // Junk names are dropped rather than stored.
  setOwnerOnlyCommands(['<script>', 'UPPER', 'ok-name']);
  assert.deepEqual(listOwnerOnlyCommands(), ['botjoin', 'botowner', 'grant', 'lisplock', 'ok-name', 'renamecommand', 'shakelock', 'unlock', 'uwulock']);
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
await checkAsync('bot owners bypass every vouch anti-abuse setting', async () => {
  addBotOwner('owner-u1', 'test owner');
  try {
    const strict = {
      ...vouchSettings,
      cooldown_hours: 24,
      required_role_id: 'role-required',
      min_account_age_days: 9999,
      vouch_channel_id: 'some-other-channel',
    };
    const owner = { ...vouchAuthor, id: 'owner-u1' };
    const first = await vouches.submitVouch({
      guild: vouchGuild, author: owner, member: vouchMember, target: { ...vouchTarget, id: 'u3' },
      reason: 'Owner bypass voucher, first', settings: strict, channel: vouchChannel, sourceChannelId: 'c1',
    });
    const second = await vouches.submitVouch({
      guild: vouchGuild, author: owner, member: vouchMember, target: { ...vouchTarget, id: 'u3' },
      reason: 'Owner bypass voucher, second', settings: strict, channel: vouchChannel, sourceChannelId: 'c1',
    });
    assert.equal(first.ok, true, first.error);
    assert.equal(second.ok, true, second.error);
    assert.equal(vouches.countVouches('g1', 'u3'), 2);
  } finally {
    removeBotOwner('owner-u1');
  }
});

await checkAsync('welcome attribution names the inviter or the vanity link', async () => {
  resetInviteSnapshots();
  const inviter = { id: 'inviter-1', username: 'Inviter' };
  const makeGuild = (id, { inviteUses = 1, vanityUses = 3 } = {}) => {
    const invites = new Map([['code-1', { code: 'code-1', uses: inviteUses, inviter: { id: inviter.id } }]]);
    return {
      id,
      vanityURLCode: 'titan-values',
      invites: { fetch: async () => invites },
      fetchVanityData: async () => ({ code: 'titan-values', uses: vanityUses }),
      client: { users: { fetch: async (userId) => (userId === inviter.id ? inviter : null) } },
      _invites: invites,
      _setVanityUses(value) { this.fetchVanityData = async () => ({ code: 'titan-values', uses: value }); },
    };
  };

  const inviteGuild = makeGuild('invite-guild');
  await refreshInviteSnapshot(inviteGuild);
  inviteGuild._invites.get('code-1').uses = 2;
  const inviteJoin = await identifyInviteJoin(inviteGuild);
  assert.equal(inviteJoin.source, 'invite');
  assert.equal(inviteJoin.user.id, inviter.id);
  assert.equal(inviteJoin.invites, 2);

  const vanityGuild = makeGuild('vanity-guild');
  await refreshInviteSnapshot(vanityGuild);
  vanityGuild._setVanityUses(4);
  const vanityJoin = await identifyInviteJoin(vanityGuild);
  assert.equal(vanityJoin.source, 'vanity');
  assert.equal(vanityJoin.vanityUrl, 'https://discord.gg/titan-values');

  const fallbackGuild = makeGuild('fallback-guild');
  await refreshInviteSnapshot(fallbackGuild);
  fallbackGuild._invites.clear();
  const fallbackJoin = await identifyInviteJoin(fallbackGuild);
  assert.equal(fallbackJoin.source, 'vanity');

  const member = {
    id: 'new-member',
    joinedTimestamp: Date.now(),
    user: {
      id: 'new-member',
      createdTimestamp: Date.now() - 200 * 86_400_000,
      displayAvatarURL: () => 'https://cdn.example/avatar.png',
    },
    guild: { name: 'Titan Guild', memberCount: 42 },
  };
  const settings = { title: 'Welcome {user}', description: 'Joined via {invitedBy}', banner_url: null };
  const inviteEmbed = renderWelcomeEmbed(member, settings, Date.now(), inviter, 2).toJSON();
  assert.match(inviteEmbed.fields[1].value, /<@inviter-1>/);
  assert.match(inviteEmbed.fields[1].value, /2\*\* invites/);
  const vanityEmbed = renderWelcomeEmbed(member, settings, Date.now(), null, null, 'https://discord.gg/titan-values').toJSON();
  assert.match(vanityEmbed.fields[1].value, /discord\.gg\/titan-values/);
  assert.match(vanityEmbed.fields[1].value, /vanity link/);
  assert.match(vanityEmbed.description, /discord\.gg\/titan-values/);
  resetInviteSnapshots();
});

check('chat removes only the bot mention from a message', () => {
  assert.equal(stripBotAddress(`hey <@${BOT_ID}> what's up`, BOT_ID), "hey what's up");
  assert.equal(stripBotAddress('  <@!999000111>  hello  ', BOT_ID), 'hello');
  assert.equal(stripBotAddress('<@other> hello', BOT_ID), '<@other> hello');
});

check('chat keeps help and casual messages separate', () => {
  assert.equal(isHelpRequest('help'), true);
  assert.equal(isHelpRequest('help?'), true);
  assert.equal(isHelpRequest('commands?'), true);
  assert.equal(isHelpRequest('what can you do'), true);
  assert.equal(isHelpRequest(''), true);
  assert.equal(isHelpRequest('hey'), false);
  assert.equal(isHelpRequest('how are you'), false);
  assert.equal(isHelpRequest('help me pick a game'), false);
});

check('chat replies casually and admits when it is a bot', () => {
  const greeting = buildHumanReply({ guildId: 'chat-guild', channelId: 'chat-channel', content: 'hey', random: () => 0 });
  assert.ok(greeting && greeting.length <= 120, 'greeting reply was empty or too long');
  const identity = buildHumanReply({ guildId: 'chat-guild', channelId: 'chat-channel', content: 'are you human?', random: () => 0 });
  assert.match(identity, /bot/i);
  assert.ok(identity.length <= 120, 'identity reply was too long');
  const question = buildHumanReply({ guildId: 'chat-guild', channelId: 'chat-channel', content: 'what should i eat tonight?', random: () => 0 });
  assert.ok(question && question.length <= 120, 'question reply was empty or too long');
  const positive = buildHumanReply({ guildId: 'chat-guild', channelId: 'chat-channel', content: 'i finally fixed the bug', random: () => 0 });
  assert.match(positive, /nice|lets go|gg|clean/i);
  const negative = buildHumanReply({ guildId: 'chat-guild', channelId: 'chat-channel', content: 'the server is down again', random: () => 0 });
  assert.match(negative, /damn|oof|sucks|rough/i);
  const generic = buildHumanReply({ guildId: 'chat-guild', channelId: 'chat-channel', content: 'we should play something later', random: () => 0 });
  assert.ok(generic && generic.length <= 120, 'generic reply was empty or too long');
});

await checkAsync('chat sends a short reply without pinging the user', async () => {
  let payload = null;
  const message = {
    guild: { id: 'chat-guild' },
    channel: { id: 'chat-channel', sendTyping: async () => {} },
    reply: async (body) => { payload = body; },
  };
  const text = await sendHumanReply(message, 'hey', { random: () => 0, waitForTyping: false });
  assert.ok(text, 'chat did not produce a reply');
  assert.equal(payload.content, text);
  assert.equal(payload.allowedMentions.repliedUser, false);
  assert.deepEqual(payload.allowedMentions.parse, []);
});

check('chat cooldown blocks spam but not bot owners', () => {
  resetChatState();
  assert.equal(claimChatCooldown('g-chat', 'u-chat', 10_000), true);
  assert.equal(claimChatCooldown('g-chat', 'u-chat', 10_001), false);
  assert.equal(claimChatCooldown('g-chat', 'u-chat', 10_001, true), true);
  assert.equal(claimChatCooldown('g-chat', 'u-chat', 10_000 + 4_001), true);
});

function factsGuild() {
  const role = (id, name) => ({ id, name });
  return {
    id: 'g-facts',
    name: 'The Titan Ghouls',
    ownerId: 'owner-1',
    memberCount: 1234,
    premiumSubscriptionCount: 12,
    premiumTier: 2,
    verificationLevel: 2,
    createdTimestamp: Date.UTC(2023, 0, 15),
    members: { cache: new Map([['owner-1', { id: 'owner-1', displayName: 'PathsOwner', user: { username: 'PathsOwner' } }]]) },
    // 0 text · 2 voice · 4 category · 5 announcement · 13 stage
    channels: {
      cache: new Map([
        ['c1', { id: 'c1', type: 0 }],
        ['c2', { id: 'c2', type: 0 }],
        ['c3', { id: 'c3', type: 5 }],
        ['c4', { id: 'c4', type: 2 }],
        ['c5', { id: 'c5', type: 4 }],
      ]),
    },
    roles: {
      cache: new Map([
        ['g-facts', role('g-facts', '@everyone')],
        ['r1', role('r1', 'Keeper of the Paths')],
        ['r2', role('r2', 'Level 10')],
        ['r3', role('r3', 'Moderator')],
      ]),
    },
  };
}

check('“path” and “paths” both mean the bot, with a plain-text greeting', () => {
  assert.equal(isPathsMessage('path'), true);
  assert.equal(isPathsMessage('paths'), true);
  assert.equal(isPathsMessage('PATH'), true);
  assert.equal(isPathsMessage('paths?'), true);
  assert.equal(isPathsMessage('The Paths are calling'), true);
  assert.equal(isPathsMessage('pathfinder'), false);
  assert.equal(isPathsMessage('pathetic'), false);
  assert.equal(isPathsMessage(''), false);
  // Plain words, no embed and no menu.
  assert.match(pathsGreeting(), /how can i assist you today/i);
  assert.ok(pathsGreeting().length < 300);
});

check('the paths greeting has its own cooldown', () => {
  resetPathsCooldowns();
  assert.equal(claimPathsCooldown('g-paths', 'u-paths', 1_000_000), true);
  assert.equal(claimPathsCooldown('g-paths', 'u-paths', 1_000_001), false);
  assert.equal(claimPathsCooldown('g-paths', 'u-paths', 1_000_001, true), true);
  assert.equal(claimPathsCooldown('g-paths', 'u-paths', 1_000_000 + PATHS_COOLDOWN_MS), true);
  resetPathsCooldowns();
});

check('server questions are answered in words, from the live guild', () => {
  const guild = factsGuild();
  const ask = (text, options) => findServerFact(text, guild, options) || '';

  assert.match(ask("who's the owner"), /PathsOwner/);
  assert.match(ask('who owns the server?'), /PathsOwner/);
  assert.match(ask('how many members are here'), /1,234 members/);
  assert.match(ask('how many boosts does the server have'), /12 boosts/);
  assert.match(ask('how many channels are there'), /5 channels/);
  assert.match(ask('what roles are there'), /3 roles/);
  assert.match(ask('when was the server created'), /2023-01-15/);
  assert.match(ask('verification level?'), /medium/i);
  assert.match(ask('who are the mods'), /Moderator/);
  assert.match(ask('how do i get keeper of the paths'), /role card/);
  assert.match(ask('how do i get level 10'), /unlocks automatically/);

  // Economy answers come from the AOTR and RPG data, not guesses.
  assert.match(ask('how do i get gems'), /kill-streak/i);
  assert.match(ask('what are emperor keys for'), /Emperor/);
  assert.match(ask('how do i earn titan shards'), /\/daily/);
  assert.match(ask('what is gold used for'), /Gold/);
  assert.match(ask('how do i level up'), /XP/);
  assert.match(ask('what can i buy'), /\/shop/);
  assert.match(ask('how do i invite people'), /\/invites/);
  assert.match(ask('what are the rules'), /\/serverinfo/);
  assert.match(ask('how does trading work'), /middleman/);

  // Statements and chit-chat are left alone.
  assert.equal(findServerFact('the shop is open', guild), null);
  assert.equal(findServerFact('i got rank 3 today', guild), null);
  assert.equal(findServerFact('hey', guild), null);
  // A pinged member can use a bare topic word.
  assert.match(ask('owner', { pinged: true }), /PathsOwner/);
});

check('AI chat stays off until a key is configured', async () => {
  const env = {};
  let called = false;
  const reply = await aiChatReply({
    message: {},
    guild: factsGuild(),
    content: 'sup',
    env,
    fetchImpl: async () => {
      called = true;
      return { ok: true, json: async () => ({}) };
    },
  });
  assert.equal(reply, null);
  assert.equal(called, false, 'no request may be made without a key');
  assert.equal(aiChatEnabled(env), false);
  assert.equal(aiChatEnabled({ OPENAI_API_KEY: 'k' }), true);
});

await checkAsync('AI chat sends live server context and returns short text', async () => {
  const guild = factsGuild();
  let request = null;
  const reply = await aiChatReply({
    message: { id: 'm1' },
    guild,
    content: 'yo how many ppl are here',
    history: [{ role: 'user', content: 'someone: wassup' }],
    env: { OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'https://example.test/v1/' },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: '  PATHS: yeah its 1234 members rn lol  ' } }] }),
      };
    },
  });

  assert.equal(reply, 'yeah its 1234 members rn lol');
  assert.match(request.url, /^https:\/\/example\.test\/v1\/chat\/completions$/);
  assert.match(request.options.headers.authorization, /^Bearer test-key$/);
  const body = JSON.parse(request.options.body);
  assert.match(body.messages[0].content, /Owner: PathsOwner/);
  assert.match(body.messages[0].content, /1,234/);
  assert.match(body.messages[0].content, /never invent/i);
  assert.equal(body.messages.at(-1).content, 'yo how many ppl are here');
  assert.ok(body.messages.length >= 3, 'history was not forwarded');

  const long = await aiChatReply({
    message: {},
    guild,
    content: 'hi',
    env: { OPENAI_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'x'.repeat(2000) } }] }) }),
  });
  assert.ok(long.length <= AI_MAX_REPLY, 'reply was not capped');

  const failed = await aiChatReply({
    message: {},
    guild,
    content: 'hi',
    env: { OPENAI_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
  });
  assert.equal(failed, null);

  const thrown = await aiChatReply({
    message: {},
    guild,
    content: 'hi',
    env: { OPENAI_API_KEY: 'k' },
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(thrown, null);
});

check('plain-text command questions resolve to the real command', () => {
  const pick = (text, options) => findCommandQuestion(text, options)?.entry?.path.join(' ') || null;
  assert.equal(pick('what does rank do'), 'rank');
  assert.equal(pick('how do i use the shop'), 'shop');
  assert.equal(pick("what's the command for daily"), 'daily');
  assert.equal(pick('what does /roll do'), 'roll');
  assert.equal(pick('what does /giveaway do'), 'giveaway');
  assert.equal(pick('how does ticket work'), 'ticket');
  assert.equal(pick('how do i use vouch config'), 'vouch config');
  assert.equal(pick('how do i use xp config'), 'xp config');
  assert.equal(pick('can i use give to send shards'), 'give');
  // A pinged member can just name the command.
  assert.equal(pick('leaderboard', { pinged: true }), 'leaderboard');
  // The removed AOTR commands no longer resolve to anything.
  assert.equal(findCommandQuestion('how do i check values'), null);
  assert.equal(findCommandQuestion('what does aotr trade do'), null);
  assert.equal(findCommandQuestion('builds'), null);
  // Normal chat that happens to contain a command word is left alone.
  assert.equal(findCommandQuestion('the shop is open'), null);
  assert.equal(findCommandQuestion('i got rank 3 today'), null);
  assert.equal(findCommandQuestion('how do i value my family'), null);
  assert.equal(findCommandQuestion('hey'), null);
  // With no command named, a general question lists them instead.
  assert.equal(findCommandQuestion('what commands are there')?.list, true);
  assert.equal(findCommandQuestion('what can you do')?.list, true);
});

check('every command explains its purpose and usage inside embed limits', () => {
  const index = commandHelpIndex();
  const topLevel = index.filter((entry) => entry.path.length === 1);
  assert.equal(topLevel.length, commandPayload.length);
  for (const entry of index) {
    const json = commandHelpEmbed(entry).toJSON();
    const name = entry.path.join(' ');
    assert.ok(json.title.length <= 256, `${name} title too long`);
    assert.ok(json.description.length <= 4096, `${name} description too long`);
    assert.match(json.description, /How to use it/, `${name} has no usage`);
    assert.ok((json.fields || []).length <= 25, `${name} has too many fields`);
    for (const field of json.fields || []) {
      assert.ok(field.value.length <= 1024, `${name} field ${field.name} too long`);
    }
    assert.ok(commandUsage(entry).startsWith(`/${name}`), `${name} usage is wrong`);
  }
  // Subcommands are addressable too, with their own syntax.
  assert.ok(commandUsage(index.find((entry) => entry.path.join(' ') === 'xp config')).startsWith('/xp config'));
  assert.equal(commandUsage(index.find((entry) => entry.path.join(' ') === 'rank')), '/rank [user] [card]');
});

check('a general command question gives a short, valid list', () => {
  const json = commandListPayload().embeds[0].toJSON();
  assert.ok(json.description.length <= 4096, 'list description too long');
  assert.match(json.description, /\/help/);
  assert.match(json.description, /\/serverinfo/);
  assert.ok(json.description.includes(String(commandPayload.length)), 'list omits the command count');
});

check('command help has its own cooldown', () => {
  resetCommandHelpCooldowns();
  assert.equal(claimCommandHelpCooldown('g-cmd', 'u-cmd', 2_000_000), true);
  assert.equal(claimCommandHelpCooldown('g-cmd', 'u-cmd', 2_000_001), false);
  assert.equal(claimCommandHelpCooldown('g-cmd', 'u-cmd', 2_000_001, true), true);
  assert.equal(claimCommandHelpCooldown('g-cmd', 'u-cmd', 2_000_000 + COMMAND_HELP_COOLDOWN_MS), true);
  resetCommandHelpCooldowns();
});

check('The worst rejects invalid passwords', () => {
  assert.equal(nukePasswordMatches('wrong password'), false);
  assert.equal(nukePasswordMatches(''), false);
  assert.equal(nukePasswordMatches(null), false);
});

await checkAsync('The worst deletes manageable channels, roles and expressions, then creates #general', async () => {
  const deleted = { channels: [], roles: [], emojis: [], stickers: [] };
  const text = { id: 'c1', name: 'general', type: 0, delete: async () => { deleted.channels.push(text.id); } };
  const category = { id: 'c2', name: 'Info', type: 4, delete: async () => { deleted.channels.push(category.id); } };
  const everyone = { id: 'g-nuke', name: '@everyone', position: 0, managed: false, delete: async () => { deleted.roles.push(everyone.id); } };
  const mod = { id: 'r-mod', name: 'Mod', position: 5, managed: false, delete: async () => { deleted.roles.push(mod.id); } };
  const managed = { id: 'r-bot', name: 'Bot', position: 8, managed: true, delete: async () => { deleted.roles.push(managed.id); } };
  const higher = { id: 'r-owner', name: 'Owner', position: 20, managed: false, delete: async () => { deleted.roles.push(higher.id); } };
  const emoji = { id: 'e1', delete: async () => { deleted.emojis.push('e1'); } };
  const sticker = { id: 's1', delete: async () => { deleted.stickers.push('s1'); } };
  let created = null;
  let sent = null;
  const guild = {
    id: 'g-nuke',
    members: { me: { id: 'bot-nuke', roles: { highest: { position: 10 } }, permissions: { has: () => true } } },
    channels: {
      fetch: async () => new Map([['c1', text], ['c2', category]]),
      create: async (options) => {
        created = options;
        return { send: async (payload) => { sent = payload; } };
      },
    },
    roles: { fetch: async () => new Map([[everyone.id, everyone], [mod.id, mod], [managed.id, managed], [higher.id, higher]]) },
    emojis: { fetch: async () => new Map([['e1', emoji]]) },
    stickers: { fetch: async () => new Map([['s1', sticker]]) },
  };

  const result = await nukeGuild(guild, 'actor-1');
  assert.deepEqual(result, { channels: 2, roles: 1, emojis: 1, stickers: 1, failed: [] });
  assert.deepEqual(deleted.channels, ['c1', 'c2']);
  assert.deepEqual(deleted.roles, ['r-mod']);
  assert.deepEqual(deleted.emojis, ['e1']);
  assert.deepEqual(deleted.stickers, ['s1']);
  assert.equal(created.name, 'general');
  assert.equal(created.type, 0);
  assert.match(sent.content, /Deleted \*\*2\*\* channels/);
  assert.match(sent.content, /<@actor-1>/);
});

/* --------------------------------------------------------- auto responders */

check('auto responders match whole phrases and respect channel scope', () => {
  assert.equal(normalizeAutoTrigger('  Hello   THERE '), 'hello there');
  const rules = [
    { trigger_norm: 'cat', response: 'meow', channel_id: null },
    { trigger_norm: 'good morning', response: 'morning', channel_id: 'c2' },
  ];
  assert.equal(findAutoResponder(rules, 'my cat is here', 'c1')?.response, 'meow');
  assert.equal(findAutoResponder(rules, 'catch this', 'c1'), null);
  assert.equal(findAutoResponder(rules, 'good morning!', 'c1'), null);
  assert.equal(findAutoResponder(rules, 'good morning!', 'c2')?.response, 'morning');
});

check('auto reactions validate emoji and cap reactions per message', () => {
  assert.equal(isValidAutoEmoji('👍'), true);
  assert.equal(isValidAutoEmoji('❤️'), true);
  assert.equal(isValidAutoEmoji('<:wave:123456789012345678>'), true);
  assert.equal(isValidAutoEmoji('1️⃣'), true);
  assert.equal(isValidAutoEmoji('🇺🇸'), true);
  assert.equal(isValidAutoEmoji('1'), false);
  assert.equal(isValidAutoEmoji('#'), false);
  assert.equal(isValidAutoEmoji(':wave:'), false);
  assert.equal(isValidAutoEmoji('hello'), false);
  const rules = ['1', '2', '3', '4'].map((emoji) => ({ trigger_norm: 'gg', emoji, channel_id: null }));
  assert.deepEqual(findAutoReactions(rules, 'gg wp', 'c1').map((rule) => rule.emoji), ['1', '2', '3']);
});

check('auto responder rules persist, deduplicate, remove and clear', () => {
  const guildId = 'auto-responder-guild';
  clearAutoResponders(guildId);
  assert.equal(addAutoResponder({ guildId, trigger: 'Hello There', response: 'hi', channelId: 'c1' }), true);
  assert.equal(addAutoResponder({ guildId, trigger: 'hello   there', response: 'duplicate' }), false);
  const [rule] = listAutoResponders(guildId);
  assert.equal(rule.trigger_text, 'Hello There');
  assert.equal(rule.trigger_norm, 'hello there');
  assert.equal(rule.channel_id, 'c1');
  assert.equal(removeAutoResponder(guildId, 'HELLO   there'), 1);
  assert.equal(listAutoResponders(guildId).length, 0);
  addAutoResponder({ guildId, trigger: 'one', response: '1' });
  addAutoResponder({ guildId, trigger: 'two', response: '2' });
  assert.equal(clearAutoResponders(guildId), 2);
});

check('auto reaction rules persist, deduplicate, remove and clear', () => {
  const guildId = 'auto-reaction-guild';
  clearAutoReactions(guildId);
  assert.equal(addAutoReaction({ guildId, trigger: 'gg', emoji: '🔥' }), true);
  assert.equal(addAutoReaction({ guildId, trigger: 'GG', emoji: '👍' }), false);
  const [rule] = listAutoReactions(guildId);
  assert.equal(rule.trigger_text, 'gg');
  assert.equal(rule.emoji, '🔥');
  assert.equal(removeAutoReaction(guildId, 'gg'), 1);
  assert.equal(listAutoReactions(guildId).length, 0);
  addAutoReaction({ guildId, trigger: 'one', emoji: '1️⃣' });
  addAutoReaction({ guildId, trigger: 'two', emoji: '2️⃣' });
  assert.equal(clearAutoReactions(guildId), 2);
});

closeDatabase();

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} feature checks passed`);
if (failed) process.exit(1);
