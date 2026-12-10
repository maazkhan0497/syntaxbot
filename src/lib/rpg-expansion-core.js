/**
 * Shared helpers for the Titan RPG expansion.
 *
 * Every expansion command records one "action". Actions drive quest and mission
 * progress, the daily streak, character titles and achievements. Balance and
 * item changes always go through the existing RPG wallet helpers so the new
 * systems cannot create or destroy Shards outside the ledger.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb } from './db.js';
import { creditBalance, getRpgUser } from './rpg-db.js';
import { isBotOwner } from './owners.js';
import { formatShards } from './rpg-config.js';
import { TITLES, EXPANSION_ACHIEVEMENTS } from './rpg-expansion-data.js';
import { respond } from '../commands/util.js';

export const now = () => Math.floor(Date.now() / 1000);
export const dayKey = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);
export const COLOR = { info: 0x8e44ad, good: 0x57f287, bad: 0xed4245, gold: 0xf39c12 };

export function card(title, description, fields = [], color = COLOR.info) {
  const embed = new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp();
  if (fields.length) embed.addFields(fields.slice(0, 25));
  return embed;
}

export async function show(interaction, title, description, fields, color) {
  return respond(interaction, { embeds: [card(title, description, fields, color)], ephemeral: false });
}

export async function warn(interaction, message) {
  return respond(interaction, { content: `❌ ${message}`, ephemeral: true });
}

export function parseJson(value, fallback) {
  try {
    return value == null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ wallet */

export function getShards(guildId, userId) {
  return getRpgUser(guildId, userId).balance;
}

