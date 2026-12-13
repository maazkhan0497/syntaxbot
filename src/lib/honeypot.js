/**
 * Honeypot trap channels.
 *
 * A honeypot is a channel that looks like ordinary chat but that staff never
 * write in. Any member without moderation permissions who posts there is a
 * spam bot, a self-bot or a compromised account, so the message is deleted and
 * the configured punishment runs; the catch is then posted to the staff log
 * channel with the honey pot artwork.
 */
import { AttachmentBuilder, ChannelType, EmbedBuilder, PermissionsBitField } from 'discord.js';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { config } from './config.js';
import { isBotOwner } from './owners.js';
import { jailMember } from './jail.js';
import { recordModerationAction } from './store.js';

const log = logger.child('honeypot');
const FLAGS = PermissionsBitField.Flags;
const now = () => Math.floor(Date.now() / 1000);

export const HONEYPOT_ACTIONS = ['timeout', 'kick', 'ban', 'jail', 'none'];
export const HONEYPOT_ACTION_LABELS = {
  timeout: 'Timeout',
  kick: 'Kick',
  ban: 'Ban',
  jail: 'Jail',
  none: 'Log only',
};
export const HONEYPOT_IMAGE = 'honeypot.png';
/** Soft violet, like the classic honeypot warning card. */
export const HONEYPOT_COLOR = 0x8b5cf6;
const imagePath = fileURLToPath(new URL('../../assets/honeypot.jpg', import.meta.url));

/**
 * The artwork ships as a JPEG on a white background. Key the white out once and
 * cache a PNG with a transparent background, so the pot sits on any embed color.
 */
async function cutoutPng() {
  const image = await loadImage(readFileSync(imagePath));
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const frame = ctx.getImageData(0, 0, image.width, image.height);
  const { data, width, height } = frame;

  // White pixels that touch the border are background; white highlights inside the pot stay.
  const white = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    if (min >= 236 && max - min <= 14) white[p] = 1;
  }
  const bg = new Uint8Array(width * height);
  const stack = [];
  const push = (p) => {
    if (white[p] && !bg[p]) {
      bg[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (y > 0) push(p - width);
    if (y < height - 1) push(p + width);
  }

  // One ring outside the pot is a light blend of white and orange; clear it too.
  const edge = new Uint8Array(bg);
  for (let p = 0; p < bg.length; p += 1) {
    if (!bg[p]) continue;
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) edge[p - 1] = 1;
    if (x < width - 1) edge[p + 1] = 1;
    if (y > 0) edge[p - width] = 1;
    if (y < height - 1) edge[p + width] = 1;
  }
  for (let p = 0; p < bg.length; p += 1) {
    if (!bg[p] && !edge[p]) continue;
    const i = p * 4;
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    if (min >= 224 && max - min <= 26) data[i + 3] = 0;
  }

  ctx.putImageData(frame, 0, 0);
  return canvas.encode('png');
}

let cutoutCache = null;

/** A fresh attachment for every send: an AttachmentBuilder cannot be reused. */
export async function honeypotImage() {
  try {
    if (!cutoutCache) cutoutCache = await cutoutPng();
    return new AttachmentBuilder(cutoutCache, { name: HONEYPOT_IMAGE, description: 'A pot of honey' });
  } catch (error) {
    log.warn(`honeypot artwork is unavailable: ${error.message}`);
    return null;
  }
}

/* ------------------------------------------------------------------ *\
 * Settings
 * ------------------------------------------------------------------ */

/** Read-only lookup used on the message path, so ordinary chat never writes. */
export function findHoneypotSettings(guildId) {
  return getDb().prepare('SELECT * FROM honeypot_settings WHERE guild_id = ?').get(guildId) || null;
}

export function getHoneypotSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO honeypot_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, now());
  return findHoneypotSettings(guildId);
}

const SETTING_COLUMNS = ['channel_id', 'log_channel_id', 'action', 'duration_minutes', 'enabled'];

export function updateHoneypotSettings(guildId, patch) {
  getHoneypotSettings(guildId);
  const entries = Object.entries(patch).filter(([key]) => SETTING_COLUMNS.includes(key));
  if (entries.length) {
    getDb()
      .prepare(`UPDATE honeypot_settings SET ${entries.map(([key]) => `${key} = ?`).join(', ')}, updated_at = ? WHERE guild_id = ?`)
      .run(...entries.map(([, value]) => value), now(), guildId);
  }
  return findHoneypotSettings(guildId);
}

/* ------------------------------------------------------------------ *\
 * Trap channel
 * ------------------------------------------------------------------ */

async function applyOverwrite(channel, target, overwrites) {
  if (!channel?.permissionOverwrites?.edit) return;
  await channel.permissionOverwrites.edit(target, overwrites).catch((error) => {
    log.warn(`could not set the honeypot permissions on ${channel.id}: ${error.message}`);
  });
}

