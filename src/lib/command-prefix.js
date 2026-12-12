/**
 * Universal text-command adapter.
 *
 * Every registered slash command can also be run from a normal message with the
 * guild prefix (`,` is always accepted). Instead of re-implementing each
 * command, this module parses the message into the same `interaction.options`
 * shape Discord gives a slash command and calls the command module's real
 * `execute()`. Permissions, cooldowns, owner gates and the command body are
 * therefore exactly the ones the slash version uses.
 */
import { PermissionsBitField } from 'discord.js';
import { getCommand } from '../commands/index.js';
import { canonicalCommandName } from './command-names.js';
import { isCommandEnabled } from './command-overrides.js';
import { blockedFeatureFor, blockedFeatureReply } from './guild-features.js';
import { requiresBotOwner, isBotOwner } from './owners.js';
import { enforceMessageCommandChannel } from './command-channel.js';
import { bumpStat } from './store.js';
import { logger } from './logger.js';

const log = logger.child('prefix');

export const OPTION = {
  SUBCOMMAND: 1,
  GROUP: 2,
  STRING: 3,
  INTEGER: 4,
  BOOLEAN: 5,
  USER: 6,
  CHANNEL: 7,
  ROLE: 8,
  MENTIONABLE: 9,
  NUMBER: 10,
  ATTACHMENT: 11,
};

/** Short, unambiguous names people type by hand. */
export const TEXT_ALIASES = {
  gen: 'generate',
  info: 'information',
  bal: 'balance',
  lb: 'leaderboard',
  inv: 'inventory',
  msgs: 'messages',
  xpview: 'rank',
  xptop: 'xpleaderboard',
};

/**
 * Commands that moved into a hub keep their old typed name. The adapter
 * rewrites the word and the tokens so `,sword` still runs the real gear view.
 */
export const LEGACY_COMMAND_ROUTES = {
  sword: { command: 'gear', sub: 'view', slot: 'sword' },
  armor: { command: 'gear', sub: 'view', slot: 'armor' },
  helmet: { command: 'gear', sub: 'view', slot: 'helmet' },
  foot: { command: 'gear', sub: 'view', slot: 'boots' },
  rings: { command: 'gear', sub: 'view', slot: 'ring' },
  show: { command: 'gear', sub: 'view' },
  merge: { command: 'gear', sub: 'merge' },
  assets: { command: 'balance', option: 'assets' },
  earning: { command: 'balance', option: 'earning' },
  cd: { command: 'balance', option: 'cooldowns' },
};

const TRUE = new Set(['true', 'yes', 'y', 'on', '1', 'enable', 'enabled']);
const FALSE = new Set(['false', 'no', 'n', 'off', '0', 'disable', 'disabled']);
const FREE_TEXT = new Set([
  'reason', 'description', 'message', 'text', 'note', 'notes', 'content', 'template', 'caption', 'footer', 'topic',
]);

export function tokenize(text) {
  const tokens = [];
  const pattern = /"([^"]*)"|'([^']*)'|([^\s]+)/g;
  let match;
  while ((match = pattern.exec(String(text || '')))) {
    tokens.push(match[1] ?? match[2] ?? match[3]);
  }
  return tokens;
}

/** Resolve a typed word to a registered command module. */
export function resolveTextCommand(word) {
  const raw = String(word || '').toLowerCase();
  if (!raw) return null;
  const alias = TEXT_ALIASES[raw] || raw;
  const module = getCommand(alias);
  if (!module) return null;
  return { module, payload: module.data.toJSON(), alias: raw };
}

function topOptions(payload) {
  return (payload.options || []).filter((option) => option.type === OPTION.SUBCOMMAND || option.type === OPTION.GROUP);
}

