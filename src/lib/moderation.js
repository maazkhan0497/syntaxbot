/**
 * Shared moderation helpers: target resolution, role hierarchy, warning
 * history and audit-log formatting used by /warn, /timeout, /kick and /ban.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb, inTransaction } from './db.js';
import { recordModerationAction } from './store.js';

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

/** Resolve the target member without trusting a stale cache entry. */
export async function resolveMember(interaction, name = 'member') {
  const user = interaction.options.getUser(name);
  if (!user) return { user: null, member: null };

  const picked = interaction.options.getMember(name);
  if (picked?.roles?.highest && String(picked.id) === String(user.id)) {
    return { user, member: picked };
  }

  const members = interaction.guild?.members;
  let member = members?.cache?.get?.(user.id) || null;
  if (!member && members?.fetch) member = await members.fetch(user.id).catch(() => null);
  if (member && String(member.id) !== String(user.id)) member = null;
  return { user, member };
}

/**
 * Why this moderator may not act on this member, or null. The bot's own role
 * must also sit above the target or Discord will reject the request.
 */
export function hierarchyIssue(guild, moderator, target, me) {
  if (!target?.roles?.highest) return 'That member is not in this server.';
  if (String(target.id) === String(moderator?.id)) return 'You cannot use this on yourself.';
  if (String(target.id) === String(guild?.ownerId)) return 'You cannot use this on the server owner.';
  if (String(target.id) === String(me?.id)) return 'I cannot use this on myself.';

  const moderatorTop = moderator?.roles?.highest;
  if (String(moderator?.id) !== String(guild?.ownerId) && moderatorTop?.comparePositionTo
    && target.roles.highest.comparePositionTo(moderatorTop) >= 0) {
    return 'That member’s highest role is equal to or above yours.';
  }

  const botTop = me?.roles?.highest;
  if (botTop?.comparePositionTo && target.roles.highest.comparePositionTo(botTop) >= 0) {
    return 'My highest role is not above that member’s. Move my role higher, then try again.';
  }
  return null;
}

/** A friendly message when the bot itself is missing a Discord permission. */
export function botPermissionIssue(guild, flag, label) {
  const me = guild?.members?.me;
  if (!me?.permissions?.has) return null;
  return me.permissions.has(flag) ? null : `I need the **${label}** permission to do that.`;
}

export function auditReason(reason) {
  return String(reason || 'No reason provided').slice(0, 500);
}

export function formatDuration(seconds) {
  const units = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1],
  ];
  for (const [name, size] of units) {
    if (seconds >= size) {
      const value = Math.round(seconds / size);
      return `${value} ${name}${value === 1 ? '' : 's'}`;
    }
  }
  return '0 seconds';
}

/** DM the member before the action, so the reason is never a mystery. */
export async function dmTarget(member, { guild, title, description, color = 0xed4245 }) {
  if (!member?.send) return false;
  try {
    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(title)
      .setDescription(description)
      .setFooter({ text: guild?.name || 'Server moderation' })
      .setTimestamp();
    await member.send({ embeds: [embed] });
    return true;
  } catch {
    return false;
  }
}

/** Record a warning and its aggregate statistic in one transaction. */
export function addWarning({ guildId, userId, moderatorId, reason, createdAt = nowSeconds() }) {
  const text = String(reason || 'No reason provided').slice(0, 1000);
  return inTransaction(() => {
    getDb()
      .prepare(
        `INSERT INTO member_warnings (guild_id, user_id, moderator_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(String(guildId), String(userId), String(moderatorId), text, createdAt);
    recordModerationAction({ guildId, userId, moderatorId, action: 'warned', createdAt });
    return countWarnings(guildId, userId);
  });
}

export function countWarnings(guildId, userId) {
  return getDb()
    .prepare('SELECT COUNT(*) AS n FROM member_warnings WHERE guild_id = ? AND user_id = ?')
    .get(String(guildId), String(userId)).n;
}

export function listWarnings(guildId, userId, limit = 10) {
  return getDb()
    .prepare(
      `SELECT * FROM member_warnings WHERE guild_id = ? AND user_id = ?
       ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(String(guildId), String(userId), Math.max(1, Math.min(25, Number(limit) || 10)));
}
