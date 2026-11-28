/**
 * Daily roll restock at 00:00 UTC.
 *
 * Stock is also refreshed lazily whenever a member checks or rolls, so a
 * restart, missed timer or newly added guild never leaves stale stock behind.
 */
import { getDb } from './db.js';
import { ensureRollStock } from './rpg-db.js';
import { logger } from './logger.js';

const log = logger.child('rpg');
let timer = null;

export function restockAllGuilds(now = Date.now()) {
  const guilds = getDb().prepare('SELECT guild_id FROM guilds').all();
  let restocked = 0;
  for (const row of guilds) {
    try {
      const before = getDb()
        .prepare('SELECT last_restock_day FROM rpg_roll_state WHERE guild_id = ?')
        .get(row.guild_id);
      ensureRollStock(row.guild_id, { now });
      const after = getDb()
        .prepare('SELECT last_restock_day FROM rpg_roll_state WHERE guild_id = ?')
        .get(row.guild_id);
      if (after && before?.last_restock_day !== after.last_restock_day) restocked += 1;
    } catch (error) {
      log.warn(`roll restock failed for guild ${row.guild_id}: ${error.message}`);
    }
  }
  if (restocked) log.info(`restocked the roll pool for ${restocked} guild(s)`);
  return restocked;
}

function millisecondsUntilNextMidnight(now = Date.now()) {
  const date = new Date(now);
  const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 5);
  return Math.max(1000, next - now);
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      restockAllGuilds();
    } finally {
      schedule();
    }
  }, millisecondsUntilNextMidnight());
  if (typeof timer.unref === 'function') timer.unref();
}

export function startRpgScheduler() {
  try {
    restockAllGuilds();
  } catch (error) {
    log.warn('initial roll restock failed', error.message);
  }
  schedule();
}

export function stopRpgScheduler() {
  if (timer) clearTimeout(timer);
  timer = null;
}
