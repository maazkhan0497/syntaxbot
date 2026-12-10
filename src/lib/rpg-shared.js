/**
 * One RPG profile for every server.
 *
 * The RPG tables are keyed by `guild_id`, so each server used to keep its own
 * Shards, gear, pets and level. Members want the same progress everywhere, so
 * this module makes the bot use one shared scope: a bind value that is a known
 * guild id is replaced with the shared guild id, but only for statements that
 * touch a shared RPG table.
 *
 * Server-only tables (card role ids, feature settings, drops, live bosses,
 * raids and parties) keep their real guild id, because their rows point at
 * channels and roles that exist in one server only.
 *
 * A member's rows already stored in the shared guild are used as they are, so
 * no migration is needed. Rows stored under other guild ids are ignored.
 */
import Database from 'better-sqlite3';
import { config } from './config.js';

const envShared = (process.env.RPG_SHARED_GUILD_ID || '').trim();

/** The guild whose RPG rows are the shared ones. Empty disables sharing. */
export const SHARED_GUILD_ID = envShared || config.allowedGuildIds[0] || '';

/** Player progress lives in these tables and is shared by every server. */
const SHARED_TABLES = [
  'users', 'cooldowns', 'inventory', 'gear', 'collectibles', 'transactions',
  'market', 'auctions', 'trades', 'duels', 'prestige', 'rank_cards', 'rolls',
  'roll_state', 'roll_stock', 'quests', 'achievements', 'character', 'jobs',
  'missions', 'pets', 'properties', 'clans', 'clan_members', 'clan_invites',
  'companies', 'employees', 'feature_activity', 'feature_transactions',
  'seasons',
];

const SHARED_PATTERN = new RegExp(`\\brpg_(?:${SHARED_TABLES.join('|')})\\b`, 'i');
const sqlShared = new Map();
const guildIds = new Set();

function isSharedSql(sql) {
  const cached = sqlShared.get(sql);
  if (cached !== undefined) return cached;
  const result = SHARED_PATTERN.test(sql);
  if (sqlShared.size > 2000) sqlShared.clear();
  sqlShared.set(sql, result);
  return result;
}

/**
 * Teach the module which guild ids the bot serves, so a member's progress in
 * any of them reads the shared rows. Called at startup for every guild.
 */
export function registerGuildIds(ids) {
  for (const id of ids || []) {
    const value = String(id || '').trim();
    if (/^\d{15,25}$/.test(value)) guildIds.add(value);
  }
}

function mapValue(value) {
  if (typeof value !== 'string' || !SHARED_GUILD_ID) return value;
  if (value === SHARED_GUILD_ID || !guildIds.has(value)) return value;
  return SHARED_GUILD_ID;
}

function mapArgs(args) {
  if (!args.length) return args;
  if (args.length === 1) {
    const [first] = args;
    if (Array.isArray(first)) return [first.map(mapValue)];
    // A single object means named parameters; leave those alone.
    if (first && typeof first === 'object' && !Buffer.isBuffer(first) && !(first instanceof Date)) return args;
  }
  return args.map(mapValue);
}

let installed = false;

/** Wraps `prepare` once. Does nothing when sharing is off. */
export function installSharedRpg() {
  if (installed) return;
  installed = true;
  if (!SHARED_GUILD_ID) return;
  const original = Database.prototype.prepare;
  Database.prototype.prepare = function prepare(sql, ...rest) {
    const statement = original.call(this, sql, ...rest);
    if (typeof sql !== 'string' || !isSharedSql(sql)) return statement;
    return new Proxy(statement, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (typeof value !== 'function') return value;
        if (prop === 'run' || prop === 'get' || prop === 'all') {
          return (...args) => value.apply(target, mapArgs(args));
        }
        return value.bind(target);
      },
    });
  };
}

registerGuildIds(config.allowedGuildIds);
installSharedRpg();
