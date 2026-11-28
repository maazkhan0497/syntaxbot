/**
 * Weekly and monthly leaderboards for XP levels and chat activity.
 *
 * Boards read from two per-day tables: `message_counts` (every message, kept
 * independent of learning) and `xp_daily` (XP actually awarded). Daily buckets
 * are UTC days, so a period runs from its reset day to the day before the next.
 *
 * Automatic delivery is driven by one shared minute tick, the same cost model
 * as `autogen.js`: no timer per guild and no cron entries. When a period rolls
 * over the bot posts the finished board once, then records the new period.
 */
import { EmbedBuilder } from 'discord.js';
import { config } from './config.js';
import { isGuildAllowed } from './guild-access.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { listGuilds } from './store.js';
import { getXPSettings, levelForXP } from './xp.js';
import { xpIconColor } from './xp-ui.js';

export const LEADERBOARD_PERIODS = ['weekly', 'monthly'];
export const LEADERBOARD_METRICS = ['levels', 'messages'];
export const PERIOD_LABELS = { weekly: 'Weekly', monthly: 'Monthly' };
export const METRIC_LABELS = { levels: 'Level', messages: 'Chat' };

const MEDALS = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const MAX_ROWS = 10;
const TICK_MS = 60_000;

const log = logger.child('leaderboards');
let timer = null;
let clientRef = null;
let ticking = false;

/* --------------------------------------------------------------- Settings */

export function getLeaderboardSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO leaderboard_settings (guild_id) VALUES (?) ON CONFLICT(guild_id) DO NOTHING').run(guildId);
  return db.prepare('SELECT * FROM leaderboard_settings WHERE guild_id=?').get(guildId);
}

