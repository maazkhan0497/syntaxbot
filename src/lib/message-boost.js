/**
 * Bot-owner message tool: add message counts to a member and add the level XP
 * those messages would have earned.
 *
 * Message totals (today, week, month and all time) all read from
 * `message_counts`, so adding to today's bucket raises every number. The XP
 * added uses the server's own `min_xp` / `max_xp` average from `xp_settings`,
 * so the member's level stays in step with their message count. When the added
 * messages reach the server's daily message goal, the daily bonus XP is added
 * too, once per day, just like real messages. The XP lands in `xp_users`
 * (lifetime level) and `xp_daily` (weekly/monthly XP boards).
 *
 * The secret command is `g.m add @member 10` (or `g.m add 10` for yourself).
 * Only the original bot owner (the permanent BOT_OWNER_IDS account) can use
 * it, and only that account sees it in `/help`.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb, inTransaction } from './db.js';
import { levelForXP } from './xp.js';
import { isPrimaryOwner } from './owners.js';
import { getMessageCounts } from './store.js';
import { enforceMessageCommandChannel } from './command-channel.js';

export const MAX_BOOST_MESSAGES = 1_000_000;

/** Average XP one normal message earns with the server's XP settings. */
export function xpPerMessage(settings) {
  const min = Number(settings?.min_xp ?? 15);
  const max = Number(settings?.max_xp ?? 30);
  const low = Math.max(0, Math.min(min, max));
  const high = Math.max(0, Math.max(min, max));
  return Math.max(1, Math.round((low + high) / 2));
}

export function addMemberMessages({ guildId, userId, count, now = Date.now() }) {
  const messages = Math.trunc(Number(count));
  if (!Number.isFinite(messages) || messages < 1) {
    throw new Error('Message count must be a positive whole number.');
  }
  if (messages > MAX_BOOST_MESSAGES) {
    throw new Error(`Message count can be at most ${MAX_BOOST_MESSAGES.toLocaleString('en-US')}.`);
  }
  const day = new Date(now).toISOString().slice(0, 10);
  return inTransaction(() => {
    const db = getDb();
    db.prepare(
      `INSERT INTO message_counts (guild_id, user_id, day, count) VALUES (?, ?, ?, ?)
       ON CONFLICT(guild_id, user_id, day) DO UPDATE SET count = count + excluded.count`,
    ).run(guildId, userId, day, messages);

    const settings = db.prepare('SELECT min_xp, max_xp, daily_goal, daily_bonus FROM xp_settings WHERE guild_id = ?').get(guildId);
    const perMessage = xpPerMessage(settings);

    const row = db.prepare(
      'SELECT total_xp, activity_day, activity_count, daily_bonus_day FROM xp_users WHERE guild_id = ? AND user_id = ?',
    ).get(guildId, userId);
    const before = Number(row?.total_xp || 0);
    const goal = Math.max(0, Number(settings?.daily_goal ?? 10));
    const bonus = Math.max(0, Number(settings?.daily_bonus ?? 50));
    const activityCount = (row?.activity_day === day ? Number(row.activity_count || 0) : 0) + messages;
    const dailyBonus = bonus > 0 && activityCount >= goal && row?.daily_bonus_day !== day ? bonus : 0;
    const addedXp = perMessage * messages + dailyBonus;
    const totalXp = before + addedXp;
    db.prepare(
      `INSERT INTO xp_users (guild_id, user_id, total_xp, activity_day, activity_count, daily_bonus_day)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(guild_id, user_id) DO UPDATE SET total_xp = excluded.total_xp,
         activity_day = excluded.activity_day, activity_count = excluded.activity_count,
         daily_bonus_day = excluded.daily_bonus_day`,
    ).run(guildId, userId, totalXp, day, activityCount, dailyBonus ? day : (row?.daily_bonus_day || ''));
    db.prepare(
      `INSERT INTO xp_daily (guild_id, user_id, day, xp) VALUES (?, ?, ?, ?)
       ON CONFLICT(guild_id, user_id, day) DO UPDATE SET xp = xp + excluded.xp`,
    ).run(guildId, userId, day, addedXp);

    return {
      messages,
      addedXp,
      dailyBonus,
      perMessage,
      totalXp,
      previousLevel: levelForXP(before),
      level: levelForXP(totalXp),
    };
  });
}

/**
 * Handles the bare-text `g.m add ...` secret command. Returns true when it
 * matched; non-owners get no reply and the normal `g.m` card runs instead, so
 * the command stays hidden.
 */
export async function handleMessageBoostCommand(message) {
  if (!message?.guild || message.author?.bot || message.system) return false;
  const match = /^g\.m\s+add(?:\s+([\s\S]*))?$/i.exec(String(message.content || '').trim());
  if (!match) return false;
  if (!isPrimaryOwner(message.author.id)) return false;
  if (!(await enforceMessageCommandChannel(message))) return true;

  const target = message.mentions.users.first() || message.author;
  const rest = String(match[1] || '').replace(/<@!?\d+>/g, ' ').trim();
  if (!/^\d+$/.test(rest)) {
    await message.reply({
      content: 'Usage: `g.m add @member 10` — adds messages and the matching level XP.',
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }
  try {
    const result = addMemberMessages({
      guildId: message.guild.id,
      userId: target.id,
      count: Number(rest),
      now: message.createdTimestamp,
    });
    const counts = getMessageCounts(message.guild.id, target.id);
    const number = (value) => Number(value || 0).toLocaleString('en-US');
    await message.delete().catch(() => {});
    const card = new EmbedBuilder()
      .setColor(0x8b5cf6)
      .setAuthor({ name: `${target.username}'s Messages updated`, iconURL: target.displayAvatarURL({ size: 256 }) })
      .setDescription([
        `Added **${number(result.messages)}** message${result.messages === 1 ? '' : 's'} and **${number(result.addedXp)}** XP (${result.perMessage} XP per message${result.dailyBonus ? ` + ${number(result.dailyBonus)} daily goal bonus` : ''}).`,
        '',
        `Today: **${number(counts.today)}**`,
        `This Week: **${number(counts.week)}**`,
        `This Month: **${number(counts.month)}**`,
        `Total: **${number(counts.total)}**`,
        '',
        `Level: **${number(result.level)}**${result.level > result.previousLevel ? ` (up from ${result.previousLevel})` : ''} · Total XP: **${number(result.totalXp)}**`,
      ].join('\n'))
      .setFooter({ text: 'Owner tool · the XP matches the messages so level and count agree' });
    await message.channel.send({ embeds: [card], allowedMentions: { parse: [] } });
  } catch (error) {
    await message.reply({ content: error.message || 'Could not add messages.', allowedMentions: { parse: [] } }).catch(() => {});
  }
  return true;
}
