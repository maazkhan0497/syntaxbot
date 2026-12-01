/**
 * Member-to-member reputation points.
 *
 * Every member gets a fixed allowance of positive and negative points each
 * day. Giving reputation spends the matching pocket; the target's score moves
 * by the amount given (negative points lower it). Allowances reset with the
 * UTC day so nobody has to wait for a command to refresh them.
 */
import { getDb } from './db.js';

export const REP_DAILY_POSITIVE = 50;
export const REP_DAILY_NEGATIVE = 50;
export const DEFAULT_REP_AMOUNT = 10;

function dayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

function usageRow(guildId, userId, day = dayKey()) {
  const db = getDb();
  db.prepare(`INSERT INTO rep_points (guild_id, user_id, day, positive_used, negative_used)
    VALUES (?, ?, ?, 0, 0) ON CONFLICT(guild_id, user_id, day) DO NOTHING`)
    .run(guildId, userId, day);
  return db.prepare('SELECT * FROM rep_points WHERE guild_id=? AND user_id=? AND day=?')
    .get(guildId, userId, day);
}

/** How many positive/negative points this member can still give today. */
export function repAllowance(guildId, userId) {
  const row = usageRow(guildId, userId);
  return {
    positive: Math.max(0, REP_DAILY_POSITIVE - Number(row?.positive_used || 0)),
    negative: Math.max(0, REP_DAILY_NEGATIVE - Number(row?.negative_used || 0)),
  };
}

/** The member's current reputation score (positive minus negative given). */
export function repScore(guildId, userId) {
  const row = getDb().prepare('SELECT score FROM rep_scores WHERE guild_id=? AND user_id=?')
    .get(guildId, userId);
  return Number(row?.score || 0);
}

/** Move a member's score without touching anybody's daily allowance. */
export function adjustRepScore(guildId, userId, amount, positive = true, now = Date.now()) {
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  getDb().prepare(`INSERT INTO rep_scores (guild_id, user_id, score, positive, negative, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      score = score + excluded.score,
      positive = positive + excluded.positive,
      negative = negative + excluded.negative,
      updated_at = excluded.updated_at`)
    .run(guildId, userId, positive ? value : -value, positive ? value : 0, positive ? 0 : value, now);
  return repScore(guildId, userId);
}

/**
 * Spend part of the author's daily allowance and move the target's score.
 * Returns the target's new score and the author's remaining allowance.
 */
export function giveRep({
  guildId, authorId, targetId, amount, positive = true, unlimited = false, now = Date.now(),
}) {
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  adjustRepScore(guildId, targetId, value, positive, now);

  if (value > 0 && !unlimited) {
    const column = positive ? 'positive_used' : 'negative_used';
    getDb().prepare(`UPDATE rep_points SET ${column} = ${column} + ?
      WHERE guild_id=? AND user_id=? AND day=?`)
      .run(value, guildId, authorId, dayKey(now));
  }

  return { score: repScore(guildId, targetId), remaining: repAllowance(guildId, authorId) };
}
