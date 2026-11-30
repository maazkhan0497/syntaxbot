/**
 * UwU Lock: forces a member to speak in UwU for a limited time.
 *
 * The lock itself is one row per member in `uwu_locks`. Rewriting has to keep
 * the member's own name and avatar, so the original message is deleted and
 * reposted through a channel webhook; that needs Manage Webhooks and Manage
 * Messages, and without them the lock simply cannot rewrite anything.
 */
import { AttachmentBuilder, PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { isBotOwner, isPrimaryOwner } from './owners.js';
import { lispify, shakeify } from './text-effects.js';

/** A lock can last at most a year, so a typo cannot lock someone forever. */
export const MAX_LOCK_SECONDS = 365 * 24 * 60 * 60;
export const WEBHOOK_NAME = 'UwU Lock';
const MAX_FILES = 5;
const MAX_FILE_BYTES = 7 * 1024 * 1024;

// ---------------------------------------------------------------- transform

// Anything that must survive untouched: code, links, mentions, custom emoji.
const PROTECTED = /(```[\s\S]*?```|`[^`\n]*`|<a?:\w+:\d+>|<@!?\d+>|<@&\d+>|<#\d+>|<t:\d+(?::[tTdDfFR])?>|https?:\/\/\S+)/g;

const WORD_REPLACEMENTS = [
  [/\byou're\b/gi, "chu'we"],
  [/\byour\b/gi, 'chuw'],
  [/\byou\b/gi, 'chu'],
  [/\bhello\b/gi, 'hewwo'],
  [/\bhi\b/gi, 'hai'],
  [/\bare\b/gi, 'awe'],
  [/\blove\b/gi, 'wuv'],
  [/\bplease\b/gi, 'pwease'],
  [/\bsorry\b/gi, 'sowwy'],
  [/\bthanks\b/gi, 'thankies'],
  [/\bwhat\b/gi, 'wut'],
  [/\bthis\b/gi, 'dis'],
  [/\bthe\b/gi, 'da'],
];

const SUFFIXES = [' >w<', ' uwu', ' owo', ' ^w^'];

function keepCase(original, replacement) {
  return /^[A-Z]/.test(original) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
}

function stutter(text, random) {
  const match = /^([A-Za-z])(\S*)/.exec(text);
  if (!match || random() > 0.75) return text;
  // "Hello" -> "H-hewwo": the repeated letter is lowercase.
  return `${match[1]}-${text[0].toLowerCase()}${text.slice(1)}`;
}

/** Turn one line of text into UwU. `random` is injected so tests are stable. */
export function uwuify(text, random = Math.random) {
  const source = String(text ?? '');
  if (!source.trim()) return source;

  const held = [];
  const masked = source.replace(PROTECTED, (token) => {
    held.push(token);
    return `\u0000${held.length - 1}\u0000`;
  });

  let out = masked;
  for (const [pattern, replacement] of WORD_REPLACEMENTS) {
    out = out.replace(pattern, (match) => keepCase(match, replacement));
  }
  // The classic swaps: r/l become w, and n before a vowel grows a y.
  out = out.replace(/[rl]/g, 'w').replace(/[RL]/g, 'W');
  out = out.replace(/n([aeiou])/g, 'ny$1').replace(/N([aeiou])/g, 'Ny$1');

  out = stutter(out, random);
  // Keep the suffix from landing after nothing at all.
  if (random() < 0.6 && out.trim()) out += SUFFIXES[Math.floor(random() * SUFFIXES.length) % SUFFIXES.length];

  out = out.replace(/\u0000(\d+)\u0000/g, (_, index) => held[Number(index)] ?? '');
  return out.length > 2000 ? `${out.slice(0, 1999)}…` : out;
}

// ------------------------------------------------------------------- locks

function nowSeconds(now = Date.now()) {
  return Math.floor(now / 1000);
}

/** Store (or extend) a lock. Returns the expiry as a unix timestamp. */
export function lockMember(guildId, userId, seconds, lockedBy, now = Date.now(), style = 'uwu') {
  const duration = Math.floor(Number(seconds) || 0);
  if (!duration || duration < 1) throw new Error('A lock needs a duration of at least one second.');
  if (duration > MAX_LOCK_SECONDS) throw new Error('That lock is longer than the one-year maximum.');
  const expiresAt = nowSeconds(now) + duration;
  getDb()
    .prepare(
      `INSERT INTO uwu_locks (guild_id, user_id, expires_at, locked_by, created_at, style)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(guild_id, user_id) DO UPDATE SET
         expires_at = excluded.expires_at,
         locked_by = excluded.locked_by,
         created_at = excluded.created_at,
         style = excluded.style`,
    )
    .run(String(guildId), String(userId), expiresAt, String(lockedBy || ''), nowSeconds(now), String(style || 'uwu'));
  return expiresAt;
}

/** The active lock for one member, or null when they are free. */
export function getLock(guildId, userId, now = Date.now()) {
  const row = getDb()
    .prepare('SELECT * FROM uwu_locks WHERE guild_id = ? AND user_id = ?')
    .get(String(guildId), String(userId));
  if (!row) return null;
  if (row.expires_at <= nowSeconds(now)) {
    getDb().prepare('DELETE FROM uwu_locks WHERE guild_id = ? AND user_id = ?').run(String(guildId), String(userId));
    return null;
  }
  return { ...row, remaining: row.expires_at - nowSeconds(now) };
}

export function isLocked(guildId, userId, now = Date.now()) {
  return Boolean(getLock(guildId, userId, now));
}

/** Every unexpired lock in a guild, longest left first. Optionally one style. */
export function listLocks(guildId, now = Date.now(), style = null) {
  getDb()
    .prepare('DELETE FROM uwu_locks WHERE guild_id = ? AND expires_at <= ?')
    .run(String(guildId), nowSeconds(now));
  const rows = style
    ? getDb().prepare('SELECT * FROM uwu_locks WHERE guild_id = ? AND style = ? ORDER BY expires_at DESC').all(String(guildId), String(style))
    : getDb().prepare('SELECT * FROM uwu_locks WHERE guild_id = ? ORDER BY expires_at DESC').all(String(guildId));
  return rows.map((row) => ({ ...row, remaining: row.expires_at - nowSeconds(now) }));
}

export function unlockMember(guildId, userId) {
  return getDb()
    .prepare('DELETE FROM uwu_locks WHERE guild_id = ? AND user_id = ?')
    .run(String(guildId), String(userId)).changes > 0;
}

export function unlockAll(guildId) {
  return getDb().prepare('DELETE FROM uwu_locks WHERE guild_id = ?').run(String(guildId)).changes;
}

/** "2d 3h 15m" — for command replies. */
export function humanDuration(totalSeconds) {
  let left = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(left / 86400);
  left %= 86400;
  const hours = Math.floor(left / 3600);
  left %= 3600;
  const minutes = Math.floor(left / 60);
  const seconds = left % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds) parts.push(`${seconds}s`);
  return parts.length ? parts.join(' ') : '0s';
}

/**
 * Who may lock or unlock whom.
 *
 * - A bot owner may always lock and unlock themselves.
 * - Only the main owner (BOT_OWNER_IDS) may lock or unlock another bot owner,
 *   so added owners cannot turn the lock on each other.
 *
 * Returns an error message, or null when the action is allowed.
 */
export function lockTargetError(actorId, targetId, { isOwner = isBotOwner, isPrimary = isPrimaryOwner } = {}) {
  if (String(actorId) === String(targetId)) return null;
  if (isOwner(targetId) && !isPrimary(actorId)) {
    return 'Only the main bot owner can lock or unlock another bot owner.';
  }
  return null;
}

// ---------------------------------------------------------------- rewriting

// One webhook per channel, reused so the channel does not fill with them.
const webhooks = new Map();

async function channelWebhook(channel) {
  const cached = webhooks.get(channel.id);
  if (cached) return cached;
  const hooks = await channel.fetchWebhooks();
  let hook = hooks.find((entry) => entry.owner?.id === channel.client.user.id && entry.name === WEBHOOK_NAME);
  if (!hook) {
    hook = await channel.createWebhook({ name: WEBHOOK_NAME, reason: 'UwU Lock rewrites locked members’ messages' });
  }
  webhooks.set(channel.id, hook);
  return hook;
}

async function downloadAttachments(message) {
  if (!message.attachments.size) return [];
  if (message.attachments.size > MAX_FILES) return null;
  const files = [];
  for (const attachment of message.attachments.values()) {
    if (attachment.size > MAX_FILE_BYTES) return null;
    const response = await fetch(attachment.url).catch(() => null);
    if (!response?.ok) return null;
    files.push(new AttachmentBuilder(Buffer.from(await response.arrayBuffer()), { name: attachment.name }));
  }
  return files;
}

/**
 * Rewrite a locked member's message, if they are locked and the channel allows
 * it. Returns true when the message was replaced, false when it was left alone
 * (not locked, no permission, or content that cannot be reproduced safely).
 */
export async function applyUwuRewrite(message) {
  if (!message.guild || !message.author || message.author.bot || message.system) return false;
  const lock = getLock(message.guild.id, message.author.id);
  if (!lock) return false;
  if (message.stickers?.size || message.poll) return false;

  const transform = lock.style === 'lisp' ? lispify : lock.style === 'shake' ? shakeify : uwuify;
  const text = transform(message.content);
  if (!text.trim()) return false;

  const me = message.guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageWebhooks)) return false;
  if (!me.permissions.has(PermissionsBitField.Flags.ManageMessages)) return false;

  const files = await downloadAttachments(message);
  if (files === null) return false;

  const hook = await channelWebhook(message.channel).catch(() => null);
  if (!hook) return false;

  const sent = await hook
    .send({
      content: text,
      username: String(message.member?.displayName || message.author.username).slice(0, 80),
      avatarURL: message.author.displayAvatarURL({ extension: 'png', size: 128 }),
      files,
      allowedMentions: { parse: [] },
    })
    .catch(() => null);
  if (!sent) {
    webhooks.delete(message.channel.id);
    return false;
  }
  try {
    await message.delete();
  } catch {
    // The rewrite is already posted, so a failed delete would double the
    // message. Remove the rewrite instead and leave the original alone.
    await sent.delete().catch(() => {});
    return false;
  }
  return true;
}