/** Debit Shards only when the wallet can pay. Returns true on success. */
export function debit(guildId, userId, amount) {
  // Bot owners never pay a cost, so no price can stop them using a command.
  if (isBotOwner(userId)) return true;
  const value = Math.max(0, Math.trunc(Number(amount) || 0));
  if (value === 0) return true;
  const res = getDb().prepare(
    `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
     WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
  ).run(value, value, now(), String(guildId), String(userId), value);
  return res.changes === 1;
}

export function pay(guildId, userId, amount, kind, memo = null) {
  const value = Math.max(0, Math.trunc(Number(amount) || 0));
  if (!value) return getShards(guildId, userId);
  creditBalance(guildId, userId, value, { kind, memo });
  getDb().prepare(
    'INSERT INTO rpg_transactions (guild_id, from_user, to_user, amount, kind, memo, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?)',
  ).run(String(guildId), String(userId), value, String(kind), memo, now());
  return getShards(guildId, userId);
}

/* -------------------------------------------------------------- character */

export function getCharacter(guildId, userId) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM rpg_character WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  if (existing) return existing;
  db.prepare(
    `INSERT INTO rpg_character (guild_id, user_id, skill_points, skills, titles, active_title, streak, last_streak_day, codex, actions, updated_at)
     VALUES (?, ?, 0, '{}', '[]', NULL, 0, NULL, '[]', 0, ?)`,
  ).run(String(guildId), String(userId), now());
  return db.prepare('SELECT * FROM rpg_character WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
}

export function saveCharacter(guildId, userId, patch) {
  const current = getCharacter(guildId, userId);
  const next = {
    skill_points: patch.skill_points ?? current.skill_points,
    skills: patch.skills ?? current.skills,
    titles: patch.titles ?? current.titles,
    active_title: patch.active_title !== undefined ? patch.active_title : current.active_title,
    streak: patch.streak ?? current.streak,
    last_streak_day: patch.last_streak_day !== undefined ? patch.last_streak_day : current.last_streak_day,
    codex: patch.codex ?? current.codex,
    actions: patch.actions ?? current.actions,
  };
  getDb().prepare(
    `UPDATE rpg_character SET skill_points=?, skills=?, titles=?, active_title=?, streak=?, last_streak_day=?, codex=?, actions=?, updated_at=?
     WHERE guild_id=? AND user_id=?`,
  ).run(next.skill_points, next.skills, next.titles, next.active_title, next.streak, next.last_streak_day, next.codex, next.actions, now(), String(guildId), String(userId));
  return getCharacter(guildId, userId);
}

export function addSkillPoints(guildId, userId, amount) {
  const character = getCharacter(guildId, userId);
  saveCharacter(guildId, userId, { skill_points: Math.max(0, character.skill_points + Math.trunc(amount)) });
}

export function statsFor(guildId, userId) {
  const db = getDb();
  const user = getRpgUser(guildId, userId);
  const character = getCharacter(guildId, userId);
  const clanLeader = Boolean(db.prepare('SELECT 1 FROM rpg_clans WHERE guild_id=? AND owner_id=?').get(String(guildId), String(userId)));
  const prestige = db.prepare('SELECT level FROM rpg_prestige WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  return {
    level: Number(user.level) || 1,
    xp: Number(user.xp) || 0,
    actions: Number(character.actions) || 0,
    streak: Number(character.streak) || 0,
    bosses: Number(db.prepare('SELECT COUNT(*) AS n FROM rpg_boss_hits WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))?.n) || 0,
    titans: Number(db.prepare('SELECT COUNT(*) AS n FROM rpg_titans WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))?.n) || 0,
    pets: Number(db.prepare('SELECT COUNT(*) AS n FROM rpg_pets WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))?.n) || 0,
    clanLeader,
    prestige: Number(prestige?.level) || 0,
  };
}

/** Grant every title whose requirement is now met. Returns the new titles. */
export function syncTitles(guildId, userId) {
  const db = getDb();
  const character = getCharacter(guildId, userId);
  const stats = statsFor(guildId, userId);
  const owned = new Set(parseJson(character.titles, []));
  const gained = [];
  for (const title of Object.values(TITLES)) {
    if (owned.has(title.key)) continue;
    if (title.check(stats)) {
      owned.add(title.key);
      gained.push(title);
    }
  }
  if (gained.length) {
    saveCharacter(guildId, userId, { titles: JSON.stringify([...owned]) });
    db.prepare('INSERT INTO rpg_feature_activity (guild_id, user_id, feature_key, action, detail, created_at) VALUES (?,?,?,?,?,?)')
      .run(String(guildId), String(userId), 'character', 'title', gained.map((title) => title.key).join(','), now());
  }
  return gained;
}

export function unlockAchievement(guildId, userId, key) {
  const meta = EXPANSION_ACHIEVEMENTS[key];
  if (!meta) return null;
  const res = getDb().prepare(
    'INSERT OR IGNORE INTO rpg_achievements (guild_id, user_id, achievement_key, unlocked_at, claimed) VALUES (?,?,?,?,0)',
  ).run(String(guildId), String(userId), key, now());
  return res.changes === 1 ? meta : null;
}

/* ------------------------------------------------------------------ actions */

/**
 * Record one RPG action: quests, missions, streak, xp and titles all read from
 * this single counter. Returns the new streak value.
 */
export function trackAction(guildId, userId, amount = 1) {
  const db = getDb();
  const step = Math.max(1, Math.trunc(amount));
  const character = getCharacter(guildId, userId);
  const today = dayKey();
  let streak = character.streak;
  if (character.last_streak_day !== today) {
    const yesterday = dayKey(Date.now() - 86_400_000);
    streak = character.last_streak_day === yesterday ? streak + 1 : 1;
  }
  saveCharacter(guildId, userId, {
    actions: character.actions + step,
    streak,
    last_streak_day: today,
    skill_points: character.skill_points + (character.last_streak_day === today ? 0 : 1),
  });
  db.prepare("UPDATE rpg_quests SET progress = MIN(target, progress + ?) WHERE guild_id=? AND user_id=? AND status='active'")
    .run(step, String(guildId), String(userId));
  db.prepare("UPDATE rpg_missions SET progress = MIN(target, progress + ?) WHERE guild_id=? AND user_id=? AND status='active'")
    .run(step, String(guildId), String(userId));
  const user = getRpgUser(guildId, userId);
  db.prepare('UPDATE rpg_users SET xp = xp + ? WHERE guild_id=? AND user_id=?').run(step * 2, String(guildId), String(userId));
  if (user.xp + step * 2 >= 500) {
    db.prepare('UPDATE rpg_users SET xp = xp - 500, level = level + 1 WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId));
  }
  const titles = syncTitles(guildId, userId);
  if (titles.length) {
    const names = titles.map((title) => title.label).join(', ');
    db.prepare('INSERT INTO rpg_feature_activity (guild_id, user_id, feature_key, action, detail, created_at) VALUES (?,?,?,?,?,?)')
      .run(String(guildId), String(userId), 'character', 'title', names, now());
  }
  return streak;
}

export function shards(amount) {
  return formatShards(amount);
}

export function mention(user) {
  return `<@${user.id}>`;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function requirementLine(list) {
  return list.map(([label, value]) => `• ${label}: **${value}**`).join('\n');
}
