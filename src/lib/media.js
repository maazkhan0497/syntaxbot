import { addImage, randomImage, removeImage, setImageLocalPath } from './store.js';
import { loadImageFromBuffer, loadImageSafe } from '../render/draw.js';
import { cacheImageSoon, deleteCachedImage, ensureCached, readCachedImage } from './imagecache.js';
import { logger } from './logger.js';
import { channelReadable } from './permissions.js';

const log = logger.child('media');

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)(\?|$)/i;

export function isImageAttachment(attachment) {
  if (!attachment) return false;
  const type = attachment.contentType || '';
  if (type.startsWith('image/')) return true;
  return IMAGE_EXT.test(attachment.url || attachment.name || '');
}

/** Normalize an interaction attachment into the shape renderers expect. */
export function attachmentUrl(attachment) {
  return attachment?.url || attachment?.proxyURL || null;
}

export function avatarUrl(user, size = 512) {
  if (!user) return null;
  const url = user.displayAvatarURL?.({ extension: 'png', size }) || user.avatarURL?.({ size });
  return url || null;
}

/** Try to load an image from a URL, returning null when it cannot be used. */
export async function loadImageOrNull(url) {
  if (!url) return null;
  return loadImageSafe(url);
}

const PICK_ATTEMPTS = 6;

/**
 * Load one stored image row. Prefers the local cache copy; when that is missing
 * it tries the (possibly expired) CDN link once, caches the bytes on success,
 * and drops the row when the link is permanently dead.
 */
async function loadStoredImage(guildId, row) {
  if (row.local_path) {
    const buffer = await readCachedImage(row.local_path);
    const image = buffer ? await loadImageFromBuffer(buffer) : null;
    if (image) return image;
    // Cache file vanished or is corrupt: forget it and fall back to the URL.
    await deleteCachedImage(row.local_path);
    setImageLocalPath(guildId, row.url, null);
  }

  const result = await ensureCached(guildId, row.url);
  if (result.name) {
    const buffer = await readCachedImage(result.name);
    const image = buffer ? await loadImageFromBuffer(buffer) : null;
    if (image) return image;
    await deleteCachedImage(result.name);
    setImageLocalPath(guildId, row.url, null);
  }

  // Expired signatures and deleted attachments will never work again. Remove
  // the row so every meme does not retry the same dead link.
  if (result.permanent) {
    removeImage(guildId, row.url);
  }
  return null;
}

/**
 * Pick a picture from images previously collected in this guild/channel.
 * Returns the loaded image plus the URL, or null when there is nothing usable.
 */
export async function pickStoredImage(guildId, channelId = null) {
  for (let attempt = 0; attempt < PICK_ATTEMPTS; attempt += 1) {
    const row = randomImage(guildId, attempt === 0 ? channelId : null);
    if (!row) return null;
    try {
      const image = await loadStoredImage(guildId, row);
      if (image) return { image, url: row.url };
    } catch (error) {
      log.warn(`stored image skipped: ${error.message}`);
    }
  }
  return null;
}

/** Collect image attachments from a channel's recent history into the pool. */
export async function collectChannelImages(channel, limit = 50) {
  if (!channel || !channelReadable(channel)) return 0;
  let collected = 0;
  try {
    const messages = await channel.messages.fetch({ limit: Math.min(100, limit) });
    for (const message of messages.values()) {
      for (const attachment of message.attachments.values()) {
        if (!isImageAttachment(attachment)) continue;
        if (attachment.size && attachment.size > 8 * 1024 * 1024) continue;
        const url = attachmentUrl(attachment);
        addImage({
          guildId: channel.guild.id,
          url,
          channelId: channel.id,
          authorId: message.author?.id || '0',
        });
        // These URLs are fresh right now; copy the bytes before they expire.
        cacheImageSoon(channel.guild.id, url);
        collected += 1;
      }
    }
  } catch (error) {
    log.warn(`could not collect images from #${channel.name}: ${error.message}`);
  }
  return collected;
}

export function randomMemberAvatar(guild, excludeBot = true) {
  const members = [...(guild?.members?.cache?.values?.() || [])].filter(
    (member) => !excludeBot || !member.user?.bot,
  );
  if (!members.length) return null;
  const picked = members[Math.floor(Math.random() * members.length)];
  return {
    url: avatarUrl(picked.user, 512),
    member: picked,
  };
}

/** Resolve the best available image for a meme command. */
export async function resolveMemeImage({ interaction, guildId, channel, premiumSource = null }) {
  const attachment = interaction?.options?.getAttachment?.('image');
  if (attachment && isImageAttachment(attachment)) {
    const image = await loadImageOrNull(attachmentUrl(attachment));
    if (image) return { image, url: attachmentUrl(attachment), origin: 'upload' };
  }

  if (premiumSource?.image) return premiumSource;

  const stored = await pickStoredImage(guildId, channel?.id);
  if (stored) return { ...stored, origin: 'history' };

  if (channel) {
    await collectChannelImages(channel, 50);
    const freshly = await pickStoredImage(guildId, channel.id);
    if (freshly) return { ...freshly, origin: 'history' };
  }

  const avatar = randomMemberAvatar(channel?.guild || interaction.guild);
  if (avatar?.url) {
    const image = await loadImageOrNull(avatar.url);
    if (image) return { image, url: avatar.url, origin: 'avatar' };
  }

  return { image: null, url: null, origin: 'none' };
}
