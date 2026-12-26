import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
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
const BUTTON_CLOSE_REASON = `${PREFIX}:close_reason`;
const BUTTON_CLAIM = `${PREFIX}:claim`;
const BUTTON_UNCLAIM = `${PREFIX}:unclaim`;
const BUTTON_RATING = `${PREFIX}:rate`;
const MODAL_FORM = `${PREFIX}:form`;
const MODAL_CLOSE_REASON = `${PREFIX}:close_reason_modal`;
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
  let questions = [];
  try { questions = JSON.parse(s.ticket_questions || '[]'); } catch {}
  if (!Array.isArray(questions)) questions = [];
  return {
    categoryId: s.ticket_category_id || null,
    logChannelId: s.log_channel_id || null,
    supportRoleId: s.ticket_support_role_id && s.ticket_support_role_id || null,
    maxPerUser: Math.max(1, Number(s.ticket_max_per_user) || 1),
    naming: s.ticket_naming || 'ticket-{user}',
    questions: questions.slice(0, 5),
    claimMode: s.ticket_claim_mode || 'view-reply',
    autocloseHours: Math.max(0, Number(s.ticket_autoclose_hours) || 0),
    ratingEnabled: Boolean(s.ticket_rating_enabled),
    transcriptsEnabled: Boolean(s.ticket_transcripts_enabled),
  };
}

export function openTicketsFor(guildId, userId) {
  return getDb()
    .prepare("SELECT * FROM support_tickets WHERE guild_id=? AND opener_id=? AND status='open' AND (ticket_type IS NULL OR ticket_type='legacy')")
    .all(guildId, userId);
}

export function getTicketByChannel(channelId) {
  return getDb()
    .prepare("SELECT * FROM support_tickets WHERE channel_id=? AND (ticket_type IS NULL OR ticket_type='legacy')")
    .get(channelId) || null;
}

function parseAnswers(row) {
  try { const v = JSON.parse(row?.form_answers || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

async function postTicketMessage(channel, { user, settings, answers }) {
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setDescription(
      '## 🎫 Support Ticket\n' +
      `${user}, thanks for reaching out. A staff member will be with you shortly.\n\n` +
      'Describe your issue here. When you are done, press **Close**, claim the ticket, or run `close`.',
    )
    .setFooter({ text: `Opened by ${user.tag || user.username}` })
    .setTimestamp();
  if (answers?.length) {
    embed.addFields({ name: 'Intake answers', value: answers.map((a, i) => `**${i + 1}.** ${String(a).slice(0, 900)}`).join('\n').slice(0, 1024) });
  }
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_CLOSE).setLabel('Close ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(BUTTON_CLOSE_REASON).setLabel('Close with reason').setEmoji('📝').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(BUTTON_CLAIM).setLabel('Claim').setEmoji('🙋').setStyle(ButtonStyle.Primary),
  );
  await channel.send({
    content: `${user}${settings.supportRoleId ? ` <@&${settings.supportRoleId}>` : ''}`,
    embeds: [embed],
    components: [row],
    allowedMentions: { users: [user.id], roles: settings.supportRoleId ? [settings.supportRoleId] : [], parse: [] },
  }).catch((error) => log.warn('could not post ticket welcome message', error?.message));
}

export async function createTicket({ guild, opener, answers = [] }) {
  const user = opener?.user || opener;
  const settings = ticketSettings(guild.id);
  const open = openTicketsFor(guild.id, user.id);
  if (open.length >= settings.maxPerUser) {
    return { ok: false, reason: 'limit', open };
  }

  const me = guild.members?.me;
  if (!me) return { ok: false, reason: 'no-bot-member' };

  const category = settings.categoryId ? guild.channels.cache.get(settings.categoryId) : null;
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
    getDb().prepare('INSERT INTO support_tickets (guild_id, channel_id, opener_id, form_answers, last_activity, created_at) VALUES (?,?,?,?,?,?)')
      .run(guild.id, channel.id, user.id, JSON.stringify(answers || []), Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000));
  } catch (error) {
    log.error('could not store ticket row', error);
    await channel.delete('ticket row insert failed').catch(() => {});
    return { ok: false, reason: 'db', error };
  }

  await postTicketMessage(channel, { user, settings, answers });

  return { ok: true, channel };
}

