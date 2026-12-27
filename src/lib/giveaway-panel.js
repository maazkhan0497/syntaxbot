/**
 * The interactive giveaway panel opened by the bare `giveaway` command.
 *
 * The whole giveaway system lives in one card: **Start** opens a modal,
 * **End** and **Delete** pick a running giveaway from a select menu, and
 * **List** shows what is running right now. Every reply is ephemeral, so the
 * channel only ever keeps the card itself.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { config } from './config.js';
import { isGuildAllowed } from './guild-access.js';
import { logger } from './logger.js';
import {
  buildGiveawayEmbed,
  buildGiveawayListEmbeds,
  canManageGiveaways,
  countEntries,
  createGiveaway,
  deleteGiveaway,
  deliverPrizeCode,
  finishGiveaway,
  getGiveaway,
  listActiveGiveaways,
  listEndedGiveaways,
  parseStartArgs,
  pauseGiveaway,
  refreshGiveawayMessage,
  resumeGiveaway,
  setBonusEntries,
  setGiveawayImage,
  setPrizeCode,
} from './giveaway.js';

const log = logger.child('giveaway-panel');

const PREFIX = 'gpanel';
const BUTTON_START = `${PREFIX}:start`;
const BUTTON_END = `${PREFIX}:end`;
const BUTTON_LIST = `${PREFIX}:list`;
const BUTTON_DELETE = `${PREFIX}:delete`;
const BUTTON_REROLL = `${PREFIX}:reroll`;
const BUTTON_PAUSE = `${PREFIX}:pause`;
const BUTTON_RESUME = `${PREFIX}:resume`;
const BUTTON_EXTRA = `${PREFIX}:extra`;
const BUTTON_CODE = `${PREFIX}:code`;
const BUTTON_IMAGE = `${PREFIX}:image`;
const BUTTON_PREVIEW = `${PREFIX}:preview`;
const SELECT_END = `${PREFIX}:end:pick`;
const SELECT_DELETE = `${PREFIX}:delete:pick`;
const SELECT_REROLL = `${PREFIX}:reroll:pick`;
const SELECT_PAUSE = `${PREFIX}:pause:pick`;
const SELECT_RESUME = `${PREFIX}:resume:pick`;
const SELECT_EXTRA = `${PREFIX}:extra:pick`;
const SELECT_CODE = `${PREFIX}:code:pick`;
const SELECT_IMAGE = `${PREFIX}:image:pick`;
const SELECT_PREVIEW = `${PREFIX}:preview:pick`;
const MODAL_START = `${PREFIX}:start:modal`;
const EPH = MessageFlags.Ephemeral;
// A select menu accepts at most 25 options.
const MAX_OPTIONS = 25;

function pick(array) { return array[Math.floor(Math.random() * array.length)]; }

/** The card posted by `giveaway`: one row of four colour-coded controls. */
export function giveawayPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setDescription(
      '## 🎉 Giveaway Studio\n' +
      'Run the whole giveaway system from this card — no commands needed.',
    )
    .addFields(
      {
        name: '🎉 Start',
        value: 'Post a giveaway: prize, channel, duration, winners and requirements.',
        inline: true,
      },
      {
        name: '🏁 End · 🗑 Delete',
        value: 'Pick a running giveaway and finish it, or remove it with its entries.',
        inline: true,
      },
      {
        name: '📋 List',
        value: 'Every running giveaway with entries, countdown and a jump link.',
        inline: true,
      },
    )
    .setFooter({ text: 'Giveaway staff only · every button answers privately' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(BUTTON_START).setLabel('Start').setEmoji('🎉').setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(BUTTON_END).setLabel('End').setEmoji('🏁').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(BUTTON_LIST).setLabel('List').setEmoji('📋').setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(BUTTON_DELETE).setLabel('Delete').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(BUTTON_REROLL).setLabel('Reroll').setEmoji('🔄').setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(BUTTON_PAUSE).setLabel('Pause').setEmoji('⏸️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(BUTTON_RESUME).setLabel('Resume').setEmoji('▶️').setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(BUTTON_EXTRA).setLabel('Extra').setEmoji('🎟').setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(BUTTON_CODE).setLabel('Code').setEmoji('🎁').setStyle(ButtonStyle.Secondary),
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(BUTTON_IMAGE).setLabel('Image').setEmoji('🖼️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(BUTTON_PREVIEW).setLabel('Preview').setEmoji('👁️').setStyle(ButtonStyle.Primary),
  );

  return { embeds: [embed], components: [row, row2, row3], allowedMentions: { parse: [] } };
}

/** A select menu over the running giveaways, capped at Discord's 25 options. */
function pickRow(giveaways, customId, placeholder) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setMinValues(1)
    .setMaxValues(1);
  for (const row of giveaways.slice(0, MAX_OPTIONS)) {
    menu.addOptions({
      label: `🎉 ${String(row.prize).slice(0, 80)}`,
      description: `${countEntries(row.message_id)} entries · ends <t:${row.ends_at}:R>`.slice(0, 100),
      value: row.message_id,
    });
  }
  return new ActionRowBuilder().addComponents(menu);
}

/** The `Start` modal: prize, channel, duration, requirements and a code. */
function startModal() {
  const input = (customId, label, placeholder, { required = false, maxLength = 100 } = {}) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(customId)
        .setLabel(label)
        .setPlaceholder(placeholder)
        .setStyle(TextInputStyle.Short)
        .setRequired(required)
        .setMaxLength(maxLength),
    );
  return new ModalBuilder()
    .setCustomId(MODAL_START)
    .setTitle('Start a giveaway')
    .addComponents(
      input('prize', 'Prize', 'Nitro Classic', { required: true, maxLength: 180 }),
      input('channel', 'Channel', '#giveaways or the channel ID', { required: true, maxLength: 60 }),
      input('duration', 'Duration & winners', '1h — or “1h 2” for two winners (default 1h, 1)', { maxLength: 40 }),
      input('requirements', 'Requirements (optional)', 'Role name or ID · level 5 · empty for none', { maxLength: 100 }),
      input('code', 'Redeem code (optional)', 'Only when the prize is a pass or code', { maxLength: 200 }),
    );
}

