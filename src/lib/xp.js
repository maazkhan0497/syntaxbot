import { createHash, randomInt } from 'node:crypto';
import { getDb, inTransaction } from './db.js';

export const XP_ICONS = ['star', 'crystal', 'energy', 'hex', 'aot'];
export const XP_ICON_NAMES = {
  star: 'Star XP', crystal: 'Crystal XP', energy: 'Energy XP', hex: 'Hex XP', aot: 'Wings of Freedom XP',
};

export function levelForXP(totalXP) {
  return Math.floor(Math.sqrt(Math.max(0, totalXP) / 100));
}

export function xpForNextLevel(level) {
  return (level + 1) ** 2 * 100;
}

/** Level plus the numbers a rank card needs: progress inside the level. */
export function xpProgress(totalXP) {
  const total = Math.max(0, Math.floor(Number(totalXP) || 0));
  const level = levelForXP(total);
  const start = level * level * 100;
  const next = xpForNextLevel(level);
  const span = Math.max(1, next - start);
  const inLevel = Math.max(0, total - start);
  return { level, total, start, next, span, inLevel, ratio: Math.min(1, inLevel / span) };
}

export function getXPSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO xp_settings (guild_id) VALUES (?) ON CONFLICT(guild_id) DO NOTHING').run(guildId);
  return db.prepare('SELECT * FROM xp_settings WHERE guild_id=?').get(guildId);
}

