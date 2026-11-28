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

/** Every vouch in the server, including removed ones, for the audit feed. */
export function recentGuildVouches(guildId, limit = 25) {
  return getDb().prepare(`SELECT * FROM vouches WHERE guild_id=?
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
