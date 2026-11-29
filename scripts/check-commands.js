#!/usr/bin/env node
/**
 * "Is the bot responding?" — executes every registered slash command against a
 * mocked Discord interaction and asserts each one answers: a reply, a deferred
 * reply, an edit or a follow-up, with no generic failure message.
 *
 * This is not a substitute for a real gateway connection, but it exercises the
 * same execute() bodies the bot runs, including option parsing, permission
 * checks, database writes and the image renderers. No token or network needed.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-commands.db');
process.env.DATABASE_PATH = './data/check-commands.db';
process.env.IMAGE_CACHE_DIR = './data/check-commands-images';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
process.env.ADMIN_USER_IDS = '1';
process.env.BOT_OWNER_IDS = '1';

for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const { commands } = await import('../src/commands/index.js');

/* ------------------------------------------------------------------- mocks */

const GUILD_ID = '100';
const BOT_ID = '999';
const USER_ID = '1';
const CHANNEL_ID = '200';
const ROLE_ID = '300';

const me = {
  id: BOT_ID,
  permissions: { has: () => true },
  roles: { cache: new Map(), highest: { position: 100, comparePositionTo: () => 1 } },
};
const member = {
  id: USER_ID,
  displayName: 'Tester',
  user: { id: USER_ID, bot: false },
  permissions: { has: () => true },
  roles: { cache: new Map(), add: async () => {}, remove: async () => {}, highest: { position: 50 } },
  guild: { id: GUILD_ID },
};
const textChannel = {
  id: CHANNEL_ID,
  name: 'general',
  type: 0,
  isTextBased: () => true,
  permissionsFor: () => ({ has: () => true }),
  messages: { fetch: async () => null },
  send: async () => message(),
};
function message() {
  return {
    id: 'msg-1',
    edit: async () => {},
    delete: async () => {},
    createMessageComponentCollector: () => ({ on() {}, stop() {} }),
    awaitMessageComponent: async () => {
      throw new Error('check-commands: no component interaction');
    },
  };
}
const role = { id: ROLE_ID, name: 'Member', managed: false, position: 1, permissions: { has: () => true } };

const guild = {
  id: GUILD_ID,
  name: 'Check Guild',
  icon: null,
  ownerId: '555',
  memberCount: 12,
  premiumSubscriptionCount: 0,
  premiumTier: 0,
  createdAt: new Date('2020-01-01T00:00:00Z'),
  members: {
    cache: new Map([[USER_ID, member]]),
    me,
    fetch: async (id) => (id === BOT_ID ? me : member),
  },
  channels: {
    cache: new Map([[CHANNEL_ID, textChannel]]),
    fetch: async () => textChannel,
  },
  roles: {
    cache: new Map([[ROLE_ID, role], [GUILD_ID, { id: GUILD_ID, name: '@everyone', managed: false, position: 0 }]]),
    everyone: { id: GUILD_ID },
    fetch: async () => role,
  },
  invites: { fetch: async () => new Map() },
  commands: { set: async () => [] },
  iconURL: () => null,
  bannerURL: () => null,
};

const botUser = {
  id: BOT_ID,
  tag: 'SyntaxBot#0001',
  username: 'SyntaxBot',
  displayAvatarURL: () => 'https://example.test/bot.png',
  setPresence: () => {},
};
const targetUser = {
  id: '400',
  username: 'target',
  displayName: 'Target',
  bot: false,
  createdTimestamp: Date.now() - 90 * 86_400_000,
  displayAvatarURL: () => 'https://example.test/target.png',
  send: async () => ({}),
};

const client = {
  user: botUser,
  ws: { ping: 40 },
  guilds: { cache: new Map([[GUILD_ID, guild]]) },
  users: { fetch: async () => targetUser },
  application: {
    owner: { id: '555' },
    commands: { set: async () => [] },
    fetch: async () => ({ owner: { id: '555' } }),
  },
};

/* ------------------------------------------------------- option generation */

function sampleValue(option) {
  if (option.choices?.length) return option.choices[0].value;
  if (option.name === 'emoji') return '👍';
  switch (option.type) {
    case 3: {
      const min = Number(option.min_length) || 0;
      const base = 'sample text';
      return base.length >= min ? base : base.padEnd(Math.min(min, 300), 'x');
    }
    case 4:
    case 10: {
      const min = option.min_value ?? 0;
      const max = option.max_value ?? Math.max(min, 10);
      return Math.min(Math.max(Number(min), 1), Number(max));
    }
    case 5:
      return false;
    case 6:
    case 9:
    case 11:
      return targetUser;
    case 7:
      return textChannel;
    case 8:
      return role;
    default:
      return null;
  }
}

/** Pick the first group/subcommand, like a member choosing the first menu entry. */
function planFor(payload) {
  const top = payload.options || [];
  const group = top.find((option) => option.type === 2);
  const sub = (group ? group.options || [] : top).find((option) => option.type === 1);
  const values = new Map();
  const collect = (options) => {
    for (const option of options || []) {
      if (option.type === 1 || option.type === 2) {
        collect(option.options);
        continue;
      }
      values.set(option.name, sampleValue(option));
    }
  };
  collect(sub ? sub.options : top);
  return { group: group?.name ?? null, sub: sub?.name ?? null, values };
}

