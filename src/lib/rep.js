import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { countVouches, vouchStats, insertVouch, recentVouches, markVouchRemoved } from './vouches.js';
import { isBotOwner } from './owners.js';
import { DEFAULT_REP_AMOUNT, repAllowance, repScore, giveRep, adjustRepScore } from './rep-score.js';

const GOOD_REP_GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
];
const CAR_REP_GIFS = [
  'https://media.giphy.com/media/d2ZbcSWxuLwI7zlm/giphy.gif',
  'https://media.giphy.com/media/69iv77x8e5NMA/giphy.gif',
  'https://media.giphy.com/media/Vfhj19PusenfO/giphy.gif',
  'https://media.giphy.com/media/k2evHZ2EvAV5m/giphy.gif',
];
const BAD_REP_GIFS = [
  'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
  'https://media.giphy.com/media/3o6Zt6KHxJTbXCnSvu/giphy.gif',
  'https://media.giphy.com/media/3o7TKVUn7iM8FkZx6E/giphy.gif',
];

const PLUS = '➕';
const MINUS = '➖';
const GOOD_COLOR = 0x57f287;
const BAD_COLOR = 0xed4245;
const NEUTRAL_COLOR = 0x95a5a6;

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function num(value) { return Number(value || 0).toLocaleString('en-US'); }
function avatarOf(user, size) { return user.displayAvatarURL({ extension: 'png', size }); }
function nameOf(target) { return target.globalName || target.username; }

/**
 * One card layout for every rep reply: the member's avatar sits on the right
 * as the thumbnail, the headline stat leads the description and the GIF (when
 * there is one) runs full width along the bottom.
 */
function repCard(target, { color, headline, description, fields = [], gif }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: `${nameOf(target)} · reputation`, iconURL: avatarOf(target, 128) })
    .setThumbnail(avatarOf(target, 256))
    .setDescription(`### ${headline}\n${description}`)
    .setFooter({ text: 'Vouches build reputation' })
    .setTimestamp();
  if (fields.length) embed.addFields(fields);
  if (gif) embed.setImage(gif);
  return embed;
}

/**
 * The reply for `rep+` / `rep-`: who was given what, by whom, and how much of
 * the giver's daily allowance is left, with a fitting reaction GIF below.
 */
function repResultCard({ color, headline, sign, target, amount, author, remaining, gif }) {
  return new EmbedBuilder()
    .setColor(color)
    .setDescription(
      `**${headline}**\n\n` +
      `${sign} ${target} **${sign === PLUS ? '+' : '−'}${num(amount)} reputation**\n\n` +
      `Given by ${author} · **${num(remaining)}** ${sign === PLUS ? 'positive' : 'negative'} points remaining`,
    )
    .setImage(gif);
}

/** `rep` profile card: score, the viewer's daily points and how to give them. */
function repProfileCard(target, { color, score, allowance, gif }) {
  return new EmbedBuilder()
    .setColor(color)
    .setThumbnail(avatarOf(target, 256))
    .setDescription(`### ⭐ Reputation\n${target} · **${num(score)}** rep`)
    .addFields(
      {
        name: 'Available points',
        value: `${PLUS} **${num(allowance.positive)}** positive · ${MINUS} **${num(allowance.negative)}** negative`,
      },
      {
        name: 'Give reputation',
        value: '`rep+ @user amount` · `rep- @user amount`',
      },
    )
    .setFooter({ text: 'Points refresh every day' })
    .setTimestamp()
    .setImage(gif);
}