/**
 * The trap only catches anyone if the target can see and use the channel, so it
 * is opened up to @everyone and looks like an ordinary chat channel.
 */
export async function ensureHoneypotChannel(guild, { channelId = null, name = 'general-chat', reason = 'Honeypot setup' } = {}) {
  const me = guild.members.me;
  let channel = channelId
    ? guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null)
    : null;
  let created = false;
  if (!channel) {
    if (!me?.permissions?.has?.(FLAGS.ManageChannels)) {
      throw new Error('I need Manage Channels to create the trap channel.');
    }
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      topic: 'Introduce yourself and say hi 👋',
      reason,
    });
    created = true;
  }

  await applyOverwrite(channel, guild.roles.everyone, {
    [FLAGS.ViewChannel]: true,
    [FLAGS.SendMessages]: true,
    [FLAGS.ReadMessageHistory]: true,
  });
  if (me) {
    await applyOverwrite(channel, me, {
      [FLAGS.ViewChannel]: true,
      [FLAGS.SendMessages]: true,
      [FLAGS.ManageMessages]: true,
      [FLAGS.ReadMessageHistory]: true,
    });
  }
  return { channel, created };
}

/* ------------------------------------------------------------------ *\
 * Catching
 * ------------------------------------------------------------------ */

/** Staff, the server owner, bot owners and bots are never trapped. */
export function isHoneypotExempt(member, guild) {
  if (!member) return false;
  if (member.user?.bot) return true;
  if (member.id === guild.ownerId) return true;
  if (isBotOwner(member.id)) return true;
  const permissions = member.permissions;
  return Boolean(
    permissions?.has?.(FLAGS.Administrator)
    || permissions?.has?.(FLAGS.ManageGuild)
    || permissions?.has?.(FLAGS.ManageMessages),
  );
}