export function updateLeaderboardSettings(guildId, patch) {
  const allowed = new Set([
    'enabled', 'channel_id', 'weekly', 'monthly', 'levels', 'messages',
    'reset_hour', 'timezone', 'week_start', 'month_day',
  ]);
  const entries = Object.entries(patch).filter(([key]) => allowed.has(key));
  if (!entries.length) return getLeaderboardSettings(guildId);
  getLeaderboardSettings(guildId);
  getDb().prepare(`UPDATE leaderboard_settings SET ${entries.map(([key]) => `${key}=?`).join(', ')} WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), guildId);
  return getLeaderboardSettings(guildId);
}

export function isLeaderboardPeriod(value) {
  return LEADERBOARD_PERIODS.includes(value);
}

export function isLeaderboardMetric(value) {
  return LEADERBOARD_METRICS.includes(value);
}

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------- Calendar helpers */

const formatters = new Map();

function partsFormatter(timeZone) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(timestamp, timeZone = 'UTC') {
  const parts = Object.fromEntries(partsFormatter(timeZone)
    .formatToParts(new Date(timestamp))
    .filter((part) => part.type !== 'literal')
    .map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
  };
}

function zoneOffsetMs(timestamp, timeZone) {
  const parts = zonedParts(timestamp, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return asUtc - Math.floor(timestamp / 60000) * 60000;
}

/** Instant for a wall-clock date/time in a time zone. */
export function zonedToUtc({ year, month, day, hour = 0 }, timeZone = 'UTC') {
  const guess = Date.UTC(year, month - 1, day, hour);
  // Two passes keep DST transitions on the intended local clock.
  let timestamp = guess - zoneOffsetMs(guess, timeZone);
  timestamp = guess - zoneOffsetMs(timestamp, timeZone);
  return timestamp;
}

function shiftDays({ year, month, day }, delta) {
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
function isoWeekday({ year, month, day }) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function utcDay(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function optionsFromSettings(settings) {
  return {
    timeZone: settings?.timezone || 'UTC',
    resetHour: settings?.reset_hour ?? 0,
    weekStart: settings?.week_start ?? 1,
    monthDay: settings?.month_day ?? 1,
  };
}

/**
 * Current period for a guild's reset rules.
 * Returns UTC day bounds for the per-day tables plus the exact reset instant.
 */
export function leaderboardRange(period, options = {}) {
  const {
    now = Date.now(),
    timeZone = 'UTC',
    resetHour = 0,
    weekStart = 1,
    monthDay = 1,
  } = options;

  const today = zonedParts(now, timeZone);
  let start;
  let end;

  if (period === 'monthly') {
    const anchorDay = Math.min(Math.max(1, monthDay), daysInMonth(today.year, today.month));
    let startParts = { year: today.year, month: today.month, day: anchorDay };
    start = zonedToUtc({ ...startParts, hour: resetHour }, timeZone);
    if (now < start) {
      const month = today.month === 1 ? 12 : today.month - 1;
      const year = today.month === 1 ? today.year - 1 : today.year;
      startParts = { year, month, day: Math.min(Math.max(1, monthDay), daysInMonth(year, month)) };
      start = zonedToUtc({ ...startParts, hour: resetHour }, timeZone);
    }
    const nextMonth = startParts.month === 12 ? 1 : startParts.month + 1;
    const nextYear = startParts.month === 12 ? startParts.year + 1 : startParts.year;
    const nextDay = Math.min(Math.max(1, monthDay), daysInMonth(nextYear, nextMonth));
    end = zonedToUtc({ year: nextYear, month: nextMonth, day: nextDay, hour: resetHour }, timeZone);
  } else {
    const offset = (isoWeekday(today) - weekStart + 7) % 7;
    let startParts = shiftDays(today, -offset);
    start = zonedToUtc({ ...startParts, hour: resetHour }, timeZone);
    if (now < start) {
      startParts = shiftDays(startParts, -7);
      start = zonedToUtc({ ...startParts, hour: resetHour }, timeZone);
    }
    end = zonedToUtc({ ...shiftDays(startParts, 7), hour: resetHour }, timeZone);
  }

  const startDay = utcDay(start);
  return {
    period,
    startTs: start,
    endTs: end,
    startDay,
    endDay: utcDay(end - 1),
    key: startDay,
  };
}

/** Next reset instant for a guild's current rules. */
export function nextReset(period, settings, now = Date.now()) {
  return leaderboardRange(period, { ...optionsFromSettings(settings), now }).endTs;
}

/* ----------------------------------------------------------------- Queries */

export function messageLeaderboard(guildId, startDay, endDay, limit = MAX_ROWS) {
  return getDb().prepare(`SELECT user_id, SUM(count) AS messages FROM message_counts
    WHERE guild_id=? AND day>=? AND day<=?
    GROUP BY user_id ORDER BY messages DESC, user_id LIMIT ?`)
    .all(guildId, startDay, endDay, limit);
}

export function xpLeaderboard(guildId, startDay, endDay, limit = MAX_ROWS) {
  return getDb().prepare(`SELECT d.user_id, SUM(d.xp) AS xp, COALESCE(u.total_xp, 0) AS total_xp
    FROM xp_daily d LEFT JOIN xp_users u ON u.guild_id=d.guild_id AND u.user_id=d.user_id
    WHERE d.guild_id=? AND d.day>=? AND d.day<=?
    GROUP BY d.user_id ORDER BY xp DESC, d.user_id LIMIT ?`)
    .all(guildId, startDay, endDay, limit);
}

/**
 * One member's place on the current period XP board, ordered exactly like
 * `xpLeaderboard` (xp DESC, user_id) so the position matches the row they see.
 * Returns rank null when they have not earned period XP yet.
 */
export function xpLeaderboardPosition(guildId, startDay, endDay, userId) {
  const db = getDb();
  const mine = db.prepare(`SELECT COALESCE(SUM(xp), 0) AS xp FROM xp_daily
    WHERE guild_id=? AND user_id=? AND day>=? AND day<=?`)
    .get(guildId, userId, startDay, endDay);
  const xp = Number(mine?.xp) || 0;
  if (xp <= 0) return { rank: null, xp: 0 };
  const ahead = db.prepare(`SELECT COUNT(*) AS ahead FROM (
      SELECT user_id, SUM(xp) AS xp FROM xp_daily
      WHERE guild_id=? AND day>=? AND day<=?
      GROUP BY user_id
    ) WHERE xp > ? OR (xp = ? AND user_id < ?)`)
    .get(guildId, startDay, endDay, xp, xp, userId).ahead;
  return { rank: Number(ahead) + 1, xp };
}

export function leaderboardRows(guildId, metric, range, limit = MAX_ROWS) {
  return metric === 'levels'
    ? xpLeaderboard(guildId, range.startDay, range.endDay, limit)
    : messageLeaderboard(guildId, range.startDay, range.endDay, limit);
}

/* ------------------------------------------------------------------ Embeds */

export function buildLeaderboardEmbed({
  guildName = 'Server',
  guildIconURL = null,
  metric = 'messages',
  period = 'weekly',
  rows = [],
  range,
  iconType = 'star',
}) {
  const title = `${METRIC_LABELS[metric] || 'Chat'} Leaderboard [${PERIOD_LABELS[period] || 'Weekly'}]`;
  const reset = `Resets <t:${Math.floor(range.endTs / 1000)}:f> · <t:${Math.floor(range.endTs / 1000)}:R>`;
  const lines = rows.length
    ? rows.map((row, index) => {
      const rank = MEDALS[index] || `**${index + 1}.**`;
      if (metric === 'levels') {
        return `${rank} <@${row.user_id}> — Level **${levelForXP(row.total_xp)}** · **+${Number(row.xp).toLocaleString()} XP**`;
      }
      return `${rank} <@${row.user_id}> — **${Number(row.messages).toLocaleString()}** messages`;
    })
    : [`No ${metric === 'levels' ? 'XP' : 'messages'} recorded in this period yet.`];

  const description = `${lines.join('\n')}\n\n${reset}`;
  const embed = new EmbedBuilder()
    .setColor(metric === 'levels' ? xpIconColor(iconType) : config.colors.brand)
    .setTitle(title.slice(0, 256))
    .setDescription(description.slice(0, 4096))
    .setFooter({ text: `${guildName} · ${PERIOD_LABELS[period] || 'Weekly'} ${range.startDay} → ${range.endDay}`.slice(0, 2048) });
  if (guildIconURL) embed.setThumbnail(guildIconURL);
  return embed;
}

/* -------------------------------------------------------------- Automatic */

async function fetchChannel(client, channelId) {
  return client.channels.cache.get(channelId) || (await client.channels.fetch(channelId).catch(() => null));
}

export async function postLeaderboard(client, {
  guildId, channelId, channel = null, guild = null, metric, period, range,
}) {
  const target = channel || await fetchChannel(client, channelId);
  if (!target?.isTextBased?.()) return false;
  const settings = getXPSettings(guildId);
  const embed = buildLeaderboardEmbed({
    guildName: guild?.name || target.guild?.name || 'Server',
    guildIconURL: guild?.iconURL?.({ size: 128 }) || null,
    metric,
    period,
    rows: leaderboardRows(guildId, metric, range),
    range,
    iconType: settings.icon_type,
  });
  await target.send({ embeds: [embed], allowedMentions: { parse: [] } });
  return true;
}

async function deliver(client, guildId, settings, period, range) {
  const guild = client.guilds.cache.get(guildId) || null;
  for (const metric of LEADERBOARD_METRICS) {
    if (!settings[metric]) continue;
    await postLeaderboard(client, {
      guildId,
      channelId: settings.channel_id,
      guild,
      metric,
      period,
      range,
    }).catch((error) => log.error(`could not post ${period} ${metric} leaderboard for ${guildId}`, error));
  }
}

async function tick() {
  if (ticking || !clientRef) return;
  ticking = true;
  try {
    for (const guildRow of listGuilds()) {
      const guildId = guildRow.guild_id;
      if (!isGuildAllowed(guildId)) continue;
      const settings = getLeaderboardSettings(guildId);
      if (!settings.enabled || !settings.channel_id) continue;
      const base = optionsFromSettings(settings);
      for (const period of LEADERBOARD_PERIODS) {
        if (!settings[period]) continue;
        const column = period === 'weekly' ? 'last_weekly' : 'last_monthly';
        const current = leaderboardRange(period, base);
        if (!settings[column]) {
          // First tick after enabling: remember the period without posting so a
          // restart never spams an old board.
          getDb().prepare(`UPDATE leaderboard_settings SET ${column}=? WHERE guild_id=?`).run(current.key, guildId);
          settings[column] = current.key;
          continue;
        }
        if (settings[column] === current.key) continue;
        const previous = leaderboardRange(period, { ...base, now: current.startTs - 1000 });
        await deliver(clientRef, guildId, settings, period, previous);
        getDb().prepare(`UPDATE leaderboard_settings SET ${column}=? WHERE guild_id=?`).run(current.key, guildId);
        settings[column] = current.key;
      }
    }
  } catch (error) {
    log.error('leaderboard tick failed', error);
  } finally {
    ticking = false;
  }
}

export function startLeaderboardScheduler(client) {
  clientRef = client;
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    tick();
  }, TICK_MS);
  timer.unref?.();
  log.info('leaderboard scheduler started');
}

export function stopLeaderboardScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Exposed for tests: run one scheduler pass immediately. */
export async function runLeaderboardTick(client = clientRef) {
  clientRef = client || clientRef;
  return tick();
}
