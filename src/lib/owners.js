/**
 * Bot owners: the operator accounts allowed to run destructive or bot-wide
 * commands. The primary owner comes from BOT_OWNER_IDS; extra owners can be
 * added at runtime with /botowner and live in the database.
 *
 * Which commands are owner-only is configurable from the dashboard owner panel
 * (stored in the `meta` table). `/botowner` is always owner-only, so the owner
 * command list can never be edited by someone who is not already an owner.
 */
import { config } from './config.js';
import { getDb } from './db.js';

const OWNER_ONLY_KEY = 'owner_only_commands';
// These stay owner-only even if an owner edits the configurable list.
const SELF_GUARDED = ['botowner', 'botjoin', 'grant', 'renamecommand', 'unlock', 'uwulock', 'lisplock', 'shakelock'];

/** Commands that are owner-only until an owner changes the list. */
export const DEFAULT_OWNER_ONLY_COMMANDS = Object.freeze(['botowner', 'deploy', 'grant', 'premium', 'wipe']);

const NAME_PATTERN = /^[a-z0-9-]{1,32}$/;

function cleanNames(values) {
  const list = (Array.isArray(values) ? values : [])
    .map((value) => String(value || '').trim())
    .filter((value) => NAME_PATTERN.test(value));
  return [...new Set([...SELF_GUARDED, ...list])].sort();
}

/** Every command that currently requires a bot owner. */
export function listOwnerOnlyCommands() {
  try {
    const row = getDb().prepare('SELECT value FROM meta WHERE key = ?').get(OWNER_ONLY_KEY);
    if (row) {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed)) return cleanNames(parsed);
    }
  } catch {
    /* an unreadable row falls back to the defaults */
  }
  return cleanNames(DEFAULT_OWNER_ONLY_COMMANDS);
}

/** Replace the owner-only list. `/botowner` is always kept owner-only. */
export function setOwnerOnlyCommands(names) {
  const list = cleanNames(names);
  getDb()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(OWNER_ONLY_KEY, JSON.stringify(list));
  return list;
}

/**
 * True when this invocation needs a bot owner.
 *
 * `/premium redeem` is exempt: redeeming a key is how a server activates the
 * plan it was given, and the command itself already requires Manage Server.
 * The rest of `/premium` (status, plan comparison) stays operator-only.
 */
export function requiresBotOwner(commandName, subcommand = null) {
  if (!listOwnerOnlyCommands().includes(String(commandName || ''))) return false;
  return !(commandName === 'premium' && subcommand === 'redeem');
}

export function primaryOwnerIds() {
  return config.ownerIds;
}

export function isPrimaryOwner(userId) {
  return config.ownerIds.includes(String(userId));
}

export function isBotOwner(userId) {
  const id = String(userId || '');
  if (!id) return false;
  if (isPrimaryOwner(id)) return true;
  return Boolean(getDb().prepare('SELECT 1 AS ok FROM bot_owners WHERE user_id=?').get(id));
}

export function listBotOwners() {
  const rows = getDb().prepare('SELECT user_id, added_by, created_at FROM bot_owners ORDER BY created_at, user_id').all();
  const owners = config.ownerIds.map((id) => ({ id, source: 'env', addedBy: null, createdAt: null }));
  for (const row of rows) {
    if (config.ownerIds.includes(row.user_id)) continue;
    owners.push({ id: row.user_id, source: 'added', addedBy: row.added_by, createdAt: row.created_at });
  }
  return owners;
}

export function addBotOwner(userId, addedBy) {
  const id = String(userId || '');
  if (!id) throw new Error('A user id is required.');
  if (isBotOwner(id)) return false;
  getDb().prepare('INSERT INTO bot_owners (user_id, added_by, created_at) VALUES (?, ?, ?)')
    .run(id, String(addedBy || ''), Math.floor(Date.now() / 1000));
  return true;
}

/** Env owners are permanent, so only runtime owners can be removed. */
export function removeBotOwner(userId) {
  const id = String(userId || '');
  if (isPrimaryOwner(id)) throw new Error('That account is a permanent owner from BOT_OWNER_IDS and cannot be removed here.');
  return getDb().prepare('DELETE FROM bot_owners WHERE user_id=?').run(id).changes > 0;
}
