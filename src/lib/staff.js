/**
 * Staff team: the rank ladder, promotion announcements and activity quotas.
 *
 * Promotion messages are templates, so a server can restyle its announcement
 * without a code change. The ladder carries the quota targets /staffquota
 * measures, and activity comes from the existing message_counts / xp_daily
 * buckets over the same period bounds the leaderboards use.
 */
import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { getLeaderboardSettings, leaderboardRange } from './leaderboards.js';

export const STAFF_COLOR = 0x57f287;
export const QUOTA_METRICS = ['messages', 'xp'];
export const QUOTA_METRIC_LABELS = { messages: 'messages', xp: 'XP' };

export const DEFAULT_PROMOTION_TEMPLATE = [
  '🏆 **Staff Promotion Announcement**',
  '',
  '👥 **Staff Member**',
  '{member} ( {memberId} )',
  '',
  '👑 **Promoted By**',
  '{promotedBy}',
  '',
  '⏩ **Previous Rank**',
  '{previousRank}',
  '',
  '🚀 **New Rank**',
  '{newRank}',
  '',
  '✅ **Removed Previous Role(s)**',
  '{removedRoles}',
  '',
  '🧑‍💼 **Reason**',
  '{reason}',
].join('\n');

export const TEMPLATE_PLACEHOLDERS = [
  'member', 'memberName', 'memberId',
  'promotedBy', 'promotedByName',
  'previousRank', 'newRank', 'removedRoles',
  'reason', 'server', 'date',
];

/* --------------------------------------------------------------- Settings */

export function getStaffSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO staff_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, Math.floor(Date.now() / 1000));
  const row = db.prepare('SELECT * FROM staff_settings WHERE guild_id=?').get(guildId);
  return { ...row, message_template: row.message_template || DEFAULT_PROMOTION_TEMPLATE };
}

export function updateStaffSettings(guildId, patch) {
  const allowed = new Set([
    'announcement_channel_id', 'log_channel_id', 'announce_default', 'ping_default', 'message_template',
    'strikes_enabled', 'owner_role_id', 'coowner_role_id',
    'ticket_category_id', 'ticket_support_role_id', 'ticket_max_per_user', 'ticket_naming',
    'ticket_questions', 'ticket_claim_mode', 'ticket_autoclose_hours', 'ticket_rating_enabled', 'ticket_transcripts_enabled',
  ]);
  const entries = Object.entries(patch).filter(([key]) => allowed.has(key));
  if (!entries.length) return getStaffSettings(guildId);
  getStaffSettings(guildId);
  getDb().prepare(`UPDATE staff_settings SET ${entries.map(([key]) => `${key}=?`).join(', ')}, updated_at=? WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), Math.floor(Date.now() / 1000), guildId);
  return getStaffSettings(guildId);
}

/* ----------------------------------------------------------------- Ladder */

/** Highest rank first: `position` is the ladder order, larger is more senior. */
export function listStaffRanks(guildId) {
  return getDb().prepare('SELECT * FROM staff_ranks WHERE guild_id=? ORDER BY position DESC, label COLLATE NOCASE')
    .all(guildId);
}

export function setStaffRank(guildId, {
  roleId, label = '', position = 0, weeklyQuota = 0, monthlyQuota = 0,
  monthlyTicketQuota = 0, weeklyInviteQuota = null, metric = 'messages',
}) {
  // An omitted invite target keeps the stored value (new ranks default to 2).
  getDb().prepare(`INSERT INTO staff_ranks
    (guild_id, role_id, label, position, weekly_quota, monthly_quota, monthly_ticket_quota, weekly_invite_quota, quota_metric)
    VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, 2), ?)
    ON CONFLICT(guild_id, role_id) DO UPDATE SET
      label=excluded.label, position=excluded.position,
      weekly_quota=excluded.weekly_quota, monthly_quota=excluded.monthly_quota,
      monthly_ticket_quota=excluded.monthly_ticket_quota,
      weekly_invite_quota=COALESCE(?, weekly_invite_quota), quota_metric=excluded.quota_metric`)
    .run(guildId, roleId, label, position, weeklyQuota, monthlyQuota, monthlyTicketQuota, weeklyInviteQuota ?? null, metric, weeklyInviteQuota ?? null);
  return listStaffRanks(guildId);
}

/* ------------------------------------------------------- Support tickets */

/** Add (or subtract, with a negative amount) tickets a member handled on a day. */
export function logStaffTickets({ guildId, userId, amount, updatedBy = null, now = Date.now() }) {
  const day = new Date(now).toISOString().slice(0, 10);
  const db = getDb();
  const delta = Math.trunc(amount);
  const existing = db.prepare('SELECT count FROM staff_tickets WHERE guild_id=? AND user_id=? AND day=?').get(guildId, userId, day);
  const next = Math.max(0, (existing?.count || 0) + delta);
  if (existing) {
    db.prepare(`UPDATE staff_tickets SET count=?, updated_by=?, updated_at=? WHERE guild_id=? AND user_id=? AND day=?`)
      .run(next, updatedBy, Math.floor(now / 1000), guildId, userId, day);
  } else {
    db.prepare(`INSERT INTO staff_tickets (guild_id, user_id, day, count, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .run(guildId, userId, day, next, updatedBy, Math.floor(now / 1000));
  }
  return next;
}

