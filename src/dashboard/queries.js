/**
 * Read-model queries used only by the dashboard module pages.
 *
 * They live here rather than in the shared libraries so the bot's own code
 * paths stay unchanged: these are plain listings for tables the dashboard
 * shows, with no Discord behaviour attached.
 */
import { getDb } from '../lib/db.js';

/** Newest promotions, newest first, for the staff audit table. */
export function listPromotions(guildId, limit = 20) {
  return getDb().prepare(`SELECT * FROM staff_promotions WHERE guild_id=?
    ORDER BY created_at DESC, id DESC LIMIT ?`).all(guildId, limit);
}

/**
 * Every vouch in the server, including removed ones, for the audit feed.
 *
 * Vouches store millisecond timestamps because the cooldown maths compares them
 * with Date.now(); every other table stores seconds and the dashboard's date
 * helper expects seconds. Convert here so the feed shows real dates instead of
 * the year 58000.
 */
export function recentGuildVouches(guildId, limit = 25) {
  return getDb().prepare(`SELECT id, guild_id, author_id, target_id, reason, channel_id, message_id,
      CAST(created_at / 1000 AS INTEGER) AS created_at,
      removed_by,
      CASE WHEN removed_at IS NULL THEN NULL ELSE CAST(removed_at / 1000 AS INTEGER) END AS removed_at,
      remove_reason
    FROM vouches WHERE guild_id=?
    ORDER BY created_at DESC, id DESC LIMIT ?`).all(guildId, limit);
}

/** Newest moderation records. */
export function listModerationActions(guildId, limit = 25) {
  return getDb().prepare(`SELECT * FROM moderation_actions WHERE guild_id=?
    ORDER BY created_at DESC, id DESC LIMIT ?`).all(guildId, limit);
}

/** Personal booster roles the bot created. */
export function listBoosterRoles(guildId, limit = 100) {
  return getDb().prepare('SELECT * FROM booster_roles WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(guildId, limit);
}
