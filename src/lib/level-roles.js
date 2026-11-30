/**
 * The initial level-role ladder.
 *
 * The names and milestones come from the role list the server owner supplied.
 * Setup resolves the real Discord roles by name, stores their role IDs in
 * `xp_rewards` (the source of truth afterwards) and never duplicates a role.
 * The reference display name is `ℇ • Trainee — Level 5`.
 */
import { PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { listLevelRewards, rewardsBetweenLevels, setLevelReward } from './xp.js';

export const LEVEL_ROLE_PREFIX = 'ℇ • ';

export const INITIAL_LEVEL_ROLES = [
  { level: 5, name: 'Trainee' },
  { level: 10, name: 'Recruit' },
  { level: 20, name: 'Soldier' },
  { level: 30, name: 'Veteran' },
  { level: 40, name: 'Fearless' },
  { level: 50, name: 'wall guardian' },
  { level: 60, name: 'Eldian warrior' },
  { level: 70, name: 'Titan hunter' },
  { level: 80, name: 'Hardening' },
  { level: 100, name: 'Pathwalker' },
];

export function referenceRoleName(name, level) {
  return `${LEVEL_ROLE_PREFIX}${name} — Level ${level}`;
}

/**
 * A role name reduced to its meaningful words, so `ℇ • Trainee — Level 5`,
 * `Trainee` and `LEVEL 5 TRAINEE` all compare equal.
 */
export function normalizeRoleName(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/level\s*\d+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function roleScore(role, name, level) {
  const exact = role.name === referenceRoleName(name, level);
  const hasLevel = new RegExp(`level\\s*${level}\\b`, 'i').test(role.name);
  const hasPrefix = role.name.startsWith(LEVEL_ROLE_PREFIX.trim());
  return (exact ? 100 : 0) + (hasLevel ? 10 : 0) + (hasPrefix ? 5 : 0) - (role.managed ? 1000 : 0);
}

/** The existing role for one rung, or null. Never creates a role. */
export function resolveLevelRole(guild, name, level) {
  const roles = [...guild.roles.cache.values()].filter((role) => role.id !== guild.id);
  const wanted = normalizeRoleName(name);
  const matches = roles.filter((role) => normalizeRoleName(role.name) === wanted);
  if (!matches.length) return null;
  return matches.sort((a, b) => roleScore(b, name, level) - roleScore(a, name, level) || b.position - a.position)[0];
}

function metaKey(guildId) {
  return `level_rewards_seeded:${guildId}`;
}

export function levelRewardsSeeded(guildId) {
  return Boolean(getDb().prepare('SELECT 1 AS ok FROM meta WHERE key=?').get(metaKey(guildId)));
}

function markSeeded(guildId) {
  getDb().prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(metaKey(guildId), new Date().toISOString());
}

/**
 * Grant every reward crossed between two levels. Existing roles are left alone,
 * so a repeated announcement cannot assign the same role twice. Failures are
 * returned (and logged by the caller) instead of interrupting the message.
 */
export async function grantLevelRewards({ guild, member, fromLevel, toLevel }) {
  const granted = [];
  const errors = [];
  if (!guild || !member) return { granted, errors };
  for (const reward of rewardsBetweenLevels(guild.id, fromLevel, toLevel)) {
    const role = await guild.roles.fetch(reward.role_id).catch(() => null);
    const me = guild.members?.me;
    if (!role) {
      errors.push(`level ${reward.level}: the configured role no longer exists`);
      continue;
    }
    if (role.managed || !me?.permissions.has(PermissionsBitField.Flags.ManageRoles) || me.roles.highest.comparePositionTo(role) <= 0) {
      errors.push(`level ${reward.level}: I cannot assign ${role.name} (check Manage Roles and role order)`);
      continue;
    }
    if (member.roles.cache.has(role.id)) continue;
    try {
      await member.roles.add(role, `Reached XP level ${reward.level}`);
      granted.push(role);
    } catch (error) {
      errors.push(`level ${reward.level}: ${error.message}`);
    }
  }
  return { granted, errors };
}

/**
 * Resolve the ten initial rungs and store any that are not configured yet.
 * Safe to run on every boot: existing rewards are never overwritten, and a
 * guild is marked seeded once every rung resolved.
 */
export function seedInitialLevelRewards(guild, { rename = false } = {}) {
  const existing = new Map(listLevelRewards(guild.id).map((row) => [row.level, row.role_id]));
  const usedRoles = new Set(existing.values());
  const resolved = [];
  const missing = [];
  const seeded = [];
  const renamed = [];
  const renameErrors = [];

  for (const entry of INITIAL_LEVEL_ROLES) {
    const role = resolveLevelRole(guild, entry.name, entry.level);
    if (!role) {
      missing.push(`${entry.name} (level ${entry.level})`);
      continue;
    }
    resolved.push({ ...entry, role });

    if (rename && role.name !== referenceRoleName(entry.name, entry.level)) {
      renamed.push({ role, from: role.name, to: referenceRoleName(entry.name, entry.level) });
    }

    if (existing.has(entry.level)) continue;
    if (usedRoles.has(role.id)) continue; // one role cannot be two rewards
    setLevelReward(guild.id, entry.level, role.id);
    seeded.push({ ...entry, role });
    existing.set(entry.level, role.id);
    usedRoles.add(role.id);
  }

  if (!missing.length) markSeeded(guild.id);
  return { resolved, missing, seeded, renamed, renameErrors };
}

/** Apply the reference names to the resolved roles (authorised setup only). */
export async function renameLevelRoles(guild, plan) {
  const renamed = [];
  const failed = [];
  for (const entry of plan) {
    try {
      await entry.role.setName(entry.to, 'Match the level-role reference names');
      renamed.push(entry);
    } catch (error) {
      failed.push(`${entry.role.name}: ${error.message}`);
    }
  }
  return { renamed, failed };
}

/** Only fill configured levels when nothing is set up for this guild yet. */
export function ensureInitialLevelRewards(guild) {
  if (levelRewardsSeeded(guild.id)) return { skipped: true, seeded: [], missing: [] };
  return seedInitialLevelRewards(guild);
}