/** Tickets handled per member in a day range: Map<userId, count>. */
export function staffTicketActivity(guildId, startDay, endDay) {
  const rows = getDb().prepare(`SELECT user_id, SUM(count) AS total FROM staff_tickets
    WHERE guild_id=? AND day>=? AND day<=? GROUP BY user_id`).all(guildId, startDay, endDay);
  return new Map(rows.map((row) => [row.user_id, Number(row.total) || 0]));
}

export function staffTicketTotal(guildId, userId, startDay, endDay) {
  return getDb().prepare(`SELECT COALESCE(SUM(count), 0) AS total FROM staff_tickets
    WHERE guild_id=? AND user_id=? AND day>=? AND day<=?`).get(guildId, userId, startDay, endDay).total || 0;
}

export function removeStaffRank(guildId, roleId) {
  return getDb().prepare('DELETE FROM staff_ranks WHERE guild_id=? AND role_id=?').run(guildId, roleId).changes > 0;
}

/** A member's most senior configured rank, or null. */
export function staffRankFor(member, ranks = null) {
  const list = ranks || listStaffRanks(member.guild.id);
  return list.find((rank) => member.roles.cache.has(rank.role_id)) || null;
}

/* --------------------------------------------------------------- Template */

export function renderPromotionTemplate(template, values) {
  const source = String(template || DEFAULT_PROMOTION_TEMPLATE);
  return source.replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));
}

export function promotionValues({
  guild, member, promotedBy, newRank, previousRanks = [], removedRoles = [], reason = '', now = Date.now(),
}) {
  const mention = (role) => `<@&${role.id}>`;
  const promotedByMember = promotedBy?.displayName ? promotedBy : null;
  return {
    member: `<@${member.id}>`,
    memberName: member.displayName || member.user?.username || 'member',
    memberId: member.id,
    promotedBy: promotedBy ? `<@${promotedBy.id}>` : '—',
    promotedByName: promotedByMember?.displayName || promotedBy?.user?.username || promotedBy?.username || 'staff',
    previousRank: previousRanks.length ? previousRanks.map(mention).join(', ') : '—',
    newRank: mention(newRank),
    removedRoles: removedRoles.length ? removedRoles.map(mention).join(', ') : 'None',
    reason: reason || '—',
    server: guild.name,
    date: `<t:${Math.floor(now / 1000)}:D>`,
  };
}

/* ------------------------------------------------------------------ Roles */

/** Null when the bot can assign `role`, otherwise a human-readable reason. */
export function roleAssignError(guild, role) {
  const me = guild.members.me;
  if (!role) return 'That rank role no longer exists in this server.';
  if (role.id === guild.id) return 'The @everyone role cannot be used as a staff rank.';
  if (role.managed) return `${role.name} is managed by an integration, so it cannot be assigned by hand.`;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageRoles)) return 'I need the Manage Roles permission to change staff roles.';
  if (me.roles.highest.comparePositionTo(role) <= 0) return `My highest role must be above ${role.name} for me to assign it.`;
  return null;
}

/**
 * Staff roles the member already holds that the promotion replaces: the ranks
 * below the new one when it is on the ladder, otherwise every other staff rank.
 */
export function previousRanksFor({ ranks, member, newRank }) {
  const held = (ranks || []).filter((rank) => rank.role_id !== newRank.id && member.roles.cache.has(rank.role_id));
  if (!held.length) return [];
  const target = (ranks || []).find((rank) => rank.role_id === newRank.id);
  const lower = target ? held.filter((rank) => rank.position < target.position) : [];
  return (lower.length ? lower : held)
    .map((rank) => member.guild.roles.cache.get(rank.role_id))
    .filter(Boolean);
}

/* ------------------------------------------------------------------ Quota */