export function findSubcommand(payload, tokens) {
  const top = topOptions(payload);
  if (!top.length) return { group: null, sub: null, consumed: 0, definition: payload, needsSub: false };

  const first = String(tokens[0] || '').toLowerCase();
  const group = top.find((option) => option.type === OPTION.GROUP && option.name === first);
  if (group) {
    const second = String(tokens[1] || '').toLowerCase();
    const sub = (group.options || []).find((option) => option.type === OPTION.SUBCOMMAND && option.name === second);
    if (!sub) return { group: group.name, sub: null, consumed: 1, definition: null, needsSub: true };
    return { group: group.name, sub: sub.name, consumed: 2, definition: sub, needsSub: false };
  }

  const sub = top.find((option) => option.type === OPTION.SUBCOMMAND && option.name === first);
  if (sub) return { group: null, sub: sub.name, consumed: 1, definition: sub, needsSub: false };
  return { group: null, sub: null, consumed: 0, definition: null, needsSub: true };
}

/**
 * Assign typed tokens to option definitions in declaration order.
 *
 * `name:value` / `name=value` works for any option. Otherwise a value is taken
 * positionally: numbers, users, roles and channels consume one token, booleans
 * only consume a token when it is clearly true/false, free-text/final strings
 * take the rest of the line (so `,promote @member @rank because they helped`
 * works), and middle labels take one token (so `,staff rank set @role Helper 1 50`
 * still lines up). Optional mentions are only consumed when they look like one.
 */
export function parseOptionValues(definitions, tokens) {
  const options = definitions.filter((option) => option.type !== OPTION.SUBCOMMAND && option.type !== OPTION.GROUP);
  const byName = new Map(options.map((option) => [option.name, option]));
  const values = new Map();
  const positional = [];

  for (const token of tokens) {
    if (token === '|') {
      positional.push(token);
      continue;
    }
    const named = /^([a-z0-9_-]+)[:=](.+)$/i.exec(token);
    if (named && byName.has(named[1].toLowerCase())) {
      values.set(named[1].toLowerCase(), named[2]);
      continue;
    }
    positional.push(token);
  }

  let cursor = 0;
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (values.has(option.name)) continue;
    if (cursor >= positional.length) break;
    if (positional[cursor] === '|') {
      cursor += 1;
      if (cursor >= positional.length) break;
    }

    if (option.type === OPTION.BOOLEAN) {
      const word = String(positional[cursor]).toLowerCase();
      if (TRUE.has(word) || FALSE.has(word)) {
        values.set(option.name, word);
        cursor += 1;
      }
      continue;
    }

    if (option.type === OPTION.STRING) {
      const rest = positional.slice(cursor);
      const bar = rest.indexOf('|');
      // Free-text fields (reason, description…) and the final string take the
      // remainder. A middle label takes one token so later integer/role options
      // still line up; quote a multi-word value or use `name:value` for those.
      const freeText = FREE_TEXT.has(option.name) || index === options.length - 1;
      let taken = freeText ? rest : rest.slice(0, 1);
      if (freeText && bar >= 0) taken = rest.slice(0, bar);
      values.set(option.name, taken.filter((part) => part !== '|').join(' ').trim());
      cursor += taken.length + (freeText && bar >= 0 ? 1 : 0);
      continue;
    }

    // An optional mention should not swallow the first word of a following
    // reason. Required mentions always consume their token and report if bad.
    if (!option.required && [OPTION.USER, OPTION.ROLE, OPTION.CHANNEL].includes(option.type)) {
      const token = String(positional[cursor] || '');
      const looksLikeMention = /^<[@#][!&]?\d+>$/.test(token) || /^\d{15,25}$/.test(token);
      if (!looksLikeMention) continue;
    }

    values.set(option.name, positional[cursor]);
    cursor += 1;
  }

  return values;
}

function mentionId(token, prefix) {
  const match = new RegExp(`^<${prefix}!?(\\d+)>$`).exec(String(token || ''));
  return match?.[1] || null;
}

