/**
 * Restorable server snapshots for `/verify backup` and `/verify restore`.
 *
 * The snapshot is deliberately conservative: it records names, types,
 * positions and role-based permission overwrites, and restore only creates
 * things that are missing. It never deletes or overwrites an existing channel
 * or role, so running it on a healthy server is a no-op.
 */
import { ChannelType, PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { getVerifySettings, listVerifiedUsers } from './verify.js';
import { applyVerificationGate } from './verification.js';
import { configureOnboarding } from './onboarding.js';

const SNAPSHOT_CHANNEL_TYPES = new Set([
  ChannelType.GuildText,
  ChannelType.GuildVoice,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildStageVoice,
  ChannelType.GuildForum,
]);
const lower = (value) => String(value || '').trim().toLowerCase();

function permissionOverwrites(guild, channel) {
  return [...(channel.permissionOverwrites?.cache?.values?.() || [])]
    .map((overwrite) => {
      if (overwrite.type !== 0) return null; // member overwrites are personal; roles restore safely
      const role = overwrite.id === guild.id
        ? { name: '@everyone' }
        : guild.roles.cache.get(overwrite.id);
      if (!role) return null;
      return {
        target: role.name,
        allow: overwrite.allow?.bitfield?.toString?.() || '0',
        deny: overwrite.deny?.bitfield?.toString?.() || '0',
      };
    })
    .filter(Boolean);
}

/** Build a plain-JSON snapshot of the server structure and verification roster. */
export function snapshotGuild(guild) {
  const settings = getVerifySettings(guild.id);
  const roles = [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((left, right) => left.position - right.position)
    .map((role) => ({
      name: role.name,
      color: role.color,
      hoist: Boolean(role.hoist),
      mentionable: Boolean(role.mentionable),
      permissions: role.permissions?.bitfield?.toString?.() || '0',
      position: role.position,
    }));

  const categories = [...guild.channels.cache.values()]
    .filter((channel) => channel.type === ChannelType.GuildCategory)
    .sort((left, right) => (left.rawPosition ?? 0) - (right.rawPosition ?? 0))
    .map((channel) => ({ name: channel.name, position: channel.rawPosition ?? 0 }));

  const channels = [...guild.channels.cache.values()]
    .filter((channel) => SNAPSHOT_CHANNEL_TYPES.has(channel.type))
    .sort((left, right) => (left.rawPosition ?? 0) - (right.rawPosition ?? 0))
    .map((channel) => ({
      name: channel.name,
      type: channel.type,
      parent: channel.parent?.name || null,
      position: channel.rawPosition ?? 0,
      topic: channel.topic || null,
      nsfw: Boolean(channel.nsfw),
      rateLimitPerUser: channel.rateLimitPerUser || 0,
      bitrate: channel.bitrate || null,
      userLimit: channel.userLimit || null,
      overwrites: permissionOverwrites(guild, channel),
    }));

  return {
    version: 1,
    created_at: Math.floor(Date.now() / 1000),
    guild: { name: guild.name },
    roles,
    categories,
    channels,
    verification: {
      settings,
      verifiedUsers: listVerifiedUsers(guild.id),
    },
  };
}

export function saveServerBackup(guild) {
  const snapshot = snapshotGuild(guild);
  const now = Math.floor(Date.now() / 1000);
  getDb().prepare(`
    INSERT INTO verify_backups (guild_id, data, created_at, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at
  `).run(guild.id, JSON.stringify(snapshot), now, now);
  return { snapshot, roles: snapshot.roles.length, channels: snapshot.channels.length, verifiedUsers: snapshot.verification.verifiedUsers.length };
}

export function getServerBackup(guildId) {
  const row = getDb().prepare('SELECT data, created_at, updated_at FROM verify_backups WHERE guild_id=?').get(guildId);
  if (!row) return null;
  try {
    return { ...JSON.parse(row.data), saved_at: row.updated_at || row.created_at };
  } catch {
    return null;
  }
}

function findRole(guild, name) {
  if (lower(name) === '@everyone') return guild.roles.everyone;
  return [...guild.roles.cache.values()].find((role) => lower(role.name) === lower(name)) || null;
}

function findChannel(guild, name, type) {
  return [...guild.channels.cache.values()]
    .find((channel) => lower(channel.name) === lower(name) && channel.type === type) || null;
}

/** Create missing roles/channels and re-apply verification + onboarding. */
export async function restoreServerBackup(guild, { onProgress = null } = {}) {
  const backup = getServerBackup(guild.id);
  if (!backup) throw new Error('No backup exists yet. Run `/verify backup` first.');

  const report = { rolesCreated: 0, categoriesCreated: 0, channelsCreated: 0, membersRestored: 0, failed: [], warnings: [] };
  const progress = (stage, extra = {}) => onProgress?.({ stage, report, ...extra });

  progress('roles');
  for (const saved of backup.roles || []) {
    try {
      if (findRole(guild, saved.name)) continue;
      await guild.roles.create({
        name: saved.name,
        colors: { primaryColor: saved.color || 0 },
        hoist: Boolean(saved.hoist),
        mentionable: Boolean(saved.mentionable),
        permissions: BigInt(saved.permissions || '0'),
        reason: 'Verification restore',
      });
      report.rolesCreated += 1;
    } catch (error) {
      report.failed.push(`role ${saved.name}: ${error.message}`);
    }
  }

  const categoryIds = new Map();
  progress('categories');
  for (const saved of backup.categories || []) {
    try {
      let category = findChannel(guild, saved.name, ChannelType.GuildCategory);
      if (!category) {
        category = await guild.channels.create({
          name: saved.name,
          type: ChannelType.GuildCategory,
          reason: 'Verification restore',
        });
        report.categoriesCreated += 1;
      }
      categoryIds.set(saved.name, category.id);
    } catch (error) {
      report.failed.push(`category ${saved.name}: ${error.message}`);
    }
  }

  progress('channels');
  for (const saved of backup.channels || []) {
    try {
      if (findChannel(guild, saved.name, saved.type)) continue;
      const overwrites = [];
      for (const overwrite of saved.overwrites || []) {
        const role = findRole(guild, overwrite.target);
        if (!role) continue;
        overwrites.push({
          id: role.id,
          allow: BigInt(overwrite.allow || '0'),
          deny: BigInt(overwrite.deny || '0'),
        });
      }
      const isVoice = saved.type === ChannelType.GuildVoice || saved.type === ChannelType.GuildStageVoice;
      await guild.channels.create({
        name: saved.name,
        type: saved.type,
        parent: saved.parent ? categoryIds.get(saved.parent) : undefined,
        topic: saved.topic || undefined,
        nsfw: saved.nsfw,
        rateLimitPerUser: saved.rateLimitPerUser || undefined,
        // Bitrate and user limit only exist on voice/stage channels; sending
        // them for a text or forum channel makes Discord reject the create.
        bitrate: isVoice ? saved.bitrate || undefined : undefined,
        userLimit: isVoice ? saved.userLimit || undefined : undefined,
        permissionOverwrites: overwrites,
        reason: 'Verification restore',
      });
      report.channelsCreated += 1;
    } catch (error) {
      report.failed.push(`channel ${saved.name}: ${error.message}`);
    }
  }

  progress('verification');
  const gate = await applyVerificationGate(guild, { backfill: false, reason: 'Verification restore' });
  report.warnings.push(...gate.warnings.map((warning) => `verification: ${warning}`));
  const verifiedRole = guild.roles.cache.get(gate.roles.verified);
  for (const row of backup.verification?.verifiedUsers || []) {
    try {
      const member = await guild.members.fetch(row.user_id).catch(() => null);
      if (!member || !verifiedRole || member.roles.cache.has(verifiedRole.id)) continue;
      await member.roles.add(verifiedRole, 'Verification restore: previously verified member');
      report.membersRestored += 1;
    } catch (error) {
      report.failed.push(`member ${row.user_id}: ${error.message}`);
    }
  }

  progress('onboarding');
  const onboarding = await configureOnboarding(guild, {
    verificationChannel: guild.channels.cache.get(gate.channel.id),
    reason: 'Verification restore: onboarding',
  }).catch((error) => ({ applied: false, reason: error.message }));
  if (!onboarding.applied) report.warnings.push(onboarding.reason || 'Onboarding was not changed.');

  progress('done');
  return { ...report, onboarding };
}