export async function claimTicket({ channel,claimer }) {
  const row = getTicketByChannel(channel.id);
  if (!row || row.status !== 'open') return { ok: false, reason: 'not-open' };
  const settings = ticketSettings(channel.guild.id);
  getDb().prepare('UPDATE support_tickets SET claimed_by=? WHERE channel_id=?').run(claimer.id, channel.id);
  // Apply claim mode permissions.
  const supportRoleId = settings.supportRoleId;
  try {
    if (settings.claimMode === 'claimer-only-view' && supportRoleId) {
      await channel.permissionOverwrites.edit(supportRoleId, { ViewChannel: false }).catch(() => {});
    }
    await channel.permissionOverwrites.edit(claimer.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
  } catch {}
  await channel.send({ content: `🙋 Ticket claimed by ${claimer}.`, allowedMentions: { parse: [] } }).catch(() => {});
  return { ok: true };
}

export async function unclaimTicket({ channel, actor }) {
  const row = getTicketByChannel(channel.id);
  if (!row || row.status !== 'open') return { ok: false, reason: 'not-open' };
  const settings = ticketSettings(channel.guild.id);
  getDb().prepare('UPDATE support_tickets SET claimed_by=NULL WHERE channel_id=?').run(channel.id);
  const supportRoleId = settings.supportRoleId;
  if (supportRoleId) {
    await channel.permissionOverwrites.edit(supportRoleId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
  }
  await channel.send({ content: `Ticket unclaimed by ${actor}.`, allowedMentions: { parse: [] } }).catch(() => {});
  return { ok: true };
}

export async function addUserToTicket({ channel, user }) {
  await channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true }).catch(() => {});
  await channel.send({ content: `➕ Added ${user} to the ticket.`, allowedMentions: { parse: [] } }).catch(() => {});
  return { ok: true };
}

export async function removeUserFromTicket({ channel, user }) {
  await channel.permissionOverwrites.delete(user.id).catch(() => {});
  await channel.send({ content: `➖ Removed ${user} from the ticket.`, allowedMentions: { parse: [] } }).catch(() => {});
  return { ok: true };
}

export async function renameTicket({ channel, name }) {
  const safe = String(name || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 95) || channel.name;
  await channel.setName(safe).catch(() => {});
  return { ok: true, name: safe };
}

export async function moveTicket({ channel, category }) {
  await channel.setParent(category.id, { lockPermissions: false }).catch(() => {});
  return { ok: true };
}

