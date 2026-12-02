import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';
import { logger } from './logger.js';

const log = logger.child('db');

let db = null;

function applySchema(handle) {
  const schemaPath = path.join(config.root, 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  handle.exec(sql);
}

export function openDatabase(filename = config.databasePath) {
  if (db) return db;
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });

  db = new Database(filename);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  applySchema(db);

  const version = db.pragma('user_version', { simple: true });
  if (version < 1) {
    db.pragma('user_version = 1');
  }
  // v2: keep a local copy of collected images so expiring Discord CDN links do
  // not break meme generation. The column check keeps this idempotent.
  if (version < 2) {
    const columns = db.prepare('PRAGMA table_info(images)').all().map((column) => column.name);
    if (!columns.includes('local_path')) db.exec('ALTER TABLE images ADD COLUMN local_path TEXT');
    db.pragma('user_version = 2');
  }
  // v3: add guild settings and role ownership records for booster roles.
  if (version < 3) {
    db.pragma('user_version = 3');
  }
  // v4: optional banner image for configurable welcome embeds.
  if (version < 4) {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='welcome_settings'").all();
    if (tables.length) {
      const columns = db.prepare('PRAGMA table_info(welcome_settings)').all().map((column) => column.name);
      if (!columns.includes('banner_url')) db.exec('ALTER TABLE welcome_settings ADD COLUMN banner_url TEXT');
    }
    db.pragma('user_version = 4');
  }
  // v5: isolated persistent XP settings, balances, and level rewards.
  if (version < 5) db.pragma('user_version = 5');
  // v6: staff promotions and quotas, community vouches, runtime bot owners.
  if (version < 6) db.pragma('user_version = 6');
  // v7: monthly support-ticket quotas for staff ranks and their daily log.
  if (version < 7) {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='staff_ranks'").all();
    if (tables.length) {
      const columns = db.prepare('PRAGMA table_info(staff_ranks)').all().map((column) => column.name);
      if (!columns.includes('monthly_ticket_quota')) {
        db.exec('ALTER TABLE staff_ranks ADD COLUMN monthly_ticket_quota INTEGER NOT NULL DEFAULT 0');
      }
    }
    db.pragma('user_version = 7');
  }
  // v8: Titan Shards RPG economy, inventory, gear, rolls and marketplace.
  // The tables are created by schema.sql above (idempotent, IF NOT EXISTS).
  if (version < 8) db.pragma('user_version = 8');
  // v9: track the Discord roles the bot creates for collectible role cards.
  if (version < 9) db.pragma('user_version = 9');
  // v10: guild-configured automatic replies and reactions.
  if (version < 10) db.pragma('user_version = 10');
  // v11: the channel level-up announcements are posted in.
  if (version < 11) {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='xp_settings'").all();
    if (tables.length) {
      const columns = db.prepare('PRAGMA table_info(xp_settings)').all().map((column) => column.name);
      if (!columns.includes('level_channel_id')) db.exec('ALTER TABLE xp_settings ADD COLUMN level_channel_id TEXT');
    }
    db.pragma('user_version = 11');
  }
  // v12: the restricted role held by new members until they verify.
  if (version < 12) {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='verify_settings'").all();
    if (tables.length) {
      const columns = db.prepare('PRAGMA table_info(verify_settings)').all().map((column) => column.name);
      if (!columns.includes('unverified_role_id')) {
        db.exec('ALTER TABLE verify_settings ADD COLUMN unverified_role_id TEXT');
      }
    }
    db.pragma('user_version = 12');
  }
  // v13: weekly staff invite quotas, verified invite joins, strikes and the
  // Owner/Co-Owner exemptions. New tables come from schema.sql; existing
  // databases only need the added columns.
  if (version < 13) {
    const addColumn = (table, column, definition) => {
      const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").all(table);
      if (!exists.length) return;
      const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((entry) => entry.name);
      if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    };
    addColumn('staff_ranks', 'weekly_invite_quota', 'INTEGER NOT NULL DEFAULT 2');
    addColumn('staff_settings', 'strikes_enabled', 'INTEGER NOT NULL DEFAULT 1');
    addColumn('staff_settings', 'owner_role_id', 'TEXT');
    addColumn('staff_settings', 'coowner_role_id', 'TEXT');
    addColumn('staff_promotions', 'kind', "TEXT NOT NULL DEFAULT 'promotion'");
    db.pragma('user_version = 13');
  }
  // v14: member-to-member trades. The table comes from schema.sql above.
  if (version < 14) db.pragma('user_version = 14');
  // v15: /warn history and /afk status. Both tables come from schema.sql.
  if (version < 15) db.pragma('user_version = 15');
  // v16: /uwulock, /lisplock and /shakelock share one lock table with a style.
  if (version < 16) {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='uwu_locks'").all();
    if (exists.length) {
      const columns = db.prepare('PRAGMA table_info(uwu_locks)').all().map((column) => column.name);
      if (!columns.includes('style')) db.exec("ALTER TABLE uwu_locks ADD COLUMN style TEXT NOT NULL DEFAULT 'uwu'");
    }
    db.pragma('user_version = 16');
  }
  // v17: OAuth-verified member roster and restorable verification snapshots.
  // Both tables come from schema.sql above.
  if (version < 17) db.pragma('user_version = 17');
  // v18: secret `jail`/`unjail` text commands keep the Jail setup and the
  // roles a member had before jail. Both tables come from schema.sql.
  if (version < 18) db.pragma('user_version = 18');
  // v19: secret giveaway commands keep giveaways and their entries so timers
  // and reactions survive a restart. Both tables come from schema.sql.
  if (version < 19) db.pragma('user_version = 19');
  // v20: prize codes and per-member bonus entries for giveaways.
  if (version < 20) {
    const addColumn = (table, column, sql) => {
      const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);
      if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${sql}`);
    };
    addColumn('giveaways', 'prize_code', 'prize_code TEXT');
    addColumn('giveaways', 'code_claimed_by', "code_claimed_by TEXT NOT NULL DEFAULT ''");
    addColumn('giveaway_entries', 'bonus', 'bonus INTEGER NOT NULL DEFAULT 0');
    db.pragma('user_version = 20');
  }
  // v21: reputation scores and daily rep+ / rep- allowances. Both tables come
  // from schema.sql above.
  if (version < 21) db.pragma('user_version = 21');
  // v22: optional image/gif on giveaway embeds.
  if (version < 22) {
    const columns = db.prepare('PRAGMA table_info(giveaways)').all().map((row) => row.name);
    if (!columns.includes('image_url')) db.exec('ALTER TABLE giveaways ADD COLUMN image_url TEXT');
    db.pragma('user_version = 22');
  }
  // v23: NEW RPG features control center tables (schema.sql, idempotent).
  if (version < 23) db.pragma('user_version = 23');
  log.info(`database ready at ${filename}`);
  return db;
}

export function getDb() {
  if (!db) openDatabase();
  return db;
}

export function closeDatabase() {
  if (db) {
    try {
      db.close();
    } catch (error) {
      log.warn('failed to close database', error);
    }
    db = null;
  }
}

export function inTransaction(fn) {
  const handle = getDb();
  const wrapped = handle.transaction(fn);
  return wrapped();
}
