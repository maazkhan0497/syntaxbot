#!/usr/bin/env node
/**
 * Universal-prefix checks.
 *
 * Every registered command must resolve from its typed name, complex
 * subcommand paths must land on the right definition, option tokens must parse
 * in order, and the two public views requested by the owner (help and staff
 * quota) must actually answer through the message adapter. Management commands
 * are checked for a permission refusal rather than a bypass.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ChannelType, PermissionsBitField } from 'discord.js';

const dataDir = mkdtempSync(join(tmpdir(), 'syntaxbot-prefix-'));
process.env.DATABASE_PATH = join(dataDir, 'prefix.db');

const { commands, commandPayload } = await import('../src/commands/index.js');
const {
  findSubcommand, handlePrefixedCommand, parseOptionValues, resolveTextCommand, tokenize,
} = await import('../src/lib/command-prefix.js');
const { OPTION } = await import('../src/lib/command-prefix.js');
const { matchPrefix } = await import('../src/lib/prefix.js');

function option(type, name, required = false, extra = {}) {
  return { type, name, required, ...extra };
}

/* ---------------------------------------------------------- registry coverage */

assert.ok(commands.size >= 90, 'the full registry is loaded');
assert.equal(new Set(commandPayload.map((payload) => payload.name)).size, commands.size, 'payload names are unique');

for (const [name, module] of commands) {
  const resolved = resolveTextCommand(name);
  assert.ok(resolved, `,${name} resolves`);
  assert.equal(resolved.module, module, `,${name} runs the same module as /${name}`);
  assert.equal(resolved.payload.name, name, `,${name} keeps the registered name`);
}

assert.equal(resolveTextCommand('lb').payload.name, 'leaderboard', 'lb alias resolves');
assert.equal(resolveTextCommand('inv').payload.name, 'inventory', 'inv alias resolves');
assert.equal(resolveTextCommand('xpview').payload.name, 'rank', 'xpview points at the unified rank card');
assert.equal(resolveTextCommand('not-a-command'), null, 'unknown words are left alone');

/* -------------------------------------------------------- subcommand parsing */

const staff = resolveTextCommand('staff').payload;
assert.deepEqual(
  pick(findSubcommand(staff, ['quota', 'check'])),
  { group: 'quota', sub: 'check', consumed: 2, needsSub: false },
  'staff quota check resolves a group and subcommand',
);
assert.deepEqual(
  pick(findSubcommand(staff, ['rank', 'list'])),
  { group: 'rank', sub: 'list', consumed: 2, needsSub: false },
  'staff rank list resolves',
);
assert.deepEqual(
  pick(findSubcommand(staff, ['quota'])),
  { group: 'quota', sub: null, consumed: 1, needsSub: true },
  'a group without its subcommand asks for one',
);
assert.equal(findSubcommand(staff, ['quota', 'check']).definition.name, 'check');

const xp = resolveTextCommand('xp').payload;
assert.equal(findSubcommand(xp, ['config']).sub, 'config', 'xp config resolves after /xp view and /xp set were removed');
assert.equal(findSubcommand(xp, ['view']).needsSub, true, 'removed xp view is not a subcommand');

const shop = resolveTextCommand('shop').payload;
assert.equal(findSubcommand(shop, []).needsSub, false, 'the shop overview runs directly (its categories are buttons)');
const rank = resolveTextCommand('rank').payload;
assert.equal(findSubcommand(rank, []).needsSub, false, 'commands without subcommands run directly');

function pick(result) {
  return { group: result.group, sub: result.sub, consumed: result.consumed, needsSub: result.needsSub };
}

/* ------------------------------------------------ every command path parses */

function sampleToken(type) {
  switch (type) {
    case OPTION.USER:
    case OPTION.MENTIONABLE: return '<@1>';
    case OPTION.ROLE: return '<@&300>';
    case OPTION.CHANNEL: return '<#200>';
    case OPTION.INTEGER:
    case OPTION.NUMBER: return '1';
    case OPTION.BOOLEAN: return 'true';
    case OPTION.ATTACHMENT: return 'https://example.test/file.png';
    default: return 'sample';
  }
}

