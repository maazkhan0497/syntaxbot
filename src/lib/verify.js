/**
 * Server verification message.
 *
 * `/verify` posts one embed with a button that grants the configured role. The
 * wording, colour and button label are stored per guild so the text is editable
 * (re-running the command edits the same posted message instead of sending a
 * duplicate), and the button only carries the guild id so changing the role
 * updates the existing message's behaviour too.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { config } from './config.js';
import { getDb } from './db.js';

export const VERIFY_DEFAULTS = {
  title: 'Verification',
  description:
    'Welcome to the server! Verify yourself below to gain access to all the channels.\n\nClick the button below to get verified and unlock the server.',
  button_label: 'Verify',
  color: '#5865f2',
};

const DEFAULT_COLOR = VERIFY_DEFAULTS.color;

export function getVerifySettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO verify_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, Math.floor(Date.now() / 1000));
  const row = db.prepare('SELECT * FROM verify_settings WHERE guild_id=?').get(guildId);
  return {
    ...row,
    title: row.title || VERIFY_DEFAULTS.title,
    description: row.description || VERIFY_DEFAULTS.description,
    button_label: row.button_label || VERIFY_DEFAULTS.button_label,
    color: row.color || DEFAULT_COLOR,
  };
}

const EDITABLE = new Set(['role_id', 'unverified_role_id', 'channel_id', 'message_id', 'title', 'description', 'button_label', 'color']);

export function updateVerifySettings(guildId, patch) {
  const entries = Object.entries(patch).filter(([key]) => EDITABLE.has(key));
  if (!entries.length) return getVerifySettings(guildId);
  getVerifySettings(guildId);
  getDb()
    .prepare(`UPDATE verify_settings SET ${entries.map(([key]) => `${key}=?`).join(', ')}, updated_at=? WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), Math.floor(Date.now() / 1000), guildId);
  return getVerifySettings(guildId);
}

/** '#5865f2' -> 0x5865f2, falling back to the default blurple. */
export function verifyColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
  return match ? Number.parseInt(match[1], 16) : Number.parseInt(DEFAULT_COLOR.slice(1), 16);
}

/** The OAuth verification page; a web session is what proves the account. */
export function verifyUrl(guildId) {
  return `${config.publicUrl}/verify/start?guild=${encodeURIComponent(guildId)}`;
}

/** Members who verified, used to restore their role after a server rebuild. */
export function recordVerifiedUser(guildId, userId, method = 'oauth') {
  getDb().prepare(`
    INSERT INTO verified_users (guild_id, user_id, method, verified_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET method=excluded.method, verified_at=excluded.verified_at
  `).run(guildId, userId, method, Math.floor(Date.now() / 1000));
}

export function listVerifiedUsers(guildId) {
  return getDb().prepare('SELECT user_id, method, verified_at FROM verified_users WHERE guild_id=? ORDER BY verified_at, user_id')
    .all(guildId);
}

export function renderVerifyEmbed(settings) {
  return new EmbedBuilder()
    .setColor(verifyColor(settings.color))
    .setTitle(String(settings.title || VERIFY_DEFAULTS.title).slice(0, 256))
    .setDescription(String(settings.description || VERIFY_DEFAULTS.description).slice(0, 4096));
}

/** The full message payload, so the command and any future edit share one look. */
export function verifyPayload(guildId, settings) {
  return {
    embeds: [renderVerifyEmbed(settings)],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setURL(verifyUrl(guildId))
          .setLabel(String(settings.button_label || VERIFY_DEFAULTS.button_label).slice(0, 80))
          .setEmoji('✅')
          .setStyle(ButtonStyle.Link),
      ),
    ],
    allowedMentions: { parse: [], roles: [] },
  };
}
