/**
 * Community vouches: members vouch for each other to build a public
 * reputation. Modelled on the behaviour of dedicated vouch bots:
 *
 * - `/vouch add user:@member reason:...` submits a vouch into one configured channel.
 * - Anti-abuse: one vouch per person, per-author cooldown, optional required
 *   role, optional minimum Discord account age, and self-vouches blocked by
 *   default.
 * - Every vouch is stored with its message id so staff can remove it later;
 *   removed vouches stop counting but stay in the audit trail.
 * - `/vouch list` shows a profile (received/given + recent vouches) and the
 *   server leaderboard; `/vouch remove` takes a vouch down.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb } from './db.js';
import { isBotOwner } from './owners.js';

export const VOUCH_COLOR = 0x57f287;
export const VOUCH_DANGER = 0xed4245;

const DEFAULT_COLOR = '#57f287';

export function getVouchSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO vouch_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, Math.floor(Date.now() / 1000));
  const row = db.prepare('SELECT * FROM vouch_settings WHERE guild_id=?').get(guildId);
  return { ...row, color: row.color || DEFAULT_COLOR };
}

export function updateVouchSettings(guildId, patch) {
  const allowed = new Set([
    'vouch_channel_id', 'log_channel_id', 'cooldown_hours', 'min_account_age_days',
    'required_role_id', 'allow_self', 'color',
  ]);
  const entries = Object.entries(patch).filter(([key]) => allowed.has(key));
  if (!entries.length) return getVouchSettings(guildId);
  getVouchSettings(guildId);
  getDb().prepare(`UPDATE vouch_settings SET ${entries.map(([key]) => `${key}=?`).join(', ')}, updated_at=? WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), Math.floor(Date.now() / 1000), guildId);
  return getVouchSettings(guildId);
}

/** '#57f287' -> 0x57f287, falling back to the default green. */
export function vouchColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
  return match ? Number.parseInt(match[1], 16) : Number.parseInt(DEFAULT_COLOR.slice(1), 16);
}

/* ----------------------------------------------------------------- Storage */

