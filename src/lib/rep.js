import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} from 'discord.js';
import { isBotOwner } from './owners.js';
import { DEFAULT_REP_AMOUNT, repAllowance, repScore, giveRep } from './rep-score.js';
import { meetsRepAuraGate, repAuraGateMessage, serverLevel } from './level-gate.js';

const MENU_GIFS = [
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
const GOOD_REP_GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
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
const MENU_COLOR = 0x5865f2;

const BUTTON_GIVE = 'rep:give';
const BUTTON_TAKE = 'rep:take';
const BUTTON_STATS = 'rep:stats';
const SELECT_TARGET = 'rep:target';
const MODAL_AMOUNT = 'rep:amount';

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

/** Amount typed after the mention, e.g. `rep+ @Ghost 25`. */
function amountFrom(content) {
  const match = content.replace(/<@!?\d+>/g, ' ').match(/\b(\d+)\b/);
  const value = match ? Number(match[1]) : DEFAULT_REP_AMOUNT;
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_REP_AMOUNT;
}
function num(value) { return Number(value || 0).toLocaleString('en-US'); }
function avatarOf(user, size) { return user.displayAvatarURL({ extension: 'png', size }); }
function nameOf(target) { return target.globalName || target.username; }

/** The card posted by `rep`: a GIF banner with Rep + / Rep - controls. */
function repMenuCard(gif) {
  return new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setDescription(
      '## ⭐ Reputation\n' +
      'Give or take reputation from members with simple controls.',
    )
    .setImage(gif);
}

function repMenuRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_GIVE).setLabel('Rep +').setEmoji(PLUS).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(BUTTON_TAKE).setLabel('Rep -').setEmoji(MINUS).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(BUTTON_STATS).setLabel('Stats').setEmoji('📊').setStyle(ButtonStyle.Secondary),
  );
}

/** `rep @member`: score, the viewer's daily points and how to give them. */
function repProfileCard(target, { color, score, allowance, gif }) {
  return new EmbedBuilder()
    .setColor(color)
    .setThumbnail(avatarOf(target, 256))
    .setDescription(`### ⭐ Reputation\n${target} · **${num(score)}** rep`)
    .addFields(
      {
        name: 'Available points',
        value: `${PLUS} **${allowance.positive === null ? '∞' : num(allowance.positive)}** positive · ${MINUS} **${allowance.negative === null ? '∞' : num(allowance.negative)}** negative`,
      },
      {
        name: 'Give reputation',
        value: '`rep+ @user amount` · `rep- @user amount` · or press the buttons on `rep`',
      },
    )
    .setFooter({ text: 'Points refresh every day' })
    .setTimestamp()
    .setImage(gif);
}

/** The reply once reputation has been given or taken from a member. */
function repResultCard({ color, headline, sign, target, amount, author, remaining, gif }) {
  return new EmbedBuilder()
    .setColor(color)
    .setDescription(
      `**${headline}**\n\n` +
      `${sign} ${target} **${sign === PLUS ? '+' : '−'}${num(amount)} reputation**\n\n` +
      `Given by ${author} · **${remaining === null ? '∞' : num(remaining)}** ${sign === PLUS ? 'positive' : 'negative'} points remaining`,
    )
    .setImage(gif);
}

/** The bot owner gives and takes reputation without any daily limit. */
const OWNER_MAX_AMOUNT = 1_000_000;

/** Apply one give/take action and reply with the result card. */
async function applyRep({ guildId, author, target, positive, requestedAmount, reply }) {
  if (target.id === author.id) {
    await reply({ content: 'You cannot give reputation to yourself.' });
    return;
  }
  if (target.bot) {
    await reply({ content: 'Bots cannot collect reputation.' });
    return;
  }
  const owner = isBotOwner(author.id);
  const allowance = repAllowance(guildId, author.id);
  const left = positive ? allowance.positive : allowance.negative;
  if (!owner && left <= 0) {
    await reply({ content: `You have no ${positive ? 'positive' : 'negative'} reputation points left today.` });
    return;
  }
  const requested = Math.max(1, requestedAmount || DEFAULT_REP_AMOUNT);
  const amount = owner
    ? Math.min(requested, OWNER_MAX_AMOUNT)
    : Math.min(requested, left);
  const result = giveRep({
    guildId,
    authorId: author.id,
    targetId: target.id,
    amount,
    positive,
    unlimited: owner,
  });
  const embed = repResultCard({
    color: positive ? GOOD_COLOR : BAD_COLOR,
    headline: positive ? 'Reputation given' : 'Reputation removed',
    sign: positive ? PLUS : MINUS,
    target,
    amount,
    author,
    remaining: owner ? null : (positive ? result.remaining.positive : result.remaining.negative),
    gif: isBotOwner(target.id) ? pick(CAR_REP_GIFS) : pick(positive ? GOOD_REP_GIFS : BAD_REP_GIFS),
  });
  await reply({ embeds: [embed] });
}

