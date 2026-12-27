import { getDb, inTransaction } from './db.js';
import { normalizeAutoTrigger } from './auto.js';

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */

export const DEFAULT_GUILD = {
  prefix: '!',
  language: 'en',
  premium_until: 0,
  read_enabled: 1,
  autogen_enabled: 0,
  autogen_every: 120,
  autogen_types: '["text"]',
  interval_min: 0,
  interval_max: 0,
  randomize_interval: 0,
  event_types: '[]',
  mentions_enabled: 1,
  links_enabled: 1,
  simple_mode: 0,
};

const guildCache = new Map();
const CACHE_TTL = 5_000;

export function getGuildSettings(guildId) {
  const cached = guildCache.get(guildId);
  const now = Date.now();
  if (cached && now - cached.at < CACHE_TTL) return cached.value;

  const row = getDb().prepare('SELECT * FROM guilds WHERE guild_id = ?').get(guildId);
  let value;
  if (row) {
    value = row;
  } else if (!/^\d{5,32}$/.test(String(guildId || ''))) {
    // The DM scope is not a server: return defaults and do not create a guild
    // row that the dashboard would list.
    value = { guild_id: guildId, ...DEFAULT_GUILD, created_at: 0, updated_at: 0 };
  } else {
    const ts = Math.floor(now / 1000);
    getDb()
      .prepare(
        `INSERT INTO guilds (guild_id, created_at, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (guild_id) DO NOTHING`,
      )
      .run(guildId, ts, ts);
    value = { guild_id: guildId, ...DEFAULT_GUILD, created_at: ts, updated_at: ts };
  }
  const parsed = {
    ...value,
    autogen_types: safeParse(value.autogen_types, ['text']),
    event_types: safeParse(value.event_types, []),
    // keep raw column names for direct DB writers
    autogen_types_raw: value.autogen_types,
    event_types_raw: value.event_types,
  };
  guildCache.set(guildId, { at: now, value: parsed });
  return parsed;
}

export function updateGuildSettings(guildId, patch) {
  getGuildSettings(guildId); // ensure the row exists
  const fields = [];
  const params = [];
  const allowed = Object.keys(DEFAULT_GUILD);
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.includes(key)) continue;
    fields.push(`${key} = ?`);
    params.push(value);
  }
  if (!fields.length) return getGuildSettings(guildId);
  fields.push('updated_at = ?');
  params.push(Math.floor(Date.now() / 1000), guildId);
  getDb().prepare(`UPDATE guilds SET ${fields.join(', ')} WHERE guild_id = ?`).run(...params);
  guildCache.delete(guildId);
  return getGuildSettings(guildId);
}

export function listGuilds() {
  return getDb().prepare('SELECT * FROM guilds ORDER BY guild_id').all();
}

export function clearGuildCache(guildId) {
  if (guildId) guildCache.delete(guildId);
  else guildCache.clear();
}

export function getChannelSettings(guildId, channelId) {
  const row = getDb()
    .prepare('SELECT * FROM channels WHERE guild_id = ? AND channel_id = ?')
    .get(guildId, channelId);
  return row || null;
}

export function listChannelSettings(guildId) {
  return getDb().prepare('SELECT * FROM channels WHERE guild_id = ? ORDER BY channel_id').all(guildId);
}

