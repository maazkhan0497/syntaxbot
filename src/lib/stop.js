/**
 * Per-guild AI pause state.
 *
 * `/config ai enabled:false` pauses the bot's AI/chat replies in that server
 * until `/config ai enabled:true` (or a restart with a cleared flag) turns them
 * back on. The state is stored per guild in the `meta` table. Slash commands,
 * XP, learning and every other feature keep working while paused.
 */
import { getDb } from './db.js';
import { logger } from './logger.js';

const log = logger.child('stop');

// Guilds whose AI replies are disabled until removed from this list.
const PAUSED_GUILDS = new Set(['1534258271312150701']);

function keyFor(guildId) {
  return `ai_paused:${guildId}`;
}

export function isBotPaused(guildId) {
  if (!guildId) return false;
  try {
    if (PAUSED_GUILDS.has(String(guildId))) return true;
    const row = getDb().prepare('SELECT value FROM meta WHERE key=?').get(keyFor(guildId));
    // AI is off by default until an admin explicitly enables it.
    if (!row) return true;
    return row.value === '1';
  } catch {
    return true;
  }
}

export function setBotPaused(guildId, paused) {
  if (!guildId) return;
  getDb()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(keyFor(guildId), paused ? '1' : '0');
  log.info(`AI responses ${paused ? 'paused' : 'resumed'} in ${guildId}`);
}