export function insertVouch({ guildId, authorId, targetId, reason, channelId = null, messageId = null, now = Date.now() }) {
  const result = getDb().prepare(`INSERT INTO vouches
    (guild_id, author_id, target_id, reason, channel_id, message_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(guildId, authorId, targetId, reason, channelId, messageId, now);
  return Number(result.lastInsertRowid);
}

export function setVouchMessage(vouchId, channelId, messageId) {
  getDb().prepare('UPDATE vouches SET channel_id=?, message_id=? WHERE id=?').run(channelId, messageId, vouchId);
}

export function countVouches(guildId, targetId) {
  return getDb().prepare('SELECT COUNT(*) AS total FROM vouches WHERE guild_id=? AND target_id=? AND removed_at IS NULL')
    .get(guildId, targetId).total;
}

/** Vouches received and given by a member. */
export function vouchStats(guildId, userId) {
  const db = getDb();
  const received = db.prepare('SELECT COUNT(*) AS total FROM vouches WHERE guild_id=? AND target_id=? AND removed_at IS NULL')
    .get(guildId, userId).total;
  const given = db.prepare('SELECT COUNT(*) AS total FROM vouches WHERE guild_id=? AND author_id=? AND removed_at IS NULL')
    .get(guildId, userId).total;
  const dates = db.prepare(`SELECT MIN(created_at) AS first, MAX(created_at) AS latest
    FROM vouches WHERE guild_id=? AND target_id=? AND removed_at IS NULL`).get(guildId, userId);
  return { received, given, firstAt: dates?.first || null, latestAt: dates?.latest || null };
}

export function recentVouches(guildId, targetId, limit = 5) {
  return getDb().prepare(`SELECT * FROM vouches
    WHERE guild_id=? AND target_id=? AND removed_at IS NULL
    ORDER BY created_at DESC, id DESC LIMIT ?`).all(guildId, targetId, limit);
}

export function vouchLeaderboard(guildId, limit = 10) {
  return getDb().prepare(`SELECT target_id, COUNT(*) AS total, MAX(created_at) AS latest
    FROM vouches WHERE guild_id=? AND removed_at IS NULL
    GROUP BY target_id ORDER BY total DESC, latest ASC LIMIT ?`).all(guildId, limit);
}

/** Most recent vouch an author submitted, used for their cooldown. */
export function lastVouchBy(guildId, authorId) {
  return getDb().prepare(`SELECT * FROM vouches WHERE guild_id=? AND author_id=? AND removed_at IS NULL
    ORDER BY created_at DESC LIMIT 1`).get(guildId, authorId) || null;
}

/** True when this author already has a live vouch for this member. */
export function hasVouched(guildId, authorId, targetId) {
  return Boolean(getDb().prepare(`SELECT 1 AS ok FROM vouches
    WHERE guild_id=? AND author_id=? AND target_id=? AND removed_at IS NULL LIMIT 1`)
    .get(guildId, authorId, targetId));
}

export function getVouch(guildId, vouchId) {
  return getDb().prepare('SELECT * FROM vouches WHERE guild_id=? AND id=?').get(guildId, vouchId) || null;
}

export function listVouchesForAuthor(guildId, authorId, limit = 5) {
  return getDb().prepare(`SELECT * FROM vouches WHERE guild_id=? AND author_id=? AND removed_at IS NULL
    ORDER BY created_at DESC LIMIT ?`).all(guildId, authorId, limit);
}

export function markVouchRemoved(guildId, vouchId, removedBy, reason = '', now = Date.now()) {
  return getDb().prepare(`UPDATE vouches SET removed_by=?, removed_at=?, remove_reason=? 
    WHERE guild_id=? AND id=? AND removed_at IS NULL`)
    .run(removedBy, now, reason, guildId, vouchId).changes > 0;
}

/* ------------------------------------------------------------------ Embeds */

/** The public vouch card posted in the vouch channel. */
export function buildVouchEmbed({
  guildName, targetId, targetName, targetAvatar, authorId, authorName, reason, count, vouchId, color = DEFAULT_COLOR, now = Date.now(),
}) {
  return new EmbedBuilder()
    .setColor(vouchColor(color))
    .setAuthor({ name: `${targetName} was vouched`, iconURL: targetAvatar || undefined })
    .setTitle('✅ New Vouch')
    .setDescription(`> ${String(reason).replace(/\n/g, '\n> ')}`.slice(0, 4096))
    .addFields(
      { name: '👤 Vouched Member', value: `<@${targetId}>`, inline: true },
      { name: '🤝 Vouched By', value: `<@${authorId}>`, inline: true },
      { name: '📈 Total Vouches', value: `**${count}**`, inline: true },
    )
    .setFooter({ text: `${guildName} · vouch #${vouchId}` })
    .setTimestamp(now);
}

/** The private reply the submitting member gets. */
export function buildVouchConfirmation({ targetId, count, channelId = null, reason, vouchId }) {
  const embed = new EmbedBuilder()
    .setColor(VOUCH_COLOR)
    .setTitle('✅ Vouch submitted')
    .setDescription(`Thanks for vouching for <@${targetId}> — they now have **${count}** ${count === 1 ? 'vouch' : 'vouches'}.`)
    .addFields({ name: 'Reason', value: String(reason).slice(0, 1024) })
    .setFooter({ text: `Vouch #${vouchId}` });
  if (channelId) embed.addFields({ name: 'Posted in', value: `<#${channelId}>` });
  return embed;
}

/** Compact staff log entry for new and removed vouches. */
export function buildVouchLogLine({ action, targetId, authorId, staffId = null, reason = '', vouchId }) {
  if (action === 'removed') {
    return `🗑️ Vouch #${vouchId} for <@${targetId}> removed by <@${staffId}>${reason ? ` · ${reason}` : ''}`;
  }
  return `✅ Vouch #${vouchId}: <@${authorId}> vouched for <@${targetId}>`;
}

/**
 * Validate, store, post and log a vouch. Shared by /vouch and the legacy
 * `Pvouch` prefix so both paths enforce identical anti-abuse rules.
 *
 * `sourceChannelId` is where the member typed the command; the card is posted
 * to `channel` (the configured vouch channel).
 */
export async function submitVouch({
  guild, author, member, target, reason, settings, channel, sourceChannelId = null, now = Date.now(),
}) {
  const config = settings || getVouchSettings(guild.id);
  const owner = isBotOwner(author.id);
  const text = String(reason || '').trim();
  if (text.length < 5) return { ok: false, error: 'A vouch needs a reason of at least 5 characters.' };
  if (text.length > 300) return { ok: false, error: 'Keep the vouch reason under 300 characters.' };
  if (target.bot) return { ok: false, error: 'Bots cannot collect vouches.' };
  // Self-vouches are reserved for the bot owner (primary or added with
  // /botowner); nobody else can boost their own reputation.
  if (target.id === author.id && !owner) {
    return { ok: false, error: 'Only the bot owner can vouch for themselves.' };
  }
  // Bot owners bypass the per-person limit, channel lock, role requirement,
  // account-age gate and cooldown. The reason and bot checks still apply.
  if (!owner && hasVouched(guild.id, author.id, target.id)) {
    return { ok: false, error: `You have already vouched for <@${target.id}>. Each member collects one vouch per person.` };
  }
  if (!owner && config.vouch_channel_id && sourceChannelId && sourceChannelId !== config.vouch_channel_id) {
    return { ok: false, error: `Vouches are only accepted in <#${config.vouch_channel_id}>.` };
  }
  if (!channel?.isTextBased?.()) return { ok: false, error: 'I cannot post in the vouch channel right now.' };
  if (!owner && config.required_role_id && !member?.roles?.cache?.has(config.required_role_id)) {
    return { ok: false, error: `You need <@&${config.required_role_id}> to submit a vouch.` };
  }
  if (!owner && config.min_account_age_days > 0) {
    const ageDays = Math.floor((now - author.createdTimestamp) / 86_400_000);
    if (ageDays < config.min_account_age_days) {
      return { ok: false, error: `Your Discord account must be at least ${config.min_account_age_days} days old to vouch.` };
    }
  }
  if (!owner && config.cooldown_hours > 0) {
    const last = lastVouchBy(guild.id, author.id);
    if (last) {
      const readyAt = Number(last.created_at) + config.cooldown_hours * 3_600_000;
      if (now < readyAt) {
        return {
          ok: false,
          error: `You already vouched <t:${Math.floor(readyAt / 1000)}:R>. Each member can vouch once every ${config.cooldown_hours}h.`,
        };
      }
    }
  }

  const vouchId = insertVouch({
    guildId: guild.id,
    authorId: author.id,
    targetId: target.id,
    reason: text,
    channelId: channel.id,
    now,
  });
  const count = countVouches(guild.id, target.id);
  const targetMember = await guild.members.fetch(target.id).catch(() => null);
  const targetName = targetMember?.displayName || target.displayName || target.username;

  let posted;
  try {
    posted = await channel.send({
      embeds: [buildVouchEmbed({
        guildName: guild.name,
        targetId: target.id,
        targetName,
        targetAvatar: target.displayAvatarURL({ extension: 'png', size: 128 }),
        authorId: author.id,
        authorName: member?.displayName || author.username,
        reason: text,
        count,
        vouchId,
        color: config.color,
        now,
      })],
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    markVouchRemoved(guild.id, vouchId, 'system', 'the vouch card could not be posted');
    return { ok: false, error: `I could not post your vouch: ${error.message}` };
  }
  setVouchMessage(vouchId, channel.id, posted.id);

  if (config.log_channel_id && config.log_channel_id !== channel.id) {
    const logChannel = await guild.channels.fetch(config.log_channel_id).catch(() => null);
    if (logChannel?.isTextBased?.()) {
      await logChannel.send({
        content: `${buildVouchLogLine({ action: 'submitted', targetId: target.id, authorId: author.id, vouchId })}\n${posted.url}`,
        allowedMentions: { parse: [] },
      }).catch(() => {});
    }
  }

  return { ok: true, vouchId, count, message: posted, reason: text, channelId: channel.id };
}
