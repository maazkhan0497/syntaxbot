/**
 * AFK notes: stored per guild/member, cleared when the member next speaks and
 * mentioned back to anyone who pings them. Kept out of the slash-command list
 * so it costs no command slot beyond /afk itself.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb } from './db.js';
import { config } from './config.js';

const MENTION_COOLDOWN_MS = 60_000;
const mentionNotedAt = new Map();

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

export function setAfk(guildId, userId, reason = 'AFK') {
  const text = String(reason || 'AFK').trim().slice(0, 200) || 'AFK';
  const createdAt = nowSeconds();
  getDb()
    .prepare(
      `INSERT INTO afk_status (guild_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET
         reason = excluded.reason, created_at = excluded.created_at`,
    )
    .run(String(guildId), String(userId), text, createdAt);
  return { reason: text, createdAt };
}

export function getAfk(guildId, userId) {
  return getDb()
    .prepare('SELECT * FROM afk_status WHERE guild_id = ? AND user_id = ?')
    .get(String(guildId), String(userId)) || null;
}

export function clearAfk(guildId, userId) {
  return getDb()
    .prepare('DELETE FROM afk_status WHERE guild_id = ? AND user_id = ?')
    .run(String(guildId), String(userId)).changes > 0;
}

/** Clear the author's own note; returns the stored note when one was removed. */
export async function clearAfkOnMessage(message) {
  if (!message.guild || message.author.bot) return null;
  const note = getAfk(message.guild.id, message.author.id);
  if (!note) return null;
  clearAfk(message.guild.id, message.author.id);
  const card = new EmbedBuilder()
    .setColor(config.colors.success)
    .setAuthor({ name: 'Welcome back', iconURL: message.author.displayAvatarURL?.({ size: 64 }) })
    .setDescription(`Your AFK note (**${note.reason}**) is cleared — ${message.author}, people will stop seeing it now.`)
    .setFooter({ text: `The note was set <t:${note.created_at}:R>` });
  await message
    .reply({
      embeds: [card],
      allowedMentions: { parse: [], repliedUser: false },
    })
    .catch(() => {});
  return note;
}

/** Answer the first AFK member mentioned in this message, at most once a minute. */
export async function replyToAfkMentions(message) {
  if (!message.guild || message.author.bot) return false;
  const mentioned = message.mentions?.users ? [...message.mentions.users.values()] : [];
  for (const user of mentioned) {
    if (user.bot || user.id === message.author.id) continue;
    const note = getAfk(message.guild.id, user.id);
    if (!note) continue;

    const key = `${message.guild.id}:${message.channelId}:${user.id}`;
    const now = Date.now();
    if ((mentionNotedAt.get(key) || 0) > now) continue;
    mentionNotedAt.set(key, now + MENTION_COOLDOWN_MS);
    if (mentionNotedAt.size > 5_000) {
      for (const [entry, expires] of mentionNotedAt) {
        if (expires <= now) mentionNotedAt.delete(entry);
      }
    }

    const card = new EmbedBuilder()
      .setColor(config.colors.brand)
      .setAuthor({ name: `${user.tag} is away`, iconURL: user.displayAvatarURL?.({ size: 64 }) })
      .setDescription(`> ${note.reason}`)
      .setFooter({ text: `AFK since <t:${note.created_at}:R> · they will see this when they next speak` });
    await message
      .reply({
        embeds: [card],
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => {});
    return true;
  }
  return false;
}
