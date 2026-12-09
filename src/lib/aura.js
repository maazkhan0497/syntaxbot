import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} from 'discord.js';
import { netWorth, grantAura, removeAura } from './rpg-db.js';
import { RPG } from './rpg-config.js';
import { isBotOwner } from './owners.js';
import { isRealOwner, ownerFlexGif } from './owner-flex.js';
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
const GOOD_COLOR = 0x57f287;
const BAD_COLOR = 0xed4245;
const NEUTRAL_COLOR = 0x95a5a6;
const MENU_COLOR = 0x5865f2;

const BUTTON_ADD = 'aura:add';
const BUTTON_REMOVE = 'aura:remove';
const BUTTON_STATS = 'aura:stats';
const SELECT_TARGET = 'aura:target';
const MODAL_AMOUNT = 'aura:amount';
const MAX_AURA_AMOUNT = 1_000_000;
const DEFAULT_AURA_AMOUNT = 10;

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function num(value) { return Number(value || 0).toLocaleString('en-US'); }
function avatarOf(user, size) { return user.displayAvatarURL({ extension: 'png', size }); }

/** The reply once aura has been added or removed, laid out like the rep result card. */
function auraResultCard({ color, headline, sign, target, amount, author, remaining, level, xp, gif }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setDescription(
      `**${headline}**\n\n` +
      `${sign} ${target} **${sign === PLUS ? '+' : '−'}${num(amount)} aura**\n\n` +
      `Given by ${author} · **${remaining === null ? '∞' : num(remaining)}** aura remaining`,
    )
    .addFields(
      { name: '📈 Level', value: `**${num(level)}**`, inline: true },
      { name: '💫 XP', value: `**${num(xp)}**`, inline: true },
    );
  // Small round badge in the corner instead of a full-width GIF banner.
  if (gif) embed.setThumbnail(gif);
  return embed;
}

/** The card posted by `aura`: a GIF banner with Aura + / Aura - controls. */
function auraMenuCard(target, { level, gif }) {
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setDescription(
      '## ✨ Aura\n' +
      `${target} · Level **${num(level)}**\n` +
      'Add or remove aura from members with simple controls.',
    );
  if (gif) embed.setThumbnail(gif);
  return embed;
}

function auraMenuRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_ADD).setLabel('Aura +').setEmoji(PLUS).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(BUTTON_REMOVE).setLabel('Aura -').setEmoji(MINUS).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(BUTTON_STATS).setLabel('Stats').setEmoji('📊').setStyle(ButtonStyle.Secondary),
  );
}

/** The aura profile card: level, XP and the shard balance. */
function auraProfileCard(target, { level, xp, balance, gif }) {
  const embed = new EmbedBuilder()
    .setColor(GOOD_COLOR)
    .setThumbnail(gif || avatarOf(target, 256))
    .setDescription(`### ✨ Aura\n${target} · Level **${num(level)}**`)
    .addFields(
      {
        name: 'Aura points',
        value: `✨ **${num(xp)}** XP · ${RPG.currency.emoji} **${num(balance)}** ${RPG.currency.name}`,
      },
      {
        name: 'Staff tools',
        value: '`aura add @member amount` · `aura remove @member amount` · or press the buttons on `aura`',
      },
    )
    .setFooter({ text: 'Aura grows with XP and level' })
    .setTimestamp();
  return embed;
}

/** Grant or take aura and reply with the result card. */
async function applyAura({ guildId, author, target, positive, amount, reply }) {
  if (target.bot) {
    await reply({ content: 'Bots cannot hold aura.' });
    return;
  }
  const value = Math.min(Math.max(1, amount || DEFAULT_AURA_AMOUNT), MAX_AURA_AMOUNT);
  try {
    const user = positive
      ? grantAura(guildId, target.id, value)
      : removeAura(guildId, target.id, value);
    const gifUrl = isRealOwner(target.id) ? ownerFlexGif() : pick(positive ? GOOD_AURA_GIFS : BAD_AURA_GIFS);
    const embed = auraResultCard({
      color: positive ? GOOD_COLOR : BAD_COLOR,
      headline: positive ? 'Aura given' : 'Aura removed',
      sign: positive ? PLUS : MINUS,
      target,
      amount: value,
      author,
      // Aura has no daily allowance, so the giver always has unlimited points left.
      remaining: null,
      level: user.level,
      xp: user.xp,
      gif: gifUrl,
    });
    await reply({ embeds: [embed] });
  } catch (error) {
    await reply({ content: `Could not ${positive ? 'add' : 'remove'} aura: ${error.message || 'unknown error'}` });
  }
}

