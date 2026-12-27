/**
 * Boost announcement message.
 *
 * When a member starts boosting, the bot posts one embed in the configured
 * channel. The wording is stored per guild so `/boostmessage edit` can change
 * it later without a restart, and the template understands a few placeholders:
 *
 *   {user}   mentions the booster
 *   {name}   the booster's display name
 *   {server} the server name
 *   {count}  the server's current boost count
 */
import fs from 'node:fs';
import path from 'node:path';
import { AttachmentBuilder, EmbedBuilder, PermissionsBitField } from 'discord.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';

const log = logger.child('boost');

export const BOOST_MESSAGE_DEFAULTS = {
  title: 'New Boost 💜',
  description: [
    '💜 Ty {user} for the new boost!',
    '',
    '🎉 **You have gained**',
    '> ✨ Custom Role',
    '> 🎟️ Giveaway Requirement Bypass',
    '> ➕ Extra Entries on Giveaways',
    '> 🖼️ Image/GIF Perms',
    '',
    '🛠️ **Custom Role Tutorial**',
    'To customize your role, use:',
    '> `/br rename (name)`',
    '> `/br color (hex code)`',
    '> `/br icon (emoji/image link)`',
    '',
    '📌 Create your thread and start customizing your role!',
  ].join('\n'),
  color: '#ff73fa',
};

const DEFAULT_COLOR = BOOST_MESSAGE_DEFAULTS.color;

export function getBoostMessageSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO boost_messages (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, Math.floor(Date.now() / 1000));
  const row = db.prepare('SELECT * FROM boost_messages WHERE guild_id=?').get(guildId);
  return {
    ...row,
    title: row.title || BOOST_MESSAGE_DEFAULTS.title,
    description: row.description || BOOST_MESSAGE_DEFAULTS.description,
    color: row.color || DEFAULT_COLOR,
  };
}

const EDITABLE = new Set(['enabled', 'channel_id', 'title', 'description', 'color', 'thumbnail']);

export function updateBoostMessageSettings(guildId, patch) {
  const entries = Object.entries(patch).filter(([key, value]) => EDITABLE.has(key) && value !== undefined);
  if (!entries.length) return getBoostMessageSettings(guildId);
  getBoostMessageSettings(guildId);
  getDb()
    .prepare(`UPDATE boost_messages SET ${entries.map(([key]) => `${key}=?`).join(', ')}, updated_at=? WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), Math.floor(Date.now() / 1000), guildId);
  return getBoostMessageSettings(guildId);
}

/** '#ff73fa' -> 0xff73fa, falling back to the default pink. */
export function boostMessageColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
  return match ? Number.parseInt(match[1], 16) : Number.parseInt(DEFAULT_COLOR.slice(1), 16);
}

/** Replace the template placeholders for one member. */
export function renderBoostMessage(template, member) {
  return String(template || '')
    .replaceAll('{user}', member ? `<@${member.id}>` : 'a member')
    .replaceAll('{name}', member?.displayName || 'a member')
    .replaceAll('{server}', member?.guild?.name || 'this server')
    .replaceAll('{count}', String(member?.guild?.premiumSubscriptionCount ?? ''))
    .replaceAll('{level}', String(member?.guild?.premiumTier ?? 0));
}

export function renderBoostEmbed(settings, member) {
  const avatar = member?.displayAvatarURL?.({ size: 256 });
  const isBlox = member?.guild?.id === '1571249248761028638';
  const embed = new EmbedBuilder()
    .setColor(boostMessageColor(settings.color))
    .setTitle(renderBoostMessage(settings.title, member).slice(0, 256))
    .setDescription(renderBoostMessage(settings.description, member).slice(0, 4096));
  if (isBlox) {
    embed
      .setAuthor({ name: 'NEW SERVER BOOST!', ...(avatar ? { iconURL: avatar } : {}) })
      .setImage('attachment://blox-fruits-banner.jpg')
      .setFooter({ text: 'Boosts keep the seas alive • Thank you for supporting us!' })
      .setTimestamp();
    if (avatar) embed.setThumbnail(avatar);
  }
  const thumbnail = settings.thumbnail || avatar;
  if (!isBlox && thumbnail) embed.setThumbnail(thumbnail);
  return embed;
}

/** Post the boost announcement if this server has one configured. */
export async function sendBoostAnnouncement(member) {
  const guild = member?.guild;
  if (!guild) return null;
  const settings = getBoostMessageSettings(guild.id);
  if (!settings.enabled || !settings.channel_id) return null;

  const channel = await guild.channels.fetch(settings.channel_id).catch(() => null);
  if (!channel?.isTextBased()) {
    log.warn(`boost announcement channel ${settings.channel_id} is missing in ${guild.name}`);
    return null;
  }
  const me = guild.members.me;
  const allowed = channel.permissionsFor(me)?.has([
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.SendMessages,
    PermissionsBitField.Flags.EmbedLinks,
  ]);
  if (!allowed) {
    log.warn(`cannot post the boost announcement in ${guild.name}: missing View Channel, Send Messages or Embed Links`);
    return null;
  }
  const files = [];
  if (guild.id === '1571249248761028638') {
    const bannerPath = path.join(config.root, 'assets', 'boosters', 'blox-fruits-banner.jpg');
    if (fs.existsSync(bannerPath)) files.push(new AttachmentBuilder(bannerPath, { name: 'blox-fruits-banner.jpg' }));
  }
  return channel.send({
    embeds: [renderBoostEmbed(settings, member)],
    ...(files.length ? { files } : {}),
    allowedMentions: { users: [member.id], parse: [] },
  });
}
