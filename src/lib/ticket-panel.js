/**
 * The interactive ticket panel opened by the bare `tickets` command.
 *
 * Mirrors the giveaway studio card: one embed with colour-coded buttons that
 * open modals for adding/removing tickets and a view button. Every reply is
 * ephemeral so the channel only keeps the card itself.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { PermissionFlagsBits } from 'discord.js';
import { listStaffRanks, logStaffTickets, quotaPeriod, staffTicketTotal } from './staff.js';

function canManage(member) {
  if (!member) return false;
  const perms = member.permissions;
  if (!perms?.has) return false;
  return Boolean(perms.has(PermissionFlagsBits.Administrator) || perms.has(PermissionFlagsBits.ManageGuild));
}

const log = logger.child('ticket-panel');
const PREFIX = 'tpanel';
const BUTTON_ADD = `${PREFIX}:add`;
const BUTTON_REMOVE = `${PREFIX}:remove`;
const BUTTON_VIEW = `${PREFIX}:view`;
const MODAL_ADD = `${PREFIX}:add:modal`;
const MODAL_REMOVE = `${PREFIX}:remove:modal`;
const MODAL_VIEW = `${PREFIX}:view:modal`;
const EPH = MessageFlags.Ephemeral;

function pick(array) { return array[Math.floor(Math.random() * array.length)]; }

export function ticketPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setDescription(
      '## 🎫 Ticket Studio\n' +
      'Log support tickets staff handled and check monthly counts from this card.',
    )
    .addFields(
      {
        name: '➕ Add',
        value: 'Log handled tickets for a staff member.',
        inline: true,
      },
      {
        name: '➖ Remove',
        value: 'Correct a staff member’s ticket total.',
        inline: true,
      },
      {
        name: '👁 View',
        value: 'Show a member’s monthly tickets and quota.',
        inline: true,
      },
    )
    .setFooter({ text: 'Manage Server required for add/remove · every button answers privately' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_ADD).setLabel('Add').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(BUTTON_REMOVE).setLabel('Remove').setEmoji('➖').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(BUTTON_VIEW).setLabel('View').setEmoji('👁️').setStyle(ButtonStyle.Primary),
  );

  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

function modalFor(title, customId, { countRequired = false } = {}) {
  const input = (cid, label, placeholder, { required = false, maxLength = 60 } = {}) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(cid)
        .setLabel(label)
        .setPlaceholder(placeholder)
        .setStyle(TextInputStyle.Short)
        .setRequired(required)
        .setMaxLength(maxLength),
    );
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addComponents(
      input('user', 'Member', 'Mention or user ID', { required: true, maxLength: 60 }),
      input('count', 'Count', 'Defaults to 1', { required: countRequired, maxLength: 6 }),
    );
}

function parseUserId(text) {
  const match = /(\d{15,25})/.exec(String(text || ''));
  return match ? match[1] : null;
}

function rankLabelFor(guild, member, ranks) {
  const rank = ranks.find((entry) => member?.roles?.cache?.has(entry.role_id));
  return rank ? (rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff') : null;
}

async function resolveMember(guild, text) {
  const id = parseUserId(text);
  if (!id) return null;
  return guild.members.fetch(id).catch(() => null);
}

export async function handleTicketPanelMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const trimmed = message.content.trim();
  if (!/^(tickets?|ticketpanel)(?:\s|$)/i.test(trimmed)) return false;

  // Only staff managers get the panel; everyone else is ignored so it stays secret.
  if (!canManage(message.member)) {
    // Allow a bare `tickets` from anyone? No — keep secret.
    return false;
  }

  if (!(await (await import('./command-channel.js')).enforceMessageCommandChannel(message))) return true;

  await message.reply(ticketPanelPayload()).catch(() => {});
  return true;
}

export async function handleTicketPanelComponent(interaction) {
  if (!interaction.isButton() && !interaction.isModalSubmit()) return false;
  const id = interaction.customId;
  if (!id.startsWith(PREFIX)) return false;

  const guild = interaction.guild;
  const member = interaction.member;
  const manage = canManage(member) || Boolean(interaction.memberPermissions?.has?.(PermissionFlagsBits.Administrator)) || Boolean(interaction.memberPermissions?.has?.(PermissionFlagsBits.ManageGuild));

  try {
    if (interaction.isButton()) {
      if (id === BUTTON_ADD) {
        if (!manage) {
          await interaction.reply({ content: 'You need Manage Server to log tickets.', ephemeral: true }).catch(() => {});
          return true;
        }
        await interaction.showModal(modalFor('Add tickets', MODAL_ADD));
        return true;
      }
      if (id === BUTTON_REMOVE) {
        if (!manage) {
          await interaction.reply({ content: 'You need Manage Server to correct tickets.', ephemeral: true }).catch(() => {});
          return true;
        }
        await interaction.showModal(modalFor('Remove tickets', MODAL_REMOVE));
        return true;
      }
      if (id === BUTTON_VIEW) {
        await interaction.showModal(modalFor('View tickets', MODAL_VIEW, { countRequired: false }));
        return true;
      }
      return false;
    }

    // modal submit
    if (id === MODAL_ADD || id === MODAL_REMOVE) {
      if (!manage) {
        await interaction.reply({ content: 'You need Manage Server to log tickets.', ephemeral: true }).catch(() => {});
        return true;
      }
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const guildId = guild.id;
      const userText = interaction.fields.getTextInputValue('user');
      const target = await resolveMember(guild, userText);
      if (!target || target.user.bot) {
        await interaction.editReply({ content: 'Choose a human member of this server.' }).catch(() => {});
        return true;
      }
      const countRaw = interaction.fields.getTextInputValue('count').trim();
      const amount = countRaw ? Math.max(1, Math.min(500, Number(countRaw) || 1)) : 1;
      const delta = id === MODAL_ADD ? amount : -amount;
      const ranks = listStaffRanks(guildId);
      const today = logStaffTickets({ guildId, userId: target.id, amount: delta, updatedBy: interaction.user.id });
      const { range } = quotaPeriod(guildId, 'monthly');
      const total = staffTicketTotal(guildId, target.id, range.startDay, range.endDay);
      const rank = ranks.find((entry) => target.roles.cache.has(entry.role_id));
      const quota = Number(rank?.monthly_ticket_quota) || 0;
      await interaction.editReply({
        embeds: [new EmbedBuilder()
          .setColor(config.colors.success)
          .setDescription(
            `**${id === MODAL_ADD ? 'Tickets logged' : 'Tickets corrected'}**\n\n` +
            `${target} · **${rankLabelFor(guild, target, ranks) || 'no staff rank'}**\n` +
            `Today: **${today}** · this month: **${total}**${quota ? ` / ${quota} tickets` : ''}`,
          )
          .setFooter({ text: 'Monthly ticket counts reset with the monthly leaderboard period' }),
        ],
        allowedMentions: { parse: [] },
      }).catch(() => {});
      return true;
    }

    if (id === MODAL_VIEW) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const guildId = guild.id;
      const userText = interaction.fields.getTextInputValue('user');
      const target = await resolveMember(guild, userText);
      if (!target) {
        await interaction.editReply({ content: 'That member is not in this server.' }).catch(() => {});
        return true;
      }
      const ranks = listStaffRanks(guildId);
      const { range } = quotaPeriod(guildId, 'monthly');
      const total = staffTicketTotal(guildId, target.id, range.startDay, range.endDay);
      const rank = ranks.find((entry) => target.roles.cache.has(entry.role_id));
      const quota = Number(rank?.monthly_ticket_quota) || 0;
      const percent = quota ? Math.round((total / quota) * 100) : null;
      await interaction.editReply({
        embeds: [new EmbedBuilder()
          .setColor(quota && total < quota ? config.colors.warn : config.colors.success)
          .setDescription(
            `**Monthly tickets**\n\n` +
            `${target} · **${rankLabelFor(guild, target, ranks) || 'no staff rank'}**\n` +
            `Handled this month: **${total}**${quota ? ` / ${quota} (${percent}%)` : ''}`,
          )
          .setFooter({ text: `${range.startDay} → ${range.endDay} · logged with /ticket add` }),
        ],
        allowedMentions: { parse: [] },
      }).catch(() => {});
      return true;
    }

    return false;
  } catch (error) {
    log.error('ticket panel component failed', error);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `That ticket action failed: ${error.message || 'Discord rejected the change.'}` }).catch(() => {});
      } else {
        await interaction.reply({ content: `That ticket action failed: ${error.message || 'Discord rejected the change.'}`, ephemeral: true }).catch(() => {});
      }
    } catch {}
    return true;
  }
}