export function updateXPSettings(guildId, patch) {
  const allowed = new Set(['enabled', 'cooldown_seconds', 'min_xp', 'max_xp', 'daily_goal', 'daily_bonus', 'icon_type', 'level_channel_id']);
  const entries = Object.entries(patch).filter(([key]) => allowed.has(key));
  if (!entries.length) return getXPSettings(guildId);
  getXPSettings(guildId);
  getDb().prepare(`UPDATE xp_settings SET ${entries.map(([key]) => `${key}=?`).join(', ')} WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), guildId);
  return getXPSettings(guildId);
}

export function setXPBoost(guildId, multiplier, minutes) {
  const until = Math.floor(Date.now() / 1000) + minutes * 60;
  getXPSettings(guildId);
  getDb().prepare('UPDATE xp_settings SET boost_multiplier=?, boost_until=? WHERE guild_id=?').run(multiplier, until, guildId);
  return getXPSettings(guildId);
}

export function getXPBalance(guildId, userId) {
  const row = getDb().prepare('SELECT total_xp FROM xp_users WHERE guild_id=? AND user_id=?').get(guildId, userId);
  return row?.total_xp || 0;
}

/** How many members have earned any XP in this guild. */
export function countRankedMembers(guildId) {
  return getDb().prepare('SELECT COUNT(*) AS c FROM xp_users WHERE guild_id=?').get(guildId).c;
}

/** 1-based position on the guild's lifetime XP board. */
export function getXPRank(guildId, userId) {
  const db = getDb();
  const total = getXPBalance(guildId, userId);
  return db.prepare('SELECT COUNT(*)+1 AS rank FROM xp_users WHERE guild_id=? AND total_xp>?').get(guildId, total).rank;
}

export function changeXP(guildId, userId, operation, amount = 0) {
  const db = getDb();
  const current = getXPBalance(guildId, userId);
  let total;
  if (operation === 'add') total = current + amount;
  else if (operation === 'remove') total = Math.max(0, current - amount);
  else if (operation === 'set') total = amount;
  else if (operation === 'reset') total = 0;
  else throw new Error('Invalid XP operation');
  db.prepare(`INSERT INTO xp_users (guild_id,user_id,total_xp) VALUES (?,?,?)
    ON CONFLICT(guild_id,user_id) DO UPDATE SET total_xp=excluded.total_xp`).run(guildId, userId, total);
  return total;
}

export function awardMessageXP({ guildId, userId, content, now = Date.now(), booster = false }) {
  const settings = getXPSettings(guildId);
  if (!settings.enabled) return { awarded: false, reason: 'disabled' };
  const normalized = String(content || '').normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  if (normalized.length < 3 || /^(.)\1{2,}$/u.test(normalized.replace(/\s/g, ''))) return { awarded: false, reason: 'spam' };
  const messageHash = createHash('sha256').update(normalized).digest('hex');
  const nowSeconds = Math.floor(now / 1000);
  const day = new Date(now).toISOString().slice(0, 10);

  return inTransaction(() => {
    const db = getDb();
    db.prepare('INSERT INTO xp_users (guild_id,user_id) VALUES (?,?) ON CONFLICT(guild_id,user_id) DO NOTHING').run(guildId, userId);
    const member = db.prepare('SELECT * FROM xp_users WHERE guild_id=? AND user_id=?').get(guildId, userId);
    if (nowSeconds - member.last_xp_at < settings.cooldown_seconds) return { awarded: false, reason: 'cooldown' };
    if (member.last_message_hash === messageHash && nowSeconds - member.last_message_at < 600) return { awarded: false, reason: 'duplicate' };

    // Stored settings can be edited by hand or by an older build, so order the
    // bounds here: randomInt throws when min is greater than max.
    const lowXP = Math.max(0, Math.min(settings.min_xp, settings.max_xp));
    const highXP = Math.max(0, Math.max(settings.min_xp, settings.max_xp));
    const baseXP = highXP > lowXP ? randomInt(lowXP, highXP + 1) : lowXP;
    const multiplier = (settings.boost_until > nowSeconds ? settings.boost_multiplier : 1) * (booster ? 2 : 1);
    const earnedXP = Math.max(1, Math.floor(baseXP * multiplier));
    const activityCount = (member.activity_day === day ? member.activity_count : 0) + 1;
    const dailyBonus = activityCount >= settings.daily_goal && member.daily_bonus_day !== day
      ? settings.daily_bonus * (booster ? 2 : 1)
      : 0;
    const totalXP = member.total_xp + earnedXP + dailyBonus;
    db.prepare(`UPDATE xp_users SET total_xp=?, last_xp_at=?, activity_day=?, activity_count=?,
      daily_bonus_day=?, last_message_hash=?, last_message_at=? WHERE guild_id=? AND user_id=?`)
      .run(totalXP, nowSeconds, day, activityCount, dailyBonus ? day : member.daily_bonus_day, messageHash, nowSeconds, guildId, userId);
    // Period buckets power the weekly/monthly level leaderboards; lifetime
    // totals stay authoritative for /rank and level rewards.
    db.prepare(`INSERT INTO xp_daily (guild_id,user_id,day,xp) VALUES (?,?,?,?)
      ON CONFLICT(guild_id,user_id,day) DO UPDATE SET xp=xp+excluded.xp`)
      .run(guildId, userId, day, earnedXP + dailyBonus);
    const previousLevel = levelForXP(member.total_xp);
    const level = levelForXP(totalXP);
    return { awarded: true, xp: earnedXP, dailyBonus, totalXP, previousLevel, level, leveledUp: level > previousLevel };
  });
}

export function getXPLeaderboard(guildId, limit = 10) {
  return getDb().prepare('SELECT user_id,total_xp FROM xp_users WHERE guild_id=? ORDER BY total_xp DESC,user_id LIMIT ?').all(guildId, limit);
}

export function setLevelReward(guildId, level, roleId) {
  getDb().prepare(`INSERT INTO xp_rewards (guild_id,level,role_id) VALUES (?,?,?)
    ON CONFLICT(guild_id,level) DO UPDATE SET role_id=excluded.role_id`).run(guildId, level, roleId);
}

export function deleteLevelReward(guildId, level) {
  return getDb().prepare('DELETE FROM xp_rewards WHERE guild_id=? AND level=?').run(guildId, level).changes > 0;
}

export function listLevelRewards(guildId) {
  return getDb().prepare('SELECT level,role_id FROM xp_rewards WHERE guild_id=? ORDER BY level').all(guildId);
}

export function rewardsBetweenLevels(guildId, fromLevel, toLevel) {
  return getDb().prepare('SELECT level,role_id FROM xp_rewards WHERE guild_id=? AND level>? AND level<=? ORDER BY level')
    .all(guildId, fromLevel, toLevel);
}