function roleByName(guild, text) {
  const name = String(text || '').replace(/^@/, '').trim().toLowerCase();
  if (!name) return null;
  return [...(guild?.roles?.cache?.values?.() || [])].find((role) => role.name.toLowerCase() === name) || null;
}

/** Turn the free-text requirements field into the `gstart` flags. */
export function requirementFlags(text, guild) {
  const value = String(text || '').trim();
  if (!value) return '';
  // An explicit flag string is passed through unchanged.
  if (/--(?:role|level|code)\b/i.test(value)) return value;
  const flags = [];
  // "Boosters level 3" means the Boosters role at level 3.
  const name = value.replace(/\blevel\s*\d{1,3}\b/gi, ' ').replace(/@/g, ' ').replace(/\s+/g, ' ').trim();
  const roleId = /<@&(\d{15,25})>/.exec(value)?.[1]
    || /\b(\d{15,25})\b/.exec(value)?.[1]
    || roleByName(guild, name)?.id;
  if (roleId && guild?.roles?.cache?.has?.(roleId)) flags.push(`--role <@&${roleId}>`);
  const level = /\blevel\s*(\d{1,3})/i.exec(value)?.[1];
  if (level) flags.push(`--level ${level}`);
  return flags.join(' ');
}

async function deny(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) await interaction.followUp({ content, flags: EPH });
    else await interaction.reply({ content, flags: EPH });
  } catch {
    /* the interaction is already closed */
  }
}

async function ephemeralReply(interaction, payload) {
  await interaction.reply({ ...payload, flags: EPH }).catch((error) => {
    log.warn(`could not answer the giveaway panel: ${error.message}`);
  });
}