for (const payload of commandPayload) {
  const firstGroup = (payload.options || []).find((entry) => entry.type === OPTION.GROUP);
  const firstSub = (payload.options || []).find((entry) => entry.type === OPTION.SUBCOMMAND);
  const group = firstGroup;
  const sub = group ? (group.options || []).find((entry) => entry.type === OPTION.SUBCOMMAND) : firstSub;
  const definition = sub || payload;
  const path = [payload.name, group?.name, sub?.name].filter(Boolean);
  const found = findSubcommand(payload, path.slice(1));
  if (path.length > 1) {
    assert.equal(found.needsSub, false, `,${path.join(' ')} resolves its subcommand`);
    assert.equal(found.definition?.name, sub.name, `,${path.join(' ')} uses the right definition`);
  }
  const required = (definition.options || []).filter((entry) => entry.required);
  const tokens = required.map((entry) => sampleToken(entry.type));
  const values = parseOptionValues(definition.options || [], tokens);
  for (const entry of required) {
    assert.ok(values.has(entry.name), `,${path.join(' ')} can supply required "${entry.name}"`);
  }
}

/* ------------------------------------------------------------ option parsing */

const options = [
  option(OPTION.USER, 'member', true),
  option(OPTION.ROLE, 'rank', true),
  option(OPTION.ROLE, 'new_rank'),
  option(OPTION.STRING, 'reason'),
];
const parsed = parseOptionValues(options, ['<@1>', '<@&2>', '<@&3>', 'steady', 'and', 'fair']);
assert.equal(parsed.get('member'), '<@1>');
assert.equal(parsed.get('rank'), '<@&2>');
assert.equal(parsed.get('new_rank'), '<@&3>');
assert.equal(parsed.get('reason'), 'steady and fair', 'a trailing string takes the rest of the line');

const named = parseOptionValues(options, ['member:<@1>', 'rank:<@&2>', 'reason:clean record']);
assert.equal(named.get('member'), '<@1>');
assert.equal(named.get('reason'), 'clean record', 'named tokens work for any option');

const booleans = parseOptionValues(
  [option(OPTION.BOOLEAN, 'dry_run'), option(OPTION.INTEGER, 'weekly', true)],
  ['false', '25'],
);
assert.equal(booleans.get('dry_run'), 'false');
assert.equal(booleans.get('weekly'), '25');

assert.deepEqual(tokenize('demote @member "wall guardian" because'), ['demote', '@member', 'wall guardian', 'because']);

const rankSet = parseOptionValues([
  option(OPTION.ROLE, 'role', true),
  option(OPTION.STRING, 'label'),
  option(OPTION.INTEGER, 'position'),
  option(OPTION.INTEGER, 'weekly'),
], ['<@&300>', 'Helper', '2', '50']);
assert.equal(rankSet.get('label'), 'Helper', 'a middle string does not swallow later options');
assert.equal(rankSet.get('position'), '2');
assert.equal(rankSet.get('weekly'), '50');

const promoted = parseOptionValues([
  option(OPTION.USER, 'member', true),
  option(OPTION.ROLE, 'rank', true),
  option(OPTION.ROLE, 'previous'),
  option(OPTION.STRING, 'reason'),
  option(OPTION.CHANNEL, 'channel'),
], ['<@1>', '<@&2>', 'because', 'they', 'helped']);
assert.equal(promoted.get('reason'), 'because they helped', 'an omitted optional role does not eat the reason');
assert.equal(promoted.has('previous'), false);

const promotedWithPrevious = parseOptionValues([
  option(OPTION.USER, 'member', true),
  option(OPTION.ROLE, 'rank', true),
  option(OPTION.ROLE, 'previous'),
  option(OPTION.STRING, 'reason'),
], ['<@1>', '<@&2>', '<@&3>', 'because', 'they', 'helped']);
assert.equal(promotedWithPrevious.get('previous'), '<@&3>');
assert.equal(promotedWithPrevious.get('reason'), 'because they helped');

/* --------------------------------------------------------- message adapter */

const ROLE_ID = '300';
const USER_ID = '1';
const member = {
  id: USER_ID,
  displayName: 'Tester',
  user: { id: USER_ID, username: 'tester', bot: false },
  roles: { cache: new Map(), add: async () => {}, remove: async () => {} },
  permissions: new PermissionsBitField(0n),
};
const guild = {
  id: '100',
  name: 'Prefix Guild',
  preferredLocale: 'en-US',
  ownerId: '555',
  memberCount: 2,
  roles: { cache: new Map([[ROLE_ID, { id: ROLE_ID, name: 'Moderator', managed: false, position: 1 }]]) },
  members: {
    cache: new Map([[USER_ID, member]]),
    me: { id: '999', permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageRoles) },
    fetch: async () => new Map([[USER_ID, member]]),
  },
  channels: { cache: new Map([['200', { id: '200', name: 'bot-commands', type: ChannelType.GuildText }]]) },
};
const client = { users: { cache: new Map([[USER_ID, member.user]]), fetch: async () => member.user } };
const replies = [];

