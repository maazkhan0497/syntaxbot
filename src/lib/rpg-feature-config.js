import { getDb } from './db.js';
import { RPG_NEW_FEATURE_KEYS, defaultFeatureConfig, allTriggersFor } from './rpg-feature-registry.js';
import { logger } from './logger.js';

const log = logger.child('rpg-features');

function parseJson(value, fallback) {
  if (value == null) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function rowToConfig(row) {
  if (!row) return null;
  return {
    guildId: row.guild_id,
    featureKey: row.feature_key,
    enabled: Boolean(row.enabled),
    trigger: row.trigger_name,
    aliases: parseJson(row.aliases, []),
    cooldownSeconds: row.cooldown_seconds,
    rewardAmount: row.reward_amount,
    rewardItem: row.reward_item,
    cost: row.cost,
    itemRequirement: row.item_requirement,
    allowedChannels: parseJson(row.allowed_channels, []),
    allowedRoles: parseJson(row.allowed_roles, []),
    permissions: parseJson(row.permissions, {}),
    settings: parseJson(row.settings, {}),
    updatedAt: row.updated_at,
  };
}

export function ensureFeatureConfigs(guildId) {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  for (const key of RPG_NEW_FEATURE_KEYS) {
    const existing = db.prepare('SELECT 1 FROM rpg_feature_configs WHERE guild_id=? AND feature_key=?').get(guildId, key);
    if (existing) continue;
    const d = defaultFeatureConfig(key);
    db.prepare(`INSERT INTO rpg_feature_configs
      (guild_id, feature_key, enabled, trigger_name, aliases, cooldown_seconds, reward_amount, reward_item, cost, item_requirement, allowed_channels, allowed_roles, permissions, settings, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(guildId, key, d.enabled ? 1 : 0, d.trigger, JSON.stringify(d.aliases), d.cooldownSeconds, d.rewardAmount, d.rewardItem, d.cost, d.itemRequirement, JSON.stringify(d.allowedChannels), JSON.stringify(d.allowedRoles), JSON.stringify(d.permissions), JSON.stringify(d.settings), now);
  }
}

export function getFeatureConfig(guildId, key) {
  const db = getDb();
  ensureFeatureConfigs(guildId);
  const row = db.prepare('SELECT * FROM rpg_feature_configs WHERE guild_id=? AND feature_key=?').get(guildId, key);
  return rowToConfig(row);
}

export function listFeatureConfigs(guildId) {
  const db = getDb();
  ensureFeatureConfigs(guildId);
  const rows = db.prepare('SELECT * FROM rpg_feature_configs WHERE guild_id=? ORDER BY feature_key').all(guildId);
  return rows.map(rowToConfig);
}

export function updateFeatureConfig(guildId, key, patch) {
  const db = getDb();
  ensureFeatureConfigs(guildId);
  const current = getFeatureConfig(guildId, key);
  if (!current) return null;
  const next = {
    enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : (current.enabled ? 1 : 0),
    trigger: patch.trigger !== undefined ? String(patch.trigger).trim().toLowerCase() : current.trigger,
    aliases: patch.aliases !== undefined ? patch.aliases : current.aliases,
    cooldownSeconds: patch.cooldownSeconds !== undefined ? Math.max(0, Number(patch.cooldownSeconds) || 0) : current.cooldownSeconds,
    rewardAmount: patch.rewardAmount !== undefined ? Number(patch.rewardAmount) || 0 : current.rewardAmount,
    rewardItem: patch.rewardItem !== undefined ? (patch.rewardItem || null) : current.rewardItem,
    cost: patch.cost !== undefined ? Number(patch.cost) || 0 : current.cost,
    itemRequirement: patch.itemRequirement !== undefined ? (patch.itemRequirement || null) : current.itemRequirement,
    allowedChannels: patch.allowedChannels !== undefined ? patch.allowedChannels : current.allowedChannels,
    allowedRoles: patch.allowedRoles !== undefined ? patch.allowedRoles : current.allowedRoles,
    permissions: patch.permissions !== undefined ? patch.permissions : current.permissions,
    settings: patch.settings !== undefined ? patch.settings : current.settings,
  };
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`UPDATE rpg_feature_configs SET
    enabled=?, trigger_name=?, aliases=?, cooldown_seconds=?, reward_amount=?, reward_item=?, cost=?, item_requirement=?, allowed_channels=?, allowed_roles=?, permissions=?, settings=?, updated_at=?
    WHERE guild_id=? AND feature_key=?`)
    .run(next.enabled, next.trigger, JSON.stringify(next.aliases), next.cooldownSeconds, next.rewardAmount, next.rewardItem, next.cost, next.itemRequirement, JSON.stringify(next.allowedChannels), JSON.stringify(next.allowedRoles), JSON.stringify(next.permissions), JSON.stringify(next.settings), now, guildId, key);
  return getFeatureConfig(guildId, key);
}

export function isFeatureEnabled(guildId, key) {
  const cfg = getFeatureConfig(guildId, key);
  return Boolean(cfg?.enabled);
}

export function featureTriggers(guildId, key) {
  const cfg = getFeatureConfig(guildId, key);
  return allTriggersFor(key, cfg);
}

/** Map a typed trigger word to a feature key for a guild. */
export function resolveFeatureTrigger(guildId, word) {
  const w = String(word || '').toLowerCase().trim();
  if (!w) return null;
  for (const key of RPG_NEW_FEATURE_KEYS) {
    const triggers = featureTriggers(guildId, key);
    if (triggers.has(w)) return key;
  }
  return null;
}

export function logActivity(guildId, userId, featureKey, action, detail) {
  try {
    getDb().prepare('INSERT INTO rpg_feature_activity (guild_id, user_id, feature_key, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(guildId, userId || null, featureKey, action, detail || null, Math.floor(Date.now() / 1000));
  } catch (error) {
    log.warn('activity log failed', error);
  }
}

export function logTransaction(guildId, userId, featureKey, amount, itemKey, direction = 'credit') {
  try {
    getDb().prepare('INSERT INTO rpg_feature_transactions (guild_id, user_id, feature_key, amount, item_key, direction, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(guildId, userId, featureKey, amount, itemKey || null, direction, Math.floor(Date.now() / 1000));
  } catch (error) {
    log.warn('transaction log failed', error);
  }
}

export function recentActivity(guildId, limit = 50) {
  return getDb().prepare('SELECT * FROM rpg_feature_activity WHERE guild_id=? ORDER BY id DESC LIMIT ?').all(guildId, limit);
}

export function recentTransactions(guildId, limit = 50) {
  return getDb().prepare('SELECT * FROM rpg_feature_transactions WHERE guild_id=? ORDER BY id DESC LIMIT ?').all(guildId, limit);
}