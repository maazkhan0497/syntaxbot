import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { getStaffSettings } from './staff.js';

const log = logger.child('support-tickets');
const PREFIX = 'sticket';
const BUTTON_CREATE = `${PREFIX}:create`;
const BUTTON_CLOSE = `${PREFIX}:close`;
const PANEL_TRIGGER = /^(support|ticketsupport|openticket)(?:\s|$)/i;

function canManage(member) {
  if (!member) return false;
  const perms = member.permissions;
  if (!perms?.has) return false;
  return Boolean(
    perms.has(PermissionFlagsBits.Administrator) ||
    perms.has(PermissionFlagsBits.ManageGuild) ||
    perms.has(PermissionFlagsBits.ManageChannels),
  );
}

export function ticketSettings(guildId) {
  const s = getStaffSettings(guildId);
  return {
    categoryId: s.ticket_category_id || null,
    supportRoleId: s.ticket_support_role_id && s.ticket_support_role_id || null,
    maxPerUser: Math.max(1, Number(s.ticket_max_per_user) || 1),
    naming: s.ticket_naming || 'ticket-{user}',
  };
}

export function openTicketsFor(guildId, userId) {
  return getDb()
    .prepare("SELECT * FROM support_tickets WHERE guild_id=? AND opener_id=? AND status='open'")
    .all(guildId, userId);
}

export function getTicketByChannel(channelId) {
  return getDb().prepare('SELECT * FROM support_tickets WHERE channel_id=?').get(channelId) || null;
}

export async function createTicket({ guild, opener }) {
  const user = opener?.user || opener;
  const settings = ticketSettings(guild.id);
  const open = openTicketsFor(guild.id, user.id);
  if (open.length >= settings.maxPerUser) {
    return { ok: false, reason: 'limit', open };
  }

  const me = guild.members?.me;
  if (!me) return { ok: false, reason: 'no-bot-member' };

  const category = settings.categoryId ? guild.channels.cache.get(settings.categoryId) : null;
  if (settings.categoryId && !category) {
    // Configured category vanished; fall back to no parent rather than failing.
  }

  const supportRole = settings.supportRoleId ? guild.roles.cache.get(settings.supportRoleId) : null;
  const safeSupportRoleId = supportRole ? settings.supportRoleId : null;

  const rawName = settings.naming
    .replace('{user}', (user.username || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user');
  const name = `${rawName}-${Date.now().toString().slice(-4)}`.slice(0, 95);

  const permissionOverwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
    { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
  ];
  if (safeSupportRoleId) {
    permissionOverwrites.push({ id: safeSupportRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
  }

  let channel;
  try {
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: category?.id || null,
      permissionOverwrites,
      topic: `Support ticket opened by ${user.tag || user.username} (${user.id})`.slice(0, 1024),
    });
  } catch (error) {
    log.error('could not create ticket channel', error);
    return { ok: false, reason: 'create', error };
  }

  try {
    getDb().prepare('INSERT INTO support_tickets (guild_id, channel_id, opener_id, created_at) VALUES (?,?,?,?)')
      .run(guild.id, channel.id, user.id, Math.floor(Date.now() / 1000));
  } catch (error) {
    log.error('could not store ticket row', error);
    await channel.delete('ticket row insert failed').catch(() => {});
    return { ok: false, reason: 'db', error };
  }

  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setDescription(
      '## 🎫 Support Ticket\n' +
      `${user}, thanks for reaching out. A staff member will be with you shortly.\n\n` +
      'Describe your issue here. When you are done, press **Close** or run `close`.',
    )
    .setFooter({ text: `Opened by ${user.tag || user.username}` })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_CLOSE).setLabel('Close ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );

  await channel.send({
    content: `${user}${safeSupportRoleId ? ` <@&${safeSupportRoleId}>` : ''}`,
    embeds: [embed],
    components: [row],
    allowedMentions: { users: [user.id], roles: safeSupportRoleId ? [safeSupportRoleId] : [], parse: [] },
  }).catch((error) => log.warn('could not post ticket welcome message', error?.message));

  return { ok: true, channel };
}

export async function closeTicket({ channel, closer }) {
  const row = getTicketByChannel(channel.id);
  if (!row || row.status !== 'open') return { ok: false, reason: 'not-open' };
  getDb().prepare("UPDATE support_tickets SET status='closed', closed_at=?, closed_by=? WHERE channel_id=?")
    .run(Math.floor(Date.now() / 1000), closer.id, channel.id);
  await channel.send({ content: `🔒 Ticket closed by ${closer}. This channel will be deleted in 5 seconds.`, allowedMentions: { parse: [] } }).catch(() => {});
  setTimeout(() => { channel.delete('Ticket closed').catch(() => {}); }, 5000);
  return { ok: true };
}

export function supportPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setDescription(
      '## 🎫 Support\n' +
      'Need help? Open a private ticket with the button below. A staff member will assist you.',
    )
    .setFooter({ text: 'One ticket per member at a time · staff only inside' });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_CREATE).setLabel('Open ticket').setEmoji('🎫').setStyle(ButtonStyle.Success),
  );
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

export async function handleSupportMessage(message) {
  if (!message.guild || message.author.bot) return false;
  if (!PANEL_TRIGGER.test(message.content.trim())) return false;
  try {
    const { enforceMessageCommandChannel } = await import('./command-channel.js');
    if (!(await enforceMessageCommandChannel(message))) return true;
  } catch {}
  await message.reply(supportPanelPayload()).catch(() => {});
  return true;
}

export async function handleSupportComponent(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId;
  if (id !== BUTTON_CREATE && id !== BUTTON_CLOSE) return false;
  const guild = interaction.guild;
  if (!guild) return false;

  try {
    if (id === BUTTON_CREATE) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const opener = interaction.user;
      const member = interaction.member || await guild.members.fetch(opener.id).catch(() => null);
      const result = await createTicket({ guild, opener: member || opener });
      if (!result.ok) {
        const content = result.reason === 'limit'
          ? `You already have ${result.open.length} open ticket(s). Close one first.`
          : 'I could not create a ticket channel. Check my permissions and the configured category.';
        await interaction.editReply({ content }).catch(() => {});
        return true;
      }
      await interaction.editReply({ content: `Your ticket is ready: ${result.channel}` }).catch(() => {});
      return true;
    }

    if (id === BUTTON_CLOSE) {
      const channel = interaction.channel;
      if (!channel) return false;
      const row = getTicketByChannel(channel.id);
      if (!row) {
        await interaction.reply({ content: 'This is not a ticket channel.', ephemeral: true }).catch(() => {});
        return true;
      }
      const member = interaction.member;
      const isOpener = row.opener_id === interaction.user.id;
      if (!isOpener && !canManage(member)) {
        await interaction.reply({ content: 'Only the ticket opener or staff can close this ticket.', ephemeral: true }).catch(() => {});
        return true;
      }
      await interaction.reply({ content: 'Closing ticket…', ephemeral: true }).catch(() => {});
      await closeTicket({ channel, closer: interaction.user });
      return true;
    }
    return false;
  } catch (error) {
    log.error('support component failed', error);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `Ticket action failed: ${error.message || 'Discord rejected the change.'}` }).catch(() => {});
      } else {
        await interaction.reply({ content: `Ticket action failed: ${error.message || 'Discord rejected the change.'}`, ephemeral: true }).catch(() => {});
      }
    } catch {}
    return true;
  }
}

export function closeTicketCommand(message) {
  return /^close(?:\s|$)/i.test(message.content.trim());
}
