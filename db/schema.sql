-- SyntaxBot database schema (SQLite).
-- Applied automatically at startup; migrations are tracked with PRAGMA user_version.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- One row per guild the bot has seen.
CREATE TABLE IF NOT EXISTS guilds (
  guild_id          TEXT PRIMARY KEY,
  prefix            TEXT    NOT NULL DEFAULT '!',
  language          TEXT    NOT NULL DEFAULT 'en',
  premium_until     INTEGER NOT NULL DEFAULT 0,   -- unix seconds
  read_enabled      INTEGER NOT NULL DEFAULT 1,   -- master switch for message learning
  autogen_enabled   INTEGER NOT NULL DEFAULT 0,
  autogen_every     INTEGER NOT NULL DEFAULT 120, -- messages between automatic posts
  autogen_types     TEXT    NOT NULL DEFAULT '["text"]',
  interval_min      INTEGER NOT NULL DEFAULT 0,   -- minutes, 0 = disabled
  interval_max      INTEGER NOT NULL DEFAULT 0,
  randomize_interval INTEGER NOT NULL DEFAULT 0,
  event_types       TEXT    NOT NULL DEFAULT '[]',-- ["member_join","boost","daily"]
  mentions_enabled  INTEGER NOT NULL DEFAULT 1,
  links_enabled     INTEGER NOT NULL DEFAULT 1,
  simple_mode       INTEGER NOT NULL DEFAULT 0,   -- 1 = small clean slash command list only
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

-- Per-channel overrides. NULL means "inherit from guild".
CREATE TABLE IF NOT EXISTS channels (
  guild_id          TEXT NOT NULL,
  channel_id        TEXT NOT NULL,
  read_enabled      INTEGER,
  autogen_enabled   INTEGER,
  autogen_every     INTEGER,
  interval_min      INTEGER,
  interval_max      INTEGER,
  randomize_interval INTEGER,
  types             TEXT,
  updated_at        INTEGER NOT NULL,
  PRIMARY KEY (guild_id, channel_id)
);

-- Learned message corpus. Pruned per channel to keep the database bounded.
CREATE TABLE IF NOT EXISTS messages (
  id          TEXT PRIMARY KEY,
  guild_id    TEXT NOT NULL,
  channel_id  TEXT NOT NULL,
  author_id   TEXT NOT NULL,
  content     TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages (guild_id, channel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_author  ON messages (guild_id, author_id);

-- Markov-chain transition counts: prefix (space-joined context) -> next token.
CREATE TABLE IF NOT EXISTS markov (
  guild_id   TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  prefix     TEXT NOT NULL,
  token      TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (guild_id, channel_id, prefix, token)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_markov_prefix ON markov (guild_id, channel_id, prefix);

-- Custom word filters.
CREATE TABLE IF NOT EXISTS filters (
  guild_id TEXT NOT NULL,
  word     TEXT NOT NULL,
  added_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, word)
);

-- Daily counters for the dashboard and /information.
CREATE TABLE IF NOT EXISTS stats (
  guild_id  TEXT NOT NULL,
  day       TEXT NOT NULL, -- YYYY-MM-DD (UTC)
  learned   INTEGER NOT NULL DEFAULT 0,
  generated INTEGER NOT NULL DEFAULT 0,
  commands  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);

-- Message totals are separate from learned content, so disabling learning does not stop counts.
CREATE TABLE IF NOT EXISTS message_counts (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, day)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_message_counts_guild_day ON message_counts (guild_id, day);

-- Moderation history recorded by /modstats record.
CREATE TABLE IF NOT EXISTS moderation_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('warned','kicked','banned','unbanned','timed_out','jailed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moderation_actions_guild_time ON moderation_actions (guild_id, created_at);

CREATE TABLE IF NOT EXISTS welcome_settings (
  guild_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'Welcome to {server}!',
  description TEXT NOT NULL DEFAULT 'Hello {user}, welcome to **{server}**! We hope you enjoy your time here!',
  banner_url TEXT,
  color TEXT,
  layout TEXT NOT NULL DEFAULT 'card'
);

-- Persistent guild XP and leveling, isolated from any currency/economy data.
CREATE TABLE IF NOT EXISTS xp_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  cooldown_seconds INTEGER NOT NULL DEFAULT 60,
  min_xp INTEGER NOT NULL DEFAULT 15,
  max_xp INTEGER NOT NULL DEFAULT 30,
  daily_goal INTEGER NOT NULL DEFAULT 10,
  daily_bonus INTEGER NOT NULL DEFAULT 50,
  icon_type TEXT NOT NULL DEFAULT 'star',
  level_channel_id TEXT,
  boost_multiplier REAL NOT NULL DEFAULT 1,
  boost_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS xp_users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  total_xp INTEGER NOT NULL DEFAULT 0,
  last_xp_at INTEGER NOT NULL DEFAULT 0,
  activity_day TEXT NOT NULL DEFAULT '',
  activity_count INTEGER NOT NULL DEFAULT 0,
  daily_bonus_day TEXT NOT NULL DEFAULT '',
  last_message_hash TEXT NOT NULL DEFAULT '',
  last_message_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_xp_users_leaderboard ON xp_users (guild_id, total_xp DESC);

-- XP earned per UTC day, so weekly and monthly boards can rank period activity
-- without touching the lifetime total in xp_users.
CREATE TABLE IF NOT EXISTS xp_daily (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL, -- YYYY-MM-DD (UTC)
  xp INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, day)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_xp_daily_guild_day ON xp_daily (guild_id, day);

-- Automatic weekly/monthly leaderboard delivery.
CREATE TABLE IF NOT EXISTS leaderboard_settings (
  guild_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  channel_id TEXT,
  weekly INTEGER NOT NULL DEFAULT 1,
  monthly INTEGER NOT NULL DEFAULT 1,
  levels INTEGER NOT NULL DEFAULT 1,
  messages INTEGER NOT NULL DEFAULT 1,
  reset_hour INTEGER NOT NULL DEFAULT 0,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  week_start INTEGER NOT NULL DEFAULT 1, -- 1 = Monday … 7 = Sunday
  month_day INTEGER NOT NULL DEFAULT 1,
  last_weekly TEXT,
  last_monthly TEXT
);

CREATE TABLE IF NOT EXISTS xp_rewards (
  guild_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  role_id TEXT NOT NULL,
  PRIMARY KEY (guild_id, level),
  UNIQUE (guild_id, role_id)
) WITHOUT ROWID;

-- Images collected from channels that allow reading, used as meme material.
CREATE TABLE IF NOT EXISTS images (
  guild_id   TEXT NOT NULL,
  url        TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  author_id  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- File name of the local copy in IMAGE_CACHE_DIR. NULL until it is cached.
  local_path TEXT,
  PRIMARY KEY (guild_id, url)
);

-- Premium activation keys (minted by the server owner, redeemed by guild admins).
CREATE TABLE IF NOT EXISTS premium_keys (
  key           TEXT PRIMARY KEY,
  duration_days INTEGER NOT NULL,
  note          TEXT,
  created_at    INTEGER NOT NULL,
  redeemed_at   INTEGER,
  redeemed_guild TEXT,
  redeemed_by   TEXT
);

-- Optional per-guild personal roles for server boosters.
CREATE TABLE IF NOT EXISTS booster_settings (
  guild_id     TEXT PRIMARY KEY,
  enabled      INTEGER NOT NULL DEFAULT 0,
  default_color TEXT NOT NULL DEFAULT '#5865F2',
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

-- Only roles created by this feature are tracked and eligible for cleanup.
CREATE TABLE IF NOT EXISTS booster_roles (
  guild_id       TEXT NOT NULL,
  user_id        TEXT NOT NULL,
  role_slot      INTEGER NOT NULL DEFAULT 1,
  role_id        TEXT NOT NULL UNIQUE,
  owner_override INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, role_slot)
);

CREATE TABLE IF NOT EXISTS booster_reward_state (
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  active      INTEGER NOT NULL DEFAULT 0,
  setup_changes INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);

-- Dashboard login sessions (express-session store).
CREATE TABLE IF NOT EXISTS sessions (
  sid    TEXT PRIMARY KEY,
  sess   TEXT NOT NULL,
  expire INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions (expire);

-- Legacy-prefix invocation counters (used by /botinfo and the dashboard).
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Staff team: promotion announcements, the rank ladder and activity quotas.
CREATE TABLE IF NOT EXISTS staff_settings (
  guild_id                TEXT PRIMARY KEY,
  announcement_channel_id TEXT,
  log_channel_id          TEXT,
  announce_default        INTEGER NOT NULL DEFAULT 1,
  ping_default            INTEGER NOT NULL DEFAULT 0,
  message_template        TEXT,
  strikes_enabled         INTEGER NOT NULL DEFAULT 1,
  owner_role_id           TEXT,
  coowner_role_id         TEXT,
  updated_at              INTEGER NOT NULL DEFAULT 0
);

-- Ladder order and quota targets. `position` is the ladder order: larger is
-- more senior, so the highest configured role a member holds wins.
CREATE TABLE IF NOT EXISTS staff_ranks (
  guild_id      TEXT NOT NULL,
  role_id       TEXT NOT NULL,
  label         TEXT NOT NULL DEFAULT '',
  position      INTEGER NOT NULL DEFAULT 0,
  weekly_quota  INTEGER NOT NULL DEFAULT 0,
  monthly_quota INTEGER NOT NULL DEFAULT 0,
  monthly_ticket_quota INTEGER NOT NULL DEFAULT 0, -- support tickets handled per month
  weekly_invite_quota INTEGER NOT NULL DEFAULT 2,  -- valid invites brought in per week
  quota_metric  TEXT NOT NULL DEFAULT 'messages', -- messages | xp
  PRIMARY KEY (guild_id, role_id)
) WITHOUT ROWID;

-- Support tickets a staff member handled, logged by /ticket. One row per
-- member per UTC day; the monthly quota sums the days in the period.
CREATE TABLE IF NOT EXISTS staff_tickets (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  day        TEXT NOT NULL, -- YYYY-MM-DD (UTC)
  count      INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, day)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_staff_tickets_guild_day ON staff_tickets (guild_id, day);

CREATE TABLE IF NOT EXISTS staff_promotions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id          TEXT NOT NULL,
  user_id           TEXT NOT NULL,
  promoted_by       TEXT NOT NULL,
  previous_role_ids TEXT NOT NULL DEFAULT '[]',
  removed_role_ids  TEXT NOT NULL DEFAULT '[]',
  new_role_id       TEXT NOT NULL,
  reason            TEXT NOT NULL DEFAULT '',
  announced         INTEGER NOT NULL DEFAULT 0,
  kind              TEXT NOT NULL DEFAULT 'promotion', -- promotion | demotion
  created_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_promotions_guild_time ON staff_promotions (guild_id, created_at);

-- Verified invite joins, one row per invitee, used by the weekly staff invite
-- quota. Only joins the bot could attribute to exactly one changed invite are
-- recorded here; self-invites are never recorded.
CREATE TABLE IF NOT EXISTS staff_invites (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  inviter_id  TEXT NOT NULL,
  invitee_id  TEXT NOT NULL,
  invite_code TEXT,
  day         TEXT NOT NULL, -- YYYY-MM-DD (UTC)
  created_at  INTEGER NOT NULL,
  UNIQUE (guild_id, invitee_id)
);
CREATE INDEX IF NOT EXISTS idx_staff_invites_inviter ON staff_invites (guild_id, inviter_id, day);

-- One strike per member per completed quota period. The UNIQUE key is what
-- makes re-running the strike sweep safe: a period can never strike twice.
CREATE TABLE IF NOT EXISTS staff_strikes (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id          TEXT NOT NULL,
  user_id           TEXT NOT NULL,
  role_id           TEXT,
  period_kind       TEXT NOT NULL, -- weekly | monthly
  period_key        TEXT NOT NULL,
  period_start      TEXT NOT NULL,
  period_end        TEXT NOT NULL,
  required_messages INTEGER NOT NULL DEFAULT 0,
  actual_messages   INTEGER NOT NULL DEFAULT 0,
  required_tickets  INTEGER NOT NULL DEFAULT 0,
  actual_tickets    INTEGER NOT NULL DEFAULT 0,
  required_invites  INTEGER NOT NULL DEFAULT 0,
  actual_invites    INTEGER NOT NULL DEFAULT 0,
  reason            TEXT NOT NULL DEFAULT '',
  strike_number     INTEGER NOT NULL DEFAULT 1,
  issued_by         TEXT,
  created_at        INTEGER NOT NULL,
  UNIQUE (guild_id, user_id, period_kind, period_key)
);
CREATE INDEX IF NOT EXISTS idx_staff_strikes_user ON staff_strikes (guild_id, user_id, created_at);

-- Community vouches: one row per submitted vouch, kept for the audit trail
-- after removal (removed_at set) so deleted vouches stop counting.
CREATE TABLE IF NOT EXISTS vouch_settings (
  guild_id             TEXT PRIMARY KEY,
  vouch_channel_id     TEXT,
  log_channel_id       TEXT,
  cooldown_hours       INTEGER NOT NULL DEFAULT 24,
  min_account_age_days INTEGER NOT NULL DEFAULT 0,
  required_role_id     TEXT,
  allow_self           INTEGER NOT NULL DEFAULT 0,
  color                TEXT NOT NULL DEFAULT '#57f287',
  updated_at           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vouches (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id      TEXT NOT NULL,
  author_id     TEXT NOT NULL,
  target_id     TEXT NOT NULL,
  reason        TEXT NOT NULL DEFAULT '',
  channel_id    TEXT,
  message_id    TEXT,
  created_at    INTEGER NOT NULL,
  removed_by    TEXT,
  removed_at    INTEGER,
  remove_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_vouches_target ON vouches (guild_id, target_id, removed_at);
CREATE INDEX IF NOT EXISTS idx_vouches_author ON vouches (guild_id, author_id, created_at);

-- Member-to-member reputation points (rep+ / rep-): a running score per
-- member, and how much of each giver's daily allowance they have spent.
CREATE TABLE IF NOT EXISTS rep_scores (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0,
  positive   INTEGER NOT NULL DEFAULT 0,
  negative   INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS rep_points (
  guild_id      TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  day           TEXT NOT NULL,
  positive_used INTEGER NOT NULL DEFAULT 0,
  negative_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, day)
);

-- Extra bot owners on top of BOT_OWNER_IDS, managed with /botowner.
CREATE TABLE IF NOT EXISTS bot_owners (
  user_id    TEXT PRIMARY KEY,
  added_by   TEXT,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

-- ------------------------------------------------------------------------- *
-- RPG economy. Every balance-changing operation runs inside one SQLite
-- transaction; balances are constrained to non-negative whole Shards.
-- ------------------------------------------------------------------------- *

CREATE TABLE IF NOT EXISTS rpg_users (
  guild_id         TEXT NOT NULL,
  user_id          TEXT NOT NULL,
  balance          INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  total_earned     INTEGER NOT NULL DEFAULT 0,
  total_spent      INTEGER NOT NULL DEFAULT 0,
  xp               INTEGER NOT NULL DEFAULT 0,
  level            INTEGER NOT NULL DEFAULT 1,
  last_daily       INTEGER,
  protection_until INTEGER NOT NULL DEFAULT 0,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_rpg_users_rich ON rpg_users (guild_id, balance DESC);

-- Persistent cooldowns. Unlike the in-memory command cooldowns, these survive
-- restarts and are claimed atomically with the reward.
CREATE TABLE IF NOT EXISTS rpg_cooldowns (
  guild_id  TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  command   TEXT NOT NULL,
  ready_at  INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, command)
) WITHOUT ROWID;

-- Stackable non-gear items: cards, cigarettes, property and role cards that
-- have not been moved into rpg_collectibles.
CREATE TABLE IF NOT EXISTS rpg_inventory (
  guild_id  TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  item_key  TEXT NOT NULL,
  quantity  INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  PRIMARY KEY (guild_id, user_id, item_key)
) WITHOUT ROWID;

-- Physical gear instances. Each can be equipped, merged, listed or sold.
CREATE TABLE IF NOT EXISTS rpg_gear (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('sword','helmet','armor','boots','ring')),
  class       INTEGER NOT NULL CHECK (class BETWEEN 1 AND 30),
  durability  INTEGER NOT NULL DEFAULT 100 CHECK (durability >= 0),
  equipped    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rpg_gear_owner ON rpg_gear (guild_id, user_id, kind, class);

-- Collectible role cards, one row per member per role.
CREATE TABLE IF NOT EXISTS rpg_collectibles (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  item_key   TEXT NOT NULL,
  equipped   INTEGER NOT NULL DEFAULT 0,
  role_id    TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, user_id, item_key)
);
CREATE INDEX IF NOT EXISTS idx_rpg_collectibles_owner ON rpg_collectibles (guild_id, user_id);

-- Roles created by the bot for collectible cards. Keeping the mapping means
-- /role manage never assigns an unrelated server role that happens to share
-- a name with a card.
CREATE TABLE IF NOT EXISTS rpg_card_roles (
  guild_id   TEXT NOT NULL,
  item_key   TEXT NOT NULL,
  role_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, item_key)
) WITHOUT ROWID;

-- Player market. gear_id is unique so one physical item cannot be listed twice.
CREATE TABLE IF NOT EXISTS rpg_market (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  seller_id  TEXT NOT NULL,
  item_type  TEXT NOT NULL CHECK (item_type IN ('collectible','gear','card')),
  item_key   TEXT,
  gear_id    INTEGER,
  price      INTEGER NOT NULL CHECK (price > 0),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_rpg_market_gear ON rpg_market (gear_id) WHERE gear_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rpg_market_collectible ON rpg_market (guild_id, seller_id, item_key)
  WHERE item_key IS NOT NULL AND item_type = 'collectible';
CREATE UNIQUE INDEX IF NOT EXISTS idx_rpg_market_card ON rpg_market (guild_id, seller_id, item_key)
  WHERE item_key IS NOT NULL AND item_type = 'card';

-- Per-guild roll stock and the last restock day. Stock is replenished to the
-- daily values once per UTC day and persists across restarts.
CREATE TABLE IF NOT EXISTS rpg_roll_stock (
  guild_id    TEXT NOT NULL,
  item_key    TEXT NOT NULL,
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  daily_stock INTEGER NOT NULL DEFAULT 0 CHECK (daily_stock >= 0),
  PRIMARY KEY (guild_id, item_key)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS rpg_roll_state (
  guild_id       TEXT PRIMARY KEY,
  last_restock_day TEXT NOT NULL,
  last_restock_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS rpg_rolls (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  item_key   TEXT NOT NULL,
  rarity     TEXT NOT NULL,
  price      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rpg_rolls_guild ON rpg_rolls (guild_id, created_at);

-- Channel drops created by exploration/scavenging. claimed_by is set once.
CREATE TABLE IF NOT EXISTS rpg_drops (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  channel_id TEXT,
  amount     INTEGER NOT NULL CHECK (amount > 0),
  expires_at INTEGER NOT NULL,
  claimed_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rpg_drops_active ON rpg_drops (guild_id, claimed_by, expires_at);

CREATE TABLE IF NOT EXISTS rpg_transactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  from_user  TEXT,
  to_user    TEXT,
  amount     INTEGER NOT NULL CHECK (amount >= 0),
  kind       TEXT NOT NULL,
  memo       TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rpg_transactions_guild ON rpg_transactions (guild_id, created_at);

-- Guild-configured automatic replies when a message contains a trigger phrase.
-- channel_id NULL means the rule applies in every channel.
CREATE TABLE IF NOT EXISTS auto_responders (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  trigger_norm TEXT NOT NULL,
  trigger_text TEXT NOT NULL,
  response     TEXT NOT NULL,
  channel_id   TEXT,
  created_by   TEXT,
  created_at   INTEGER NOT NULL,
  UNIQUE (guild_id, trigger_norm)
);
CREATE INDEX IF NOT EXISTS idx_auto_responders_guild ON auto_responders (guild_id, created_at);

-- Guild-configured automatic reactions when a message contains a trigger phrase.
-- channel_id NULL means the rule applies in every channel.
CREATE TABLE IF NOT EXISTS auto_reactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  trigger_norm TEXT NOT NULL,
  trigger_text TEXT NOT NULL,
  emoji        TEXT NOT NULL,
  channel_id   TEXT,
  created_by   TEXT,
  created_at   INTEGER NOT NULL,
  UNIQUE (guild_id, trigger_norm)
);
CREATE INDEX IF NOT EXISTS idx_auto_reactions_guild ON auto_reactions (guild_id, created_at);

-- Server verification message. One row per guild holds the wording of the
-- embed and the role the button grants, so re-running /verify edits the same
-- posted message instead of hard-coding the text in the command.
CREATE TABLE IF NOT EXISTS verify_settings (
  guild_id     TEXT PRIMARY KEY,
  role_id      TEXT,
  unverified_role_id TEXT,
  channel_id   TEXT,
  message_id   TEXT,
  title        TEXT,
  description  TEXT,
  button_label TEXT,
  color        TEXT,
  updated_at   INTEGER NOT NULL DEFAULT 0
);

-- Boost announcement wording. One row per guild; the description is a
-- template with {user}, {name}, {server} and {count} placeholders.
CREATE TABLE IF NOT EXISTS boost_messages (
  guild_id    TEXT PRIMARY KEY,
  enabled     INTEGER NOT NULL DEFAULT 1,
  channel_id  TEXT,
  title       TEXT,
  description TEXT,
  color       TEXT,
  thumbnail   TEXT,
  updated_at  INTEGER NOT NULL DEFAULT 0
);

-- Purchasable rank cards (themes for /rank). One row per member per owned
-- card; equipped = 1 marks the card /rank renders.
CREATE TABLE IF NOT EXISTS rpg_rank_cards (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  card_key   TEXT NOT NULL,
  equipped   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, card_key)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_rpg_rank_cards_owner ON rpg_rank_cards (guild_id, user_id);

-- Voice activity: an open session per member plus their accumulated seconds,
-- so the VOICE panel on a rank card is a real number.
CREATE TABLE IF NOT EXISTS voice_sessions (
  guild_id  TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS voice_time (
  guild_id TEXT NOT NULL,
  user_id  TEXT NOT NULL,
  seconds  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;

-- UwU lock: one active (or expired, cleaned lazily) lock per member. Messages
-- from a locked member are rewritten until expires_at passes.
CREATE TABLE IF NOT EXISTS uwu_locks (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  locked_by  TEXT,
  created_at INTEGER NOT NULL,
  style      TEXT NOT NULL DEFAULT 'uwu',
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_uwu_locks_expiry ON uwu_locks (guild_id, expires_at);

-- Member-to-member trades. Both sides are recorded up front and moved in one
-- transaction when the target accepts, so a trade can never half-complete.
CREATE TABLE IF NOT EXISTS rpg_trades (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id      TEXT NOT NULL,
  from_user     TEXT NOT NULL,
  to_user       TEXT NOT NULL,
  from_shards   INTEGER NOT NULL DEFAULT 0 CHECK (from_shards >= 0),
  to_shards     INTEGER NOT NULL DEFAULT 0 CHECK (to_shards >= 0),
  from_item_key TEXT,
  from_gear_id  INTEGER,
  to_item_key   TEXT,
  to_gear_id    INTEGER,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','accepted','declined','cancelled','expired')),
  created_at    INTEGER NOT NULL,
  resolved_at   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rpg_trades_user ON rpg_trades (guild_id, status, from_user, to_user);

-- Warnings issued with /warn, kept separately from the aggregate counters in
-- moderation_actions so the reason and moderator stay reviewable.
CREATE TABLE IF NOT EXISTS member_warnings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  reason       TEXT NOT NULL DEFAULT 'No reason provided',
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_member_warnings_user ON member_warnings (guild_id, user_id, created_at);

-- One AFK note per member. Cleared the next time they speak.
CREATE TABLE IF NOT EXISTS afk_status (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  reason     TEXT NOT NULL DEFAULT 'AFK',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;

-- Members who completed OAuth verification, kept so the Verified role can be
-- handed back after a restore without asking everyone to verify again.
CREATE TABLE IF NOT EXISTS verified_users (
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  method      TEXT NOT NULL DEFAULT 'oauth',
  verified_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_verified_users_guild ON verified_users (guild_id, verified_at);

-- Latest server snapshot created by /verify backup (or /verify setup). The
-- payload is JSON so the restore path can grow without another migration.
CREATE TABLE IF NOT EXISTS verify_backups (
  guild_id   TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

-- Secret text-command jail: the Jail role/channel ids and the roles a member
-- had before being jailed, so `unjail @member` can put them back.
CREATE TABLE IF NOT EXISTS jail_settings (
  guild_id   TEXT PRIMARY KEY,
  role_id    TEXT,
  channel_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS jail_records (
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  role_ids    TEXT NOT NULL DEFAULT '[]',
  reason      TEXT NOT NULL DEFAULT 'No reason provided',
  moderator_id TEXT NOT NULL,
  jailed_at   INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
) WITHOUT ROWID;

-- Secret `gstart`/`gend`/`greroll` giveaway commands. The message id is the
-- primary key so reaction entries and timers find the giveaway again after a
-- restart. Status is active, ended or deleted.
CREATE TABLE IF NOT EXISTS giveaways (
  message_id       TEXT PRIMARY KEY,
  guild_id         TEXT NOT NULL,
  channel_id       TEXT NOT NULL,
  host_id          TEXT NOT NULL,
  prize            TEXT NOT NULL,
  winners          INTEGER NOT NULL DEFAULT 1,
  ends_at          INTEGER NOT NULL,
  created_at       INTEGER NOT NULL DEFAULT 0,
  ended_at         INTEGER,
  status           TEXT NOT NULL DEFAULT 'active',
  paused           INTEGER NOT NULL DEFAULT 0,
  paused_at        INTEGER,
  required_role_id TEXT,
  required_level   INTEGER NOT NULL DEFAULT 0,
  winner_ids       TEXT NOT NULL DEFAULT '',
  prize_code       TEXT,
  code_claimed_by  TEXT NOT NULL DEFAULT '',
  image_url        TEXT,
  prewinner_id     TEXT,
  delete_after     INTEGER,
  deleted_at       INTEGER,
  extra_entries_enabled INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_giveaways_status ON giveaways (guild_id, status, ends_at);

CREATE TABLE IF NOT EXISTS giveaway_entries (
  message_id TEXT NOT NULL,
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  entered_at INTEGER NOT NULL DEFAULT 0,
  bonus      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (message_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_giveaway_entries_user ON giveaway_entries (guild_id, user_id);

-- NEW RPG features (v23): per-guild feature configuration, activity/transaction
-- logs and minimal state tables. All integrate with the existing economy.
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

-- Giveaways that start on their own at a later time.
CREATE TABLE IF NOT EXISTS giveaway_schedules (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id         TEXT NOT NULL,
  channel_id       TEXT NOT NULL,
  host_id          TEXT NOT NULL,
  prize            TEXT NOT NULL,
  winners          INTEGER NOT NULL DEFAULT 1,
  duration_seconds INTEGER NOT NULL,
  starts_at        INTEGER NOT NULL,
  required_role_id TEXT,
  required_level   INTEGER NOT NULL DEFAULT 0,
  prize_code       TEXT,
  image_url        TEXT,
  status           TEXT NOT NULL DEFAULT 'pending',
  created_at       INTEGER NOT NULL DEFAULT 0,
  message_id       TEXT
);
CREATE INDEX IF NOT EXISTS idx_giveaway_schedules_due
  ON giveaway_schedules (status, starts_at);

-- Reusable giveaway setups, per server.
CREATE TABLE IF NOT EXISTS giveaway_templates (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id         TEXT NOT NULL,
  name             TEXT NOT NULL,
  prize            TEXT,
  winners          INTEGER NOT NULL DEFAULT 1,
  duration_seconds INTEGER NOT NULL DEFAULT 3600,
  required_role_id TEXT,
  required_level   INTEGER NOT NULL DEFAULT 0,
  prize_code       TEXT,
  image_url        TEXT,
  is_default       INTEGER NOT NULL DEFAULT 0,
  created_by       TEXT,
  created_at       INTEGER NOT NULL DEFAULT 0,
  UNIQUE (guild_id, name)
);

-- DM-based applications: Staff, Giveaway Claim and Crew (one question at a time in DMs).
CREATE TABLE IF NOT EXISTS dm_applications (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id          TEXT NOT NULL,
  user_id           TEXT NOT NULL,
  type              TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'in_progress',
  step              INTEGER NOT NULL DEFAULT 0,
  answers           TEXT NOT NULL DEFAULT '[]',
  review_channel_id TEXT,
  review_message_id TEXT,
  reviewer_id       TEXT,
  reason            TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  completed_at      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_dm_applications_user ON dm_applications (user_id, status);
CREATE INDEX IF NOT EXISTS idx_dm_applications_guild ON dm_applications (guild_id, status);
