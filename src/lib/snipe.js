/**
 * Snipe cache and the bare `snipe` text trigger, handled beside `g.m` instead
 * of being registered as a slash command so it does not use a command slot.
 */
import { EmbedBuilder } from 'discord.js';
import { enforceMessageCommandChannel } from './command-channel.js';

const MAX_PER_CHANNEL = 5;
const MAX_CHANNELS = 2_000;
const MAX_AGE_MS = 10 * 60 * 1000;
const SNIPE_PATTERN = /^snipe(?:\s+(\d{1,2}))?$/i;

/** channelId -> newest-first deleted messages. */
const cache = new Map();

function attachmentUrls(message) {
  const values = message.attachments?.values ? [...message.attachments.values()] : [];
  return values.slice(0, 5).map((item) => item.url).filter(Boolean);
}

export function recordDeletedMessage(message) {
  if (!message?.guild || !message.channelId || message.author?.bot) return;
  const content = String(message.content || '').trim();
  const attachments = attachmentUrls(message);
  if (!content && !attachments.length) return;

  const list = cache.get(message.channelId) || [];
  list.unshift({
    authorId: message.author?.id || null,
    authorName: message.author?.tag || message.author?.username || 'Unknown member',
    content: content.slice(0, 3_500),
    attachments,
    createdAt: Number(message.createdTimestamp) || Date.now(),
    deletedAt: Date.now(),
  });
  cache.set(message.channelId, list.slice(0, MAX_PER_CHANNEL));

  if (cache.size > MAX_CHANNELS) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

export function recordDeletedMessages(messages) {
  const values = messages?.values ? [...messages.values()] : [];
  values
    .sort((a, b) => (a.createdTimestamp || 0) - (b.createdTimestamp || 0))
    .forEach(recordDeletedMessage);
}

/** Newest-first snipes that are still inside the ten-minute window. */
export function recentSnipes(channelId, now = Date.now()) {
  const list = (cache.get(channelId) || []).filter((entry) => now - entry.deletedAt <= MAX_AGE_MS);
  if (!list.length) cache.delete(channelId);
  return list;
}

export function snipeEmbed(entry, position, total) {
  const description = entry.content || '*No text — attachments only.*';
  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setAuthor({ name: entry.authorName })
    .setDescription(description.slice(0, 4_000))
    .setFooter({ text: `Deleted <t:${Math.floor(entry.deletedAt / 1000)}:R> · snipe ${position}/${total}` });
  if (entry.attachments.length) {
    embed.addFields({
      name: `Attachment${entry.attachments.length === 1 ? '' : 's'}`,
      value: entry.attachments.map((url) => `[open](${url})`).join(' · ').slice(0, 1_024),
    });
  }
  return embed;
}

/** Reply to `snipe` or `snipe 2`; returns false when the message is not one. */
export async function handleSnipeMessage(message) {
  const match = SNIPE_PATTERN.exec(message.content.trim());
  if (!match) return false;
  if (!(await enforceMessageCommandChannel(message))) return true;

  const requested = Number(match[1] || 1);
  const snipes = recentSnipes(message.channelId);
  if (!snipes.length) {
    await message
      .reply({
        content: 'Nothing to snipe in this channel in the last 10 minutes.',
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => {});
    return true;
  }
  if (!Number.isFinite(requested) || requested < 1 || requested > snipes.length) {
    await message
      .reply({
        content: `There ${snipes.length === 1 ? 'is' : 'are'} only **${snipes.length}** snipe${snipes.length === 1 ? '' : 's'} cached here.`,
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => {});
    return true;
  }

  await message
    .reply({
      embeds: [snipeEmbed(snipes[requested - 1], requested, snipes.length)],
      allowedMentions: { parse: [], repliedUser: false },
    })
    .catch(() => {});
  return true;
}