export async function generateTranscript(channel) {
  try {
    const messages = await channel.messages.fetch({ limit: 100 });
    const sorted = [...messages.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    const lines = sorted.map((m) => {
      const time = new Date(m.createdTimestamp).toISOString();
      const author = m.author?.tag || m.author?.username || 'unknown';
      const content = (m.content || '').replace(/\n/g, ' ');
      const attachments = m.attachments?.size ? ` [attachments: ${[...m.attachments.values()].map((a) => a.url).join(', ')}]` : '';
      return `[${time}] ${author}: ${content}${attachments}`;
    });
    return lines.join('\n');
  } catch (error) {
    log.warn('transcript fetch failed', error?.message);
    return '';
  }
}

export async function closeTicket({ channel, closer, reason = null, client = null }) {
  const row = getTicketByChannel(channel.id);
  if (!row || row.status !== 'open') return { ok: false, reason: 'not-open' };
  const settings = ticketSettings(channel.guild.id);
  const guild = channel.guild;
  getDb().prepare("UPDATE support_tickets SET status='closed', closed_at=?, closed_by=?, close_reason=?, last_activity=? WHERE channel_id=?")
    .run(Math.floor(Date.now() / 1000), closer.id, reason || null, Math.floor(Date.now() / 1000), channel.id);

  // Transcript
  if (settings.transcriptsEnabled && settings.logChannelId) {
    const logChannel = await guild.channels.fetch(settings.logChannelId).catch(() => null);
    if (logChannel?.isTextBased?.()) {
      const transcript = await generateTranscript(channel);
      const buffer = Buffer.from(transcript || 'No messages.', 'utf8');
      const attachment = new AttachmentBuilder(buffer, { name: `transcript-${channel.id}.txt` });
      await logChannel.send({
        content: `📄 Transcript for ticket ${channel.name} (opened by <@${row.opener_id}>, closed by ${closer})${reason ? ` · reason: ${reason}` : ''}`,
        files: [attachment],
        allowedMentions: { parse: [] },
      }).catch(() => {});
    }
  }

  await channel.send({ content: `🔒 Ticket closed by ${closer}${reason ? `: ${reason}` : ''}. This channel will be deleted in 5 seconds.`, allowedMentions: { parse: [] } }).catch(() => {});

  // Rating DM
  if (settings.ratingEnabled) {
    try {
      const opener = await (client?.users?.fetch?.(row.opener_id) || guild.members.fetch(row.opener_id).then((m) => m.user).catch(() => null));
      if (opener) {
        const ratingRow = new ActionRowBuilder().addComponents(
          ...[1,2,3,4,5].map((n) => new ButtonBuilder().setCustomId(`${BUTTON_RATING}:${channel.id}:${n}`).setLabel(String(n)).setStyle(ButtonStyle.Secondary)),
        );
        await opener.send({ content: `How would you rate your support experience in ${guild.name}?`, components: [ratingRow] }).catch(() => {});
      }
    } catch {}
  }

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

export async function handleTicketTextCommand(message) {
  if (!message.guild || message.author.bot) return false;
  const channel = message.channel;
  const row = getTicketByChannel(channel.id);
  if (!row || row.status !== 'open') return false;
  const content = message.content.trim();
  const lower = content.toLowerCase();
  const member = message.member;
  const manage = canManage(member);

  // claim
  if (lower === 'claim') {
    if (!manage) { await message.reply({ content: 'Only staff can claim tickets.', ephemeral: true }).catch(() => {}); return true; }
    await claimTicket({ channel, claimer: message.author });
    return true;
  }
  if (lower === 'unclaim') {
    if (!manage) { await message.reply({ content: 'Only staff can unclaim tickets.', ephemeral: true }).catch(() => {}); return true; }
    await unclaimTicket({ channel, actor: message.author });
    return true;
  }
  // add @user
  const addMatch = content.match(/^add\s+<@!?(\d+)>$/i);
  if (addMatch) {
    if (!manage) { await message.reply({ content: 'Only staff can add users.', ephemeral: true }).catch(() => {}); return true; }
    const user = await message.guild.members.fetch(addMatch[1]).catch(() => null);
    if (!user) { await message.reply({ content: 'Member not found.', ephemeral: true }).catch(() => {}); return true; }
    await addUserToTicket({ channel, user: user.user });
    return true;
  }
  const removeMatch = content.match(/^remove\s+<@!?(\d+)>$/i);
  if (removeMatch) {
    if (!manage) { await message.reply({ content: 'Only staff can remove users.', ephemeral: true }).catch(() => {}); return true; }
    const user = await message.guild.members.fetch(removeMatch[1]).catch(() => null);
    if (!user) { await message.reply({ content: 'Member not found.', ephemeral: true }).catch(() => {}); return true; }
    await removeUserFromTicket({ channel, user: user.user });
    return true;
  }
  // rename
  const renameMatch = content.match(/^rename\s+(.+)$/i);
  if (renameMatch) {
    if (!manage) { await message.reply({ content: 'Only staff can rename tickets.', ephemeral: true }).catch(() => {}); return true; }
    await renameTicket({ channel, name: renameMatch[1] });
    await message.reply({ content: 'Ticket renamed.', ephemeral: true }).catch(() => {});
    return true;
  }
  // move #category
  const moveMatch = content.match(/^move\s+<#(\d+)>$/i);
  if (moveMatch) {
    if (!manage) { await message.reply({ content: 'Only staff can move tickets.', ephemeral: true }).catch(() => {}); return true; }
    const cat = message.guild.channels.cache.get(moveMatch[1]);
    if (!cat || cat.type !== ChannelType.GuildCategory) { await message.reply({ content: 'Choose a category channel.', ephemeral: true }).catch(() => {}); return true; }
    await moveTicket({ channel, category: cat });
    await message.reply({ content: 'Ticket moved.', ephemeral: true }).catch(() => {});
    return true;
  }
  // autoclose exclude
  if (lower === 'autoclose exclude' || lower === 'autoclose-exclude') {
    if (!manage) { await message.reply({ content: 'Only staff can change autoclose.', ephemeral: true }).catch(() => {}); return true; }
    getDb().prepare('UPDATE support_tickets SET autoclose_excluded=1 WHERE channel_id=?').run(channel.id);
    await message.reply({ content: 'This ticket is excluded from auto-close.', ephemeral: true }).catch(() => {});
    return true;
  }
  // transcript
  if (lower === 'transcript') {
    const settings = ticketSettings(channel.guild.id);
    if (settings.logChannelId) {
      const logChannel = await channel.guild.channels.fetch(settings.logChannelId).catch(() => null);
      if (logChannel?.isTextBased?.()) {
        const t = await generateTranscript(channel);
        const buf = Buffer.from(t || 'No messages.', 'utf8');
        const att = new AttachmentBuilder(buf, { name: `transcript-${channel.id}.txt` });
        await logChannel.send({ content: `📄 Manual transcript for ${channel.name}`, files: [att], allowedMentions: { parse: [] } }).catch(() => {});
      }
    }
    await message.reply({ content: 'Transcript posted to the log channel.', ephemeral: true }).catch(() => {});
    return true;
  }
  // close with optional reason
  const closeMatch = content.match(/^close(?:\s+(.+))?$/i);
  if (closeMatch) {
    const isOpener = row.opener_id === message.author.id;
    if (!isOpener && !manage) { await message.reply({ content: 'Only the opener or staff can close this ticket.', ephemeral: true }).catch(() => {}); return true; }
    const reason = closeMatch[1]?.trim() || null;
    await closeTicket({ channel, closer: message.author, reason, client: message.client });
    return true;
  }
  return false;
}

export async function handleSupportComponent(interaction) {
  if (!interaction.isButton() && !interaction.isModalSubmit()) return false;
  const id = interaction.customId;
  if (!id.startsWith(PREFIX)) return false;
  const guild = interaction.guild;
  if (!guild) return false;

  try {
    // Rating buttons
    if (interaction.isButton() && id.startsWith(`${BUTTON_RATING}:`)) {
      const parts = id.split(':');
      const channelId = parts[2];
      const rating = Number(parts[3]);
      getDb().prepare('UPDATE support_tickets SET rating=? WHERE channel_id=?').run(rating, channelId);
      await interaction.reply({ content: `Thanks for rating us ${rating}/5.`, ephemeral: true }).catch(() => {});
      return true;
    }

    if (interaction.isButton() && id === BUTTON_CREATE) {
      const settings = ticketSettings(guild.id);
      const opener = interaction.member || await guild.members.fetch(interaction.user.id).catch(() => null) || interaction.user;
      // If questions configured, show modal first.
      if (settings.questions.length) {
        const modal = new ModalBuilder().setCustomId(`${MODAL_FORM}:${interaction.user.id}`).setTitle('Open a ticket');
        settings.questions.forEach((q, i) => {
          modal.addComponents(new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId(`q${i}`).setLabel(String(q).slice(0, 45)).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000),
          ));
        });
        await interaction.showModal(modal).catch(() => {});
        return true;
      }
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const result = await createTicket({ guild, opener, answers: [] });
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

    // Modal submit for form answers
    if (interaction.isModalSubmit() && id.startsWith(`${MODAL_FORM}:`)) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const settings = ticketSettings(guild.id);
      const answers = settings.questions.map((_, i) => interaction.fields.getTextInputValue(`q${i}`));
      const opener = interaction.member || await guild.members.fetch(interaction.user.id).catch(() => null) || interaction.user;
      const result = await createTicket({ guild, opener, answers });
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

    if (interaction.isButton() && id === BUTTON_CLOSE) {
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
      await closeTicket({ channel, closer: interaction.user, client: interaction.client });
      return true;
    }

    if (interaction.isButton() && id === BUTTON_CLOSE_REASON) {
      const channel = interaction.channel;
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
      const modal = new ModalBuilder().setCustomId(MODAL_CLOSE_REASON).setTitle('Close ticket');
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('reason').setLabel('Reason (optional)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500),
      ));
      await interaction.showModal(modal).catch(() => {});
      return true;
    }

    if (interaction.isModalSubmit() && id === MODAL_CLOSE_REASON) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const channel = interaction.channel;
      const reason = interaction.fields.getTextInputValue('reason').trim() || null;
      const row = getTicketByChannel(channel.id);
      const isOpener = row?.opener_id === interaction.user.id;
      const member = interaction.member;
      if (!isOpener && !canManage(member)) {
        await interaction.editReply({ content: 'Not allowed.' }).catch(() => {});
        return true;
      }
      await closeTicket({ channel, closer: interaction.user, reason, client: interaction.client });
      await interaction.editReply({ content: 'Closing ticket…' }).catch(() => {});
      return true;
    }

    if (interaction.isButton() && id === BUTTON_CLAIM) {
      const channel = interaction.channel;
      const row = getTicketByChannel(channel.id);
      if (!row) return false;
      const member = interaction.member;
      if (!canManage(member)) {
        await interaction.reply({ content: 'Only staff can claim tickets.', ephemeral: true }).catch(() => {});
        return true;
      }
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      await claimTicket({ channel, claimer: interaction.user });
      await interaction.editReply({ content: 'Claimed.' }).catch(() => {});
      return true;
    }

    if (interaction.isButton() && id === BUTTON_UNCLAIM) {
      const channel = interaction.channel;
      const row = getTicketByChannel(channel.id);
      if (!row) return false;
      const member = interaction.member;
      if (!canManage(member)) {
        await interaction.reply({ content: 'Only staff can unclaim tickets.', ephemeral: true }).catch(() => {});
        return true;
      }
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      await unclaimTicket({ channel, actor: interaction.user });
      await interaction.editReply({ content: 'Unclaimed.' }).catch(() => {});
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

// Autoclose: close tickets inactive longer than configured hours.
export async function runAutoclose(client) {
  try {
    const db = getDb();
    const rows = db.prepare("SELECT * FROM support_tickets WHERE status='open' AND (ticket_type IS NULL OR ticket_type='legacy')").all();
    const now = Math.floor(Date.now() / 1000);
    for (const row of rows) {
      const settings = ticketSettings(row.guild_id);
      if (!settings.autocloseHours) continue;
      if (row.autoclose_excluded) continue;
      const last = row.last_activity || row.created_at || 0;
      if (now - last < settings.autocloseHours * 3600) continue;
      const guild = client.guilds.cache.get(row.guild_id);
      if (!guild) continue;
      const channel = await guild.channels.fetch(row.channel_id).catch(() => null);
      if (!channel) continue;
      await closeTicket({ channel, closer: client.user, reason: 'Auto-closed due to inactivity', client });
    }
  } catch (error) {
    log.warn('autoclose failed', error?.message);
  }
}

export async function handleMemberLeave(member) {
  try {
    const rows = getDb().prepare("SELECT * FROM support_tickets WHERE guild_id=? AND opener_id=? AND status='open' AND (ticket_type IS NULL OR ticket_type='legacy')").all(member.guild.id, member.id);
    const settings = ticketSettings(member.guild.id);
    for (const row of rows) {
      const channel = await member.guild.channels.fetch(row.channel_id).catch(() => null);
      if (!channel) continue;
      if (settings.logChannelId) {
        const lc = await member.guild.channels.fetch(settings.logChannelId).catch(() => null);
        if (lc?.isTextBased?.()) await lc.send({ content: `Member <@${member.id}> left; their ticket ${channel.name} was closed.`, allowedMentions: { parse: [] } }).catch(() => {});
      }
      await closeTicket({ channel, closer: member.guild.members.me?.user || member.client?.user, reason: 'Member left the server' });
    }
  } catch (error) {
    log.warn('member leave ticket handling failed', error?.message);
  }
}

// Update last_activity on messages: call from index? We'll expose.
export function touchTicket(channelId) {
  try { getDb().prepare("UPDATE support_tickets SET last_activity=? WHERE channel_id=? AND status='open'").run(Math.floor(Date.now()/1000), channelId); } catch {}
}
