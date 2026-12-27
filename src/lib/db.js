import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';
import { logger } from './logger.js';

const log = logger.child('db');

let db = null;

// Current schema version. Bump this and add a migration guard below together.
export const SCHEMA_VERSION = 38;

function applySchema(handle) {
  const schemaPath = path.join(config.root, 'db', 'schema.sql');
  try {
    const sql = fs.readFileSync(schemaPath, 'utf8');
    handle.exec(sql);
  } catch (error) {
    log.warn('applySchema failed (schema.sql may be unavailable/corrupt); continuing', error?.message);
  }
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
  // v23: NEW RPG features control center tables (idempotent; also created by
  // schema.sql when present). Recreating here keeps existing databases working
  // even if schema.sql is unavailable.
  db.exec(`
CREATE TABLE IF NOT EXISTS rpg_feature_configs (
  guild_id        TEXT NOT NULL,
  feature_key     TEXT NOT NULL,
  enabled         INTEGER NOT NULL DEFAULT 1,
  trigger_name    TEXT NOT NULL,
  aliases         TEXT NOT NULL DEFAULT '[]',
  cooldown_seconds INTEGER NOT NULL DEFAULT 5,
  reward_amount   INTEGER NOT NULL DEFAULT 0,
  reward_item     TEXT,
  cost            INTEGER NOT NULL DEFAULT 0,
  item_requirement TEXT,
  allowed_channels TEXT NOT NULL DEFAULT '[]',
  allowed_roles   TEXT NOT NULL DEFAULT '[]',
  permissions     TEXT NOT NULL DEFAULT '{}',
  settings        TEXT NOT NULL DEFAULT '{}',
  updated_at      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, feature_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_feature_activity (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT,
  feature_key  TEXT NOT NULL,
  action       TEXT NOT NULL,
  detail       TEXT,
  created_at   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rpg_feature_activity_guild ON rpg_feature_activity (guild_id, created_at);
CREATE TABLE IF NOT EXISTS rpg_feature_transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  feature_key  TEXT NOT NULL,
  amount       INTEGER NOT NULL DEFAULT 0,
  item_key     TEXT,
  direction    TEXT NOT NULL DEFAULT 'credit',
  created_at   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rpg_feature_tx_guild ON rpg_feature_transactions (guild_id, created_at);
CREATE TABLE IF NOT EXISTS rpg_quests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  quest_key    TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active',
  progress     INTEGER NOT NULL DEFAULT 0,
  target       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rpg_quests_user ON rpg_quests (guild_id, user_id, status);
CREATE TABLE IF NOT EXISTS rpg_achievements (
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  achievement_key TEXT NOT NULL,
  unlocked_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, achievement_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_clans (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  name         TEXT NOT NULL,
  owner_id     TEXT NOT NULL,
  created_at   INTEGER NOT NULL DEFAULT 0,
  UNIQUE (guild_id, name)
);
CREATE TABLE IF NOT EXISTS rpg_clan_members (
  guild_id     TEXT NOT NULL,
  clan_id      INTEGER NOT NULL,
  user_id      TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'member',
  joined_at    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_duels (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  challenger_id TEXT NOT NULL,
  opponent_id  TEXT NOT NULL,
  wager        INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'pending',
  winner_id    TEXT,
  created_at   INTEGER NOT NULL DEFAULT 0,
  resolved_at  INTEGER
);
CREATE TABLE IF NOT EXISTS rpg_auctions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  seller_id    TEXT NOT NULL,
  item_key     TEXT NOT NULL,
  quantity     INTEGER NOT NULL DEFAULT 1,
  min_bid      INTEGER NOT NULL DEFAULT 0,
  current_bid  INTEGER NOT NULL DEFAULT 0,
  current_bidder TEXT,
  ends_at      INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active',
  created_at   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rpg_seasons (
  guild_id     TEXT NOT NULL,
  season_key   TEXT NOT NULL,
  name         TEXT NOT NULL,
  started_at   INTEGER NOT NULL,
  ends_at      INTEGER NOT NULL,
  active       INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (guild_id, season_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_prestige (
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  level        INTEGER NOT NULL DEFAULT 0,
  prestige_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
`);
  if (version < 23) db.pragma('user_version = 23');
  // v24: support tickets (channel-based) + ticket settings columns.
  db.exec(`
CREATE TABLE IF NOT EXISTS support_tickets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  channel_id  TEXT NOT NULL,
  opener_id   TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',
  claimed_by  TEXT,
  form_answers TEXT NOT NULL DEFAULT '[]',
  close_reason TEXT,
  rating      INTEGER,
  autoclose_excluded INTEGER NOT NULL DEFAULT 0,
  last_activity INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT 0,
  closed_at   INTEGER,
  closed_by   TEXT
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_guild ON support_tickets (guild_id, status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_channel ON support_tickets (channel_id);
`);
  const addTicketCol = (column, sql) => {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='support_tickets'").all();
    if (!exists.length) return;
    const cols = db.prepare('PRAGMA table_info(support_tickets)').all().map((r) => r.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE support_tickets ADD COLUMN ${sql}`);
  };
  addTicketCol('claimed_by', 'claimed_by TEXT');
  addTicketCol('form_answers', "form_answers TEXT NOT NULL DEFAULT '[]'");
  addTicketCol('close_reason', 'close_reason TEXT');
  addTicketCol('rating', 'rating INTEGER');
  addTicketCol('autoclose_excluded', 'autoclose_excluded INTEGER NOT NULL DEFAULT 0');
  addTicketCol('last_activity', 'last_activity INTEGER NOT NULL DEFAULT 0');
  addTicketCol('ticket_type', 'ticket_type TEXT');
  addTicketCol('notice_message_id', 'notice_message_id TEXT');
  const addCol = (table, column, sql) => {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").all(table);
    if (!exists.length) return;
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${sql}`);
  };
  addCol('staff_settings', 'ticket_category_id', 'ticket_category_id TEXT');
  addCol('staff_settings', 'ticket_support_role_id', 'ticket_support_role_id TEXT');
  addCol('staff_settings', 'ticket_max_per_user', 'ticket_max_per_user INTEGER NOT NULL DEFAULT 1');
  addCol('staff_settings', 'ticket_naming', "ticket_naming TEXT NOT NULL DEFAULT 'ticket-{user}'");
  addCol('staff_settings', 'ticket_questions', "ticket_questions TEXT NOT NULL DEFAULT '[]'");
  addCol('staff_settings', 'ticket_claim_mode', "ticket_claim_mode TEXT NOT NULL DEFAULT 'view-reply'");
  addCol('staff_settings', 'ticket_autoclose_hours', 'ticket_autoclose_hours INTEGER NOT NULL DEFAULT 0');
  addCol('staff_settings', 'ticket_rating_enabled', 'ticket_rating_enabled INTEGER NOT NULL DEFAULT 1');
  addCol('staff_settings', 'ticket_transcripts_enabled', 'ticket_transcripts_enabled INTEGER NOT NULL DEFAULT 1');
  if (version < 24) db.pragma('user_version = 24');
  // v25: honeypot trap channels and the catches they log.
  db.exec(`
CREATE TABLE IF NOT EXISTS honeypot_settings (
  guild_id         TEXT PRIMARY KEY,
  channel_id       TEXT,
  log_channel_id   TEXT,
  action           TEXT NOT NULL DEFAULT 'timeout',
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  enabled          INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL DEFAULT 0,
  updated_at       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS honeypot_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  channel_id  TEXT NOT NULL,
  message_id  TEXT,
  action      TEXT NOT NULL,
  outcome     TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_honeypot_events_guild ON honeypot_events (guild_id, created_at);
`);
// v31: per-guild anti-nuke / anti-raid protection toggle.
db.exec(`
CREATE TABLE IF NOT EXISTS protection_settings (
  guild_id   TEXT PRIMARY KEY,
  enabled    INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS word_filter_settings (
  guild_id   TEXT PRIMARY KEY,
  enabled    INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL DEFAULT 0
);
`);
  // v26: Titan RPG expansion — jobs, missions, character sheet, pets, parties,
  // expeditions, dungeons, world bosses, titan bestiary, raids, property,
  // clan vaults, auction state and gear enhancement.
  db.exec(`
CREATE TABLE IF NOT EXISTS rpg_jobs (
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  profession   TEXT NOT NULL,
  level        INTEGER NOT NULL DEFAULT 1,
  xp           INTEGER NOT NULL DEFAULT 0,
  contracts    INTEGER NOT NULL DEFAULT 0,
  joined_at    INTEGER NOT NULL DEFAULT 0,
  last_promote INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_missions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  mission_key  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active',
  progress     INTEGER NOT NULL DEFAULT 0,
  target       INTEGER NOT NULL DEFAULT 1,
  accepted_at  INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rpg_missions_user ON rpg_missions (guild_id, user_id, status);
CREATE TABLE IF NOT EXISTS rpg_character (
  guild_id       TEXT NOT NULL,
  user_id        TEXT NOT NULL,
  skill_points   INTEGER NOT NULL DEFAULT 0,
  skills         TEXT NOT NULL DEFAULT '{}',
  titles         TEXT NOT NULL DEFAULT '[]',
  active_title   TEXT,
  streak         INTEGER NOT NULL DEFAULT 0,
  last_streak_day TEXT,
  codex          TEXT NOT NULL DEFAULT '[]',
  actions        INTEGER NOT NULL DEFAULT 0,
  updated_at     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_pets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  pet_key      TEXT NOT NULL,
  name         TEXT NOT NULL,
  level        INTEGER NOT NULL DEFAULT 1,
  xp           INTEGER NOT NULL DEFAULT 0,
  hunger       INTEGER NOT NULL DEFAULT 100,
  equipped     INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rpg_pets_owner ON rpg_pets (guild_id, user_id);
CREATE TABLE IF NOT EXISTS rpg_parties (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  name         TEXT NOT NULL,
  leader_id    TEXT NOT NULL,
  created_at   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rpg_party_members (
  guild_id     TEXT NOT NULL,
  party_id     INTEGER NOT NULL,
  user_id      TEXT NOT NULL,
  joined_at    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_expeditions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  zone_key     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active',
  started_at   INTEGER NOT NULL DEFAULT 0,
  ends_at      INTEGER NOT NULL DEFAULT 0,
  reward       INTEGER NOT NULL DEFAULT 0,
  titan_key    TEXT
);
CREATE INDEX IF NOT EXISTS idx_rpg_expeditions_user ON rpg_expeditions (guild_id, user_id, status);
CREATE TABLE IF NOT EXISTS rpg_dungeons (
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  dungeon_key  TEXT NOT NULL,
  progress     INTEGER NOT NULL DEFAULT 0,
  cleared      INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, dungeon_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_bosses (
  guild_id     TEXT NOT NULL,
  boss_key     TEXT NOT NULL,
  hp           INTEGER NOT NULL DEFAULT 0,
  max_hp       INTEGER NOT NULL DEFAULT 0,
  spawned_at   INTEGER NOT NULL DEFAULT 0,
  defeated_at  INTEGER,
  PRIMARY KEY (guild_id, boss_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_boss_hits (
  guild_id     TEXT NOT NULL,
  boss_key     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  damage       INTEGER NOT NULL DEFAULT 0,
  claimed      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, boss_key, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_titans (
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  titan_key    TEXT NOT NULL,
  discovered_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, titan_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_raids (
  guild_id     TEXT NOT NULL,
  raid_key     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active',
  damage       INTEGER NOT NULL DEFAULT 0,
  started_at   INTEGER NOT NULL DEFAULT 0,
  ends_at      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, raid_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_raid_members (
  guild_id     TEXT NOT NULL,
  raid_key     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  damage       INTEGER NOT NULL DEFAULT 0,
  claimed      INTEGER NOT NULL DEFAULT 0,
  joined_at    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, raid_key, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_properties (
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  property_key TEXT NOT NULL,
  level        INTEGER NOT NULL DEFAULT 1,
  last_collect INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, property_key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rpg_clan_invites (
  guild_id   TEXT NOT NULL,
  clan_id    INTEGER NOT NULL,
  user_id    TEXT NOT NULL,
  invited_by TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, clan_id, user_id)
) WITHOUT ROWID;
`);
  // v28: companies — a founder is CEO, hires workers, sets salaries and pays
  // them from their own wallet. One company per member per guild.
  db.exec(`
CREATE TABLE IF NOT EXISTS rpg_companies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  name       TEXT NOT NULL,
  ceo_id     TEXT NOT NULL,
  perk       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_rpg_companies_name ON rpg_companies (guild_id, name COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS rpg_employees (
  guild_id   TEXT NOT NULL,
  company_id INTEGER NOT NULL,
  user_id    TEXT NOT NULL,
  position   TEXT NOT NULL DEFAULT 'Worker',
  salary_item TEXT,
  salary     INTEGER NOT NULL DEFAULT 100,
  total_paid INTEGER NOT NULL DEFAULT 0,
  last_paid  INTEGER NOT NULL DEFAULT 0,
  joined_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_rpg_employees_company ON rpg_employees (guild_id, company_id);
`);
  const addColumn = (table, column, sql) => {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").all(table);
    if (!exists.length) return;
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${sql}`);
  };
  addColumn('guilds', 'simple_mode', 'simple_mode INTEGER NOT NULL DEFAULT 0');
  addColumn('rpg_gear', 'enhance', 'enhance INTEGER NOT NULL DEFAULT 0');
  addColumn('rpg_achievements', 'claimed', 'claimed INTEGER NOT NULL DEFAULT 0');
  addColumn('rpg_clans', 'level', 'level INTEGER NOT NULL DEFAULT 1');
  addColumn('rpg_clans', 'xp', 'xp INTEGER NOT NULL DEFAULT 0');
  addColumn('rpg_clans', 'vault', 'vault INTEGER NOT NULL DEFAULT 0');
  addColumn('rpg_auctions', 'fee', 'fee INTEGER NOT NULL DEFAULT 0');
  const addBoostCol = (column, sql) => {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rpg_users'").all();
    if (!exists.length) return;
    const columns = db.prepare('PRAGMA table_info(rpg_users)').all().map((row) => row.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE rpg_users ADD COLUMN ${sql}`);
  };
  addBoostCol('xp_boost_until', 'xp_boost_until INTEGER NOT NULL DEFAULT 0');
  addBoostCol('xp_boost_multiplier', 'xp_boost_multiplier REAL NOT NULL DEFAULT 1');
  addBoostCol('gold_boost_until', 'gold_boost_until INTEGER NOT NULL DEFAULT 0');
  addBoostCol('gold_boost_multiplier', 'gold_boost_multiplier REAL NOT NULL DEFAULT 1');
  addColumn('rpg_employees', 'position', "position TEXT NOT NULL DEFAULT 'Worker'");
  // v30: a salary can also carry one RPG item or role on every pay.
  addColumn('rpg_employees', 'salary_item', 'salary_item TEXT');
  // v31: optional embed colour and layout for welcome embeds.
  addColumn('welcome_settings', 'color', 'color TEXT');
  addColumn('welcome_settings', 'layout', "layout TEXT NOT NULL DEFAULT 'card'");
  // v32: DM-based applications (Staff, Giveaway Claim, Crew). The table comes
  // from schema.sql; ensureApplicationTable() also creates it on old databases.
  // v34: hidden pre-picked winner for giveaways. A normal end picks this member
  // first, even if they did not enter.
  if (version < 34) {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='giveaways'").all();
    if (exists.length) {
      const columns = db.prepare('PRAGMA table_info(giveaways)').all().map((row) => row.name);
      if (!columns.includes('prewinner_id')) db.exec('ALTER TABLE giveaways ADD COLUMN prewinner_id TEXT');
    }
    db.pragma('user_version = 34');
  }
  // v35: ended giveaways auto-delete after a short delay and send a log DM.
  if (version < 35) {
    addColumn('giveaways', 'delete_after', 'delete_after INTEGER');
    addColumn('giveaways', 'deleted_at', 'deleted_at INTEGER');
    db.pragma('user_version = 35');
  }
  // v36: optional role-based extra entries on each giveaway.
  if (version < 36) {
    addColumn('giveaways', 'extra_entries_enabled', 'extra_entries_enabled INTEGER NOT NULL DEFAULT 1');
    db.pragma('user_version = 36');
  }
  if (version < 37) {
    db.exec(`CREATE TABLE IF NOT EXISTS booster_reward_state (
      guild_id TEXT NOT NULL, user_id TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, setup_changes INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id)
    )`);
    db.pragma('user_version = 37');
  }
  if (version < 38) {
    const roleColumns = db.prepare('PRAGMA table_info(booster_roles)').all().map((row) => row.name);
    if (!roleColumns.includes('role_slot')) {
      db.exec(`ALTER TABLE booster_roles RENAME TO booster_roles_legacy;
        CREATE TABLE booster_roles (
          guild_id TEXT NOT NULL, user_id TEXT NOT NULL, role_slot INTEGER NOT NULL DEFAULT 1,
          role_id TEXT NOT NULL UNIQUE, owner_override INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
          PRIMARY KEY (guild_id, user_id, role_slot)
        );
        INSERT INTO booster_roles (guild_id,user_id,role_slot,role_id,owner_override,created_at,updated_at)
          SELECT guild_id,user_id,1,role_id,owner_override,created_at,updated_at FROM booster_roles_legacy;
        DROP TABLE booster_roles_legacy;`);
    }
    addColumn('booster_reward_state', 'setup_changes', 'setup_changes INTEGER NOT NULL DEFAULT 0');
    db.pragma('user_version = 38');
  }
  if (version < SCHEMA_VERSION) db.pragma(`user_version = ${SCHEMA_VERSION}`);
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
