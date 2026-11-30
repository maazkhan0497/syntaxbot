/**
 * Permission configuration applied by `/setuppermissions`.
 *
 * Works against the staff roles created by `/setupstaffroles` (matched by
 * their exact decorative names) and the channels created by `/setupchannels`.
 */
import { PermissionsBitField, ChannelType } from 'discord.js';
import { STAFF_ROLE_SPECS } from './staff-roles.js';
import { CATEGORY_SPECS } from './server-structure.js';

const VIEW = PermissionsBitField.Flags.ViewChannel;
const SEND = PermissionsBitField.Flags.SendMessages;

// Staff ranks in priority order (highest first), excluding the bot role.
export const STAFF_RANKS = STAFF_ROLE_SPECS.filter((s) => s.key !== 'bots-only');

// Map a staff role key to its index in STAFF_RANKS (0 = highest).
export const RANK_INDEX = Object.fromEntries(STAFF_RANKS.map((s, i) => [s.key, i]));

// Minimum rank index that may see a given staff channel (lower index = higher rank).
// A role sees the channel when its index <= the channel's minRank.
export const STAFF_CHANNEL_MIN_RANK = {
  '🚨 | staff-announcements': 12, // all staff
  '📄 | staff-information': 12,
  '📖 | bot-help': 12,
  '📖 | weekly-quota': 12,
  '🚫 | staff-chat': 12,
  '🤖 | staff-commands': 9, // moderator and above
  '🔺 | staff-promo': 6, // management and above
  '🛠️ | punishments': 9, // moderator and above
  '💤 | break-requests': 12,
};

export const STAFF_CENTRAL_CATEGORY = '「 STAFF CENTRAL 」 ━━━━━➤';

export function findStaffRole(guild, spec) {
  return guild.roles.cache.find((r) => r.name === spec.name) || null;
}

/**
 * Apply permission overwrites. Returns counts.
 */
export async function applyServerPermissions(guild, { onProgress } = {}) {
  const results = {
    categoriesConfigured: 0,
    channelsConfigured: 0,
    failed: 0,
    details: [],
  };

  // Resolve staff roles.
  const staffRoles = STAFF_RANKS.map((spec) => ({ spec, role: findStaffRole(guild, spec) }));
  const foundCount = staffRoles.filter((r) => r.role).length;

  // 1. Category-level overwrites.
  const total = CATEGORY_SPECS.length + Object.keys(STAFF_CHANNEL_MIN_RANK).length + 2;
  let done = 0;

  for (const catSpec of CATEGORY_SPECS) {
    const category = guild.channels.cache.find((ch) => ch.type === ChannelType.GuildCategory && ch.name === catSpec.name);
    if (!category) {
      results.failed += 1;
      results.details.push(`❌ category not found: ${catSpec.name}`);
      done += 1;
      onProgress?.({ done, total, result: { status: 'failed', name: catSpec.name }, results });
      continue;
    }
    const isStaffCentral = catSpec.name === STAFF_CENTRAL_CATEGORY;
    try {
      if (isStaffCentral) {
        // Deny @everyone view.
        await category.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: false });
        // Allow each staff role view.
        for (const { role } of staffRoles) {
          if (!role) continue;
          await category.permissionOverwrites.edit(role, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
        }
      } else {
        // Ensure @everyone can view public categories.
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

  // 2. Staff-central channel-level restrictions by rank.
  const staffCentralCategory = guild.channels.cache.find((ch) => ch.type === ChannelType.GuildCategory && ch.name === STAFF_CENTRAL_CATEGORY);

  for (const [channelName, minRank] of Object.entries(STAFF_CHANNEL_MIN_RANK)) {
    const channel = guild.channels.cache.find((ch) => ch.name === channelName);
    if (!channel) {
      results.failed += 1;
      results.details.push(`❌ channel not found: ${channelName}`);
      done += 1;
      onProgress?.({ done, total, result: { status: 'failed', name: channelName }, results });
      continue;
    }
    try {
      // @everyone denied (inherited from category, but be explicit).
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
      // Keep parent category consistent.
      if (staffCentralCategory && channel.parentId !== staffCentralCategory.id) {
        try { await channel.setParent(staffCentralCategory.id); } catch { /* ignore */ }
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

  // 3. Synchronize child channels of public categories: ensure @everyone view on text channels
  //    in public categories (in case they were restricted). Staff central handled above.
  for (const catSpec of CATEGORY_SPECS) {
    if (catSpec.name === STAFF_CENTRAL_CATEGORY) continue;
    const category = guild.channels.cache.find((ch) => ch.type === ChannelType.GuildCategory && ch.name === catSpec.name);
    if (!category) continue;
    for (const ch of guild.channels.cache.values()) {
      if (ch.parentId !== category.id || ch.type === ChannelType.GuildCategory) continue;
      try {
        await ch.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: true });
      } catch { /* ignore */ }
    }
  }

  results.details.push(`Staff roles resolved: ${foundCount}/${STAFF_RANKS.length}`);
  return results;
}

export const __testing = { STAFF_RANKS, RANK_INDEX, STAFF_CHANNEL_MIN_RANK, findStaffRole };