/** Buttons -> member picker -> result, all scoped to the member who ran `rep`. */
async function runRepMenu({ message, guildId }) {
  const reply = await message
    .reply({ embeds: [repMenuCard(pick(MENU_GIFS))], components: [repMenuRow()], allowedMentions: { parse: [] } })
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
    const allowance = repAllowance(guildId, message.author.id);
    const score = repScore(guildId, message.author.id);
    await press.reply({
      embeds: [repProfileCard(message.author, {
        color: score > 0 ? GOOD_COLOR : score < 0 ? BAD_COLOR : NEUTRAL_COLOR,
        score,
        allowance,
      })],
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  const positive = press.customId === BUTTON_GIVE;
  const allowance = repAllowance(guildId, message.author.id);
  if ((positive ? allowance.positive : allowance.negative) <= 0) {
    await press.reply({
      content: `You have no ${positive ? 'positive' : 'negative'} reputation points left today.`,
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  const selectRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId(SELECT_TARGET)
      .setPlaceholder(positive ? 'Choose a member to give reputation' : 'Choose a member to take reputation from')
      .setMinValues(1)
      .setMaxValues(1),
  );

  await press.reply({
    content: `${positive ? PLUS : MINUS} Pick the member you want to ${positive ? 'give' : 'take'} reputation ${positive ? 'to' : 'from'}, then type the amount.`,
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
  const target = await message.client.users.fetch(targetId).catch(() => null);
  if (!target) {
    await picked.update({ content: 'That member could not be found.', components: [] }).catch(() => {});
    return;
  }

  const owner = isBotOwner(message.author.id);
  const modal = new ModalBuilder()
    .setCustomId(MODAL_AMOUNT)
    .setTitle(positive ? 'Give reputation' : 'Take reputation')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('amount')
          .setLabel(owner ? 'Amount to give (any)' : `Amount (max ${positive ? allowance.positive : allowance.negative})`)
          .setPlaceholder(`Leave empty for ${DEFAULT_REP_AMOUNT}`)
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
  const requestedAmount = typed ? Number(typed) : DEFAULT_REP_AMOUNT;
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    await submitted.reply({ content: 'Enter a whole number above 0.', ephemeral: true }).catch(() => {});
    return;
  }

  // Answer the modal submit straight away: Discord shows its generic
  // "Something went wrong" error if the dialog is not acknowledged within
  // three seconds.
  await submitted.deferReply({ ephemeral: true }).catch(() => {});
  await press.editReply({ components: [] }).catch(() => {});
  try {
    await applyRep({
      guildId,
      author: message.author,
      target,
      positive,
      requestedAmount,
      reply: (payload) => submitted.editReply(payload),
    });
  } catch (error) {
    await submitted
      .editReply({ content: `Could not update reputation: ${error.message || 'unknown error'}` })
      .catch(() => {});
  }
}

export async function handleRepCommand(message) {
  const content = message.content.trim();
  if (!/^rep(?:[+-]|\s|$)/i.test(content)) return;
  const guildId = message.guild.id;
  if (!meetsRepAuraGate(guildId, message.author.id)) {
    await message.reply({
      content: repAuraGateMessage(serverLevel(guildId, message.author.id)),
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return;
  }

  // rep+ @member [amount]
  if (/^rep\+/i.test(content)) {
    const target = message.mentions.users.first();
    if (!target) {
      await message.reply({ content: 'Usage: `rep+ @member [amount]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    await applyRep({
      guildId,
      author: message.author,
      target,
      positive: true,
      requestedAmount: amountFrom(content),
      reply: (payload) => message.reply({ ...payload, allowedMentions: { parse: [] } }),
    });
    return;
  }

  // rep- @member [amount]
  if (/^rep-/i.test(content)) {
    const target = message.mentions.users.first();
    if (!target) {
      await message.reply({ content: 'Usage: `rep- @member [amount]`', allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    await applyRep({
      guildId,
      author: message.author,
      target,
      positive: false,
      requestedAmount: amountFrom(content),
      reply: (payload) => message.reply({ ...payload, allowedMentions: { parse: [] } }),
    });
    return;
  }

  // rep @member — that member's card.
  const mentioned = message.mentions.users.first();
  if (mentioned) {
    const score = repScore(guildId, mentioned.id);
    const owner = isBotOwner(message.author.id);
    const embed = repProfileCard(mentioned, {
      color: score > 0 ? GOOD_COLOR : score < 0 ? BAD_COLOR : NEUTRAL_COLOR,
      score,
      allowance: owner ? { positive: null, negative: null } : repAllowance(guildId, message.author.id),
      gif: isBotOwner(mentioned.id) ? pick(CAR_REP_GIFS) : undefined,
    });
    await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
    return;
  }

  // rep — the interactive card.
  await runRepMenu({ message, guildId });
}