export async function handleRepCommand(message) {
  const content = message.content.trim();
  if (!/^rep(?:[+-]|\s|$)/i.test(content)) return;
  const guildId = message.guild.id;
  const canManage = isBotOwner(message.author.id)
    || Boolean(message.member?.permissions?.has?.(PermissionFlagsBits.ManageGuild));

  // rep+ @member [amount]
  if (/^rep\+/i.test(content)) {
    const target = message.mentions.users.first();
    if (!target) {
      await message.reply({ content: 'Usage: `rep+ @member [amount]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.id === message.author.id) {
      await message.reply({ content: 'You cannot give reputation to yourself.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.bot) {
      await message.reply({ content: 'Bots cannot collect reputation.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const amountMatch = content.replace(/<@!?\d+>/g, ' ').match(/\b(\d+)\b/);
    const requested = amountMatch ? Number(amountMatch[1]) : DEFAULT_REP_AMOUNT;
    if (!Number.isFinite(requested) || requested <= 0) {
      await message.reply({ content: 'Usage: `rep+ @member [amount]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const allowance = repAllowance(guildId, message.author.id);
    if (allowance.positive <= 0) {
      await message.reply({ content: 'You have no positive reputation points left today.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const amount = Math.min(requested, allowance.positive);
    const result = giveRep({ guildId, authorId: message.author.id, targetId: target.id, amount, positive: true });
    const embed = repResultCard({
      color: GOOD_COLOR,
      headline: 'Reputation given',
      sign: PLUS,
      target,
      amount,
      author: message.author,
      remaining: result.remaining.positive,
      gif: isBotOwner(target.id) ? pick(CAR_REP_GIFS) : pick(GOOD_REP_GIFS),
    });
    await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    return;
  }

  // rep- @member [amount]
  if (/^rep-/i.test(content)) {
    const target = message.mentions.users.first();
    if (!target) {
      await message.reply({ content: 'Usage: `rep- @member [amount]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.id === message.author.id) {
      await message.reply({ content: 'You cannot give reputation to yourself.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.bot) {
      await message.reply({ content: 'Bots cannot collect reputation.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const amountMatch = content.replace(/<@!?\d+>/g, ' ').match(/\b(\d+)\b/);
    const requested = amountMatch ? Number(amountMatch[1]) : DEFAULT_REP_AMOUNT;
    if (!Number.isFinite(requested) || requested <= 0) {
      await message.reply({ content: 'Usage: `rep- @member [amount]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const allowance = repAllowance(guildId, message.author.id);
    if (allowance.negative <= 0) {
      await message.reply({ content: 'You have no negative reputation points left today.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const amount = Math.min(requested, allowance.negative);
    const result = giveRep({ guildId, authorId: message.author.id, targetId: target.id, amount, positive: false });
    const embed = repResultCard({
      color: BAD_COLOR,
      headline: 'Reputation removed',
      sign: MINUS,
      target,
      amount,
      author: message.author,
      remaining: result.remaining.negative,
      gif: isBotOwner(target.id) ? pick(CAR_REP_GIFS) : pick(BAD_REP_GIFS),
    });
    await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    return;
  }

  // rep add @member [reason]
  if (/^rep\s+add\b/i.test(content)) {
    if (!canManage) {
      await message.reply({ content: 'You need Manage Server to add reputation.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const target = message.mentions.users.first();
    if (!target) {
      await message.reply({ content: 'Usage: `rep add @member [reason]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.bot) {
      await message.reply({ content: 'Bots cannot collect reputation.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const reasonMatch = content.match(/^rep\s+add\s+<@!?\d+>\s*(.*)$/i);
    let reason = (reasonMatch?.[1] || '').trim();
    if (reason.length < 5) reason = 'Manual reputation grant (added by staff)';
    if (reason.length > 300) reason = `${reason.slice(0, 297)}…`;
    try {
      const vouchId = insertVouch({
        guildId,
        authorId: message.author.id,
        targetId: target.id,
        reason,
        channelId: message.channel.id,
        messageId: message.id,
      });
      const total = countVouches(guildId, target.id);
      adjustRepScore(guildId, target.id, 1, true);
      const embed = repCard(target, {
        color: GOOD_COLOR,
        headline: `${PLUS} Reputation added`,
        description: `**${target}** now holds **${num(total)}** vouch${total === 1 ? '' : 'es'} and **${num(repScore(guildId, target.id))}** rep.`,
        fields: [
          { name: '👤 Member', value: `${target}`, inline: true },
          { name: '🖋️ Added by', value: `${message.author}`, inline: true },
          { name: '🆔 Vouch', value: `\`#${vouchId}\``, inline: true },
          { name: '📝 Reason', value: reason },
        ],
        gif: isBotOwner(target.id) ? pick(CAR_REP_GIFS) : pick(GOOD_REP_GIFS),
      });
      await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    } catch (error) {
      await message.reply({ content: `Could not add reputation: ${error.message || 'unknown error'}`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return;
  }

  // rep remove <id|@member>
  if (/^rep\s+remove\b/i.test(content)) {
    if (!canManage) {
      await message.reply({ content: 'You need Manage Server to remove reputation.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const tokens = content.split(/\s+/).slice(2);
    const target = message.mentions.users.first();
    const firstNum = tokens.find((token) => /^\d+$/.test(token));
    const vouchId = firstNum ? Number(firstNum) : null;

    if (vouchId) {
      const removed = markVouchRemoved(guildId, vouchId, message.author.id, 'Removed via rep remove');
      const embed = new EmbedBuilder()
        .setColor(removed ? BAD_COLOR : NEUTRAL_COLOR)
        .setTitle(removed ? `${MINUS} Reputation removed` : 'Nothing removed')
        .setDescription(
          removed
            ? `Vouch \`#${vouchId}\` was taken down.`
            : `Vouch \`#${vouchId}\` was not found or was already removed.`,
        )
        .setFooter({ text: 'Vouches build reputation' })
        .setTimestamp();
      if (removed) embed.setImage(pick(BAD_REP_GIFS));
      await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }

    if (!target) {
      await message.reply({ content: 'Usage: `rep remove <vouch id>` or `rep remove @member`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const recent = recentVouches(guildId, target.id, 1);
    if (!recent.length) {
      await message.reply({ content: `${target} has no vouches to remove.`, allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const removedId = recent[0].id;
    markVouchRemoved(guildId, removedId, message.author.id, 'Removed via rep remove');
    const total = countVouches(guildId, target.id);
    adjustRepScore(guildId, target.id, 1, false);
    const embed = repCard(target, {
      color: BAD_COLOR,
      headline: `${MINUS} Reputation removed`,
      description: `The latest vouch for **${target}** was taken down — **${num(total)}** left · **${num(repScore(guildId, target.id))}** rep.`,
      fields: [
        { name: '🆔 Vouch', value: `\`#${removedId}\``, inline: true },
        { name: '🛡️ Removed by', value: `${message.author}`, inline: true },
        { name: '🧮 Total', value: `**${num(total)}**`, inline: true },
      ],
      gif: isBotOwner(target.id) ? pick(CAR_REP_GIFS) : pick(BAD_REP_GIFS),
    });
    await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    return;
  }

  // rep [@member]
  const target = message.mentions.users.first() || message.author;
  const score = repScore(guildId, target.id);
  const allowance = repAllowance(guildId, message.author.id);
  const embed = repProfileCard(target, {
    color: score > 0 ? GOOD_COLOR : score < 0 ? BAD_COLOR : NEUTRAL_COLOR,
    score,
    allowance,
    gif: isBotOwner(target.id) ? pick(CAR_REP_GIFS) : undefined,
  });
  await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}
