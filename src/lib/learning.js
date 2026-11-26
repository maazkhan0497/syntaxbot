import { ChannelType } from 'discord.js';
import {
  addImage,
  bumpStat,
  clearChannelMarkov,
  countMarkovRows,
  listChannelMessageContents,
  effectiveChannelConfig,
  getGuildSettings,
  insertMessage,
  listFilters,
  pruneChannelMessages,
  pruneImages,
  pruneMarkov,
  upsertChannelSettings,
} from './store.js';
import { containsFilteredWord, isLowValue, normalizeContent } from './filters.js';
import { markDirty, learnText } from './markov.js';
import { isImageAttachment, attachmentUrl } from './media.js';
import { cacheImageSoon, deleteCachedImages } from './imagecache.js';
import { logger } from './logger.js';

const log = logger.child('learning');

const LEARN_MIN_LENGTH = 4;
const PRUNE_EVERY = 250;
const insertCounters = new Map();

/** Should this channel's messages be read? Respects channel-level opt-outs. */
export async function channelIsReadable(channel) {
  if (!channel || !channel.guild) return false;
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread].includes(channel.type)) {
    return false;
  }
  const me = channel.guild.members.me;
  if (!me) return false;
  const perms = channel.permissionsFor(me);
  if (!perms?.has('ViewChannel') || !perms?.has('ReadMessageHistory')) return false;

  const effective = effectiveChannelConfig(channel.guild.id, channel.id);
  if (!effective.guild.read_enabled) return false;
  if (!effective.readEnabled) return false;
  return true;
}

/**
 * Learn from one Discord message. Returns true when something was stored.
 * Bot messages, commands, empty/noise messages and filtered content are ignored.
 */
export async function learnMessage(message) {
  if (!message.guild || message.author?.bot || message.system) return false;
  if (message.webhookId) return false;
  if (!message.content) return false;

  const guildId = message.guild.id;
  const settings = getGuildSettings(guildId);
  if (!settings.read_enabled) return false;

  const channelConfig = effectiveChannelConfig(guildId, message.channel.id);
  if (!channelConfig.readEnabled) return false;

  const raw = message.content.trim();
  if (raw.length < LEARN_MIN_LENGTH) return false;

  // Commands are never learned (ours or other bots'). An empty custom prefix
  // must not match every message, so only test it when one is configured.
  if (
    (settings.prefix && raw.startsWith(settings.prefix)) ||
    raw.startsWith('/') ||
    raw.startsWith('!') ||
    raw.startsWith('.')
  ) {
    return false;
  }

  const text = normalizeContent(raw, { keepLinks: false });
  if (!text || text.length < LEARN_MIN_LENGTH) return false;
  if (isLowValue(text)) return false;
  if (containsFilteredWord(text, listFilters(guildId))) return false;
  // Pure mention replies with no content are already stripped to empty, double check.
  if (!/[\p{L}\p{N}]/u.test(text)) return false;

  const inserted = insertMessage({
    id: message.id,
    guildId,
    channelId: message.channel.id,
    authorId: message.author.id,
    content: text,
    createdAt: Math.floor(message.createdTimestamp / 1000),
  });
  // Already learned (re-run backfill, duplicate gateway event): adding the same
  // transitions again would skew the chain and inflate the stats.
  if (!inserted) return false;
  learnText(guildId, message.channel.id, text);
  bumpStat(guildId, 'learned');

  // Collect image attachments so meme commands have material later.
  for (const attachment of message.attachments.values()) {
    if (!isImageAttachment(attachment)) continue;
    if (attachment.size && attachment.size > 8 * 1024 * 1024) continue;
    const url = attachmentUrl(attachment);
    addImage({
      guildId,
      url,
      channelId: message.channel.id,
      authorId: message.author.id,
    });
    // Signed CDN links expire; keep a local copy while the link still works.
    cacheImageSoon(guildId, url);
  }

  const key = `${guildId}:${message.channel.id}`;
  const counter = (insertCounters.get(key) || 0) + 1;
  insertCounters.set(key, counter);
  if (counter >= PRUNE_EVERY) {
    insertCounters.set(key, 0);
    pruneChannelMessages(guildId, message.channel.id, 5000);
    pruneMarkov(guildId, message.channel.id);
    if (Math.random() < 0.2) deleteCachedImages(pruneImages(guildId, 3000));
  }

  return true;
}

/**
 * Make sure a channel is registered for reading, creating a row when the guild
 * has defaulted it off. Used by /read and the setup wizard.
 */
export function enableChannel(channel) {
  if (!channel?.guild) return null;
  return upsertChannelSettings(channel.guild.id, channel.id, { read_enabled: 1 });
}

export function disableChannel(channel) {
  if (!channel?.guild) return null;
  return upsertChannelSettings(channel.guild.id, channel.id, { read_enabled: 0 });
}

export function corpusIsEmpty(guildId, channelId) {
  if (channelId) return countMarkovRows(guildId, channelId) === 0;
  return false;
}

/**
 * Rebuild channel chains from the messages that are still stored. Markov counts
 * are per channel and not per author, so deleting one member's messages means
 * replaying what remains — otherwise their words stay in generated output.
 */
export async function rebuildChannelChains(guildId, channelIds) {
  let replayed = 0;
  for (const channelId of channelIds || []) {
    const rows = listChannelMessageContents(guildId, channelId);
    clearChannelMarkov(guildId, channelId);
    for (const row of rows) learnText(guildId, channelId, row.content);
    markDirty(guildId, channelId);
    replayed += rows.length;
  }
  return replayed;
}

/** Backfill recent messages when an admin asks the bot to start reading. */
export async function backfillChannel(channel, limit = 200) {
  if (!channel || !channel.readable || !channel.messages) return 0;
  let learned = 0;
  let before;
  try {
    for (let page = 0; page < Math.ceil(limit / 100); page += 1) {
      const messages = await channel.messages.fetch({ limit: Math.min(100, limit - learned), before });
      if (!messages.size) break;
      for (const message of messages.values()) {
        if (await learnMessage(message)) learned += 1;
        before = message.id;
      }
    }
  } catch (error) {
    log.warn(`backfill failed for #${channel.name}: ${error.message}`);
  }
  markDirty(channel.guild.id, channel.id);
  return learned;
}