async function startFromModal(interaction) {
  const guild = interaction.guild;
  const value = (name) => String(interaction.fields?.getTextInputValue?.(name) || '').trim();
  const prize = value('prize');
  const channelText = value('channel');
  const duration = value('duration') || '1h';
  const requirements = value('requirements');
  const code = value('code');

  // Answer the modal straight away: Discord shows its generic "Something went
  // wrong" error if the dialog is not acknowledged within three seconds.
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  if (code && /\s/.test(code)) {
    await interaction.editReply({ content: 'The redeem code cannot contain spaces.' }).catch(() => {});
    return;
  }

  const flags = requirementFlags(requirements, guild);
  const args = `${channelText} ${duration} ${prize}${flags ? ` ${flags}` : ''}${code ? ` --code ${code}` : ''}`;
  const parsed = parseStartArgs(args, guild);
  if (!parsed) {
    await interaction.editReply({
      content: 'Check the channel, duration and prize: the channel must be one of this server’s and the duration uses s, m, h or d (e.g. `1h`).',
    }).catch(() => {});
    return;
  }

  const result = await createGiveaway({
    guild,
    hostId: interaction.user.id,
    parsed,
  }).catch((error) => {
    log.warn(`could not start a giveaway from the panel: ${error.message}`);
    return { ok: false, reason: 'error' };
  });
  if (!result.ok) {
    const reasons = {
      permissions: 'I need View Channel, Send Messages and Embed Links in that channel.',
      limit: 'There are already too many running giveaways in this server.',
      role: 'That required role does not exist in this server.',
      send: 'I could not post the giveaway in that channel.',
    };
    await interaction.editReply({ content: reasons[result.reason] || 'I could not start that giveaway.' }).catch(() => {});
    return;
  }
  await interaction.editReply({
    content: `🎉 **${parsed.prize}** is running in <#${parsed.channel.id}> — [jump to it](${result.url})${parsed.prizeCode ? '\n🎁 The redeem code is attached and will be DM’d to the winner.' : ''}`,
    embeds: [buildGiveawayEmbed(getGiveaway(result.messageId))],
    allowedMentions: { parse: [] },
  }).catch(() => {});
}