async function resolveUser(token, message) {
  const raw = String(token || '').trim();
  if (!raw) return null;
  if (/^(me|you|self)$/i.test(raw)) return message.author;
  const id = mentionId(raw, '@') || (/^\d{15,25}$/.test(raw) ? raw : null);
  if (id) {
    return message.client.users.cache.get(id) || await message.client.users.fetch(id).catch(() => null);
  }
  const needle = raw.replace(/^@/, '').toLowerCase();
  const cached = message.guild.members.cache.find((member) => (
    member.user.username.toLowerCase() === needle
    || member.displayName.toLowerCase() === needle
  ));
  if (cached) return cached.user;
  const fetched = await message.guild.members.fetch({ query: needle, limit: 1 }).catch(() => null);
  return fetched?.first()?.user || null;
}

async function resolveRole(token, message) {
  const raw = String(token || '').trim();
  if (!raw) return null;
  const id = mentionId(raw, '@&') || (/^\d{15,25}$/.test(raw) ? raw : null);
  if (id) return message.guild.roles.cache.get(id) || await message.guild.roles.fetch(id).catch(() => null);
  const needle = raw.replace(/^@&?/, '').toLowerCase();
  return message.guild.roles.cache.find((role) => role.name.toLowerCase() === needle)
    || message.guild.roles.cache.find((role) => role.name.toLowerCase().includes(needle))
    || null;
}

