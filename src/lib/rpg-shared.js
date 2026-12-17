/**
 * One RPG profile for every server.
 *
 * The RPG tables are keyed by `guild_id`, so each server used to keep its own
 * Shards, gear, pets and level. Members want the same progress everywhere, so
 * this module makes the bot use one shared scope: a bind value that is a known
 * guild id is replaced with the shared guild id, but only for statements that
 * touch a shared RPG table.
 *
 * On startup `migrateSharedRpg()` merges the rows left under every old guild
 * id into the shared scope. Wallet balances, XP and totals are added together
 * (so 9,000,000 in one server plus 800,000 in another becomes 9,800,000), and
 * bags, gear and cards are combined. After that every server reads and writes
 * the same total, so the balance, net worth and progress look the same in all
 * servers.
 *
 * Server-only tables (card role ids, feature settings, drops, live bosses,
 * raids and parties) keep their real guild id, because their rows point at
 * channels and roles that exist in one server only.
 */
import Database from 'better-sqlite3';
import { config } from './config.js';
import { logger } from './logger.js';

const log = logger.child('rpg-shared');

const envShared = (process.env.RPG_SHARED_GUILD_ID || '').trim();

/** The guild id whose RPG rows are the shared ones. Set by migration. */
export let SHARED_GUILD_ID = envShared || config.allowedGuildIds[0] || '';

let migrating = false;
let migrationChecked = false;

/** Player progress lives in these tables and is shared by every server. */
const SHARED_TABLES = [
  'users', 'cooldowns', 'inventory', 'gear', 'collectibles', 'transactions',
  'market', 'auctions', 'trades', 'duels', 'prestige', 'rank_cards', 'rolls',
  'roll_state', 'roll_stock', 'quests', 'achievements', 'character', 'jobs',
  'missions', 'pets', 'properties', 'clans', 'clan_members', 'clan_invites',
  'companies', 'employees', 'feature_activity', 'feature_transactions',
  'seasons', 'expeditions', 'dungeons', 'titans',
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
 * any of them reads the shared rows. Called at startup for every guild the bot
 * is in and whenever it joins another one.
 */
export function registerGuildIds(ids) {
  for (const id of ids || []) {
    const value = String(id || '').trim();
    if (/^\d{15,25}$/.test(value)) guildIds.add(value);
  }
}

/** True when the value is a guild the bot serves (or old rows exist for it). */
function isKnownGuild(value, handle) {
  if (guildIds.has(value)) return true;
  if (!handle || !/^\d{15,25}$/.test(value)) return false;
  try {
    if (handle.prepare('SELECT 1 AS ok FROM guilds WHERE guild_id = ? LIMIT 1').get(value)) {
      guildIds.add(value);
      return true;
    }
  } catch {
    /* settings table not ready yet */
  }
  return false;
}

function mapValue(value, handle) {
  if (typeof value !== 'string' || !SHARED_GUILD_ID) return value;
  if (value === SHARED_GUILD_ID || !isKnownGuild(value, handle)) return value;
  return SHARED_GUILD_ID;
}

function mapArgs(args, handle) {
  if (migrating || !args.length) return args;
  if (args.length === 1) {
    const [first] = args;
    if (Array.isArray(first)) return [first.map((value) => mapValue(value, handle))];
    // A single object means named parameters; leave those alone.
    if (first && typeof first === 'object' && !Buffer.isBuffer(first) && !(first instanceof Date)) return args;
  }
  return args.map((value) => mapValue(value, handle));
}

let installed = false;

/** Wraps `prepare` once so every shared-table statement uses the shared scope. */
export function installSharedRpg() {
  if (installed) return;
  installed = true;
  const original = Database.prototype.prepare;
  Database.prototype.prepare = function prepare(sql, ...rest) {
    const statement = original.call(this, sql, ...rest);
    if (typeof sql !== 'string' || !isSharedSql(sql)) return statement;
    const handle = this;
    const beforeRun = () => {
      if (!migrationChecked && !migrating) {
        migrationChecked = true;
        try { migrateSharedRpg(handle); } catch (error) { log.warn(`shared RPG merge failed: ${error?.message || error}`); }
      }
    };
    return new Proxy(statement, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (typeof value !== 'function') return value;
        if (prop === 'run' || prop === 'get' || prop === 'all') {
          return (...args) => {
            beforeRun();
            return value.apply(target, mapArgs(args, handle));
          };
        }
        return value.bind(target);
      },
    });
  };
}

