import { EmbedBuilder } from 'discord.js';
import { countVouches, vouchStats, insertVouch, recentVouches, markVouchRemoved } from './vouches.js';

const GOOD_REP_GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
];
const BAD_REP_GIFS = [
  'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/3o6Zt6KHxJTbXCnSvu/giphy.gif',
];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function profileEmbed(target, color, title, description, fields, gif) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: target.username, iconURL: target.displayAvatarURL({ extension: 'png', size: 128 }) })
    .setThumbnail(target.displayAvatarURL({ extension: 'png', size: 256 }))
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: 'Vouches build reputation' })
    .setTimestamp();
  if (fields?.length) embed.addFields(fields);
  if (gif) embed.setImage(gif);
  return embed;
}

export async function handleRepCommand(message) {
  const content = message.content.trim();
  if (!/^rep(?:\s|$)/i.test(content)) return;
  const guildId = message.guild.id;
  const canManage = message.member?.permissions?.has?.('ManageGuild') || false;
  const isOwner = false; // keep simple; owners handled via permissions

  // rep add @member [reason]
  if (/^rep\s+add\b/i.test(content)) {
    if (!canManage && !isOwner) {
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
    const tokens = content.split(/\s+/).slice(2);
    const reasonMatch = content.match(/^rep\s+add\s+<@!?\d+>\s*(.*)$/i);
    let reason = (reasonMatch?.[1] || '').trim();
    if (reason.length < 5) reason = 'Manual reputation grant (added by staff)';
    if (reason.length > 300) reason = reason.slice(0, 300);
    try {
      const vouchId = insertVouch({ guildId, authorId: message.author.id, targetId: target.id, reason, channelId: message.channel.id, messageId: message.id });
      const count = countVouches(guildId, target.id);
      const embed = profileEmbed(
        target, 0x57f287, '✅ Reputation added',
        `**${target}** now has **${count}** vouch${count === 1 ? '' : 'es'}.`,
        [
          { name: 'Member', value: `${target}`, inline: true },
          { name: 'Added by', value: `${message.author}`, inline: true },
          { name: 'Vouch ID', value: `#${vouchId}`, inline: true },
          { name: 'Reason', value: reason },
        ],
        pick(GOOD_REP_GIFS),
      );
      await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    } catch (error) {
      await message.reply({ content: `Could not add reputation: ${error.message || 'unknown error'}`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return;
  }

  // rep remove <id|@member>
  if (/^rep\s+remove\b/i.test(content)) {
    if (!canManage && !isOwner) {
      await message.reply({ content: 'You need Manage Server to remove reputation.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const tokens = content.split(/\s+/).slice(2);
    const target = message.mentions.users.first();
    let vouchId = null;
    const firstNum = tokens.find((t) => /^\d+$/.test(t));
    if (firstNum) vouchId = Number(firstNum);
    if (vouchId) {
      const ok = markVouchRemoved(guildId, vouchId, message.author.id, 'Removed via rep remove');
      const embed = new EmbedBuilder()
        .setColor(ok ? 0xed4245 : 0x95a5a6)
        .setTitle(ok ? '🗑️ Reputation removed' : 'Nothing removed')
        .setDescription(ok ? `Vouch #${vouchId} was removed.` : `Vouch #${vouchId} was not found or already removed.`)
        .setFooter({ text: 'Vouches build reputation' })
        .setTimestamp();
      embed.setImage(pick(BAD_REP_GIFS));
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
    const ok = markVouchRemoved(guildId, removedId, message.author.id, 'Removed via rep remove');
    const count = countVouches(guildId, target.id);
    const embed = profileEmbed(
      target, 0xed4245, '🗑️ Reputation removed',
      `Removed the latest vouch for **${target}**. They now have **${count}** vouch${count === 1 ? '' : 'es'}.`,
      [{ name: 'Vouch ID', value: `#${removedId}`, inline: true }],
      pick(BAD_REP_GIFS),
    );
    await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    return;
  }

  // rep [@member]
  const target = message.mentions.users.first() || message.author;
  const rep = countVouches(guildId, target.id);
  const stats = vouchStats(guildId, target.id);
  const embed = profileEmbed(
    target, 0x57f287, '🏅 Reputation',
    `**${target}** has **${rep}** vouch${rep === 1 ? '' : 'es'}.`,
    [
      { name: 'Received', value: `**${stats.received}**`, inline: true },
      { name: 'Given', value: `**${stats.given}**`, inline: true },
      { name: 'Total', value: `**${rep}**`, inline: true },
    ],
    null,
  );
  await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}
