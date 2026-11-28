/**
 * Bot owners: the operator accounts allowed to run destructive or bot-wide
 * commands. The primary owner comes from BOT_OWNER_IDS; extra owners can be
 * added at runtime with /botowner and live in the database.
 */
import { config } from './config.js';
import { getDb } from './db.js';

/** Commands that touch the whole bot or destroy data, so owners only. */
export const OWNER_ONLY_COMMANDS = new Set(['botowner', 'deploy', 'premium', 'wipe']);

/**
 * True when this invocation needs a bot owner.
 *
 * `/premium redeem` is exempt: redeeming a key is how a server activates the
 * plan it was given, and the command itself already requires Manage Server.
 * The rest of `/premium` (status, plan comparison) stays operator-only.
 */
export function requiresBotOwner(commandName, subcommand = null) {
  if (!OWNER_ONLY_COMMANDS.has(commandName)) return false;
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
