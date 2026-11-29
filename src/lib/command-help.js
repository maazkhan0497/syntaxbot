/**
 * Plain-text command help.
 *
 * Slash commands are not always obvious, so when someone asks about one in a
 * normal message ("what does rank do", "how do i use the shop") the bot answers
 * with that command's purpose, syntax and options. A message with no command
 * question is left to chat, and a question that names no command at all falls
 * back to a short list of the most useful commands.
 */
import { EmbedBuilder } from 'discord.js';
import { commandPayload } from '../commands/index.js';
import { AOTR_COLOR } from './aotr-help.js';
import { config } from './config.js';

export const COMMAND_HELP_COOLDOWN_MS = 20_000;

const TYPE_SUBCOMMAND = 1;
const TYPE_SUBCOMMAND_GROUP = 2;

/**
 * Extra ways people refer to a command. Only unambiguous phrases go here:
 * bare words like "value" or "trade" stay out because they appear in normal
 * conversation far more often than as a command reference.
 */
const EXTRA_ALIASES = {
  build: 'builds',
  builds: 'builds',
  'price check': 'aotr value',
  pricecheck: 'aotr value',
  'trade check': 'aotr trade',
  tax: 'aotr trade',
  'aotr trade': 'aotr trade',
  'xp leaderboard': 'xpleaderboard',
};

const INTENTS = [
  /\bhow (?:do|can|should|would|does|to)\b/,
  /\bwhat(?:'s|s| is| are| does| do)\b/,
  /\bwhats\b/,
  /\bexplain\b/,
  /\bcommand(?:s)?\b/,
  /\bhelp (?:me|with|on)\b/,
  /\bwhere (?:do|can|is)\b/,
  /\busage\b/,
  /\bworks?\b/,
  /\bmean(?:s|ing)?\b/,
  /\busing?\b/,
  /\bcan i\b/,
  /\bdo i\b/,
];

const cooldowns = new Map();

let cachedIndex = null;

function makeEntry(path, description, options, extra = {}) {
  return {
    path,
    description: String(description || '').trim() || 'No description provided.',
    options: options || [],
    subcommands: [],
    ...extra,
  };
}

/** Registry of every command and subcommand, with the aliases people type. */
export function commandHelpIndex(payload = commandPayload) {
  if (payload === commandPayload && cachedIndex) return cachedIndex;

  const entries = [];
  const byPath = new Map();

  for (const json of payload) {
    const entry = makeEntry([json.name], json.description, json.options);
    entries.push(entry);
    byPath.set(entry.path.join(' '), entry);

    for (const option of json.options || []) {
      if (option.type === TYPE_SUBCOMMAND) {
        const sub = makeEntry([json.name, option.name], option.description, option.options, { parent: json.name });
        entries.push(sub);
        byPath.set(sub.path.join(' '), sub);
        entry.subcommands.push(sub);
      } else if (option.type === TYPE_SUBCOMMAND_GROUP) {
        for (const inner of option.options || []) {
          if (inner.type !== TYPE_SUBCOMMAND) continue;
          const sub = makeEntry([json.name, option.name, inner.name], inner.description, inner.options, {
            parent: json.name,
            group: option.name,
          });
          entries.push(sub);
          byPath.set(sub.path.join(' '), sub);
          entry.subcommands.push(sub);
        }
      }
    }
  }

  for (const entry of entries) {
    const aliases = new Set([entry.path.join(' ')]);
    if (entry.path.length === 1) aliases.add(entry.path[0]);
    for (const [alias, target] of Object.entries(EXTRA_ALIASES)) {
      if (target === entry.path.join(' ')) aliases.add(alias);
    }
    entry.aliases = [...aliases].filter((alias) => alias.length >= 2);
  }

  if (payload === commandPayload) cachedIndex = entries;
  return entries;
}

/** Test helper: rebuild the registry from the current command payload. */
export function resetCommandHelpIndex() {
  cachedIndex = null;
}

function normalize(text) {
  return ` ${String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

/** Longest matching command name wins, so "aotr value" beats "values". */
export function matchCommand(content, index = commandHelpIndex()) {
  const hay = normalize(content);
  if (!hay.trim()) return null;
  let best = null;
  for (const entry of index) {
    for (const alias of entry.aliases) {
      if (!hay.includes(` ${alias} `)) continue;
      if (!best || alias.length > best.alias.length) best = { entry, alias };
    }
  }
  return best?.entry || null;
}

/**
 * Returns `{ entry }` for a question about one command, `{ list: true }` for a
 * general "what commands are there", or null when the message is not a command
 * question at all.
 */
export function findCommandQuestion(content, { pinged = false } = {}) {
  const hay = normalize(content);
  if (!hay.trim()) return null;

  const entry = matchCommand(content);
  const asked = INTENTS.some((pattern) => pattern.test(hay));

  if (entry && (asked || pinged)) return { entry };
  if (!entry && /\b(?:what|how) (?:can|do) you do\b/.test(hay)) return { list: true };
  if (!entry && /\bcommands?\b/.test(hay) && /\b(what|which|list|all|see|show|any)\b/.test(hay)) {
    return { list: true };
  }
  return null;
}

/* ------------------------------------------------------------------ answers */

function optionLines(entry) {
  return entry.options
    .filter((option) => option.type !== TYPE_SUBCOMMAND && option.type !== TYPE_SUBCOMMAND_GROUP)
    .map((option) => {
      const required = option.required ? ' **(required)**' : '';
      const choices = option.choices?.length
        ? ` — one of ${option.choices.map((choice) => `\`${choice.name}\``).join(', ')}`
        : '';
      return `• \`${option.name}\`${required} — ${option.description || 'no description'}${choices}`;
    });
}