/** Period bounds for quotas, using the guild's leaderboard reset rules. */
export function quotaPeriod(guildId, period, now = Date.now()) {
  const settings = getLeaderboardSettings(guildId);
  const range = leaderboardRange(period, {
    now,
    timeZone: settings.timezone || 'UTC',
    resetHour: settings.reset_hour,
    weekStart: settings.week_start,
    monthDay: settings.month_day,
  });
  return { range, timeZone: settings.timezone || 'UTC' };
}

/** Activity for every member in the period: Map<userId, { messages, xp }>. */
export function staffActivity(guildId, startDay, endDay) {
  const db = getDb();
  const activity = new Map();
  const row = (userId) => {
    let entry = activity.get(userId);
    if (!entry) {
      entry = { messages: 0, xp: 0 };
      activity.set(userId, entry);
    }
    return entry;
  };
  for (const record of db.prepare(`SELECT user_id, SUM(count) AS messages FROM message_counts
    WHERE guild_id=? AND day>=? AND day<=? GROUP BY user_id`).all(guildId, startDay, endDay)) {
    row(record.user_id).messages = Number(record.messages) || 0;
  }
  for (const record of db.prepare(`SELECT user_id, SUM(xp) AS xp FROM xp_daily
    WHERE guild_id=? AND day>=? AND day<=? GROUP BY user_id`).all(guildId, startDay, endDay)) {
    row(record.user_id).xp = Number(record.xp) || 0;
  }
  return activity;
}

/* -------------------------------------------------------------- Promotion */

