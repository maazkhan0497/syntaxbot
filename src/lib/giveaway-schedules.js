/**
 * Giveaway schedules: save a full giveaway setup and let it start on its own
 * at a chosen time. The scheduler shares the giveaway table, so scheduled
 * giveaways behave exactly like manually started ones (entries, requirements,
 * prize codes, pause/resume and rerolls).
 */
import { getDb } from './db.js';
import { logger } from './logger.js';
import { createGiveaway } from './giveaway.js';

const log = logger.child('giveaway-schedules');
const TICK_MS = 30_000;

const nowSec = () => Math.floor(Date.now() / 1000);

export function listSchedules(guildId, status = 'pending') {
  return getDb()
    .prepare('SELECT * FROM giveaway_schedules WHERE guild_id=? AND status=? ORDER BY starts_at')
    .all(guildId, status);
}

export function getSchedule(guildId, id) {
  return getDb()
    .prepare('SELECT * FROM giveaway_schedules WHERE guild_id=? AND id=?')
    .get(guildId, Number(id)) || null;
}

export function createSchedule(row) {
  const info = getDb()
    .prepare(`INSERT INTO giveaway_schedules
      (guild_id, channel_id, host_id, prize, winners, duration_seconds, starts_at,
       required_role_id, required_level, prize_code, image_url, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
    .run(
      row.guildId,
      row.channelId,
      row.hostId,
      row.prize,
      row.winners,
      row.durationSeconds,
      row.startsAt,
      row.requiredRoleId || null,
      row.requiredLevel || 0,
      row.prizeCode || null,
      row.imageUrl || null,
      nowSec(),
    );
  return getSchedule(row.guildId, info.lastInsertRowid);
}

export function updateSchedule(guildId, id, patch) {
  const current = getSchedule(guildId, id);
  if (!current) return null;
  const next = { ...current, ...patch };
  getDb()
    .prepare(`UPDATE giveaway_schedules SET
      channel_id=?, prize=?, winners=?, duration_seconds=?, starts_at=?,
      required_role_id=?, required_level=?, prize_code=?, image_url=?
      WHERE guild_id=? AND id=?`)
    .run(
      next.channel_id,
      next.prize,
      next.winners,
      next.duration_seconds,
      next.starts_at,
      next.required_role_id || null,
      next.required_level || 0,
      next.prize_code || null,
      next.image_url || null,
      guildId,
      Number(id),
    );
  return getSchedule(guildId, id);
}

export function deleteSchedule(guildId, id) {
  const info = getDb()
    .prepare("DELETE FROM giveaway_schedules WHERE guild_id=? AND id=? AND status='pending'")
    .run(guildId, Number(id));
  return info.changes > 0;
}

/** Mark a due schedule as started with the message it posted. */
export function markScheduleStarted(id, messageId) {
  getDb()
    .prepare("UPDATE giveaway_schedules SET status='started', message_id=? WHERE id=?")
    .run(String(messageId), Number(id));
}

/**
 * Start every schedule whose time has come. Failures stay pending and are
 * retried on the next tick unless Discord tells us the channel is gone.
 */
export async function startDueSchedules(client, now = nowSec()) {
  let due = [];
  try {
    due = getDb()
      .prepare("SELECT * FROM giveaway_schedules WHERE status='pending' AND starts_at<=? ORDER BY starts_at")
      .all(now);
  } catch (error) {
    log.warn(`schedule lookup failed: ${error.message}`);
    return 0;
  }

  let started = 0;
  for (const row of due) {
    const channel = await client.channels.fetch(row.channel_id).catch(() => null);
    if (!channel?.guild) {
      getDb().prepare("UPDATE giveaway_schedules SET status='failed' WHERE id=?").run(row.id);
      log.warn(`scheduled giveaway ${row.id}: channel ${row.channel_id} is gone`);
      continue;
    }
    const result = await createGiveaway({
      guild: channel.guild,
      hostId: row.host_id,
      parsed: {
        channel,
        duration: row.duration_seconds,
        winners: row.winners,
        prize: row.prize,
        requiredRoleId: row.required_role_id,
        requiredLevel: row.required_level,
        prizeCode: row.prize_code,
        imageUrl: row.image_url,
      },
    }).catch((error) => {
      log.warn(`scheduled giveaway ${row.id} failed: ${error.message}`);
      return { ok: false, reason: 'error' };
    });
    if (result.ok) {
      markScheduleStarted(row.id, result.messageId);
      started += 1;
    } else if (result.reason !== 'limit') {
      // A full server's giveaway slots free up later; anything else is a real
      // failure and should be visible in the list instead of retrying forever.
      getDb().prepare("UPDATE giveaway_schedules SET status='failed' WHERE id=?").run(row.id);
    }
  }
  return started;
}

export function startScheduleScheduler(client) {
  const timer = setInterval(() => {
    startDueSchedules(client).catch(() => {});
  }, TICK_MS);
  timer.unref?.();
  startDueSchedules(client).catch(() => {});
  return timer;
}
