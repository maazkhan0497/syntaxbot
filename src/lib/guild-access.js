/**
 * Guild access for the private bot.
 *
 * ALLOWED_GUILD_IDS is the fixed allowlist from the environment. Bot owners can
 * also approve more servers at runtime with `/botjoin`, stored in the `meta`
 * table, so the bot can be added anywhere without a redeploy and never leaves
 * on its own.
 */
import { config, isAllowedGuild as envAllowsGuild } from './config.js';
import { getDb } from './db.js';

const KEY = 'extra_allowed_guilds';
const SNOWFLAKE = /^\d{5,32}$/;
// The allowlist is read on every message, so keep it in memory and refresh it
// only when an owner changes it.
let storedCache = null;

function readStored() {
  if (storedCache) return storedCache;
  try {
    const row = getDb().prepare('SELECT value FROM meta WHERE key=?').get(KEY);
    if (!row) return [];
    const parsed = JSON.parse(row.value);
    storedCache = Array.isArray(parsed)
      ? [...new Set(parsed.map((id) => String(id || '').trim()).filter((id) => SNOWFLAKE.test(id)))]
      : [];
    return storedCache;
  } catch {
    storedCache = [];
    return storedCache;
  }
}

function writeStored(ids) {
  const list = [...new Set(ids.map(String).filter((id) => SNOWFLAKE.test(id)))].sort();
  storedCache = list;
  getDb().prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(KEY, JSON.stringify(list));
  return list;
}

/** Servers approved at runtime with /botjoin. */
export function listExtraAllowedGuilds() {
  return readStored();
}

/** Every guild the bot may serve: the env allowlist plus owner-approved ones. */
export function allowedGuildIds() {
  return [...new Set([...config.allowedGuildIds, ...readStored()])];
}

/** True when this guild may use the bot. An empty env allowlist means public mode. */
export function isGuildAllowed(guildId) {
  const id = String(guildId || '');
  if (!id) return false;
  if (envAllowsGuild(id)) return true;
  return readStored().includes(id);
}

export function addAllowedGuild(guildId) {
  const id = String(guildId || '').trim();
  if (!SNOWFLAKE.test(id)) throw new Error('Server IDs are 5–32 digits.');
  if (config.allowedGuildIds.includes(id) || readStored().includes(id)) return { added: false, ids: allowedGuildIds() };
  writeStored([...readStored(), id]);
  return { added: true, ids: allowedGuildIds() };
}

/** Persist a guild to the runtime list even when it is already in the fixed
 *  env allowlist, so it survives a switch to "botjoin only" mode. */
export function seedAllowedGuild(guildId) {
  const id = String(guildId || '').trim();
  if (!SNOWFLAKE.test(id)) return;
  const stored = readStored();
  if (stored.includes(id)) return;
  writeStored([...stored, id]);
}

export function removeAllowedGuild(guildId) {
  const id = String(guildId || '').trim();
  const before = readStored();
  if (!before.includes(id)) return false;
  writeStored(before.filter((entry) => entry !== id));
  return true;
}
