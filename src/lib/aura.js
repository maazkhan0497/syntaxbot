import { EmbedBuilder } from 'discord.js';
import { netWorth, grantAura, removeAura } from './rpg-db.js';

const AURA_GIFS = [
  'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif',
  'https://media.giphy.com/media/l0MYEqEzwMWFCg8rm/giphy.gif',
  'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
];
const GOOD_AURA_GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
];
const BAD_AURA_GIFS = [
  'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function profileEmbed(target, color, title, description, fields, gif) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: target.username, iconURL: target.displayAvatarURL({ extension: 'png', size: 128 }) })
    .setThumbnail(target.displayAvatarURL({ extension: 'png', size: 256 }))
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: 'Aura grows with XP and level' })
    .setTimestamp();
  if (fields?.length) embed.addFields(fields);
  if (gif) embed.setImage(gif);
  return embed;
}

export async function handleAuraCommand(message) {
  const content = message.content.trim();
  if (!/^aura(?:\s|$)/i.test(content)) return;
  const guildId = message.guild.id;
  const canManage = message.member?.permissions?.has?.('ManageGuild') || false;

  // aura add @member <amount>
  if (/^aura\s+add\b/i.test(content)) {
    if (!canManage) {
      await message.reply({ content: 'You need Manage Server to add aura.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const target = message.mentions.users.first();
    const amountMatch = content.match(/(\d+)/g);
    const amount = amountMatch ? Number(amountMatch[amountMatch.length - 1]) : NaN;
    if (!target || !Number.isFinite(amount) || amount <= 0) {
      await message.reply({ content: 'Usage: `aura add @member <amount>`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.bot) {
      await message.reply({ content: 'Bots cannot hold aura.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    try {
      const user = grantAura(guildId, target.id, amount);
      const embed = profileEmbed(
        target, 0x9b59b6, '✨ Aura added',
        `Added **${amount}** XP to **${target}**.`,
        [
          { name: 'Member', value: `${target}`, inline: true },
          { name: 'Added by', value: `${message.author}`, inline: true },
          { name: 'Level', value: `**${user.level}**`, inline: true },
          { name: 'XP', value: `**${user.xp}**`, inline: true },
        ],
        pick(GOOD_AURA_GIFS),
      );
      await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    } catch (error) {
      await message.reply({ content: `Could not add aura: ${error.message || 'unknown error'}`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return;
  }

  // aura remove @member <amount>
  if (/^aura\s+remove\b/i.test(content)) {
    if (!canManage) {
      await message.reply({ content: 'You need Manage Server to remove aura.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const target = message.mentions.users.first();
    const amountMatch = content.match(/(\d+)/g);
    const amount = amountMatch ? Number(amountMatch[amountMatch.length - 1]) : NaN;
    if (!target || !Number.isFinite(amount) || amount <= 0) {
      await message.reply({ content: 'Usage: `aura remove @member <amount>`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (target.bot) {
      await message.reply({ content: 'Bots cannot hold aura.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    try {
      const user = removeAura(guildId, target.id, amount);
      const embed = profileEmbed(
        target, 0xed4245, '🗑️ Aura removed',
        `Removed **${amount}** XP from **${target}**.`,
        [
          { name: 'Member', value: `${target}`, inline: true },
          { name: 'Removed by', value: `${message.author}`, inline: true },
          { name: 'Level', value: `**${user.level}**`, inline: true },
          { name: 'XP', value: `**${user.xp}**`, inline: true },
        ],
        pick(BAD_AURA_GIFS),
      );
      await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    } catch (error) {
      await message.reply({ content: `Could not add aura: ${error.message || 'unknown error'}`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return;
  }

  // aura [@member]
  const target = message.mentions.users.first() || message.author;
  const worth = netWorth(guildId, target.id);
  const xp = worth.xp ?? 0;
  const level = worth.level ?? 1;
  const balance = worth.balance ?? 0;
  const embed = profileEmbed(
    target, 0x9b59b6, '✨ Aura',
    `**${target}** radiates an aura of **level ${level}**.`,
    [
      { name: 'Level', value: `**${level}**`, inline: true },
      { name: 'XP', value: `**${xp}**`, inline: true },
      { name: 'Shards', value: `**${balance}**`, inline: true },
    ],
    pick(AURA_GIFS),
  );
  await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}