function recordCatch({ guildId, userId, channelId, messageId, action, outcome }) {
  getDb()
    .prepare(`INSERT INTO honeypot_events (guild_id, user_id, channel_id, message_id, action, outcome, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(guildId, userId, channelId, messageId || null, action || 'none', outcome || '', now());
}

async function runAction(guild, member, settings, channelName) {
  const action = HONEYPOT_ACTIONS.includes(settings.action) ? settings.action : 'timeout';
  const reason = `Honeypot: posted in #${channelName || 'the trap channel'}`;
  const moderatorId = guild.members.me?.id || 'honeypot';

  if (action === 'none') return { action, outcome: 'message deleted, no further action' };

  if (action === 'timeout') {
    const minutes = Math.max(1, Math.min(40320, Number(settings.duration_minutes) || 60));
    await member.timeout(minutes * 60_000, reason);
    recordModerationAction({ guildId: guild.id, userId: member.id, moderatorId, action: 'timed_out' });
    return { action, outcome: `timed out for ${minutes} minute(s)` };
  }

  if (action === 'kick') {
    await member.kick(reason);
    recordModerationAction({ guildId: guild.id, userId: member.id, moderatorId, action: 'kicked' });
    return { action, outcome: 'kicked from the server' };
  }

  if (action === 'ban') {
    await member.ban({ reason, deleteMessageSeconds: 3600 });
    recordModerationAction({ guildId: guild.id, userId: member.id, moderatorId, action: 'banned' });
    return { action, outcome: 'banned, and their last hour of messages removed' };
  }

  const result = await jailMember(guild, member, { moderatorId, reason });
  return {
    action,
    outcome: result.already ? 'was already jailed' : `jailed with ${result.removed} role(s) removed`,
  };
}

async function postCatch(guild, settings, { member, message, action, outcome }) {
  if (!settings.log_channel_id) return;
  const channel = guild.channels.cache.get(settings.log_channel_id);
  if (!channel?.send) return;

  const image = await honeypotImage();
  const author = message.author;
  const stats = honeypotStats(guild.id);
  const embed = new EmbedBuilder()
    .setColor(config.colors.danger)
    .setAuthor({ name: '🍯 Honeypot triggered' })
    .setDescription(`${member ? member.toString() : `<@${author.id}>`} posted in <#${message.channelId}>.\nDon't send messages in this channel.`)
    .addFields(
      {
        name: 'Account',
        value: `${author.tag || author.username || author.id}\n\`${author.id}\`${author.createdAt ? `\nCreated <t:${Math.floor(author.createdTimestamp / 1000)}:R>` : ''}`,
        inline: true,
      },
      { name: 'Action', value: `${HONEYPOT_ACTION_LABELS[action] || action}\n${outcome}`, inline: true },
      { name: 'Kicks', value: String(stats.total), inline: true },
      { name: 'Message', value: (message.content || '').trim().slice(0, 900) || '— (no text: attachment or embed only)' },
    )
    .setFooter({ text: 'Run /honeypot off to disarm the trap' });
  if (image) embed.setImage(`attachment://${HONEYPOT_IMAGE}`);

  await channel
    .send({ embeds: [embed], files: image ? [image] : [], allowedMentions: { parse: [] } })
    .catch((error) => log.warn(`could not post a honeypot catch: ${error.message}`));
}

/**
 * Handles a message in the trap channel. Returns true when this module owned
 * the message, so the caller stops before learning from it or answering it.
 */
export async function handleHoneypotMessage(message) {
  const settings = message.guild ? findHoneypotSettings(message.guild.id) : null;
  if (!settings?.channel_id || !settings.enabled) return false;
  if (message.channelId !== settings.channel_id) return false;

  const guild = message.guild;
  const member = message.member || await guild.members.fetch(message.author.id).catch(() => null);
  if (isHoneypotExempt(member, guild)) return false;

  await message.delete().catch((error) => log.warn(`could not delete a honeypot message: ${error.message}`));

  let result;
  try {
    result = await runAction(guild, member, settings, message.channel?.name);
  } catch (error) {
    log.warn(`honeypot action failed for ${message.author.id}: ${error.message}`);
    result = {
      action: HONEYPOT_ACTIONS.includes(settings.action) ? settings.action : 'timeout',
      outcome: `failed: ${error.message || 'Discord rejected the action'}`,
    };
  }

  recordCatch({
    guildId: guild.id,
    userId: message.author.id,
    channelId: message.channelId,
    messageId: message.id,
    action: result.action,
    outcome: result.outcome,
  });
  await postCatch(guild, settings, { member, message, ...result });
  return true;
}

/* ------------------------------------------------------------------ *\
 * Trap button (honeypot button in the warning embed)
 * ------------------------------------------------------------------ */

/**
 * Handles a click on the honeypot trap button. Returns true when this module
 * owned the interaction, so the caller stops before other handlers run.
 */
export async function handleHoneypotComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  if (!String(interaction.customId || '').startsWith('honeypot:')) return false;

  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({ content: 'This only works in a server.', ephemeral: true }).catch(() => {});
    return true;
  }
  const settings = findHoneypotSettings(guild.id);
  if (!settings?.channel_id || !settings.enabled) {
    await interaction.reply({ content: 'This honeypot is not armed.', ephemeral: true }).catch(() => {});
    return true;
  }
  const member = interaction.member || await guild.members.fetch(interaction.user.id).catch(() => null);
  if (isHoneypotExempt(member, guild)) {
    await interaction.reply({ content: 'You are exempt from the honeypot.', ephemeral: true }).catch(() => {});
    return true;
  }

  await interaction.deferReply({ ephemeral: true }).catch(() => {});

  let result;
  try {
    const channelName = guild.channels.cache.get(settings.channel_id)?.name;
    result = await runAction(guild, member, settings, channelName);
  } catch (error) {
    log.warn(`honeypot button action failed for ${interaction.user.id}: ${error.message}`);
    result = {
      action: HONEYPOT_ACTIONS.includes(settings.action) ? settings.action : 'timeout',
      outcome: `failed: ${error.message || 'Discord rejected the action'}`,
    };
  }

  recordCatch({
    guildId: guild.id,
    userId: interaction.user.id,
    channelId: settings.channel_id,
    messageId: null,
    action: result.action,
    outcome: result.outcome,
  });

  const fakeMessage = {
    author: interaction.user,
    channelId: settings.channel_id,
    content: '(clicked the honeypot button)',
    id: interaction.id,
    createdTimestamp: Date.now(),
  };
  await postCatch(guild, settings, { member, message: fakeMessage, ...result });

  const image = await honeypotImage();
  const embed = new EmbedBuilder()
    .setColor(HONEYPOT_COLOR)
    .setTitle('🍯 Honeypot')
    .setDescription(`You triggered the honeypot.\n**${HONEYPOT_ACTION_LABELS[result.action] || result.action}** — ${result.outcome}`)
    .setFooter({ text: "Don't click trap buttons" });
  if (image) embed.setThumbnail(`attachment://${HONEYPOT_IMAGE}`);
  await interaction.editReply({ embeds: [embed], files: image ? [image] : [] }).catch(() => {});
  return true;
}

/* ------------------------------------------------------------------ *\
 * Statistics
 * ------------------------------------------------------------------ */

export function honeypotStats(guildId, days = 7) {
  const db = getDb();
  const since = now() - days * 86_400;
  return {
    days,
    count: db.prepare('SELECT COUNT(*) AS c FROM honeypot_events WHERE guild_id = ? AND created_at >= ?').get(guildId, since).c,
    total: db.prepare('SELECT COUNT(*) AS c FROM honeypot_events WHERE guild_id = ?').get(guildId).c,
    recent: db.prepare('SELECT * FROM honeypot_events WHERE guild_id = ? ORDER BY created_at DESC LIMIT 5').all(guildId),
  };
}