/* ------------------------------------------------------------- migration */

function tableExists(db, table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(`rpg_${table}`));
}

function columnsOf(db, table) {
  return db.prepare(`PRAGMA table_info(rpg_${table})`).all().map((col) => col.name);
}

function moveRows(db, table, target) {
  db.prepare(`UPDATE rpg_${table} SET guild_id = ? WHERE guild_id <> ?`).run(target, target);
}

/** Wallet, XP and totals are added together; timestamps take the latest. */
function mergeUsers(db, target) {
  const cols = columnsOf(db, 'users');
  const has = (col) => cols.includes(col);
  const rows = db.prepare('SELECT * FROM rpg_users').all();
  const byUser = new Map();
  for (const row of rows) {
    const userId = String(row.user_id);
    if (!byUser.has(userId)) byUser.set(userId, []);
    byUser.get(userId).push(row);
  }
  const del = db.prepare('DELETE FROM rpg_users WHERE user_id = ?');
  const insert = db.prepare(
    `INSERT INTO rpg_users (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
  );
  for (const [userId, list] of byUser) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const base = list.find((row) => String(row.guild_id) === target) || list[0];
    const sum = (col) => list.reduce((total, row) => total + Number(row[col] || 0), 0);
    const max = (col) => list.reduce((total, row) => Math.max(total, Number(row[col] || 0)), 0);
    const nonNull = (col) => list.map((row) => row[col]).filter((value) => value !== null && value !== undefined);
    const maxNullable = (col) => {
      const values = nonNull(col).map(Number);
      return values.length ? Math.max(...values) : null;
    };
    const minNullable = (col) => {
      const values = nonNull(col).map(Number);
      return values.length ? Math.min(...values) : base[col] ?? 0;
    };
    const boost = (untilCol, multCol) => {
      let best = null;
      for (const row of list) {
        if (Number(row[untilCol] || 0) > Number(best?.[untilCol] || 0)) best = row;
      }
      const until = best && Number(best[untilCol] || 0) > 0 ? Number(best[untilCol]) : 0;
      return { until, mult: until ? Number(best[multCol] ?? 1) || 1 : 1 };
    };
    const xp = sum('xp');
    const merged = { ...base };
    merged.guild_id = target;
    merged.user_id = userId;
    merged.balance = sum('balance');
    merged.total_earned = sum('total_earned');
    merged.total_spent = sum('total_spent');
    merged.xp = xp;
    merged.level = 1 + Math.floor(xp / 500);
    merged.last_daily = maxNullable('last_daily');
    merged.protection_until = max('protection_until');
    merged.created_at = minNullable('created_at');
    merged.updated_at = max('updated_at');
    if (has('xp_boost_until')) {
      const { until, mult } = boost('xp_boost_until', 'xp_boost_multiplier');
      merged.xp_boost_until = until;
      merged.xp_boost_multiplier = mult;
    }
    if (has('gold_boost_until')) {
      const { until, mult } = boost('gold_boost_until', 'gold_boost_multiplier');
      merged.gold_boost_until = until;
      merged.gold_boost_multiplier = mult;
    }
    del.run(userId);
    insert.run(...cols.map((col) => merged[col] ?? null));
  }
}

function mergeCooldowns(db, target) {
  const rows = db.prepare('SELECT guild_id, user_id, command, ready_at FROM rpg_cooldowns').all();
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.user_id}\u0000${row.command}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const del = db.prepare('DELETE FROM rpg_cooldowns WHERE user_id = ? AND command = ?');
  const insert = db.prepare(
    'INSERT INTO rpg_cooldowns (guild_id, user_id, command, ready_at) VALUES (?, ?, ?, ?)',
  );
  for (const [key, list] of groups) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const [userId, command] = key.split('\u0000');
    del.run(userId, command);
    insert.run(target, userId, command, Math.max(...list.map((row) => Number(row.ready_at) || 0)));
  }
}

function mergeInventory(db, target) {
  const rows = db.prepare('SELECT guild_id, user_id, item_key, quantity FROM rpg_inventory').all();
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.user_id}\u0000${row.item_key}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const del = db.prepare('DELETE FROM rpg_inventory WHERE user_id = ? AND item_key = ?');
  const insert = db.prepare(
    'INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)',
  );
  for (const [key, list] of groups) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const [userId, itemKey] = key.split('\u0000');
    const quantity = list.reduce((total, row) => total + Number(row.quantity || 0), 0);
    del.run(userId, itemKey);
    if (quantity > 0) insert.run(target, userId, itemKey, quantity);
  }
}

function mergeCollectibles(db, target) {
  const rows = db.prepare('SELECT * FROM rpg_collectibles ORDER BY id ASC').all();
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.user_id}\u0000${row.item_key}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const del = db.prepare('DELETE FROM rpg_collectibles WHERE user_id = ? AND item_key = ?');
  const insert = db.prepare(
    'INSERT INTO rpg_collectibles (id, guild_id, user_id, item_key, equipped, role_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (const [key, list] of groups) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const [userId, itemKey] = key.split('\u0000');
    const base = list.find((row) => String(row.guild_id) === target)
      || list.find((row) => Number(row.equipped) === 1)
      || list[0];
    const equipped = list.some((row) => Number(row.equipped) === 1) ? 1 : 0;
    const roleId = (list.find((row) => row.role_id) || base).role_id || null;
    const createdAt = Math.min(...list.map((row) => Number(row.created_at) || 0));
    del.run(userId, itemKey);
    insert.run(base.id, target, userId, itemKey, equipped, roleId, createdAt);
  }
}

function mergeRankCards(db, target) {
  const rows = db.prepare('SELECT * FROM rpg_rank_cards').all();
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.user_id}\u0000${row.card_key}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const del = db.prepare('DELETE FROM rpg_rank_cards WHERE user_id = ? AND card_key = ?');
  const insert = db.prepare(
    'INSERT INTO rpg_rank_cards (guild_id, user_id, card_key, equipped, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  for (const [key, list] of groups) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const [userId, cardKey] = key.split('\u0000');
    const equipped = list.some((row) => Number(row.equipped) === 1) ? 1 : 0;
    const createdAt = Math.min(...list.map((row) => Number(row.created_at) || 0));
    del.run(userId, cardKey);
    insert.run(target, userId, cardKey, equipped, createdAt);
  }
}

function mergeMarket(db, target) {
  const rows = db.prepare('SELECT * FROM rpg_market WHERE guild_id <> ? ORDER BY id ASC').all(target);
  const exists = db.prepare(
    `SELECT 1 AS ok FROM rpg_market
     WHERE guild_id = ? AND seller_id = ? AND item_key = ? AND item_type = ? LIMIT 1`,
  );
  const update = db.prepare('UPDATE rpg_market SET guild_id = ? WHERE id = ?');
  const del = db.prepare('DELETE FROM rpg_market WHERE id = ?');
  const seen = new Set();
  for (const row of rows) {
    if (row.item_type === 'collectible' || row.item_type === 'card') {
      const key = `${row.seller_id}\u0000${row.item_type}\u0000${row.item_key}`;
      if (seen.has(key) || exists.get(target, row.seller_id, row.item_key, row.item_type)) {
        del.run(row.id);
        continue;
      }
      seen.add(key);
    }
    update.run(target, row.id);
  }
}

function mergeRollStock(db, target) {
  if (!tableExists(db, 'roll_stock')) return;
  const rows = db.prepare('SELECT * FROM rpg_roll_stock').all();
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.item_key)) groups.set(row.item_key, []);
    groups.get(row.item_key).push(row);
  }
  const del = db.prepare('DELETE FROM rpg_roll_stock WHERE item_key = ?');
  const insert = db.prepare(
    'INSERT INTO rpg_roll_stock (guild_id, item_key, stock, daily_stock) VALUES (?, ?, ?, ?)',
  );
  for (const [itemKey, list] of groups) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const stock = Math.max(...list.map((row) => Number(row.stock) || 0));
    const daily = Math.max(...list.map((row) => Number(row.daily_stock) || 0));
    del.run(itemKey);
    insert.run(target, itemKey, stock, daily);
  }
}

function mergeRollState(db, target) {
  if (!tableExists(db, 'roll_state')) return;
  const rows = db.prepare('SELECT * FROM rpg_roll_state').all();
  if (rows.length <= 1 && rows.every((row) => String(row.guild_id) === target)) return;
  const latest = rows.reduce((best, row) => {
    if (!best) return row;
    const at = Number(row.last_restock_at) || 0;
    const bestAt = Number(best.last_restock_at) || 0;
    if (at !== bestAt) return at > bestAt ? row : best;
    return String(row.guild_id) === target ? row : best;
  }, null);
  db.prepare('DELETE FROM rpg_roll_state').run();
  if (latest) {
    db.prepare(
      'INSERT INTO rpg_roll_state (guild_id, last_restock_day, last_restock_at) VALUES (?, ?, ?)',
    ).run(target, latest.last_restock_day, latest.last_restock_at);
  }
}

/** Clans and companies have a unique (guild, name) index: rename on a clash. */
function moveNamedRows(db, table, target) {
  const rows = db.prepare(`SELECT * FROM rpg_${table} WHERE guild_id <> ? ORDER BY id ASC`).all(target);
  const exists = db.prepare(
    `SELECT 1 AS ok FROM rpg_${table} WHERE guild_id = ? AND name = ? COLLATE NOCASE LIMIT 1`,
  );
  const update = db.prepare(`UPDATE rpg_${table} SET guild_id = ?, name = ? WHERE id = ?`);
  for (const row of rows) {
    let name = row.name;
    if (exists.get(target, name)) name = `${row.name} (${row.id})`.slice(0, 90);
    update.run(target, name, row.id);
  }
}

const SUM_COLUMNS = new Set([
  'balance', 'total_earned', 'total_spent', 'xp', 'quantity', 'progress',
  'damage', 'total_paid', 'contracts', 'actions', 'skill_points', 'vault', 'stock',
]);
const MAX_COLUMNS = new Set([
  'level', 'equipped', 'claimed', 'cleared', 'ready_at', 'updated_at',
  'last_daily', 'protection_until', 'last_promote', 'last_paid', 'last_collect',
  'last_restock_at', 'prestige_at', 'streak', 'hunger', 'active', 'ends_at',
  'completed_at', 'fixed_at', 'resolved_at', 'xp_boost_until', 'gold_boost_until',
]);
const MIN_COLUMNS = new Set([
  'created_at', 'joined_at', 'accepted_at', 'unlocked_at', 'discovered_at',
  'started_at',
]);

/** Generic merge for tables whose primary key is (guild_id, ...). */
function mergeComposite(db, table, target) {
  const info = db.prepare(`PRAGMA table_info(rpg_${table})`).all();
  const cols = info.map((col) => col.name);
  const keyCols = info.filter((col) => col.pk > 0 && col.name !== 'guild_id').map((col) => col.name);
  if (!keyCols.length) {
    moveRows(db, table, target);
    return;
  }
  const rows = db.prepare(`SELECT * FROM rpg_${table}`).all();
  const groups = new Map();
  for (const row of rows) {
    const key = keyCols.map((col) => String(row[col] ?? '')).join('\u0000');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const where = keyCols.map((col) => `${col} = ?`).join(' AND ');
  const del = db.prepare(`DELETE FROM rpg_${table} WHERE ${where}`);
  const insert = db.prepare(
    `INSERT INTO rpg_${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
  );
  for (const [key, list] of groups) {
    if (!list.some((row) => String(row.guild_id) !== target)) continue;
    const base = list.find((row) => String(row.guild_id) === target) || list[0];
    const merged = { ...base };
    merged.guild_id = target;
    for (const col of cols) {
      if (col === 'guild_id' || keyCols.includes(col)) continue;
      if (SUM_COLUMNS.has(col)) {
        merged[col] = list.reduce((total, row) => total + Number(row[col] || 0), 0);
      } else if (MAX_COLUMNS.has(col)) {
        const values = list.map((row) => row[col]).filter((value) => value !== null && value !== undefined);
        const numbers = values.map(Number).filter(Number.isFinite);
        if (numbers.length) merged[col] = Math.max(...numbers);
      } else if (MIN_COLUMNS.has(col)) {
        const values = list.map((row) => row[col]).filter((value) => value !== null && value !== undefined);
        const numbers = values.map(Number).filter(Number.isFinite);
        if (numbers.length) merged[col] = Math.min(...numbers);
      } else {
        const pick = base[col] !== null && base[col] !== undefined && base[col] !== ''
          ? base[col]
          : (list.find((row) => row[col] !== null && row[col] !== undefined && row[col] !== '') || base)[col];
        merged[col] = pick ?? null;
      }
    }
    del.run(...keyCols.map((col) => base[col]));
    insert.run(...cols.map((col) => merged[col] ?? null));
  }
}

function mergeTables(db, tables, target) {
  const present = new Set(tables);
  const has = (table) => present.has(table);
  if (has('users')) mergeUsers(db, target);
  if (has('cooldowns')) mergeCooldowns(db, target);
  if (has('inventory')) mergeInventory(db, target);
  if (has('collectibles')) mergeCollectibles(db, target);
  if (has('rank_cards')) mergeRankCards(db, target);
  if (has('market')) mergeMarket(db, target);
  if (has('roll_stock')) mergeRollStock(db, target);
  if (has('roll_state')) mergeRollState(db, target);

  // Tables with an auto-increment id and no (guild, ...) unique key: ownership
  // moves as it is, so nothing is lost.
  for (const table of ['gear', 'transactions', 'trades', 'duels', 'quests', 'missions', 'pets', 'feature_activity', 'feature_transactions', 'rolls', 'auctions', 'expeditions']) {
    if (has(table)) moveRows(db, table, target);
  }
  if (has('clans')) moveNamedRows(db, 'clans', target);
  if (has('companies')) moveNamedRows(db, 'companies', target);

  // Tables keyed by (guild_id, ...): merge matching member rows.
  for (const table of ['achievements', 'character', 'jobs', 'prestige', 'properties', 'clan_members', 'clan_invites', 'employees', 'seasons', 'dungeons', 'titans']) {
    if (has(table)) mergeComposite(db, table, target);
  }
}

/**
 * Merge every per-server RPG row into one shared scope. Safe to call on each
 * boot: rows already in the shared scope are left alone, and old rows only
 * exist until the first run moves them.
 */
export function migrateSharedRpg(db) {
  if (!db || migrating) return SHARED_GUILD_ID;
  migrationChecked = true;
  migrating = true;
  try {
    const tables = SHARED_TABLES.filter((table) => tableExists(db, table));
    let target = envShared || config.allowedGuildIds[0] || '';
    if (!target && tables.includes('users')) {
      const pick = db.prepare(
        `SELECT guild_id, COUNT(*) AS members, COALESCE(SUM(balance), 0) AS total
         FROM rpg_users GROUP BY guild_id
         ORDER BY members DESC, total DESC, guild_id ASC LIMIT 1`,
      ).get();
      if (pick?.guild_id) target = String(pick.guild_id);
    }
    if (!target) target = 'global';
    SHARED_GUILD_ID = target;

    // Every guild id that still has rows becomes part of the shared scope, so
    // a server that comes back later reads the same total.
    for (const table of tables) {
      for (const row of db.prepare(`SELECT DISTINCT guild_id FROM rpg_${table}`).all()) {
        const id = String(row.guild_id || '').trim();
        if (id && id !== target) guildIds.add(id);
      }
    }
    registerGuildIds(config.allowedGuildIds);

    if (tables.length) {
      db.transaction(() => mergeTables(db, tables, target))();
    }
    log.info(`shared RPG profile active: total progress is kept in ${target}`);
    return target;
  } finally {
    migrating = false;
  }
}

installSharedRpg();
registerGuildIds(config.allowedGuildIds);