/** Buttons -> member picker -> amount prompt, scoped to the member who ran `aura`. */
async function runAuraMenu({ message, guildId, target, level }) {
  const menuGif = isRealOwner(target.id) ? ownerFlexGif() : pick(AURA_GIFS);
  const reply = await message
    .reply({
      embeds: [auraMenuCard(target, { level, gif: menuGif })],
      components: [auraMenuRow()],
      allowedMentions: { parse: [] },
    })
    .catch(() => null);
  if (!reply) return;

  let press;
  try {
    press = await reply.awaitMessageComponent({
      filter: (component) => component.user.id === message.author.id,
      time: 90_000,
    });
  } catch {
    await reply.edit({ components: [] }).catch(() => {});
    return;
  }

  if (press.customId === BUTTON_STATS) {
    const worth = netWorth(guildId, message.author.id);
    const statsGif = isRealOwner(message.author.id) ? ownerFlexGif() : pick(AURA_GIFS);
    await press.reply({
      embeds: [auraProfileCard(message.author, {
        level: worth.level ?? 1,
        xp: worth.xp ?? 0,
        balance: worth.balance ?? 0,
        gif: statsGif,
      })],
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  const positive = press.customId === BUTTON_ADD;
  const selectRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId(SELECT_TARGET)
      .setPlaceholder(positive ? 'Choose a member to add aura to' : 'Choose a member to remove aura from')
      .setMinValues(1)
      .setMaxValues(1),
  );
  await press.reply({
    content: `${positive ? PLUS : MINUS} Pick the member whose aura you want to ${positive ? 'raise' : 'lower'}, then type the amount.`,
    components: [selectRow],
    ephemeral: true,
  }).catch(() => {});

  let picked;
  try {
    const picker = await press.fetchReply();
    picked = await picker.awaitMessageComponent({
      filter: (component) => component.user.id === message.author.id && component.isUserSelectMenu(),
      time: 90_000,
    });
  } catch {
    return;
  }

  const targetId = picked.values?.[0];
  const member = await message.client.users.fetch(targetId).catch(() => null);
  if (!member) {
    await picked.update({ content: 'That member could not be found.', components: [] }).catch(() => {});
    return;
  }
  if (member.bot) {
    await picked.update({ content: 'Bots cannot hold aura.', components: [] }).catch(() => {});
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(MODAL_AMOUNT)
    .setTitle(positive ? 'Add aura' : 'Remove aura')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('amount')
          .setLabel('XP amount (max 1,000,000)')
          .setPlaceholder(`Leave empty for ${DEFAULT_AURA_AMOUNT}`)
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(7),
      ),
    );
  await picked.showModal(modal).catch(() => {});

  let submitted;
  try {
    // `awaitModalSubmit` belongs to the interaction, not the channel.
    submitted = await picked.awaitModalSubmit({
      filter: (component) => component.user.id === message.author.id && component.customId === MODAL_AMOUNT,
      time: 90_000,
    });
  } catch {
    return;
  }

  const typed = submitted.fields.getTextInputValue('amount').trim();
  const amount = typed ? Number(typed) : DEFAULT_AURA_AMOUNT;
  if (!Number.isFinite(amount) || amount <= 0) {
    await submitted.reply({ content: 'Enter a whole number above 0.', ephemeral: true }).catch(() => {});
    return;
  }

  // Answer the modal submit straight away: Discord shows its generic
  // "Something went wrong" error if the dialog is not acknowledged within
  // three seconds.
  await submitted.deferReply({ ephemeral: true }).catch(() => {});
  await press.editReply({ components: [] }).catch(() => {});
  try {
    await applyAura({
      guildId,
      author: message.author,
      target: member,
      positive,
      amount,
      reply: (payload) => submitted.editReply(payload),
    });
  } catch (error) {
    await submitted
      .editReply({ content: `Could not ${positive ? 'add' : 'remove'} aura: ${error.message || 'unknown error'}` })
      .catch(() => {});
  }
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
    const amount = Math.min(parsed, MAX_AURA_AMOUNT);
    if (!target || !Number.isFinite(amount) || amount <= 0) {
      await message.reply({ content: 'Usage: `aura add @member <amount>`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    await applyAura({
      guildId,
      author: message.author,
      target,
      positive: true,
      amount,
      reply: (payload) => message.reply({ ...payload, allowedMentions: { parse: [] } }),
    });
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
    const amount = Math.min(parsed, MAX_AURA_AMOUNT);
    if (!target || !Number.isFinite(amount) || amount <= 0) {
      await message.reply({ content: 'Usage: `aura remove @member <amount>`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    await applyAura({
      guildId,
      author: message.author,
      target,
      positive: false,
      amount,
      reply: (payload) => message.reply({ ...payload, allowedMentions: { parse: [] } }),
    });
    return;
  }

  // aura [@member]
  const target = message.mentions.users.first() || message.author;
  const worth = netWorth(guildId, target.id);
  if (canManage) {
    await runAuraMenu({ message, guildId, target, level: worth.level ?? 1 });
    return;
  }
  const profileGif = isRealOwner(target.id) ? ownerFlexGif() : pick(AURA_GIFS);
  const embed = auraProfileCard(target, {
    level: worth.level ?? 1,
    xp: worth.xp ?? 0,
    balance: worth.balance ?? 0,
    gif: profileGif,
  });
  await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}
