/**
 * Permission configuration applied by `/setuppermissions`.
 *
 * Works against the staff roles created by `/setupstaffroles` (matched by
 * their exact decorative names) and the channels created by `/setupchannels`.
 *
 * Two templates: 'aotr' and 'member_rush'.
 */
import { PermissionsBitField, ChannelType } from 'discord.js';
import { getStaffRoleSpecs, TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH } from './staff-roles.js';
import { getCategorySpecs } from './server-structure.js';

const VIEW = PermissionsBitField.Flags.ViewChannel;
const SEND = PermissionsBitField.Flags.SendMessages;

export const STAFF_CHANNEL_MIN_RANK_AOTR = {
  '🚨 | staff-announcements': 11, // all staff (last rung)
  '📄 | staff-information': 11,
  '📖 | bot-help': 11,
  '📖 | weekly-quota': 11,
  '🚫 | staff-chat': 11,
  '🤖 | staff-commands': 9, // moderator and above
  '🔺 | staff-promo': 6, // management and above
  '🛠️ | punishments': 9, // moderator and above
  '💤 | break-requests': 11,
};

// Member Rush 1 staff-channel rank gating (indices into its 11-rank ladder).
export const STAFF_CHANNEL_MIN_RANK_MEMBER_RUSH = {
  '📣 staff-annc': 10,
  '⚜️ staff-rules': 10,
  '📋 staff-tasks': 10,
  '💸 staff-salary': 3,
  '📊 staff-quota': 3,
  '⛓️ staff-chain': 3,
  '📊 activity-check': 10,
  '📈 staff-promos': 3,
  '📉 staff-demos': 3,
  '💀 staff-punishments': 3,
  '💬 staff-chat': 10,
  '⚙️ staff-cmds': 9,
  '🌴 staff-leave-reqs': 10,
  'staff-logs': 3,
  '📋 ticket-logs': 3,
};

export function getStaffChannelMinRank(template = TEMPLATE_AOTR) {
  if (template === TEMPLATE_MEMBER_RUSH) return STAFF_CHANNEL_MIN_RANK_MEMBER_RUSH;
  return STAFF_CHANNEL_MIN_RANK_AOTR;
}

// Backward-compatible alias used by older callers.
export const STAFF_CHANNEL_MIN_RANK = STAFF_CHANNEL_MIN_RANK_AOTR;

export const STAFF_CENTRAL_CATEGORY_AOTR = '「 STAFF CENTRAL 」 ━━━━━➤';
export const STAFF_ONLY_CATEGORIES_AOTR = new Set([STAFF_CENTRAL_CATEGORY_AOTR]);
export const STAFF_ONLY_CATEGORIES_MEMBER_RUSH = new Set([
  '「 LOGS 」',
  '「 STAFF INFORMATION 」',
  '「 STAFF MANAGEMENT 」',
  '「 STAFF LOUNGE 」',
]);

export function getStaffOnlyCategories(template = TEMPLATE_AOTR) {
  if (template === TEMPLATE_MEMBER_RUSH) return STAFF_ONLY_CATEGORIES_MEMBER_RUSH;
  return STAFF_ONLY_CATEGORIES_AOTR;
}

// Backward-compatible.
export const STAFF_CENTRAL_CATEGORY = STAFF_CENTRAL_CATEGORY_AOTR;

export function getStaffRanks(template = TEMPLATE_AOTR) {
  return getStaffRoleSpecs(template).filter((s) => s.key !== 'bots-only');
}

// Backward-compatible (AOTR).
export const STAFF_RANKS = getStaffRanks(TEMPLATE_AOTR);

export const RANK_INDEX = Object.fromEntries(STAFF_RANKS.map((s, i) => [s.key, i]));

export function findStaffRole(guild, spec) {
  return guild.roles.cache.find((r) => r.name === spec.name) || null;
}

/**
 * Apply permission overwrites. Returns counts.
 */
export async function applyServerPermissions(guild, { onProgress, template = TEMPLATE_AOTR } = {}) {
  const results = {
    categoriesConfigured: 0,
    channelsConfigured: 0,
    failed: 0,
    details: [],
  };

  const specs = getStaffRoleSpecs(template);
  const staffRoles = specs.filter((s) => s.key !== 'bots-only').map((spec) => ({ spec, role: findStaffRole(guild, spec) }));
  const foundCount = staffRoles.filter((r) => r.role).length;

  const categorySpecs = getCategorySpecs(template);
  const staffOnlyCats = getStaffOnlyCategories(template);
  const minRankMap = getStaffChannelMinRank(template);

  const total = categorySpecs.length + Object.keys(minRankMap).length + 2;
  let done = 0;

  for (const catSpec of categorySpecs) {
    const category = guild.channels.cache.find((ch) => ch.type === ChannelType.GuildCategory && ch.name === catSpec.name);
    if (!category) {
      results.failed += 1;
      results.details.push(`❌ category not found: ${catSpec.name}`);
      done += 1;
      onProgress?.({ done, total, result: { status: 'failed', name: catSpec.name }, results });
      continue;
    }
    const isStaff = staffOnlyCats.has(catSpec.name);
    try {
      if (isStaff) {
        await category.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: false });
        for (const { role } of staffRoles) {
          if (!role) continue;
          await category.permissionOverwrites.edit(role, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
        }
      } else {
        await category.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: true });
      }
      results.categoriesConfigured += 1;
      results.details.push(`✅ ${catSpec.name}`);
    } catch (error) {
      results.failed += 1;
      results.details.push(`❌ ${catSpec.name}: ${error.message || error}`);
    }
    done += 1;
    onProgress?.({ done, total, result: { status: 'ok', name: catSpec.name }, results });
  }

  // Channel-level restrictions by rank.
  for (const [channelName, minRank] of Object.entries(minRankMap)) {
    const channel = guild.channels.cache.find((ch) => ch.name === channelName);
    if (!channel) {
      results.failed += 1;
      results.details.push(`❌ channel not found: ${channelName}`);
      done += 1;
      onProgress?.({ done, total, result: { status: 'failed', name: channelName }, results });
      continue;
    }
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: false });
      for (let i = 0; i < staffRoles.length; i++) {
        const { role } = staffRoles[i];
        if (!role) continue;
        const allowed = i <= minRank;
        await channel.permissionOverwrites.edit(role, {
          ViewChannel: allowed,
          SendMessages: allowed,
          ReadMessageHistory: allowed,
        });
      }
      results.channelsConfigured += 1;
      results.details.push(`✅ ${channelName}`);
    } catch (error) {
      results.failed += 1;
      results.details.push(`❌ ${channelName}: ${error.message || error}`);
    }
    done += 1;
    onProgress?.({ done, total, result: { status: 'ok', name: channelName }, results });
  }

  // Synchronize child channels of public categories: ensure @everyone view.
  for (const catSpec of categorySpecs) {
    if (staffOnlyCats.has(catSpec.name)) continue;
    const category = guild.channels.cache.find((ch) => ch.type === ChannelType.GuildCategory && ch.name === catSpec.name);
    if (!category) continue;
    for (const ch of guild.channels.cache.values()) {
      if (ch.parentId !== category.id || ch.type === ChannelType.GuildCategory) continue;
      try {
        await ch.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: true });
      } catch { /* ignore */ }
    }
  }

  results.details.push(`Staff roles resolved: ${foundCount}/${staffRoles.length}`);
  return results;
}

export const __testing = { getStaffRanks, RANK_INDEX, getStaffChannelMinRank, findStaffRole };