function resolveChannel(token, message) {
  const raw = String(token || '').trim();
  if (!raw) return null;
  const id = mentionId(raw, '#') || (/^\d{15,25}$/.test(raw) ? raw : null);
  if (id) return message.guild.channels.cache.get(id) || null;
  const needle = raw.replace(/^#/, '').toLowerCase();
  return message.guild.channels.cache.find((channel) => channel.name?.toLowerCase() === needle) || null;
}

function resolveAttachment(token) {
  const raw = String(token || '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  return {
    url: raw,
    name: decodeURIComponent(raw.split('/').pop()?.split('?')[0] || 'attachment'),
    contentType: null,
    size: 0,
  };
}

function loadValue(option, token, message, cache) {
  switch (option.type) {
    case OPTION.USER: return resolveUser(token, message);
    case OPTION.ROLE: return resolveRole(token, message);
    case OPTION.CHANNEL: return resolveChannel(token, message);
    case OPTION.MENTIONABLE: {
      const role = resolveRole(token, message);
      return role || resolveUser(token, message);
    }
    case OPTION.ATTACHMENT: return resolveAttachment(token);
    case OPTION.INTEGER: {
      const value = Number.parseInt(String(token), 10);
      return Number.isFinite(value) ? value : null;
    }
    case OPTION.NUMBER: {
      const value = Number(String(token));
      return Number.isFinite(value) ? value : null;
    }
    case OPTION.BOOLEAN: {
      const word = String(token).toLowerCase();
      if (TRUE.has(word)) return true;
      if (FALSE.has(word)) return false;
      return null;
    }
    default: return String(token);
  }
}

function usageLine(prefix, payload, group, sub) {
  const definition = sub
    ? (group ? payload.options.find((option) => option.name === group)?.options.find((option) => option.name === sub) : payload.options.find((option) => option.name === sub))
    : payload;
  const path = [payload.name, group, sub].filter(Boolean).join(' ');
  const options = (definition?.options || [])
    .filter((option) => option.type !== OPTION.SUBCOMMAND && option.type !== OPTION.GROUP)
    .map((option) => (option.required ? `<${option.name}>` : `[${option.name}]`));
  return `${prefix}${path}${options.length ? ` ${options.join(' ')}` : ''}`;
}

function availableSubcommands(payload) {
  return topOptions(payload).flatMap((option) => {
    if (option.type === OPTION.SUBCOMMAND) return [option.name];
    return (option.options || []).filter((inner) => inner.type === OPTION.SUBCOMMAND)
      .map((inner) => `${option.name} ${inner.name}`);
  });
}

/** Reply payloads from slash commands may carry interaction-only flags. */
function messagePayload(payload) {
  if (typeof payload === 'string') return { content: payload };
  const clean = { ...(payload || {}) };
  delete clean.ephemeral;
  delete clean.flags;
  delete clean.fetchReply;
  delete clean.withResponse;
  return clean;
}

/**
 * A minimal chat-input interaction backed by a Discord message. Only the
 * surface the command modules use is implemented.
 */
function prefixInteraction(message, { payload, values, group, sub, prefix }) {
  const state = { replied: false, deferred: false, current: null };
  const definition = sub
    ? (group ? payload.options.find((option) => option.name === group)?.options.find((option) => option.name === sub) : payload.options.find((option) => option.name === sub))
    : payload;

  const send = async (body) => {
    const clean = messagePayload(body);
    state.replied = true;
    if (state.current) {
      const edited = await state.current.edit(clean).catch(() => null);
      if (edited) return edited;
    }
    state.current = await message.reply(clean);
    return state.current;
  };

  const interaction = {
    commandName: payload.name,
    guild: message.guild,
    guildId: message.guild.id,
    channel: message.channel,
    channelId: message.channel.id,
    user: message.author,
    member: message.member,
    memberPermissions: message.member?.permissions || new PermissionsBitField(),
    client: message.client,
    appPermissions: message.guild.members.me?.permissions,
    locale: message.guild.preferredLocale || 'en-US',
    inGuild: () => true,
    inCachedGuild: () => true,
    isChatInputCommand: () => true,
    isButton: () => false,
    isStringSelectMenu: () => false,
    get replied() { return state.replied; },
    get deferred() { return state.deferred; },
    async deferReply() {
      state.deferred = true;
    },
    async reply(body) { return send(body); },
    async editReply(body) { return send(body); },
    async followUp(body) { return message.reply(messagePayload(body)); },
    async fetchReply() { return state.current; },
    async deleteReply() { await state.current?.delete().catch(() => {}); },
    async showModal() {
      await message.reply({
        content: `That editor opens a popup, which Discord only allows from slash commands. Use \`/${[payload.name, group, sub].filter(Boolean).join(' ')}\` for this step.`,
        allowedMentions: { parse: [] },
      }).catch(() => {});
      state.replied = true;
      throw Object.assign(new Error('prefix-modal'), { code: 'PREFIX_MODAL' });
    },
    options: {
      getSubcommand: (required = true) => {
        if (!sub && required) throw new Error('A subcommand is required.');
        return sub;
      },
      getSubcommandGroup: () => group,
      getString: (name) => {
        if (!values.has(name)) return null;
        const raw = String(values.get(name));
        const option = (definition?.options || []).find((entry) => entry.name === name);
        if (option?.choices?.length) {
          const match = option.choices.find((choice) => String(choice.value).toLowerCase() === raw.toLowerCase());
          return match ? String(match.value) : null;
        }
        return raw;
      },
      getInteger: (name) => (values.has(name) ? Number(values.get(name)) : null),
      getNumber: (name) => (values.has(name) ? Number(values.get(name)) : null),
      getBoolean: (name) => (values.has(name) ? Boolean(values.get(name)) : null),
      getUser: (name) => values.get(name) || null,
      getMember: (name) => values.get(name)?.member || null,
      getRole: (name) => values.get(name) || null,
      getChannel: (name) => values.get(name) || null,
      getMentionable: (name) => values.get(name) || null,
      getAttachment: (name) => values.get(name) || null,
      getFocused: () => '',
    },
  };

  interaction.prefixSource = { prefix, messageId: message.id };
  return interaction;
}

/**
 * Run a comma/legacy-prefix command. Returns true when the message was a
 * command, false when it should keep flowing through the normal message
 * handlers (chat, learning, auto-replies).
 */
export async function handlePrefixedCommand(message, prefix) {
  if (!message.guild || message.author?.bot) return false;
  const content = String(message.content || '').slice(String(prefix).length).trim();
  if (!content) return false;

  const [word, ...rest] = tokenize(content);
  const route = LEGACY_COMMAND_ROUTES[String(word || '').toLowerCase()];
  const resolved = resolveTextCommand(route ? route.command : word);
  if (!resolved) return false; // not a command: let chat/learning handle it

  const { module, payload } = resolved;
  const commandName = canonicalCommandName(payload.name);

  if (!(await enforceMessageCommandChannel(message))) return true;

  if (!isCommandEnabled(commandName)) {
    await message.reply('That command is turned off. A server manager can switch it back on from the dashboard.').catch(() => {});
    return true;
  }

  const blockedFeature = blockedFeatureFor(message.guild.id, commandName);
  if (blockedFeature) {
    await message.reply(blockedFeatureReply(blockedFeature)).catch(() => {});
    return true;
  }

  // Rewrite the old typed name into its hub subcommand. `,show sword` and
  // `,assets` behave exactly as they did before the command was folded.
  const tokens = route?.sub
    ? [route.sub, ...(route.slot ? [route.slot] : []), ...rest]
    : route?.option
      ? [route.option]
      : rest;
  const { group, sub, consumed, definition, needsSub } = findSubcommand(payload, tokens);

  // Subcommands that only work as a Discord popup cannot be driven by a
  // message; point at the slash version instead of half-running the command.
  if ((commandName === 'staff' && group === 'message' && sub === 'edit') || (commandName === 'boostmessage' && sub === 'edit')) {
    await message.reply({
      content: `That editor opens a popup, which Discord only allows from slash commands. Use \`/${[payload.name, group, sub].filter(Boolean).join(' ')}\`.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  if (needsSub) {
    const list = availableSubcommands(payload);
    await message.reply({
      content: `**${prefix}${payload.name}** needs a subcommand.\n\`${usageLine(prefix, payload, group, null)}\`\nAvailable: ${list.map((name) => `\`${name}\``).join(', ')}`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  const optionTokens = tokens.slice(consumed);
  const rawValues = parseOptionValues(definition?.options || [], optionTokens);
  const missing = (definition?.options || [])
    .filter((option) => option.required && option.type !== OPTION.SUBCOMMAND && option.type !== OPTION.GROUP)
    .filter((option) => !rawValues.has(option.name));

  if (missing.length) {
    await message.reply({
      content: `Missing: ${missing.map((option) => `\`${option.name}\``).join(', ')}.\nUsage: \`${usageLine(prefix, payload, group, sub)}\``,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  const values = new Map();
  for (const [name, token] of rawValues) {
    const option = (definition?.options || []).find((entry) => entry.name === name);
    if (!option) continue;
    const value = await loadValue(option, token, message, values);
    if (value !== null && value !== undefined) values.set(name, value);
    else values.delete(name);
  }

  const unresolved = (definition?.options || [])
    .filter((option) => option.required && option.type !== OPTION.SUBCOMMAND && option.type !== OPTION.GROUP)
    .find((option) => !values.has(option.name));
  if (unresolved) {
    await message.reply({
      content: `I could not find \`${unresolved.name}\`. Try a mention, an ID, or the exact name.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  if (requiresBotOwner(commandName, group || sub) && !isBotOwner(message.author.id)) {
    await message.reply('This command is restricted to the bot owner.').catch(() => {});
    return true;
  }

  const interaction = prefixInteraction(message, { payload, values, group, sub, prefix });

  try {
    await module.execute(interaction);
    bumpStat(message.guild.id, 'commands');
  } catch (error) {
    if (error?.code === 'PREFIX_MODAL') return true;
    log.error(`prefix ${prefix}${payload.name} failed`, error);
    try {
      await message.reply({
        content: 'That command failed. The error has been logged.',
        allowedMentions: { parse: [] },
      });
    } catch {
      /* the reply itself can fail when the channel is not writable */
    }
  }
  return true;
}