function recordPromotion({ guildId, userId, promotedBy, previousRoleIds, removedRoleIds, newRoleId, reason, announced, now, kind = 'promotion' }) {
  const result = getDb().prepare(`INSERT INTO staff_promotions
    (guild_id, user_id, promoted_by, previous_role_ids, removed_role_ids, new_role_id, reason, announced, kind, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(guildId, userId, promotedBy, JSON.stringify(previousRoleIds), JSON.stringify(removedRoleIds), newRoleId || '', reason || '', announced ? 1 : 0, kind, now);
  return result.lastInsertRowid;
}

/**
 * Apply the promotion (add the rank, optionally drop the old staff roles),
 * announce it with the guild template, write the audit row and log it.
 * Throws only when the new rank itself cannot be applied.
 */
export async function promoteMember({
  guild, member, rankRole, previousRanks = [], reason = '', promotedBy,
  announce = true, ping = false, channel = null, removePrevious = true, settings = null,
}) {
  const config = settings || getStaffSettings(guild.id);
  const now = Date.now();
  const removed = [];
  const errors = [];

  if (!member.roles.cache.has(rankRole.id)) {
    try {
      await member.roles.add(rankRole, `Promoted by ${promotedBy?.user?.username || promotedBy?.id || 'staff'}`);
    } catch (error) {
      throw new Error(`Could not give ${rankRole.name} to ${member.displayName}: ${error.message}`);
    }
  }

  if (removePrevious) {
    for (const role of previousRanks) {
      if (role.id === rankRole.id) continue;
      try {
        await member.roles.remove(role, 'Previous staff rank removed on promotion');
        removed.push(role);
      } catch (error) {
        errors.push(`Could not remove ${role.name}: ${error.message}`);
      }
    }
  }

  const values = promotionValues({
    guild,
    member,
    promotedBy,
    newRank: rankRole,
    previousRanks,
    removedRoles: removed,
    reason,
    now,
  });
  const description = renderPromotionTemplate(config.message_template, values).slice(0, 4096);

  let target = null;
  const channelId = channel?.id || config.announcement_channel_id;
  if (announce && channelId) {
    target = channel || await guild.channels.fetch(channelId).catch(() => null);
  }

  let announced = false;
  if (announce && target?.isTextBased?.()) {
    const embed = new EmbedBuilder()
      .setColor(STAFF_COLOR)
      .setDescription(description)
      .setThumbnail(member.displayAvatarURL({ extension: 'png', size: 256 }))
      .setFooter({ text: `${guild.name} · staff promotion` })
      .setTimestamp(now);
    await target.send({
      content: ping ? `<@${member.id}>` : undefined,
      embeds: [embed],
      allowedMentions: ping ? { users: [member.id] } : { parse: [] },
    }).then(() => {
      announced = true;
    }).catch((error) => {
      errors.push(`Announcement could not be posted: ${error.message}`);
    });
  }

  const warning = announce && !channelId
    ? 'No announcement channel is set — run `/staff config announcement_channel:#channel`.'
    : null;

  const promotionId = recordPromotion({
    guildId: guild.id,
    userId: member.id,
    promotedBy: promotedBy?.id || 'unknown',
    previousRoleIds: previousRanks.map((role) => role.id),
    removedRoleIds: removed.map((role) => role.id),
    newRoleId: rankRole.id,
    reason,
    announced,
    now,
  });

  if (config.log_channel_id && config.log_channel_id !== target?.id) {
    const logChannel = await guild.channels.fetch(config.log_channel_id).catch(() => null);
    if (logChannel?.isTextBased?.()) {
      const before = previousRanks.length ? previousRanks.map((role) => `**${role.name}**`).join(', ') : 'no prior rank';
      await logChannel.send({
        content: `⏩ <@${member.id}>: ${before} → **${rankRole.name}** · by <@${promotedBy?.id || 'unknown'}>${reason ? ` · ${reason}` : ''} · \`#${promotionId}\``,
        allowedMentions: { parse: [] },
      }).catch((error) => errors.push(`Log post failed: ${error.message}`));
    }
  }

  return { promotionId, announced, warning, removed, errors, description };
}

/**
 * Demote a staff member: remove their current rank, optionally put them on a
 * lower rank, record the audit row and post the demotion announcement.
 * Mirrors `promoteMember` so both commands behave the same way.
 */
export async function demoteMember({
  guild, member, rankRole, newRank = null, reason = '', demotedBy,
  announce = true, ping = false, channel = null, settings = null,
}) {
  const settingsValue = settings || getStaffSettings(guild.id);
  const now = Date.now();
  const errors = [];

  if (!member.roles.cache.has(rankRole.id)) {
    throw new Error(`${member.displayName} does not currently hold ${rankRole.name}.`);
  }

  try {
    await member.roles.remove(rankRole, `Demoted by ${demotedBy?.user?.username || demotedBy?.id || 'staff'}`);
  } catch (error) {
    throw new Error(`Could not remove ${rankRole.name} from ${member.displayName}: ${error.message}`);
  }

  if (newRank) {
    try {
      await member.roles.add(newRank, `Demoted to ${newRank.name} by ${demotedBy?.user?.username || demotedBy?.id || 'staff'}`);
    } catch (error) {
      errors.push(`Could not give ${newRank.name}: ${error.message}`);
    }
  }

  const description = [
    '🔻 **Staff Demotion**',
    '',
    '👥 **Staff Member**',
    `${member} ( ${member.id} )`,
    '',
    '👑 **Demoted By**',
    demotedBy ? `${demotedBy}` : 'Unknown',
    '',
    '⏬ **Previous Rank**',
    rankRole.name,
    '',
    '📉 **New Rank**',
    newRank ? newRank.name : 'No staff rank',
    '',
    '🧑‍💼 **Reason**',
    reason || 'No reason provided',
  ].join('\n').slice(0, 4096);

  let target = null;
  const channelId = channel?.id || settingsValue.announcement_channel_id;
  if (announce && channelId) target = channel || await guild.channels.fetch(channelId).catch(() => null);

  let announced = false;
  if (announce && target?.isTextBased?.()) {
    await target.send({
      content: ping ? `<@${member.id}>` : undefined,
      embeds: [new EmbedBuilder()
        .setColor(0xed4245)
        .setDescription(description)
        .setThumbnail(member.displayAvatarURL({ extension: 'png', size: 256 }))
        .setFooter({ text: `${guild.name} · staff demotion` })
        .setTimestamp(now)],
      allowedMentions: ping ? { users: [member.id] } : { parse: [] },
    }).then(() => { announced = true; })
      .catch((error) => errors.push(`Announcement could not be posted: ${error.message}`));
  }

  const warning = announce && !channelId
    ? 'No announcement channel is set — run `/staff config announcement_channel:#channel`.'
    : null;

  const demotionId = recordPromotion({
    guildId: guild.id,
    userId: member.id,
    promotedBy: demotedBy?.id || 'unknown',
    previousRoleIds: [rankRole.id],
    removedRoleIds: [rankRole.id],
    newRoleId: newRank?.id || '',
    reason,
    announced,
    now,
    kind: 'demotion',
  });

  if (settingsValue.log_channel_id && settingsValue.log_channel_id !== target?.id) {
    const logChannel = await guild.channels.fetch(settingsValue.log_channel_id).catch(() => null);
    if (logChannel?.isTextBased?.()) {
      await logChannel.send({
        content: `🔻 <@${member.id}>: **${rankRole.name}** → **${newRank?.name || 'no staff rank'}** · by <@${demotedBy?.id || 'unknown'}>${reason ? ` · ${reason}` : ''} · \`#${demotionId}\``,
        allowedMentions: { parse: [] },
      }).catch((error) => errors.push(`Log post failed: ${error.message}`));
    }
  }

  return { demotionId, announced, warning, errors, description };
}
