import { EmbedBuilder, InteractionContextType, MessageFlags, PermissionsBitField, SlashCommandBuilder } from 'discord.js';
import { config } from '../lib/config.js';
import { getGuildSettings } from '../lib/store.js';
import { c, resolveLanguage } from '../lib/i18n.js';
import { logger } from '../lib/logger.js';
import { isBotOwner } from '../lib/owners.js';
import { getDb } from '../lib/db.js';
import { isDmCommand } from '../lib/dm.js';

const log = logger.child('commands');

export function slash(name, description) {
  const builder = new SlashCommandBuilder()
    .setName(name)
    .setDescription(description);
  // Economy and personal commands also work in a DM with the bot.
  if (isDmCommand(name)) builder.setContexts(InteractionContextType.Guild, InteractionContextType.BotDM);
  else builder.setContexts(InteractionContextType.Guild);
  return builder;
}

export function langOf(interaction) {
  if (!interaction.guildId) return 'en';
  return resolveLanguage(getGuildSettings(interaction.guildId).language);
}

export function embed({ title, description, color = config.colors.brand, fields = [], footer = null, thumbnail = null, image = null, author = null }) {
  const builder = new EmbedBuilder().setColor(color);
  if (author) builder.setAuthor({ name: String(author).slice(0, 256) });
  if (title) builder.setTitle(title.slice(0, 256));
  if (description) builder.setDescription(description.slice(0, 4096));
  if (fields.length) builder.addFields(fields.slice(0, 25));
  if (footer) builder.setFooter({ text: footer.slice(0, 2048) });
  if (thumbnail) builder.setThumbnail(thumbnail);
  if (image) builder.setImage(image);
  return builder;
}

export async function respond(interaction, payload) {
  const body = typeof payload === 'string' ? { content: payload } : payload;
  const ephemeral = body.ephemeral ?? false;
  const clean = { ...body };
  delete clean.ephemeral;
  if (ephemeral) clean.flags = MessageFlags.Ephemeral;

  if (interaction.deferred || interaction.replied) {
    if (interaction.deferred && !interaction.replied) return interaction.editReply(clean);
    return interaction.followUp(clean);
  }
  return interaction.reply(clean);
}

export async function respondError(interaction, message, lang = 'en') {
  return respond(interaction, { content: message || c(lang, 'error'), ephemeral: true });
}

export function truncateDiscord(text, limit = 2000) {
  const value = String(text || '');
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

export function formatList(values, empty = '—') {
  return values?.length ? values.join(', ') : empty;
}

export function timeLeft(timestampSeconds) {
  const diff = timestampSeconds - Math.floor(Date.now() / 1000);
  if (diff <= 0) return 'expired';
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  if (days > 0) return `${days}d ${hours}h`;
  const minutes = Math.floor((diff % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

export function canManageGuild(interaction) {
  if (interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) return true;
  return Boolean(interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild));
}

/**
 * Bot owners never wait. Every cooldown row for an owner is cleared before
 * their command runs, so no database cooldown can block them.
 */
function clearOwnerCooldowns(userId) {
  if (!userId || !isBotOwner(userId)) return;
  try {
    getDb().prepare('DELETE FROM rpg_cooldowns WHERE user_id = ?').run(String(userId));
  } catch {
    /* the table may not exist yet on a fresh database */
  }
}

/** Wrap execution so a thrown error never leaves an interaction hanging. */
export async function safeExecute(interaction, fn, lang = 'en') {
  clearOwnerCooldowns(interaction.user?.id);
  try {
    await fn();
  } catch (error) {
    log.error(`command /${interaction.commandName} failed:`, error);
    const message = c(lang, 'error');
    try {
      await respond(interaction, { content: message, ephemeral: true });
    } catch (replyError) {
      log.warn('could not deliver error message', replyError.message);
    }
  }
}