function messageFor(content) {
  return {
    id: 'msg-prefix',
    content,
    guild,
    channelId: '200',
    channel: { id: '200', name: 'bot-commands', send: async () => null },
    author: member.user,
    member,
    client,
    mentions: { users: { first: () => null } },
    async reply(payload) {
      replies.push(payload);
      return { id: `reply-${replies.length}`, edit: async () => null, delete: async () => {} };
    },
  };
}

async function run(content, prefix = ',') {
  replies.length = 0;
  const handled = await handlePrefixedCommand(messageFor(content), prefix);
  return { handled, replies: [...replies] };
}

const help = await run(',help');
assert.equal(help.handled, true, ',help is handled');
assert.ok(help.replies.length > 0, ',help answers');
const helpEmbed = help.replies[0].embeds?.[0]?.toJSON?.() || help.replies[0].embeds?.[0];
assert.ok(helpEmbed?.description, ',help sends the menu embed');
const dashboard = (help.replies[0].components || [])
  .flatMap((row) => row.toJSON?.().components || row.components || [])
  .find((component) => component.type === 2 && /dashboard/i.test(component.label || ''));
assert.ok(dashboard?.url?.endsWith('/dashboard'), ',help includes the configured dashboard link button');

const quota = await run(',staffquota');
assert.equal(quota.handled, true, ',staffquota is handled without staff permissions');
assert.ok(quota.replies.length > 0, ',staffquota answers publicly');
assert.ok(!quota.replies.some((reply) => /Something went wrong/i.test(reply.content || '')), ',staffquota has no internal failure');

const rankList = await run(',staff rank list');
assert.equal(rankList.handled, true, ',staff rank list is handled');
assert.ok(!rankList.replies.some((reply) => /Manage Server|permission/i.test(reply.content || '')), 'the staff rank list is publicly viewable');

const demote = await run(',demote <@1> <@&300>');
assert.equal(demote.handled, true, ',demote is handled');
const demoteText = demote.replies.map((reply) => reply.content || '').join('\n');
assert.match(demoteText, /Manage Roles/i, ',demote keeps its permission check through the prefix');

const blocked = await run(',staff quota check');
assert.equal(blocked.handled, true, ',staff quota check is handled');
const blockedText = blocked.replies.map((reply) => reply.content || '').join('\n');
assert.match(blockedText, /permission|Manage Server|administrator/i, 'management stays permission-gated through the prefix');

const unknown = await run(',definitely-not-a-command');
assert.equal(unknown.handled, false, 'unknown comma messages keep flowing to the other handlers');

/* ------------------------------------------------ a configured custom prefix */

for (const prefix of [',', '.', '?']) {
  assert.equal(matchPrefix(`${prefix}help`, '!'), prefix, `${prefix} is a universal prefix`);
  assert.equal(matchPrefix(`${prefix}help`, ''), prefix, `${prefix} works with legacy prefix commands disabled`);
}
assert.equal(matchPrefix('?help', '?'), '?', 'a custom ? prefix matches');
assert.equal(matchPrefix('!help', '?'), null, 'the old prefix stops matching once it is changed');
assert.equal(matchPrefix(',help', '?'), ',', 'the universal comma prefix keeps working');
const custom = await run('?help', '?');
assert.equal(custom.handled, true, '?help drives the same command as /help');
assert.ok(custom.replies.length > 0, '?help answers');

const customUnknown = await run('?definitely-not-a-command', '?');
assert.equal(customUnknown.handled, false, 'an unknown ? message keeps flowing to the other handlers');

/* ------------------------------------------------------------- wiring check */

// The adapter only helps if MessageCreate actually calls it: this regression
// (imported but never dispatched) shipped once and killed every text command.
const indexSource = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
assert.match(indexSource, /await handleLegacyCommand\(message, legacyPrefix\)/, 'MessageCreate dispatches prefixed commands');
assert.match(indexSource, /matchPrefix\(message\.content, getGuildSettings\(message\.guild\.id\)\.prefix\)/, 'the dispatcher reads the guild prefix');

rmSync(dataDir, { recursive: true, force: true });
console.log('prefix checks passed');
