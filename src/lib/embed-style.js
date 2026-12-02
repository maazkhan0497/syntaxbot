import { EmbedBuilder } from 'discord.js';

const MENU_COLOR = 0x5865f2;
const GOOD_COLOR = 0x57f287;
const BAD_COLOR = 0xed4245;
const NEUTRAL_COLOR = 0x95a5a6;

const GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
];

export const EMBED_COLORS = { menu: MENU_COLOR, good: GOOD_COLOR, bad: BAD_COLOR, neutral: NEUTRAL_COLOR };

export function pickGif(list) {
  const pool = Array.isArray(list) && list.length ? list : GIFS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function num(value) { return Number(value || 0).toLocaleString('en-US'); }

export function avatarOf(user, size = 256) {
  return user?.displayAvatarURL?.({ extension: 'png', size }) || null;
}

/**
 * Base embed following the aura/rep card style: color, "## emoji Title" description,
 * optional thumbnail, fields, footer, timestamp and image/gif.
 */
export function createCard({ color = MENU_COLOR, title, description, thumbnail, fields, footer, image, timestamp = true } = {}) {
  const embed = new EmbedBuilder().setColor(color);
  if (title || description) {
    const head = title ? `### ${title}` : '';
    const body = [head, description].filter(Boolean).join('\n');
    if (body) embed.setDescription(body);
  }
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (Array.isArray(fields) && fields.length) embed.addFields(fields);
  if (footer) embed.setFooter({ text: footer });
  if (timestamp) embed.setTimestamp();
  if (image) embed.setImage(image);
  return embed;
}

export function successCard(opts) { return createCard({ color: GOOD_COLOR, ...opts }); }
export function errorCard(opts) { return createCard({ color: BAD_COLOR, ...opts }); }
export function infoCard(opts) { return createCard({ color: MENU_COLOR, ...opts }); }