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
  buildGiveawayListEmbed,
  canManageGiveaways,
  countEntries,
  createGiveaway,
  deleteGiveaway,
  finishGiveaway,
  getGiveaway,
  listActiveGiveaways,
  parseStartArgs,
} from './giveaway.js';

const log = logger.child('giveaway-panel');

const PREFIX = 'gpanel';
const BUTTON_START = `${PREFIX}:start`;
const BUTTON_END = `${PREFIX}:end`;
const BUTTON_LIST = `${PREFIX}:list`;
const BUTTON_DELETE = `${PREFIX}:delete`;
const SELECT_END = `${PREFIX}:end:pick`;
const SELECT_DELETE = `${PREFIX}:delete:pick`;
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

  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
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
    allowedMentions: { parse: [] },
  }).catch(() => {});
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

  if (interaction.isButton() && customId === BUTTON_LIST) {
    const embed = buildGiveawayListEmbed(listActiveGiveaways(guild.id));
    await ephemeralReply(interaction, embed
      ? { embeds: [embed] }
      : { content: 'There are no running giveaways in this server.' });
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
