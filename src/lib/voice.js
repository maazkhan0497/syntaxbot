/**
 * Voice activity tracking.
 *
 * The rank card shows VOICE minutes, so they have to be real. An open session
 * is stored per member and credited when they leave or switch channels, and a
 * still-open session is counted live when the card is rendered. A session is
 * capped so a crash or a forgotten open row cannot inflate anyone's total.
 */
import { getDb } from './db.js';

const MAX_SESSION_SECONDS = 12 * 60 * 60;

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function startSession(db, guildId, userId, now) {
  db.prepare(
    `INSERT INTO voice_sessions (guild_id, user_id, joined_at) VALUES (?, ?, ?)
     ON CONFLICT (guild_id, user_id) DO UPDATE SET joined_at = excluded.joined_at`,
  ).run(guildId, userId, now);
}

function closeSession(db, guildId, userId, now) {
  const session = db.prepare('SELECT joined_at FROM voice_sessions WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  if (!session) return false;
  const seconds = Math.max(0, Math.min(now - session.joined_at, MAX_SESSION_SECONDS));
  db.prepare('DELETE FROM voice_sessions WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  if (seconds > 0) {
    db.prepare(
      `INSERT INTO voice_time (guild_id, user_id, seconds) VALUES (?, ?, ?)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET seconds = seconds + excluded.seconds`,
    ).run(guildId, userId, seconds);
  }
  return true;
}

/**
 * Apply one voice state change. Ignores bots, deafened/suppressed toggles that
 * do not change channel, and anything outside a guild.
 */
export function noteVoiceState(oldState, newState, now = nowSeconds()) {
  const member = newState?.member || oldState?.member;
  const guildId = newState?.guild?.id || oldState?.guild?.id;
  if (!member || member.user?.bot || !guildId) return false;
  const userId = member.id;
  const before = oldState?.channelId || null;
  const after = newState?.channelId || null;
  if (before === after) return false;

  const db = getDb();
  if (!after) return closeSession(db, guildId, userId, now);
  if (!before) {
    startSession(db, guildId, userId, now);
    return true;
  }
  // Channel switch: bank the old channel's time and start the new one.
  closeSession(db, guildId, userId, now);
  startSession(db, guildId, userId, now);
  return true;
}

/** Total voice seconds, including the session that is open right now. */
export function voiceSeconds(guildId, userId, now = nowSeconds()) {
  const db = getDb();
  const row = db.prepare('SELECT seconds FROM voice_time WHERE guild_id = ? AND user_id = ?').get(String(guildId), String(userId));
  const session = db.prepare('SELECT joined_at FROM voice_sessions WHERE guild_id = ? AND user_id = ?').get(String(guildId), String(userId));
  const live = session ? Math.max(0, Math.min(now - session.joined_at, MAX_SESSION_SECONDS)) : 0;
  return (row?.seconds || 0) + live;
}

export function voiceMinutes(guildId, userId, now = nowSeconds()) {
  return Math.floor(voiceSeconds(guildId, userId, now) / 60);
}