export function upsertChannelSettings(guildId, channelId, patch) {
  const allowed = [
    'read_enabled',
    'autogen_enabled',
    'autogen_every',
    'interval_min',
    'interval_max',
    'randomize_interval',
    'types',
  ];
  const existing = getChannelSettings(guildId, channelId);
  const ts = Math.floor(Date.now() / 1000);
  if (!existing) {
    const cols = ['guild_id', 'channel_id', 'updated_at'];
    const values = [guildId, channelId, ts];
    for (const key of allowed) {
      if (patch[key] !== undefined) {
        cols.push(key);
        values.push(patch[key]);
      }
    }
    getDb()
      .prepare(`INSERT INTO channels (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
      .run(...values);
    return getChannelSettings(guildId, channelId);
  }
  const fields = [];
  const params = [];
  for (const key of allowed) {
    if (patch[key] === undefined) continue;
    fields.push(`${key} = ?`);
    params.push(patch[key]);
  }
  if (fields.length) {
    fields.push('updated_at = ?');
    params.push(ts, guildId, channelId);
    getDb().prepare(`UPDATE channels SET ${fields.join(', ')} WHERE guild_id = ? AND channel_id = ?`).run(...params);
  }
  return getChannelSettings(guildId, channelId);
}

/** Effective settings for a channel (channel overrides on top of guild defaults). */
export function effectiveChannelConfig(guildId, channelId) {
  const guild = getGuildSettings(guildId);
  const channel = getChannelSettings(guildId, channelId);
  const pick = (key, fallback) => {
    if (!channel) return guild[key] ?? fallback;
    return channel[key] === null || channel[key] === undefined ? guild[key] ?? fallback : channel[key];
  };
  return {
    guild,
    channel,
    readEnabled: Boolean(pick('read_enabled', 1)),
    autogenEnabled: Boolean(pick('autogen_enabled', 0)),
    autogenEvery: pick('autogen_every', 120),
    intervalMin: pick('interval_min', 0),
    intervalMax: pick('interval_max', 0),
    randomize: Boolean(pick('randomize_interval', 0)),
    types: channel?.types ? safeParse(channel.types, guild.autogen_types) : guild.autogen_types,
    language: guild.language,
    mentionsEnabled: Boolean(guild.mentions_enabled),
    linksEnabled: Boolean(guild.links_enabled),
    premium: isPremiumGuild(guildId),
  };
}

/* ------------------------------------------------------------------ *
 * Premium
 * ------------------------------------------------------------------ */

export function isPremiumGuild(guildId) {
  if (!guildId) return false;
  const row = getDb().prepare('SELECT premium_until FROM guilds WHERE guild_id = ?').get(guildId);
  if (!row) return false;
  return row.premium_until > Math.floor(Date.now() / 1000);
}

export function grantPremium(guildId, days, { note = null } = {}) {
  getGuildSettings(guildId);
  const now = Math.floor(Date.now() / 1000);
  const row = getDb().prepare('SELECT premium_until FROM guilds WHERE guild_id = ?').get(guildId);
  const base = Math.max(now, row?.premium_until || 0);
  const until = base + days * 86_400;
  getDb()
    .prepare('UPDATE guilds SET premium_until = ?, updated_at = ? WHERE guild_id = ?')
    .run(until, now, guildId);
  clearGuildCache(guildId);
  if (note) getDb().prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(`premium_note:${guildId}`, note);
  return until;
}

export function revokePremium(guildId) {
  getDb()
    .prepare('UPDATE guilds SET premium_until = 0, updated_at = ? WHERE guild_id = ?')
    .run(Math.floor(Date.now() / 1000), guildId);
  clearGuildCache(guildId);
}

export function createPremiumKey({ key, days, note = null }) {
  getDb()
    .prepare('INSERT INTO premium_keys (key, duration_days, note, created_at) VALUES (?, ?, ?, ?)')
    .run(key, days, note, Math.floor(Date.now() / 1000));
  return key;
}

export function redeemPremiumKey(key, guildId, userId) {
  const row = getDb().prepare('SELECT * FROM premium_keys WHERE key = ?').get(key);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.redeemed_at) return { ok: false, reason: 'redeemed' };
  const ts = Math.floor(Date.now() / 1000);
  const result = getDb()
    .prepare(
      `UPDATE premium_keys SET redeemed_at = ?, redeemed_guild = ?, redeemed_by = ?
       WHERE key = ? AND redeemed_at IS NULL`,
    )
    .run(ts, guildId, userId || null, key);
  if (result.changes === 0) return { ok: false, reason: 'redeemed' };
  const until = grantPremium(guildId, row.duration_days, { note: row.note });
  return { ok: true, days: row.duration_days, until };
}

export function listPremiumKeys(limit = 50) {
  return getDb()
    .prepare('SELECT * FROM premium_keys ORDER BY created_at DESC LIMIT ?')
    .all(limit);
}

/* ------------------------------------------------------------------ *
 * Booster roles
 * ------------------------------------------------------------------ */

export function getBoosterSettings(guildId) {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    `INSERT INTO booster_settings (guild_id, created_at, updated_at)
     VALUES (?, ?, ?) ON CONFLICT (guild_id) DO NOTHING`,
  ).run(guildId, now, now);
  return db.prepare('SELECT * FROM booster_settings WHERE guild_id = ?').get(guildId);
}

export function updateBoosterSettings(guildId, patch) {
  getBoosterSettings(guildId);
  const allowed = ['enabled', 'default_color'];
  const fields = [];
  const params = [];
  for (const key of allowed) {
    if (patch[key] === undefined) continue;
    fields.push(`${key} = ?`);
    params.push(patch[key]);
  }
  if (!fields.length) return getBoosterSettings(guildId);
  fields.push('updated_at = ?');
  params.push(Math.floor(Date.now() / 1000), guildId);
  getDb().prepare(`UPDATE booster_settings SET ${fields.join(', ')} WHERE guild_id = ?`).run(...params);
  return getBoosterSettings(guildId);
}

export function getBoosterRole(guildId, userId, roleSlot = 1) {
  return getDb().prepare('SELECT * FROM booster_roles WHERE guild_id = ? AND user_id = ? AND role_slot = ?')
    .get(guildId, userId, roleSlot) || null;
}

export function listBoosterRolesForMember(guildId, userId) {
  return getDb().prepare('SELECT * FROM booster_roles WHERE guild_id = ? AND user_id = ? ORDER BY role_slot')
    .all(guildId, userId);
}

export function saveBoosterRole({ guildId, userId, roleId, roleSlot = 1, ownerOverride = false }) {
  const now = Math.floor(Date.now() / 1000);
  getDb()
    .prepare(
      `INSERT INTO booster_roles (guild_id, user_id, role_slot, role_id, owner_override, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, user_id, role_slot) DO UPDATE SET
         role_id = excluded.role_id,
         owner_override = excluded.owner_override,
         updated_at = excluded.updated_at`,
    )
    .run(guildId, userId, roleSlot, roleId, ownerOverride ? 1 : 0, now, now);
}

export function deleteBoosterRole(guildId, userId, roleSlot = null) {
  const query = roleSlot === null
    ? 'DELETE FROM booster_roles WHERE guild_id = ? AND user_id = ?'
    : 'DELETE FROM booster_roles WHERE guild_id = ? AND user_id = ? AND role_slot = ?';
  return getDb().prepare(query).run(...(roleSlot === null ? [guildId, userId] : [guildId, userId, roleSlot])).changes > 0;
}

export function consumeBoosterRoleSetup(guildId, userId) {
  const db = getDb();
  const row = db.prepare('SELECT active, setup_changes FROM booster_reward_state WHERE guild_id=? AND user_id=?')
    .get(guildId, userId);
  if (!row?.active) return { ok: false, reason: 'not-active' };
  if (Number(row.setup_changes) >= 4) return { ok: false, reason: 'limit' };
  db.prepare('UPDATE booster_reward_state SET setup_changes=setup_changes+1,updated_at=? WHERE guild_id=? AND user_id=?')
    .run(Math.floor(Date.now() / 1000), guildId, userId);
  const used = Number(row.setup_changes) + 1;
  return { ok: true, used, remaining: Math.max(0, 4 - used) };
}

export function countBoosterRoles(guildId) {
  return getDb().prepare('SELECT COUNT(*) AS count FROM booster_roles WHERE guild_id = ?').get(guildId).count;
}

/* ------------------------------------------------------------------ *
 * Message corpus + Markov chain
 * ------------------------------------------------------------------ */

/**
 * Store one message. Returns the number of rows written: 0 means the message was
 * already known, and callers must not learn from it a second time (otherwise a
 * repeated backfill doubles every transition count).
 */
export function insertMessage({ id, guildId, channelId, authorId, content, createdAt }) {
  return getDb()
    .prepare(
      `INSERT INTO messages (id, guild_id, channel_id, author_id, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO NOTHING`,
    )
    .run(id, guildId, channelId, authorId, content, createdAt).changes;
}

export function pruneChannelMessages(guildId, channelId, keep = 5000) {
  getDb()
    .prepare(
      `DELETE FROM messages WHERE guild_id = ? AND channel_id = ? AND id NOT IN (
         SELECT id FROM messages WHERE guild_id = ? AND channel_id = ?
         ORDER BY created_at DESC LIMIT ?
       )`,
    )
    .run(guildId, channelId, guildId, channelId, keep);
}

export function addMarkovTransitions(guildId, channelId, transitions) {
  if (!transitions.length) return;
  const stmt = getDb().prepare(
    `INSERT INTO markov (guild_id, channel_id, prefix, token, count) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (guild_id, channel_id, prefix, token) DO UPDATE SET count = count + excluded.count`,
  );
  inTransaction(() => {
    for (const [prefix, token, count] of transitions) {
      stmt.run(guildId, channelId, prefix, token, count);
    }
  });
}

export function getMarkovRows(guildId, channelId) {
  return getDb()
    .prepare('SELECT prefix, token, count FROM markov WHERE guild_id = ? AND channel_id = ?')
    .all(guildId, channelId);
}

export function listLearnedChannels(guildId) {
  return getDb()
    .prepare(
      `SELECT channel_id, SUM(count) AS weight FROM markov
       WHERE guild_id = ? GROUP BY channel_id ORDER BY weight DESC LIMIT 20`,
    )
    .all(guildId);
}

/**
 * Keep a channel's chain bounded. Called after pruning the message corpus:
 * once a channel exceeds the cap, drop one-off transitions and keep the
 * frequent ones, which are what generation actually uses.
 */
export function pruneMarkov(guildId, channelId, maxRows = 200_000) {
  const db = getDb();
  let total = countMarkovRows(guildId, channelId);
  if (total <= maxRows) return 0;
  let removed = 0;
  // Drop the least useful transitions first, one count level at a time, so the
  // channel actually gets back under the cap instead of only losing singletons.
  for (let threshold = 1; threshold <= 10 && total > maxRows; threshold += 1) {
    const result = db
      .prepare('DELETE FROM markov WHERE guild_id = ? AND channel_id = ? AND count <= ?')
      .run(guildId, channelId, threshold);
    removed += result.changes;
    total -= result.changes;
    if (!result.changes) break;
  }
  return removed;
}

export function countMarkovRows(guildId, channelId) {
  return getDb()
    .prepare('SELECT COUNT(*) AS c FROM markov WHERE guild_id = ? AND channel_id = ?')
    .get(guildId, channelId).c;
}

export function corpusStats(guildId) {
  const db = getDb();
  const messages = db
    .prepare('SELECT COUNT(*) AS c FROM messages WHERE guild_id = ?')
    .get(guildId).c;
  const channels = db
    .prepare('SELECT COUNT(DISTINCT channel_id) AS c FROM messages WHERE guild_id = ?')
    .get(guildId).c;
  const transitions = db
    .prepare('SELECT COUNT(*) AS c FROM markov WHERE guild_id = ?')
    .get(guildId).c;
  const images = db.prepare('SELECT COUNT(*) AS c FROM images WHERE guild_id = ?').get(guildId).c;
  return { messages, channels, transitions, images };
}

export function getRecentMessages(guildId, channelId, limit = 200) {
  return getDb()
    .prepare(
      `SELECT author_id, content, created_at FROM messages
       WHERE guild_id = ? AND channel_id = ?
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(guildId, channelId, limit);
}

export function getUserMessages(guildId, authorId, limit = 100) {
  return getDb()
    .prepare(
      `SELECT channel_id, content, created_at FROM messages
       WHERE guild_id = ? AND author_id = ? ORDER BY created_at DESC LIMIT ?`,
    )
    .all(guildId, authorId, limit);
}

export function countUserMessages(guildId, authorId) {
  return getDb()
    .prepare('SELECT COUNT(*) AS c FROM messages WHERE guild_id = ? AND author_id = ?')
    .get(guildId, authorId).c;
}

export function recordMessageCount(guildId, userId, timestamp = Date.now()) {
  const day = new Date(timestamp).toISOString().slice(0, 10);
  getDb().prepare(`INSERT INTO message_counts (guild_id,user_id,day,count) VALUES (?,?,?,1)
    ON CONFLICT(guild_id,user_id,day) DO UPDATE SET count=count+1`).run(guildId, userId, day);
}

export function getMessageCounts(guildId, userId, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  const start = (days) => new Date(now - (days - 1) * 86400000).toISOString().slice(0, 10);
  const stmt = getDb().prepare('SELECT COALESCE(SUM(count),0) AS n FROM message_counts WHERE guild_id=? AND user_id=? AND day>=?');
  const total = getDb().prepare('SELECT COALESCE(SUM(count),0) AS n FROM message_counts WHERE guild_id=? AND user_id=?');
  return { today: stmt.get(guildId,userId,today).n, week: stmt.get(guildId,userId,start(7)).n, month: stmt.get(guildId,userId,start(30)).n, total: total.get(guildId,userId).n };
}

export function recordModerationAction({ guildId, userId, moderatorId, action, createdAt = Math.floor(Date.now()/1000) }) {
  const allowed = new Set(['warned','kicked','banned','unbanned','timed_out','jailed']);
  if (!allowed.has(action)) throw new Error('Unsupported moderation action');
  getDb().prepare('INSERT INTO moderation_actions (guild_id,user_id,moderator_id,action,created_at) VALUES (?,?,?,?,?)')
    .run(guildId,userId,moderatorId,action,createdAt);
}

export function getModerationStats(guildId, now = Math.floor(Date.now()/1000)) {
  const actions = ['warned','kicked','banned','unbanned','timed_out','jailed'];
  const rows = getDb().prepare(`SELECT action, SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS d7,
    SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS d14, COUNT(*) AS total
    FROM moderation_actions WHERE guild_id=? GROUP BY action`).all(now-7*86400,now-14*86400,guildId);
  const byAction = new Map(rows.map((r) => [r.action,r]));
  return Object.fromEntries(actions.map((action) => { const r=byAction.get(action); return [action,{days7:r?.d7||0,days14:r?.d14||0,all:r?.total||0}]; }));
}

export function getWelcomeSettings(guildId) {
  return getDb().prepare('SELECT * FROM welcome_settings WHERE guild_id=?').get(guildId) || null;
}

export function saveWelcomeSettings({ guildId, channelId, title, description, bannerUrl = null, color = undefined, layout = undefined }) {
  const existing = getWelcomeSettings(guildId);
  const nextColor = color === undefined ? existing?.color ?? null : color;
  const nextLayout = layout === undefined ? existing?.layout || 'card' : layout;
  getDb().prepare(`INSERT INTO welcome_settings (guild_id,channel_id,title,description,banner_url,color,layout) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(guild_id) DO UPDATE SET channel_id=excluded.channel_id,title=excluded.title,description=excluded.description,banner_url=excluded.banner_url,color=excluded.color,layout=excluded.layout`)
    .run(guildId, channelId, title, description, bannerUrl, nextColor, nextLayout);
}

export function deleteWelcomeSettings(guildId) {
  return getDb().prepare('DELETE FROM welcome_settings WHERE guild_id=?').run(guildId).changes > 0;
}

export function wipeGuild(guildId) {
  const db = getDb();
  const files = listImageFiles(guildId);
  inTransaction(() => {
    db.prepare('DELETE FROM messages WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM markov WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM images WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM message_counts WHERE guild_id = ?').run(guildId);
  });
  return files;
}

export function wipeChannel(guildId, channelId) {
  const db = getDb();
  const files = listImageFiles(guildId, channelId);
  inTransaction(() => {
    db.prepare('DELETE FROM messages WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId);
    db.prepare('DELETE FROM markov WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId);
    db.prepare('DELETE FROM images WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId);
  });
  return files;
}

/** Delete stored images (all channels or one) and report their cache files. */
export function wipeImages(guildId, channelId = null) {
  const db = getDb();
  const files = listImageFiles(guildId, channelId);
  const removed = channelId
    ? db.prepare('DELETE FROM images WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId).changes
    : db.prepare('DELETE FROM images WHERE guild_id = ?').run(guildId).changes;
  return { removed, files };
}

/** Delete one member's messages; returns the channels they were stored in. */
export function wipeUser(guildId, authorId) {
  const db = getDb();
  const channels = db
    .prepare('SELECT DISTINCT channel_id FROM messages WHERE guild_id = ? AND author_id = ?')
    .all(guildId, authorId)
    .map((row) => row.channel_id);
  inTransaction(() => {
    db.prepare('DELETE FROM messages WHERE guild_id = ? AND author_id = ?').run(guildId, authorId);
    db.prepare('DELETE FROM message_counts WHERE guild_id = ? AND user_id = ?').run(guildId, authorId);
  });
  return channels;
}

/** Every stored message body for one channel, oldest first (chain rebuilds). */
export function listChannelMessageContents(guildId, channelId) {
  return getDb()
    .prepare('SELECT content FROM messages WHERE guild_id = ? AND channel_id = ? ORDER BY created_at')
    .all(guildId, channelId);
}

export function clearChannelMarkov(guildId, channelId) {
  getDb().prepare('DELETE FROM markov WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId);
}

/* ------------------------------------------------------------------ *
 * Filters
 * ------------------------------------------------------------------ */

export function listFilters(guildId) {
  return getDb().prepare('SELECT word FROM filters WHERE guild_id = ? ORDER BY word').all(guildId).map((r) => r.word);
}

export function addFilter(guildId, word, addedBy = null) {
  getDb()
    .prepare('INSERT OR IGNORE INTO filters (guild_id, word, added_by, created_at) VALUES (?, ?, ?, ?)')
    .run(guildId, word.toLowerCase(), addedBy, Math.floor(Date.now() / 1000));
}

export function removeFilter(guildId, word) {
  return getDb()
    .prepare('DELETE FROM filters WHERE guild_id = ? AND word = ?')
    .run(guildId, word.toLowerCase()).changes;
}

/* ------------------------------------------------------------------ *
 * Automatic replies and reactions
 * ------------------------------------------------------------------ */

function mapAutoResponder(row) {
  return {
    id: row.id,
    trigger_text: row.trigger_text,
    trigger_norm: row.trigger_norm,
    response: row.response,
    channel_id: row.channel_id,
    created_by: row.created_by,
    created_at: row.created_at,
  };
}

function mapAutoReaction(row) {
  return {
    id: row.id,
    trigger_text: row.trigger_text,
    trigger_norm: row.trigger_norm,
    emoji: row.emoji,
    channel_id: row.channel_id,
    created_by: row.created_by,
    created_at: row.created_at,
  };
}

export function listAutoResponders(guildId) {
  return getDb()
    .prepare('SELECT * FROM auto_responders WHERE guild_id = ? ORDER BY created_at, id')
    .all(guildId)
    .map(mapAutoResponder);
}

export function addAutoResponder({ guildId, trigger, response, channelId = null, createdBy = null }) {
  const triggerNorm = normalizeAutoTrigger(trigger);
  if (!triggerNorm) return false;
  const result = getDb()
    .prepare(
      `INSERT OR IGNORE INTO auto_responders
         (guild_id, trigger_norm, trigger_text, response, channel_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(guildId, triggerNorm, String(trigger).trim(), String(response).trim(), channelId, createdBy, Math.floor(Date.now() / 1000));
  return result.changes > 0;
}

export function removeAutoResponder(guildId, trigger) {
  return getDb()
    .prepare('DELETE FROM auto_responders WHERE guild_id = ? AND trigger_norm = ?')
    .run(guildId, normalizeAutoTrigger(trigger)).changes;
}

export function clearAutoResponders(guildId) {
  return getDb().prepare('DELETE FROM auto_responders WHERE guild_id = ?').run(guildId).changes;
}

export function listAutoReactions(guildId) {
  return getDb()
    .prepare('SELECT * FROM auto_reactions WHERE guild_id = ? ORDER BY created_at, id')
    .all(guildId)
    .map(mapAutoReaction);
}

export function addAutoReaction({ guildId, trigger, emoji, channelId = null, createdBy = null }) {
  const triggerNorm = normalizeAutoTrigger(trigger);
  if (!triggerNorm) return false;
  const result = getDb()
    .prepare(
      `INSERT OR IGNORE INTO auto_reactions
         (guild_id, trigger_norm, trigger_text, emoji, channel_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(guildId, triggerNorm, String(trigger).trim(), String(emoji).trim(), channelId, createdBy, Math.floor(Date.now() / 1000));
  return result.changes > 0;
}

export function removeAutoReaction(guildId, trigger) {
  return getDb()
    .prepare('DELETE FROM auto_reactions WHERE guild_id = ? AND trigger_norm = ?')
    .run(guildId, normalizeAutoTrigger(trigger)).changes;
}

export function clearAutoReactions(guildId) {
  return getDb().prepare('DELETE FROM auto_reactions WHERE guild_id = ?').run(guildId).changes;
}

/* ------------------------------------------------------------------ *
 * Images
 * ------------------------------------------------------------------ */

export function addImage({ guildId, url, channelId, authorId, localPath = null }) {
  getDb()
    .prepare(
      `INSERT INTO images (guild_id, url, channel_id, author_id, created_at, local_path)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, url) DO UPDATE SET local_path = COALESCE(images.local_path, excluded.local_path)`,
    )
    .run(guildId, url, channelId, authorId, Math.floor(Date.now() / 1000), localPath);
}

/** Attach (or clear) the local cache file for an already stored image. */
export function setImageLocalPath(guildId, url, localPath) {
  return getDb()
    .prepare('UPDATE images SET local_path = ? WHERE guild_id = ? AND url = ?')
    .run(localPath, guildId, url).changes;
}

export function removeImage(guildId, url) {
  return getDb().prepare('DELETE FROM images WHERE guild_id = ? AND url = ?').run(guildId, url).changes;
}

/** Cache file names belonging to a guild (optionally one channel). */
export function listImageFiles(guildId, channelId = null) {
  const rows = channelId
    ? getDb()
        .prepare('SELECT local_path FROM images WHERE guild_id = ? AND channel_id = ? AND local_path IS NOT NULL')
        .all(guildId, channelId)
    : getDb().prepare('SELECT local_path FROM images WHERE guild_id = ? AND local_path IS NOT NULL').all(guildId);
  return rows.map((row) => row.local_path);
}

export function randomImage(guildId, channelId = null) {
  if (channelId) {
    return getDb()
      .prepare('SELECT url, local_path FROM images WHERE guild_id = ? AND channel_id = ? ORDER BY RANDOM() LIMIT 1')
      .get(guildId, channelId);
  }
  return getDb()
    .prepare('SELECT url, local_path FROM images WHERE guild_id = ? ORDER BY RANDOM() LIMIT 1')
    .get(guildId);
}

/** Trim the image pool; returns the cache files that are no longer referenced. */
export function pruneImages(guildId, keep = 3000) {
  const db = getDb();
  const dropped = db
    .prepare(
      `SELECT local_path FROM images
       WHERE guild_id = ? AND local_path IS NOT NULL AND url NOT IN (
         SELECT url FROM images WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
       )`,
    )
    .all(guildId, guildId, keep)
    .map((row) => row.local_path);
  db.prepare(
    `DELETE FROM images WHERE guild_id = ? AND url NOT IN (
       SELECT url FROM images WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
     )`,
  ).run(guildId, guildId, keep);
  return dropped;
}

/* ------------------------------------------------------------------ *
 * Stats
 * ------------------------------------------------------------------ */

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function bumpStat(guildId, field, amount = 1) {
  if (!['learned', 'generated', 'commands'].includes(field)) return;
  getDb()
    .prepare(
      `INSERT INTO stats (guild_id, day, ${field}) VALUES (?, ?, ?)
       ON CONFLICT (guild_id, day) DO UPDATE SET ${field} = ${field} + excluded.${field}`,
    )
    .run(guildId, today(), amount);
}

export function guildStats(guildId, days = 14) {
  return getDb()
    .prepare('SELECT day, learned, generated, commands FROM stats WHERE guild_id = ? ORDER BY day DESC LIMIT ?')
    .all(guildId, days)
    .reverse();
}

export function globalStats() {
  const db = getDb();
  return {
    guilds: db.prepare('SELECT COUNT(*) AS c FROM guilds').get().c,
    messages: db.prepare('SELECT COUNT(*) AS c FROM messages').get().c,
    images: db.prepare('SELECT COUNT(*) AS c FROM images').get().c,
    generated: db.prepare('SELECT COALESCE(SUM(generated), 0) AS c FROM stats').get().c,
  };
}

export function getMeta(key, fallback = null) {
  const row = getDb().prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setMeta(key, value) {
  getDb().prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, String(value));
}

function safeParse(value, fallback) {
  if (Array.isArray(value)) return value;
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}