export function commandUsage(entry) {
  const parts = [`/${entry.path.join(' ')}`];
  for (const option of entry.options) {
    if (option.type === TYPE_SUBCOMMAND || option.type === TYPE_SUBCOMMAND_GROUP) continue;
    parts.push(option.required ? `<${option.name}>` : `[${option.name}]`);
  }
  return parts.join(' ');
}

export function commandHelpEmbed(entry) {
  const embed = new EmbedBuilder()
    .setColor(AOTR_COLOR)
    .setTitle(`📘 /${entry.path.join(' ')}`.slice(0, 256))
    .setDescription(
      [
        entry.description,
        '',
        '**How to use it**',
        `\`\`\`\n${commandUsage(entry)}\n\`\`\``,
      ].join('\n').slice(0, 4096),
    );

  const options = optionLines(entry);
  if (options.length) {
    embed.addFields({ name: 'Options', value: options.join('\n').slice(0, 1024), inline: false });
  }

  if (entry.subcommands.length) {
    const subs = entry.subcommands
      .slice(0, 12)
      .map((sub) => `• \`/${sub.path.join(' ')}\` — ${sub.description.slice(0, 90)}`);
    embed.addFields({ name: 'Subcommands', value: subs.join('\n').slice(0, 1024), inline: false });
  }

  if (entry.parent) {
    const parent = commandHelpIndex().find((candidate) => candidate.path.join(' ') === entry.parent);
    embed.addFields({
      name: 'Part of',
      value: `\`/${entry.parent}\`${parent ? ` — ${parent.description.slice(0, 160)}` : ''}`,
      inline: false,
    });
  }

  return embed.setFooter({
    text: `${config.publicUrl}/commands · /help lists every command`,
  });
}

const POPULAR = [
  ['help', 'every command in one list'],
  ['values', 'AOTR values and price checks'],
  ['builds', 'verified AOTR builds'],
  ['rank', 'your level card'],
  ['balance', 'wallet and net worth'],
  ['shop', 'roles, equipment and markets'],
  ['serverinfo', 'rules, roles and guidelines'],
  ['daily', 'your daily Titan Shards'],
];

export function commandListEmbed() {
  const total = commandPayload.length;
  return new EmbedBuilder()
    .setColor(AOTR_COLOR)
    .setTitle('📋 Bot commands')
    .setDescription(
      [
        `All **${total}** commands are slash commands. Type \`/\` in the message box and browse, or use \`/help\` for the full list.`,
        '',
        '**Start here**',
        ...POPULAR.map(([name, text]) => `• \`/${name}\` — ${text}`),
        '',
        `**Website:** ${config.publicUrl}`,
        `**Command list:** ${config.publicUrl}/commands`,
        '',
        '-# Ask about any command by name and I will show how to use it.',
      ].join('\n'),
    )
    .setFooter({ text: 'Slash commands only work inside the server' });
}

export function commandListPayload() {
  return { embeds: [commandListEmbed()], allowedMentions: { parse: [] } };
}

/* ---------------------------------------------------------------- cooldowns */

export function claimCommandHelpCooldown(guildId, userId, now = Date.now(), ignore = false) {
  if (ignore) return true;
  const key = `${guildId}:${userId}`;
  const last = cooldowns.get(key) || 0;
  if (now - last < COMMAND_HELP_COOLDOWN_MS) return false;
  cooldowns.set(key, now);
  if (cooldowns.size > 5000) {
    for (const [entry, timestamp] of cooldowns) {
      if (now - timestamp > COMMAND_HELP_COOLDOWN_MS) cooldowns.delete(entry);
    }
  }
  return true;
}

/** Test helper: forget every cooldown. */
export function resetCommandHelpCooldowns() {
  cooldowns.clear();
}
