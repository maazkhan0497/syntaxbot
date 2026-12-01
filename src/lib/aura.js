import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { netWorth, grantAura, removeAura } from './rpg-db.js';
import { RPG } from './rpg-config.js';
import { isBotOwner } from './owners.js';
import { meetsRepAuraGate, repAuraGateMessage, serverLevel } from './level-gate.js';

const AURA_GIFS = [
  'https://media.giphy.com/media/DPkqzw5gYlhb5RyQzg/giphy.gif',
];
const GOOD_AURA_GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
];
const BAD_AURA_GIFS = [
  'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
  'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
];

const PLUS = '➕';
const MINUS = '➖';
const GOOD_COLOR = 0x9b59b6;
const BAD_COLOR = 0xed4245;
const NEUTRAL_COLOR = 0x95a5a6;

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function num(value) { return Number(value || 0).toLocaleString('en-US'); }
function avatarOf(user, size) { return user.displayAvatarURL({ extension: 'png', size }); }
function nameOf(target) { return target.globalName || target.username; }

function auraCard(target, { color, headline, description, fields = [], gif }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: `${nameOf(target)} · aura`, iconURL: avatarOf(target, 128) })
    .setThumbnail(avatarOf(target, 256))
    .setDescription(`### ${headline}\n${description}`)
    .setFooter({ text: 'Aura grows with XP and level' })
    .setTimestamp();
  if (fields.length) embed.addFields(fields);
  if (gif) embed.setImage(gif);
  return embed;
}

export async function handleAuraCommand(message) {
  const content = message.content.trim();
  if (!/^aura(?:\s|$)/i.test(content)) return;
  const guildId = message.guild.id;
  if (!meetsRepAuraGate(guildId, message.author.id)) {
    await message.reply({
      content: repAuraGateMessage(serverLevel(guildId, message.author.id)),
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return;
  }
  const canManage = isBotOwner(message.author.id)
    || Boolean(message.member?.permissions?.has?.(PermissionFlagsBits.ManageGuild));

  // aura add @member <amount>
  if (/^aura\s+add\b/i.test(content)) {
    if (!canManage) {
      await message.reply({ content: 'You need Manage Server to add aura.', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    const target = message.mentions.users.first();
    const amountMatch = content.match(/(\d+)/g);
    const parsed = amountMatch ? Number(amountMatch[amountMatch.length - 1]) : NaN;
    const amount = Math.min(parsed, 1_000_000);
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
      const embed = auraCard(target, {
        color: GOOD_COLOR,
        headline: `${PLUS} Aura added`,
        description: `Added **${num(amount)}** XP to **${target}**.`,
        fields: [
          { name: '👤 Member', value: `${target}`, inline: true },
          { name: '🖋️ Added by', value: `${message.author}`, inline: true },
          { name: '📈 Level', value: `**${num(user.level)}**`, inline: true },
          { name: '💫 XP', value: `**${num(user.xp)}**`, inline: true },
        ],
        gif: pick(GOOD_AURA_GIFS),
      });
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
    const parsed = amountMatch ? Number(amountMatch[amountMatch.length - 1]) : NaN;
    const amount = Math.min(parsed, 1_000_000);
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
      const embed = auraCard(target, {
        color: BAD_COLOR,
        headline: `${MINUS} Aura removed`,
        description: `Removed **${num(amount)}** XP from **${target}**.`,
        fields: [
          { name: '👤 Member', value: `${target}`, inline: true },
          { name: '🖋️ Removed by', value: `${message.author}`, inline: true },
          { name: '📈 Level', value: `**${num(user.level)}**`, inline: true },
          { name: '💫 XP', value: `**${num(user.xp)}**`, inline: true },
        ],
        gif: pick(BAD_AURA_GIFS),
      });
      await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    } catch (error) {
      await message.reply({ content: `Could not remove aura: ${error.message || 'unknown error'}`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return;
  }

  // aura [@member]
  const target = message.mentions.users.first() || message.author;
  const worth = netWorth(guildId, target.id);
  const xp = worth.xp ?? 0;
  const level = worth.level ?? 1;
  const balance = worth.balance ?? 0;
  const embed = new EmbedBuilder()
    .setColor(GOOD_COLOR)
    .setThumbnail(avatarOf(target, 256))
    .setDescription(`### ✨ Aura\n${target} · Level **${num(level)}**`)
    .addFields(
      {
        name: 'Aura points',
        value: `✨ **${num(xp)}** XP · ${RPG.currency.emoji} **${num(balance)}** ${RPG.currency.name}`,
      },
      {
        name: 'Staff tools',
        value: '`aura add @member amount` · `aura remove @member amount`',
      },
    )
    .setFooter({ text: 'Aura grows with XP and level' })
    .setTimestamp()
    .setImage(pick(AURA_GIFS));
  await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}