/** Give bonus entries to a member from the panel's extra modal. */
async function extraFromModal(interaction) {
  const customId = String(interaction?.customId || '');
  const messageId = customId.split(':').slice(3).join(':');
  const guild = interaction.guild;
  const row = getGiveaway(messageId);
  const value = (name) => String(interaction.fields?.getTextInputValue?.(name) || '').trim();
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  if (!row || !guild || row.guild_id !== guild.id) {
    await interaction.editReply({ content: 'That giveaway is not in this server anymore.' }).catch(() => {});
    return;
  }
  if (row.status !== 'active') {
    await interaction.editReply({ content: 'That giveaway has already ended.' }).catch(() => {});
    return;
  }
  const memberText = value('member');
  const countText = value('count');
  const mention = /<@!?(\d+)>/.exec(memberText);
  const userId = mention?.[1] || (/^\d{5,32}$/.test(memberText) ? memberText : null);
  if (!userId) {
    await interaction.editReply({ content: 'Give a member as @member or a user ID.' }).catch(() => {});
    return;
  }
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) {
    await interaction.editReply({ content: 'I could not find that member in this server.' }).catch(() => {});
    return;
  }
  const count = Number.parseInt(countText, 10);
  if (!Number.isFinite(count)) {
    await interaction.editReply({ content: 'Give the number of extra entries (0 clears them).' }).catch(() => {});
    return;
  }
  const bonus = setBonusEntries(messageId, row.guild_id, member.id, count);
  await refreshGiveawayMessage(interaction.client, getGiveaway(messageId)).catch(() => {});
  await interaction.editReply({
    content: bonus
      ? `🎟 <@${member.id}> now has **${bonus}** bonus entr${bonus === 1 ? 'y' : 'ies'} (${bonus + 1} chances in total).`
      : `🎟 Cleared the bonus entries for <@${member.id}>.`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
}

/** Attach or replace a redeem code from the panel's code modal. */
async function codeFromModal(interaction) {
  const customId = String(interaction?.customId || '');
  const messageId = customId.split(':').slice(3).join(':');
  const guild = interaction.guild;
  const row = getGiveaway(messageId);
  const value = (name) => String(interaction.fields?.getTextInputValue?.(name) || '').trim();
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  if (!row || !guild || row.guild_id !== guild.id) {
    await interaction.editReply({ content: 'That giveaway is not in this server anymore.' }).catch(() => {});
    return;
  }
  const codeRaw = value('code');
  if (!codeRaw) {
    await interaction.editReply({ content: 'Enter a code, or “remove” to clear it.' }).catch(() => {});
    return;
  }
  if (/^remove$/i.test(codeRaw)) {
    setPrizeCode(messageId, null);
    await refreshGiveawayMessage(interaction.client, getGiveaway(messageId)).catch(() => {});
    await interaction.editReply({ content: '🗑 Removed the redeem code from that giveaway.' }).catch(() => {});
    return;
  }
  const code = codeRaw.slice(0, 200);
  setPrizeCode(messageId, code);
  const updated = getGiveaway(messageId);
  await refreshGiveawayMessage(interaction.client, updated).catch(() => {});
  const winners = String(row.winner_ids || '').split(',').filter(Boolean);
  if (row.status !== 'active' && winners.length) {
    const channel = await interaction.client.channels.fetch(row.channel_id).catch(() => null);
    const delivered = await deliverPrizeCode(channel, updated, winners);
    await interaction.editReply({
      content: `🎁 Code saved and sent to **${delivered}** winner(s) by DM.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return;
  }
  await interaction.editReply({ content: '🎁 Code attached. It is hidden from the embed and will be DM’d to the winner.' }).catch(() => {});
}

/** Attach or clear an image/gif on a giveaway from the panel's image modal. */
async function imageFromModal(interaction) {
  const customId = String(interaction?.customId || '');
  const messageId = customId.split(':').slice(3).join(':');
  const guild = interaction.guild;
  const row = getGiveaway(messageId);
  const value = (name) => String(interaction.fields?.getTextInputValue?.(name) || '').trim();
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  if (!row || !guild || row.guild_id !== guild.id) {
    await interaction.editReply({ content: 'That giveaway is not in this server anymore.' }).catch(() => {});
    return;
  }
  const raw = value('image');
  if (!raw) {
    await interaction.editReply({ content: 'Enter an image or gif URL, or “remove” to clear it.' }).catch(() => {});
    return;
  }
  if (/^remove$/i.test(raw)) {
    setGiveawayImage(messageId, null);
    await refreshGiveawayMessage(interaction.client, getGiveaway(messageId)).catch(() => {});
    await interaction.editReply({ content: '🗑 Removed the image from that giveaway.' }).catch(() => {});
    return;
  }
  setGiveawayImage(messageId, raw.slice(0, 2000));
  await refreshGiveawayMessage(interaction.client, getGiveaway(messageId)).catch(() => {});
  await interaction.editReply({ content: '🖼️ Image attached to that giveaway.' }).catch(() => {});
}

/**
 * Drives every control on the panel. Returns true when the component belongs
 * to the panel, so unrelated buttons keep going to the other handlers.
 */
export async function handleGiveawayPanelComponent(interaction) {
  const customId = String(interaction?.customId || '');
  if (!customId.startsWith(`${PREFIX}:`)) return false;
  if (!(interaction.isButton?.() || interaction.isStringSelectMenu?.() || interaction.isModalSubmit?.())) {
    return false;
  }

  const guild = interaction.guild;
  if (!guild || !isGuildAllowed(guild.id)) return false;
  if (!canManageGiveaways(interaction.member)) {
    await deny(interaction, 'Giveaway staff only.');
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_START) {
    await interaction.showModal(startModal()).catch((error) => {
      log.warn(`could not open the start modal: ${error.message}`);
    });
    return true;
  }

  if (interaction.isModalSubmit() && customId === MODAL_START) {
    await startFromModal(interaction);
    return true;
  }

  if (interaction.isModalSubmit() && customId.startsWith(`${PREFIX}:extra:modal:`)) {
    await extraFromModal(interaction);
    return true;
  }

  if (interaction.isModalSubmit() && customId.startsWith(`${PREFIX}:code:modal:`)) {
    await codeFromModal(interaction);
    return true;
  }

  if (interaction.isModalSubmit() && customId.startsWith(`${PREFIX}:image:modal:`)) {
    await imageFromModal(interaction);
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_LIST) {
    const embeds = buildGiveawayListEmbeds(listActiveGiveaways(guild.id));
    await ephemeralReply(interaction, embeds.length
      ? { embeds }
      : { content: 'There are no running giveaways in this server.' });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_REROLL) {
    const rows = listEndedGiveaways(guild.id);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no ended giveaways to reroll.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '🔄 Pick the ended giveaway to reroll.',
      components: [pickRow(rows, SELECT_REROLL, 'Reroll a giveaway')],
    });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_PAUSE) {
    const rows = listActiveGiveaways(guild.id).filter((row) => !row.paused);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no running, unpaused giveaways.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '⏸ Pick the giveaway to pause.',
      components: [pickRow(rows, SELECT_PAUSE, 'Pause a giveaway')],
    });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_RESUME) {
    const rows = listActiveGiveaways(guild.id).filter((row) => row.paused);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no paused giveaways.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '▶️ Pick the giveaway to resume.',
      components: [pickRow(rows, SELECT_RESUME, 'Resume a giveaway')],
    });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_EXTRA) {
    const rows = listActiveGiveaways(guild.id);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no running giveaways.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '🎟 Pick the giveaway to give bonus entries to.',
      components: [pickRow(rows, SELECT_EXTRA, 'Give extra entries')],
    });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_CODE) {
    const rows = [...listActiveGiveaways(guild.id), ...listEndedGiveaways(guild.id)].slice(0, MAX_OPTIONS);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no giveaways in this server.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '🎁 Pick the giveaway to attach a code to.',
      components: [pickRow(rows, SELECT_CODE, 'Attach a code')],
    });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_IMAGE) {
    const rows = [...listActiveGiveaways(guild.id), ...listEndedGiveaways(guild.id)].slice(0, MAX_OPTIONS);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no giveaways in this server.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '🖼️ Pick the giveaway to attach an image or gif to.',
      components: [pickRow(rows, SELECT_IMAGE, 'Attach an image')],
    });
    return true;
  }

  if (interaction.isButton() && customId === BUTTON_PREVIEW) {
    const rows = [...listActiveGiveaways(guild.id), ...listEndedGiveaways(guild.id)].slice(0, MAX_OPTIONS);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no giveaways in this server.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: '👁️ Pick the giveaway to preview.',
      components: [pickRow(rows, SELECT_PREVIEW, 'Preview a giveaway')],
    });
    return true;
  }

  if (interaction.isButton() && (customId === BUTTON_END || customId === BUTTON_DELETE)) {
    const ending = customId === BUTTON_END;
    const rows = listActiveGiveaways(guild.id);
    if (!rows.length) {
      await ephemeralReply(interaction, { content: 'There are no running giveaways in this server.' });
      return true;
    }
    await ephemeralReply(interaction, {
      content: ending ? '🏁 Pick the giveaway to end now.' : '🗑 Pick the giveaway to delete with its entries.',
      components: [pickRow(rows, ending ? SELECT_END : SELECT_DELETE, ending ? 'End a giveaway' : 'Delete a giveaway')],
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_REROLL) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    if (row.status !== 'ended') {
      await ephemeralReply(interaction, { content: 'Only ended giveaways can be rerolled.' });
      return true;
    }
    await interaction.deferUpdate().catch(() => {});
    const result = await finishGiveaway(interaction.client, row.message_id, { reroll: true }).catch((error) => {
      log.warn(`could not reroll giveaway ${row.message_id}: ${error.message}`);
      return { ok: false };
    });
    const text = !result.ok
      ? 'I could not reroll that giveaway.'
      : result.winners.length
        ? `🔄 Rerolled — new winner(s): ${result.winners.map((id) => `<@${id}>`).join(', ')}.`
        : '🔄 Rerolled — there were no other entries.';
    await interaction.editReply({ content: text, embeds: [], components: [], allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_PAUSE) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    await interaction.deferUpdate().catch(() => {});
    const result = await pauseGiveaway(interaction.client, row);
    const text = result.ok ? `⏸ Paused **${row.prize}**.` : 'I could not pause that giveaway.';
    await interaction.editReply({ content: text, embeds: [], components: [], allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_RESUME) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    await interaction.deferUpdate().catch(() => {});
    const result = await resumeGiveaway(interaction.client, row);
    const text = result.ok ? `▶️ Resumed **${row.prize}**.` : 'I could not resume that giveaway.';
    await interaction.editReply({ content: text, embeds: [], components: [], allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_EXTRA) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    if (row.status !== 'active') {
      await ephemeralReply(interaction, { content: 'That giveaway has already ended.' });
      return true;
    }
    const modal = new ModalBuilder()
      .setCustomId(`${PREFIX}:extra:modal:${row.message_id}`)
      .setTitle('Give extra entries')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('member').setLabel('Member').setPlaceholder('@member or user ID').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('count').setLabel('Extra entries (0 to clear)').setPlaceholder('3').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(4),
        ),
      );
    await interaction.showModal(modal).catch((error) => {
      log.warn(`could not open the extra modal: ${error.message}`);
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_CODE) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    const modal = new ModalBuilder()
      .setCustomId(`${PREFIX}:code:modal:${row.message_id}`)
      .setTitle('Attach a redeem code')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('code').setLabel('Code (or “remove”)').setPlaceholder('NITRO-ABC-123').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200),
        ),
      );
    await interaction.showModal(modal).catch((error) => {
      log.warn(`could not open the code modal: ${error.message}`);
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_IMAGE) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    const modal = new ModalBuilder()
      .setCustomId(`${PREFIX}:image:modal:${row.message_id}`)
      .setTitle('Attach an image or gif')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('image').setLabel('Image/GIF URL (or “remove”)').setPlaceholder('https://.../image.gif').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(2000),
        ),
      );
    await interaction.showModal(modal).catch((error) => {
      log.warn(`could not open the image modal: ${error.message}`);
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && customId === SELECT_PREVIEW) {
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    await ephemeralReply(interaction, { embeds: [buildGiveawayEmbed(row)] });
    return true;
  }

  if (interaction.isStringSelectMenu() && (customId === SELECT_END || customId === SELECT_DELETE)) {
    const ending = customId === SELECT_END;
    const row = getGiveaway(interaction.values?.[0]);
    if (!row || row.guild_id !== guild.id) {
      await ephemeralReply(interaction, { content: 'That giveaway is not in this server anymore.' });
      return true;
    }
    if (ending && row.status !== 'active') {
      await ephemeralReply(interaction, { content: 'That giveaway has already ended.' });
      return true;
    }

    await interaction.deferUpdate().catch(() => {});
    if (ending) {
      const result = await finishGiveaway(interaction.client, row.message_id).catch((error) => {
        log.warn(`could not end giveaway ${row.message_id}: ${error.message}`);
        return { ok: false };
      });
      const text = !result.ok
        ? 'I could not end that giveaway.'
        : result.winners.length
          ? `🏁 Ended — winner(s): ${result.winners.map((id) => `<@${id}>`).join(', ')}.`
          : '🏁 Ended — there were no valid entries.';
      await interaction.editReply({ content: text, embeds: [], components: [], allowedMentions: { parse: [] } }).catch(() => {});
      return true;
    }

    await deleteGiveaway(interaction.client, row).catch((error) => {
      log.warn(`could not delete giveaway ${row.message_id}: ${error.message}`);
    });
    await interaction.editReply({ content: `🗑 Deleted the giveaway for **${row.prize}**.`, embeds: [], components: [] }).catch(() => {});
    return true;
  }

  return false;
}

/**
 * Handles the bare `giveaway` trigger. Non-managers get no reply at all, so the
 * panel stays a staff tool like the other giveaway commands.
 */
export async function handleGiveawayPanelMessage(message) {
  if (!message?.guild || message.author?.bot) return false;
  if (String(message.content || '').trim().toLowerCase() !== 'giveaway') return false;
  if (!isGuildAllowed(message.guild.id)) return false;
  if (!canManageGiveaways(message.member)) return false;
  await message.reply(giveawayPanelPayload()).catch((error) => {
    log.warn(`could not post the giveaway panel: ${error.message}`);
  });
  return true;
}

export const __testing = { requirementFlags, pick };