function interactionFor(payload) {
  const plan = planFor(payload);
  const responses = [];
  const interaction = {
    commandName: payload.name,
    guildId: GUILD_ID,
    guild,
    channel: textChannel,
    channelId: CHANNEL_ID,
    user: { ...targetUser, id: USER_ID, username: 'tester', displayName: 'Tester', bot: false },
    member,
    memberPermissions: { has: () => true },
    appPermissions: { has: () => true },
    client,
    deferred: false,
    replied: false,
    responses,
    inGuild: () => true,
    inCachedGuild: () => true,
    options: {
      getSubcommand: () => plan.sub,
      getSubcommandGroup: () => plan.group,
      getString: (name) => plan.values.get(name) ?? null,
      getInteger: (name) => plan.values.get(name) ?? null,
      getNumber: (name) => plan.values.get(name) ?? null,
      getBoolean: (name) => plan.values.get(name) ?? null,
      getChannel: (name) => plan.values.get(name) ?? null,
      getRole: (name) => plan.values.get(name) ?? null,
      getUser: (name) => plan.values.get(name) ?? null,
      getMember: (name) => plan.values.get(name) ?? null,
      getAttachment: () => ({ url: 'https://example.test/file.png', name: 'file.png', contentType: 'image/png', size: 1024 }),
      getFocused: () => '',
    },
    async reply(body) {
      responses.push(body);
      this.replied = true;
      return message();
    },
    async editReply(body) {
      responses.push(body);
      this.deferred = false;
      return message();
    },
    async followUp(body) {
      responses.push(body);
      return { id: 'reply-2' };
    },
    async deferReply() {
      this.deferred = true;
    },
    async fetchReply() {
      return message();
    },
    async showModal() {
      responses.push({ modal: true });
      this.replied = true;
    },
    async update(body) {
      responses.push(body);
      this.replied = true;
    },
  };
  return interaction;
}

/* ------------------------------------------------------------------- checks */

const GENERIC_FAILURE = /Something went wrong|Что-то пошло не так|That command failed|The error has been logged/i;
const INTERACTIVE = new Set(['wipe', 'wizard', 'staff', 'xpleaderboard', 'aotr']);

const failures = [];
function record(name, error) {
  failures.push({ name, error });
  console.error(`  ✗ /${name}: ${error.message}`);
}

/** Discord rejects an embed whose combined text exceeds 6,000 characters. */
function assertEmbedLimits(payload) {
  let total = 0;
  for (const raw of payload.embeds || []) {
    const embed = typeof raw.toJSON === 'function' ? raw.toJSON() : raw;
    const title = embed.title || '';
    const description = embed.description || '';
    const author = embed.author?.name || '';
    const footer = embed.footer?.text || '';
    assert.ok(title.length <= 256, `embed title is ${title.length} characters`);
    assert.ok(description.length <= 4096, `embed description is ${description.length} characters`);
    total += title.length + description.length + author.length + footer.length;
    assert.ok((embed.fields || []).length <= 25, 'embed has more than 25 fields');
    for (const field of embed.fields || []) {
      assert.ok(field.name.length <= 256, `embed field name is ${field.name.length} characters`);
      assert.ok(field.value.length <= 1024, `embed field "${field.name}" is ${field.value.length} characters`);
      total += field.name.length + field.value.length;
    }
  }
  assert.ok(total <= 6000, `embed text is ${total} characters (Discord limit is 6000)`);
}

/** Discord rejects a required option that follows an optional option. */
function assertOptionOrder(payload, options = payload.options || []) {
  let optionalSeen = false;
  for (const option of options) {
    if (option.type === 1 || option.type === 2) {
      assertOptionOrder(payload, option.options || []);
      continue;
    }
    if (option.required) {
      assert.ok(!optionalSeen, `/${payload.name}: required option "${option.name}" follows an optional option`);
    } else {
      optionalSeen = true;
    }
  }
}

console.log(`\nSyntaxBot command response check (${commands.size} commands)\n`);

assert.ok(commands.size >= 50, `expected the full command registry, found ${commands.size}`);

for (const [name, module] of commands) {
  const payload = module.data.toJSON();
  assert.equal(payload.name, name, `registry key ${name} does not match payload ${payload.name}`);
  assert.equal(typeof module.execute, 'function', `/${name} has no execute function`);
  assert.doesNotThrow(() => assertOptionOrder(payload));

  const interaction = interactionFor(payload);
  try {
    await module.execute(interaction);
  } catch (error) {
    record(name, error);
    continue;
  }
  try {
    const answered = interaction.responses.length > 0 || interaction.deferred;
    assert.ok(answered, 'the command never replied, deferred or followed up');
    const visible = interaction.responses.filter((body) => body && typeof body === 'object');
    assert.ok(visible.length > 0, 'every response payload was empty');
    if (name === 'help') {
      for (const body of visible) assertEmbedLimits(body);
    }
    if (!INTERACTIVE.has(name)) {
      for (const body of visible) {
        const text = typeof body.content === 'string' ? body.content : '';
        assert.ok(!GENERIC_FAILURE.test(text), `generic failure response: ${text}`);
      }
    }
    console.log(`  ✓ /${name}${planFor(payload).sub ? ` ${planFor(payload).sub}` : ''} responds`);
  } catch (error) {
    record(name, error);
  }
}

db.closeDatabase();
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

if (failures.length) {
  console.error(`\n${failures.length} command(s) failed to respond.`);
  process.exit(1);
}
// Discord refuses to register more than 100 guild commands, and a failed
// registration silently leaves the server on the previous command list.
assert.ok(
  commands.size <= 100,
  `${commands.size} slash commands exceed Discord's 100-command limit; merge or drop one before shipping`,
);

console.log(`\nAll ${commands.size} commands responded.`);
