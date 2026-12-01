/**
 * Server-wide channel visibility.
 *
 * Every category and channel is made visible to @everyone, except the Logs,
 * Staff Central and Applications areas (a matching category hides all of its
 * children too) and the jail cell the bot manages. Only the @everyone overwrite
 * is edited, so staff-role and member-specific overwrites stay exactly as they
 * are, and the Jail role keeps the denies that `jail` set up.
 *
 * The first run after startup applies the layout once per guild. Typing
 * `syncperms` (bot owner, Manage Channels or Administrator) runs it again.
 */
import { ChannelType, PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';
import { getJailSettings } from './jail.js';

const log = logger.child('visibility');
const VIEW = PermissionsBitField.Flags.ViewChannel;
const MANAGE_CHANNELS = PermissionsBitField.Flags.ManageChannels;
const ADMIN = PermissionsBitField.Flags.Administrator;
const SYNC_KEY = 'channel_visibility_v2';
const COMMAND_PATTERN = /^(?:syncperms|fixperms|syncpermissions)$/i;

/** Category names that stay hidden from @everyone. */
const PRIVATE_PATTERNS = [/\blogs?\b/i, /staff\s*central/i, /\bapplications?\b/i];

export function isPrivateAreaName(name) {
  const text = String(name || '');
  return PRIVATE_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Pure planning step: which channels should be visible to @everyone.
 * `categories` and `channels` are `{ id, name, parentId? }` objects.
 */
export function planChannelVisibility({ categories = [], channels = [], jailChannelId = null } = {}) {
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  return channels
    .filter((channel) => channel.id !== jailChannelId)
    .map((channel) => {
      const parentName = channel.parentId ? categoryNames.get(channel.parentId) || '' : '';
      const hidden = isPrivateAreaName(channel.name) || isPrivateAreaName(parentName);
      return { id: channel.id, name: channel.name, hidden };
    });
}

/** Apply the plan to a guild. Returns counts and the names that stayed hidden. */
export async function syncChannelVisibility(guild) {
  const results = { checked: 0, updated: 0, hidden: 0, visible: 0, failed: 0, hiddenNames: [] };
  const everyone = guild.roles.everyone;
  const jail = getJailSettings(guild.id);
  const all = [...guild.channels.cache.values()];
  const categories = all.filter((channel) => channel.type === ChannelType.GuildCategory);
  const plan = planChannelVisibility({ categories, channels: all, jailChannelId: jail?.channel_id || null });

  for (const item of plan) {
    const target = guild.channels.cache.get(item.id);
    if (!target) continue;
    // Threads live in the channel cache but inherit their parent's overwrites.
    if (target.isThread?.()) continue;
    results.checked += 1;
    if (item.hidden) {
      results.hidden += 1;
      results.hiddenNames.push(item.name);
    } else {
      results.visible += 1;
    }

    const overwrite = target.permissionOverwrites?.cache?.get(everyone.id);
    const allows = Boolean(overwrite?.allow?.has?.(VIEW));
    const denies = Boolean(overwrite?.deny?.has?.(VIEW));
    if (item.hidden ? denies : allows) continue;

    try {
      await target.permissionOverwrites.edit(everyone, { ViewChannel: !item.hidden });
      results.updated += 1;
    } catch (error) {
      results.failed += 1;
      log.warn(`could not set visibility on ${target.name} (${target.id}): ${error.message}`);
    }
  }

  log.info(
    `visibility sync in ${guild.name}: ${results.checked} checked, ${results.updated} updated, ` +
      `${results.hidden} hidden, ${results.failed} failed`,
  );
  return results;
}

/** Runs the sync once per guild; later boots leave the layout alone. */
export async function syncChannelVisibilityOnce(guild) {
  const key = `${SYNC_KEY}:${guild.id}`;
  const done = getDb().prepare('SELECT value FROM meta WHERE key=?').get(key);
  if (done) return null;
  if (!guild.members.me?.permissions?.has?.(MANAGE_CHANNELS)) {
    log.warn(`cannot sync channel visibility in ${guild.name}: I need Manage Channels`);
    return null;
  }
  const result = await syncChannelVisibility(guild);
  getDb()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, String(Date.now()));
  return result;
}

function summary(result) {
  const hidden = result.hiddenNames.length
    ? `\n🔒 Hidden from @everyone: ${result.hiddenNames.map((name) => `\`${name}\``).join(', ')}`
    : '\n🔒 Nothing matched Logs, Staff Central or Applications.';
  return (
    `✅ Checked **${result.checked}** categories and channels — **${result.updated}** updated, ` +
    `**${result.visible}** visible, **${result.hidden}** hidden, **${result.failed}** failed.` +
    `${hidden}\nThe jail cell and the Jail role's denies were left untouched.`
  );
}

/** Handles the bare `syncperms` / `fixperms` / `syncpermissions` trigger. */
export async function handlePermissionMessage(message) {
  if (!message.guild || message.author.bot) return false;
  if (!COMMAND_PATTERN.test(message.content.trim())) return false;

  const member = message.member;
  const allowed =
    isBotOwner(message.author.id) ||
    Boolean(member?.permissions?.has?.(MANAGE_CHANNELS)) ||
    Boolean(member?.permissions?.has?.(ADMIN));
  if (!allowed) return false;

  try {
    const result = await syncChannelVisibility(message.guild);
    await message
      .reply({ content: summary(result).slice(0, 1900), allowedMentions: { parse: [] } })
      .catch(() => {});
  } catch (error) {
    log.error(`syncperms failed in ${message.guild.id}`, error);
    await message
      .reply({ content: `Could not sync permissions: ${error.message || 'Discord rejected the change.'}`, allowedMentions: { parse: [] } })
      .catch(() => {});
  }
  return true;
}

export const __testing = { isPrivateAreaName, planChannelVisibility };
