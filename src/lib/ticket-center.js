/**
 * Support Ticket Center for The Radcat Pirates.
 *
 * - A panel in 『🎫』tickets holds one dropdown with 5 ticket types.
 * - Picking a type opens a private channel in the private Tickets category
 *   with the right staff roles and an auto-message for that type.
 * - Every ticket has [Claim Ticket] | [Close Ticket] | [Close with Reason].
 * - Closing locks the channel, saves a transcript to #ticket-transcripts and
 *   DMs the transcript link, summary and text file to the ticket creator.
 * - No slash command is added, so the 100-command limit stays untouched.
 */
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { getDb } from './db.js';
import { getMeta, setMeta } from './store.js';
import { logger } from './logger.js';

const log = logger.child('ticket-center');
const PREFIX = 'tcenter';
const EPH = MessageFlags.Ephemeral;
const TICKET_COLOR = 0x9b59b6;
const LEGACY_FILTER = "(ticket_type IS NULL OR ticket_type = 'legacy')";

/** Server setup for the ticket center. Channel and category IDs are real IDs. */
export const TICKET_CENTER_GUILDS = {
  '1543588285841022976': {
    panelChannelId: '1586456502074351738', // 『🎫』tickets
    categoryId: '1586456504607838269', // private Tickets category
    transcriptChannelId: '1586057168883286037', // 🎫┃ticket-transcripts
    bannerUrl: 'https://raw.githubusercontent.com/maazkhan0497/syntaxbot/main/assets/tickets/ticket-banner.png',
    maxOpenPerUser: 2,
  },
  '1543699030687617214': { // KIZ JR GAMING HUB (adapted: MOD / CO OWNER / OWNER + Support Staff)
    panelChannelId: '1586477045565755595', // 『🎫』tickets
    categoryId: '1586477055816761427', // private Tickets category
    transcriptChannelId: '1586477054046642210', // 🎫┃ticket-transcripts
    bannerUrl: 'https://raw.githubusercontent.com/maazkhan0497/syntaxbot/main/assets/tickets/ticket-banner.png',
    maxOpenPerUser: 2,
  },
};

export const PANEL_TITLE = '🎫 Support Ticket Center';
export const PANEL_DESCRIPTION = [
  'Need help, want to report a scammer, need a trusted middleman, or claiming a prize? Pick a ticket type from the dropdown below and a **private channel** will open just for you and our team.',
  '',
  '**Before you open a ticket**',
  "▸ Be clear and detailed (attach screenshots/videos if needed) so we can help you faster",
  "▸ One issue per ticket — please don't ping staff repeatedly",
  '▸ Fake or spam tickets may result in a warning or timeout',
  '',
  "Thanks for your patience — we've got you! 🏴‍☠️",
].join('\n');

export const DROPDOWN_PLACEHOLDER = 'Choose a ticket type...';

/** Ticket types. `report_staff` is hidden from the dropdown and used after a staff report is flagged. */
export const TICKET_TYPES = {
  general: {
    label: 'General Support',
    emoji: '🏠',
    description: 'Get help from our support team',
    channelPrefix: 'general',
    autoMessage: 'Hey {user}, describe your issue clearly and our support team will be with you soon!',
    access: ['support', 'modPlus'],
  },
  report: {
    label: 'Report (Scam / Exploit / Staff)',
    emoji: '🚫',
    description: 'Report a member, scammer, exploiter, or staff issue',
    channelPrefix: 'report',
    autoMessage: 'Please share: 1) Roblox Username 2) Discord ID 3) What happened 4) Unedited video/screenshot proof.',
    access: ['support', 'trialModPlus'],
    staffReportButton: true,
  },
  report_staff: {
    label: 'Report (Staff Member)',
    emoji: '🚫',
    description: 'Report a member, scammer, exploiter, or staff issue',
    channelPrefix: 'report',
    autoMessage: 'Please share: 1) Roblox Username 2) Discord ID 3) What happened 4) Unedited video/screenshot proof.',
    access: ['reportStaffOnly'],
  },
  middleman: {
    label: 'Middleman Request',
    emoji: '⚖️',
    description: 'Request a trusted MM for a safe Blox Fruits trade',
    channelPrefix: 'middleman',
    autoMessage: 'Please share both Roblox usernames, the exact trade offer, and whether both traders are ready.',
    access: ['support', 'middleman', 'headModPlus'],
  },
  giveaway: {
    label: 'Giveaway Claim',
    emoji: '⚡',
    description: 'Claim a prize you won in a giveaway',
    channelPrefix: 'giveaway',
    autoMessage: 'Share the giveaway prize you won, your Roblox username, who hosted it, and a screenshot of the win message.',
    access: ['support', 'eventManager', 'headModPlus'],
  },
  partnership: {
    label: 'Partnership',
    emoji: '🤝',
    description: 'Request a server partnership or collaboration',
    channelPrefix: 'partnership',
    autoMessage: 'Share your server link, member count, and partnership ad. Our Partnership Manager will review it shortly!',
    access: ['support', 'partnershipManager', 'headModPlus'],
  },
};

/** Dropdown order, exactly as requested. */
export const TICKET_TYPE_ORDER = ['general', 'report', 'middleman', 'giveaway', 'partnership'];

/**
 * Role-name keywords, lower case after normalization.
 * Normalized names strip emojis and decorations, so "🔷┃Head Moderator" -> "head moderator".
 * Each "+" group lists every role from that rank up to Founder.
 */
export const ROLE_GROUPS = {
  support: ['support staff'],
  middleman: ['middleman'],
  eventManager: ['event manager'],
  partnershipManager: ['partnership manager'],
  trialModPlus: ['trial moderator', 'moderator', 'senior moderator', 'head moderator', 'junior administrator', 'administrator', 'head administrator', 'deputy community manager', 'community manager', 'co founder', 'founder', 'mod', 'co owner', 'owner'],
  modPlus: ['moderator', 'senior moderator', 'head moderator', 'junior administrator', 'administrator', 'head administrator', 'deputy community manager', 'community manager', 'co founder', 'founder', 'mod', 'co owner', 'owner'],
  headModPlus: ['head moderator', 'junior administrator', 'administrator', 'head administrator', 'deputy community manager', 'community manager', 'co founder', 'founder', 'mod', 'co owner', 'owner'],
  juniorAdminPlus: ['junior administrator', 'administrator', 'head administrator', 'deputy community manager', 'community manager', 'co founder', 'founder', 'mod', 'co owner', 'owner'],
  reportStaffOnly: ['head moderator', 'junior administrator', 'administrator', 'head administrator', 'deputy community manager', 'community manager', 'co founder', 'founder', 'mod', 'co owner', 'owner'],
  claimClose: ['support staff', 'head moderator', 'junior administrator', 'administrator', 'head administrator', 'deputy community manager', 'community manager', 'co founder', 'founder', 'mod', 'co owner', 'owner'],
};

/* --------------------------------------------------------------- helpers */

function normalizeName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function roleMatchesGroup(roleName, group) {
  const name = normalizeName(roleName);
  if (!name) return false;
  const keywords = ROLE_GROUPS[group] || [];
  return keywords.includes(name);
}

function memberRoleIds(member) {
  const roles = member?.roles;
  if (!roles) return [];
  if (roles.cache) return [...roles.cache.keys()];
  if (Array.isArray(roles)) return roles;
  return [];
}

/** True when the member has a role in the named group. */
export function memberHasGroup(guild, member, group) {
  if (!guild || !member) return false;
  for (const roleId of memberRoleIds(member)) {
    const role = guild.roles?.cache?.get?.(roleId);
    if (role && roleMatchesGroup(role.name, group)) return true;
  }
  return false;
}

/** All role IDs in the guild that match any of the groups. */
export function roleIdsForGroups(guild, groups) {
  const ids = new Set();
  const cache = guild?.roles?.cache;
  const roles = cache?.values ? [...cache.values()] : [];
  for (const role of roles) {
    if (role.id === guild.id) continue;
    if (role.name === '@everyone') continue;
    if (groups.some((group) => roleMatchesGroup(role.name, group))) ids.add(role.id);
  }
  return [...ids];
}

function canManage(member) {
  const perms = member?.permissions;
  if (!perms?.has) return false;
  return Boolean(perms.has(PermissionFlagsBits.Administrator) || perms.has(PermissionFlagsBits.ManageGuild));
}

/** Support Staff, Head Moderator+, Admin+, Community Manager+, Co-Founder and Owner can claim/close. */
export function canClaimClose(guild, member) {
  if (!guild || !member) return false;
  if (canManage(member)) return true;
  return memberHasGroup(guild, member, 'claimClose');
}

export function allowedRoleIdsForType(guild, type) {
  const def = TICKET_TYPES[type];
  if (!def) return [];
  return roleIdsForGroups(guild, def.access);
}

export function guildConfig(guildId) {
  return TICKET_CENTER_GUILDS[guildId] || null;
}

/* ------------------------------------------------------------- database */

export function ensureTicketCenterSchema() {
  const db = getDb();
  const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='support_tickets'").all();
  if (!exists.length) return;
  const cols = db.prepare('PRAGMA table_info(support_tickets)').all().map((r) => r.name);
  if (!cols.includes('ticket_type')) db.exec('ALTER TABLE support_tickets ADD COLUMN ticket_type TEXT');
  if (!cols.includes('notice_message_id')) db.exec('ALTER TABLE support_tickets ADD COLUMN notice_message_id TEXT');
}

export function openTicketsForUser(guildId, userId) {
  ensureTicketCenterSchema();
  return getDb()
    .prepare("SELECT * FROM support_tickets WHERE guild_id=? AND opener_id=? AND status='open'")
    .all(guildId, userId);
}

export function getTicketCenterByChannel(channelId) {
  ensureTicketCenterSchema();
  return getDb()
    .prepare(`SELECT * FROM support_tickets WHERE channel_id=? AND NOT ${LEGACY_FILTER}`)
    .get(channelId) || null;
}

/* --------------------------------------------------------------- panel */

export function ticketPanelPayload(guildId = null) {
  const cfg = guildId ? guildConfig(guildId) : Object.values(TICKET_CENTER_GUILDS)[0];
  const embed = new EmbedBuilder()
    .setColor(TICKET_COLOR)
    .setTitle(PANEL_TITLE)
    .setDescription(PANEL_DESCRIPTION);
  if (cfg?.bannerUrl) embed.setImage(cfg.bannerUrl);
  const select = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:create`)
    .setPlaceholder(DROPDOWN_PLACEHOLDER)
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(TICKET_TYPE_ORDER.map((key) => {
      const def = TICKET_TYPES[key];
      return { label: def.label, value: key, description: def.description, emoji: def.emoji };
    }));
  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
    allowedMentions: { parse: [] },
  };
}

/** Keep the ticket panel posted in 『🎫』tickets. A meta flag remembers the message. */
export async function ensureTicketCenterPanel(client) {
  for (const [guildId, cfg] of Object.entries(TICKET_CENTER_GUILDS)) {
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) continue;
    ensureTicketCenterSchema();
    const metaKey = `${PREFIX}_panel:${guildId}`;
    try {
      const channel = await guild.channels.fetch(cfg.panelChannelId).catch(() => null);
      if (!channel?.isTextBased?.()) {
        log.warn(`ticket panel channel ${cfg.panelChannelId} not found in ${guild.name}`);
        continue;
      }
      const saved = getMeta(metaKey);
      if (saved) {
        const existing = await channel.messages.fetch(saved).catch(() => null);
        if (existing) continue;
      }
      const sent = await channel.send(ticketPanelPayload(guildId));
      setMeta(metaKey, sent.id);
      log.info(`ticket center panel posted in #${channel.name} (${channel.id})`);
    } catch (error) {
      log.warn(`could not post ticket center panel in ${guildId}: ${error?.message || error}`);
    }
  }
}

/* --------------------------------------------------------- ticket notice */

export function ticketButtonsRow(row, { disabled = false, claimedBy = null } = {}) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:claim:${row.channel_id}`)
      .setLabel(claimedBy ? 'Claimed' : 'Claim Ticket')
      .setEmoji('🙋')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled || Boolean(claimedBy)),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:close:${row.channel_id}`)
      .setLabel('Close Ticket')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:closereason:${row.channel_id}`)
      .setLabel('Close with Reason')
      .setEmoji('📝')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled),
  );
}

export function ticketComponents(row, opts = {}) {
  const rows = [ticketButtonsRow(row, opts)];
  if (row.ticket_type === 'report' && !opts.disabled && !opts.staffReported) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}:staffreport:${row.channel_id}`)
        .setLabel('Report a Staff Member')
        .setEmoji('⚠️')
        .setStyle(ButtonStyle.Secondary),
    ));
  }
  return rows;
}

export function ticketNoticePayload({ opener, type, channelId }) {
  const def = TICKET_TYPES[type] || TICKET_TYPES.general;
  const row = { channel_id: channelId, ticket_type: type, claimed_by: null };
  const embed = new EmbedBuilder()
    .setColor(TICKET_COLOR)
    .setTitle(`${def.emoji} ${def.label}`)
    .setDescription(def.autoMessage.replaceAll('{user}', `<@${opener.id}>`))
    .setFooter({ text: `Opened by ${opener.tag || opener.username}` })
    .setTimestamp();
  return {
    embeds: [embed],
    components: ticketComponents(row),
    allowedMentions: { users: [opener.id], parse: [] },
  };
}

/* ---------------------------------------------------------- ticket open */

function cleanUsername(user) {
  return String(user.username || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user';
}

function ticketChannelName(guild, def, user) {
  const base = `${def.channelPrefix}-${cleanUsername(user)}`.slice(0, 90);
  let name = base;
  let n = 2;
  while (guild.channels?.cache?.some?.((c) => c.name === name)) {
    name = `${base}-${n}`.slice(0, 100);
    n += 1;
  }
  return name;
}

export async function createTicket({ guild, opener, type }) {
  ensureTicketCenterSchema();
  const def = TICKET_TYPES[type];
  if (!def) return { ok: false, reason: 'type' };
  const cfg = guildConfig(guild.id);
  if (!cfg) return { ok: false, reason: 'no-config' };

  const user = opener?.user || opener;
  if (!user?.id) return { ok: false, reason: 'no-user' };

  const open = openTicketsForUser(guild.id, user.id);
  if (open.length >= cfg.maxOpenPerUser) {
    return { ok: false, reason: 'limit', open };
  }

  const category = await (async () => {
    try {
      const fromCache = guild.channels?.cache?.get?.(cfg.categoryId);
      if (fromCache) return fromCache;
      return await guild.channels.fetch(cfg.categoryId);
    } catch {
      return null;
    }
  })();
  if (!category) return { ok: false, reason: 'missing-category' };

  const me = guild.members?.me;
  if (!me?.id) return { ok: false, reason: 'no-bot-member' };

  const supportRoles = allowedRoleIdsForType(guild, type);
  const memberAllow = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.AttachFiles,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AddReactions,
  ];
  const staffAllow = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.AttachFiles,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.ManageThreads,
  ];
  const botAllow = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.AttachFiles,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.ManageChannels,
    PermissionFlagsBits.ManageThreads,
    PermissionFlagsBits.ManageMessages,
    PermissionFlagsBits.AddReactions,
    PermissionFlagsBits.SendMessagesInThreads,
    PermissionFlagsBits.CreatePublicThreads,
  ];
  const permissionOverwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: me.id, allow: botAllow },
    { id: user.id, allow: memberAllow },
    ...supportRoles.map((id) => ({ id, allow: staffAllow })),
  ];

  const name = ticketChannelName(guild, def, user);
  let channel;
  try {
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: category.id,
      permissionOverwrites,
      topic: `${def.label} ticket opened by ${user.tag || user.username} (${user.id})`.slice(0, 1024),
      reason: `Ticket opened by ${user.tag || user.username}`,
    });
  } catch (error) {
    log.error('could not create ticket channel', error);
    return { ok: false, reason: 'create', error };
  }

  const now = Math.floor(Date.now() / 1000);
  try {
    getDb().prepare(
      'INSERT INTO support_tickets (guild_id, channel_id, opener_id, status, ticket_type, form_answers, last_activity, created_at) VALUES (?,?,?,?,?,?,?,?)',
    ).run(guild.id, channel.id, user.id, 'open', type, '[]', now, now);
  } catch (error) {
    log.error('could not store ticket row', error);
    await channel.delete('ticket row insert failed').catch(() => {});
    return { ok: false, reason: 'db', error };
  }

  const notice = await channel.send(ticketNoticePayload({ opener: user, type, channelId: channel.id }))
    .catch((error) => {
      log.warn(`could not post ticket notice in ${channel.id}: ${error?.message || error}`);
      return null;
    });
  if (notice) {
    getDb().prepare('UPDATE support_tickets SET notice_message_id=? WHERE channel_id=?').run(notice.id, channel.id);
  }

  return { ok: true, channel, type, def };
}

/* ------------------------------------------------------------- transcript */

export async function buildTicketTranscript(channel, row) {
  const all = [];
  let before = null;
  for (let page = 0; page < 5; page += 1) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
    if (!batch || !batch.size) break;
    all.push(...batch.values());
    if (batch.size < 100) break;
    const last = batch.last?.() || [...batch.values()][batch.size - 1];
    before = last?.id || null;
    if (!before) break;
  }
  const sorted = all.sort((a, b) => (a.createdTimestamp || 0) - (b.createdTimestamp || 0));
  const header = [
    `Ticket transcript`,
    `Channel: #${channel.name} (${channel.id})`,
    `Type: ${TICKET_TYPES[row?.ticket_type]?.label || row?.ticket_type || 'unknown'}`,
    `Opened by: ${row?.opener_id || 'unknown'}`,
    `Closed by: ${row?.closed_by || 'unknown'}`,
    `Reason: ${row?.close_reason || 'No reason given'}`,
    `Created: ${row?.created_at ? new Date(row.created_at * 1000).toISOString() : 'unknown'}`,
    '',
  ];
  const lines = [];
  for (const message of sorted) {
    const time = new Date(message.createdTimestamp || Date.now()).toISOString();
    const author = message.author?.tag || message.author?.username || 'unknown';
    const content = String(message.content || '').replace(/\r?\n/g, ' ');
    lines.push(`[${time}] ${author}: ${content}`.trimEnd());
    for (const embed of message.embeds || []) {
      const data = embed.data || embed;
      if (data.title) lines.push(`  [embed title] ${String(data.title).replace(/\r?\n/g, ' ')}`);
      if (data.description) lines.push(`  [embed] ${String(data.description).replace(/\r?\n/g, ' | ')}`);
      for (const field of data.fields || []) {
        lines.push(`  [field] ${String(field.name).replace(/\r?\n/g, ' ')}: ${String(field.value).replace(/\r?\n/g, ' ')}`);
      }
    }
    const attachments = message.attachments?.values ? [...message.attachments.values()] : [];
    for (const attachment of attachments) {
      lines.push(`  [attachment] ${attachment.name || 'file'}: ${attachment.url || ''}`);
    }
  }
  return [...header, ...(lines.length ? lines : ['No messages.'])].join('\n');
}

function transcriptFileName(channel, row) {
  const safe = String(channel.name || 'ticket').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 60) || 'ticket';
  return `transcript-${safe}-${row.id || '0'}.txt`;
}

/* -------------------------------------------------------------- closing */

function lockDenies() {
  return {
    SendMessages: false,
    SendMessagesInThreads: false,
    AddReactions: false,
    CreatePublicThreads: false,
    CreatePrivateThreads: false,
  };
}

/**
 * Close a ticket: transcript to #ticket-transcripts, lock channel, disable
 * buttons, save the row and DM the creator the link, summary and text file.
 */
export async function closeTicketCenter({ channel, closer, reason = null, client = null }) {
  ensureTicketCenterSchema();
  const row = getTicketCenterByChannel(channel.id);
  if (!row) return { ok: false, reason: 'not-ticket' };
  if (row.status !== 'open') return { ok: false, reason: 'closed' };

  const guild = channel.guild;
  const cfg = guildConfig(guild.id) || {};
  const def = TICKET_TYPES[row.ticket_type] || TICKET_TYPES.general;
  const now = Math.floor(Date.now() / 1000);
  const cleanReason = reason ? String(reason).trim().slice(0, 400) || null : null;

  getDb().prepare(
    "UPDATE support_tickets SET status='closed', closed_at=?, closed_by=?, close_reason=?, last_activity=? WHERE channel_id=?",
  ).run(now, closer.id, cleanReason, now, channel.id);
  const closedRow = { ...row, status: 'closed', closed_at: now, closed_by: closer.id, close_reason: cleanReason };

  const transcript = await buildTicketTranscript(channel, closedRow);
  const fileBuffer = Buffer.from(transcript, 'utf8');
  const fileName = transcriptFileName(channel, closedRow);

  // 1. Save the transcript to #ticket-transcripts.
  let transcriptUrl = null;
  let transcriptMessage = null;
  if (cfg.transcriptChannelId) {
    const transcriptChannel = await guild.channels.fetch(cfg.transcriptChannelId).catch(() => null);
    if (transcriptChannel?.isTextBased?.()) {
      const summary = new EmbedBuilder()
        .setColor(TICKET_COLOR)
        .setTitle('🎫 Ticket Transcript')
        .addFields(
          { name: 'Ticket', value: `${channel.name} (${channel.id})`, inline: false },
          { name: 'Type', value: `${def.emoji} ${def.label}`, inline: true },
          { name: 'Opened By', value: `<@${row.opener_id}>`, inline: true },
          { name: 'Closed By', value: `<@${closer.id}>`, inline: true },
          { name: 'Reason', value: cleanReason || 'No reason given', inline: false },
        )
        .setTimestamp();
      transcriptMessage = await transcriptChannel.send({
        embeds: [summary],
        files: [new AttachmentBuilder(fileBuffer, { name: fileName })],
        allowedMentions: { parse: [] },
      }).catch((error) => {
        log.warn(`could not post transcript for ticket ${channel.id}: ${error?.message || error}`);
        return null;
      });
      if (transcriptMessage) {
        transcriptUrl = `https://discord.com/channels/${guild.id}/${transcriptChannel.id}/${transcriptMessage.id}`;
      }
    } else {
      log.warn(`transcript channel ${cfg.transcriptChannelId} is not available`);
    }
  }

  // 2. Disable the handling buttons on the ticket notice.
  if (row.notice_message_id) {
    const notice = await channel.messages?.fetch?.(row.notice_message_id).catch(() => null);
    if (notice?.edit) {
      await notice.edit({ components: ticketComponents(closedRow, { disabled: true, claimedBy: row.claimed_by }) }).catch(() => {});
    }
  }

  // 3. Tell the channel, then lock it.
  const closingLine = [
    `🔒 This ticket was closed by <@${closer.id}>.`,
    cleanReason ? `**Reason:** ${cleanReason}` : null,
    transcriptUrl ? `**Transcript:** ${transcriptUrl}` : 'The transcript is attached to the creator DM.',
  ].filter(Boolean).join('\n');
  await channel.send({ content: closingLine, allowedMentions: { parse: [] } }).catch(() => {});

  const denies = lockDenies();
  try {
    await channel.permissionOverwrites.edit(guild.roles.everyone.id, denies).catch(() => {});
    const overwrites = channel.permissionOverwrites?.cache;
    for (const id of [...(overwrites?.keys?.() || [])]) {
      if (id === guild.roles.everyone.id) continue;
      await channel.permissionOverwrites.edit(id, denies).catch(() => {});
    }
  } catch (error) {
    log.warn(`could not lock ticket channel ${channel.id}: ${error?.message || error}`);
  }

  // 4. DM the creator the link, summary and transcript file.
  let dmSent = false;
  const openerUser = await (async () => {
    const byClient = await client?.users?.fetch?.(row.opener_id)?.catch?.(() => null);
    if (byClient) return byClient;
    const member = await guild.members?.fetch?.(row.opener_id).catch(() => null);
    return member?.user || null;
  })();
  if (openerUser) {
    const dmEmbed = new EmbedBuilder()
      .setColor(TICKET_COLOR)
      .setTitle('📄 Your support ticket is closed')
      .setDescription([
        `Your **${def.label}** ticket \`${channel.name}\` is closed.`,
        cleanReason ? `**Reason:** ${cleanReason}` : null,
        transcriptUrl ? `**Transcript:** [View transcript](${transcriptUrl})` : 'The transcript is attached below.',
        '',
        'Thanks for contacting our support team! 🏴‍☠️',
      ].filter(Boolean).join('\n'))
      .setTimestamp();
    const sent = await openerUser.send({
      embeds: [dmEmbed],
      files: [new AttachmentBuilder(Buffer.from(transcript, 'utf8'), { name: fileName })],
      allowedMentions: { parse: [] },
    }).catch((error) => {
      log.warn(`could not DM transcript to ${row.opener_id}: ${error?.message || error}`);
      return null;
    });
    dmSent = Boolean(sent);
  }

  return { ok: true, transcriptUrl, dmSent, transcript };
}

/* ---------------------------------------------------------- interactions */

async function handleCreateSelect(interaction) {
  const guild = interaction.guild;
  const type = interaction.values?.[0];
  const def = TICKET_TYPES[type];
  if (!def || !TICKET_TYPE_ORDER.includes(type)) {
    await interaction.reply({ content: 'That ticket type is not available.', flags: EPH }).catch(() => {});
    return true;
  }
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  const opener = interaction.member || await guild.members.fetch(interaction.user.id).catch(() => null) || interaction.user;
  const result = await createTicket({ guild, opener, type });
  if (!result.ok) {
    const content = result.reason === 'limit'
      ? `You already have ${result.open.length} open ticket(s). Please close one before opening a new one.`
      : result.reason === 'missing-category'
        ? 'The private **Tickets** category is missing. Please tell a staff member.'
        : 'I could not create a ticket channel. Please try again or tell a staff member.';
    await interaction.editReply({ content }).catch(() => {});
    return true;
  }
  await interaction.editReply({ content: `✅ Your ticket is ready: ${result.channel}` }).catch(() => {});
  return true;
}

async function handleClaim(interaction, channelId) {
  const guild = interaction.guild;
  const channel = interaction.channel;
  const row = getTicketCenterByChannel(channelId) || getTicketCenterByChannel(channel?.id);
  if (!row || !channel || row.channel_id !== channel.id) {
    await interaction.reply({ content: 'This is not a ticket channel.', flags: EPH }).catch(() => {});
    return true;
  }
  if (row.status !== 'open') {
    await interaction.reply({ content: 'This ticket is already closed.', flags: EPH }).catch(() => {});
    return true;
  }
  if (!canClaimClose(guild, interaction.member)) {
    await interaction.reply({ content: 'Only Support Staff and Head Moderator+ can claim tickets.', flags: EPH }).catch(() => {});
    return true;
  }
  if (row.claimed_by && row.claimed_by !== interaction.user.id) {
    await interaction.reply({ content: `This ticket was already claimed by <@${row.claimed_by}>.`, flags: EPH }).catch(() => {});
    return true;
  }
  if (row.claimed_by === interaction.user.id) {
    await interaction.reply({ content: 'You already claimed this ticket.', flags: EPH }).catch(() => {});
    return true;
  }
  getDb().prepare('UPDATE support_tickets SET claimed_by=? WHERE channel_id=?').run(interaction.user.id, row.channel_id);
  row.claimed_by = interaction.user.id;
  if (row.notice_message_id) {
    const notice = await channel.messages?.fetch?.(row.notice_message_id).catch(() => null);
    if (notice?.edit) {
      await notice.edit({ components: ticketComponents(row, { disabled: false, claimedBy: interaction.user.id }) }).catch(() => {});
    }
  }
  await interaction.reply({ content: '🙋 You claimed this ticket.', flags: EPH }).catch(() => {});
  await channel.send({ content: `🙋 ${interaction.user} claimed this ticket.`, allowedMentions: { parse: [] } }).catch(() => {});
  return true;
}

function parseCustomChannelId(id) {
  const parts = String(id || '').split(':');
  return parts[2] || null;
}

function checkCloseAccess(interaction, row) {
  if (!row) return 'This is not a ticket channel.';
  if (row.status !== 'open') return 'This ticket is already closed.';
  const isOpener = row.opener_id === interaction.user.id;
  if (!isOpener && !canClaimClose(interaction.guild, interaction.member)) {
    return 'Only Support Staff and Head Moderator+ can close tickets.';
  }
  return null;
}

async function handleClose(interaction, channelId) {
  const channel = interaction.channel;
  const row = getTicketCenterByChannel(channelId) || getTicketCenterByChannel(channel?.id);
  if (!row || !channel || row.channel_id !== channel.id) {
    await interaction.reply({ content: 'This is not a ticket channel.', flags: EPH }).catch(() => {});
    return true;
  }
  const denied = checkCloseAccess(interaction, row);
  if (denied) {
    await interaction.reply({ content: denied, flags: EPH }).catch(() => {});
    return true;
  }
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  const result = await closeTicketCenter({ channel, closer: interaction.user, reason: null, client: interaction.client });
  await interaction.editReply({
    content: result.ok
      ? `✅ Ticket closed. The transcript was saved${result.transcriptUrl ? `: ${result.transcriptUrl}` : ''} and sent to the ticket creator.`
      : 'This ticket is already closed.',
  }).catch(() => {});
  return true;
}

async function showCloseReasonModal(interaction, channelId) {
  const channel = interaction.channel;
  const row = getTicketCenterByChannel(channelId) || getTicketCenterByChannel(channel?.id);
  if (!row || !channel || row.channel_id !== channel.id) {
    await interaction.reply({ content: 'This is not a ticket channel.', flags: EPH }).catch(() => {});
    return true;
  }
  const denied = checkCloseAccess(interaction, row);
  if (denied) {
    await interaction.reply({ content: denied, flags: EPH }).catch(() => {});
    return true;
  }
  const modal = new ModalBuilder()
    .setCustomId(`${PREFIX}:closereason:${row.channel_id}`)
    .setTitle('Close Ticket with Reason')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('reason')
        .setLabel('Reason for closing')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(400),
    ));
  await interaction.showModal(modal).catch(() => {});
  return true;
}

async function submitCloseReason(interaction, channelId) {
  const channel = interaction.channel;
  const row = getTicketCenterByChannel(channelId) || getTicketCenterByChannel(channel?.id);
  if (!row || !channel || row.channel_id !== channel.id) {
    await interaction.reply({ content: 'This is not a ticket channel.', flags: EPH }).catch(() => {});
    return true;
  }
  const denied = checkCloseAccess(interaction, row);
  if (denied) {
    await interaction.reply({ content: denied, flags: EPH }).catch(() => {});
    return true;
  }
  let reason = '';
  try { reason = String(interaction.fields.getTextInputValue('reason') || '').trim().slice(0, 400); } catch { reason = ''; }
  if (!reason) {
    await interaction.reply({ content: 'Please give a reason to close the ticket.', flags: EPH }).catch(() => {});
    return true;
  }
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  const result = await closeTicketCenter({ channel, closer: interaction.user, reason, client: interaction.client });
  await interaction.editReply({
    content: result.ok
      ? `✅ Ticket closed with a reason. The transcript was saved${result.transcriptUrl ? `: ${result.transcriptUrl}` : ''} and sent to the ticket creator.`
      : 'This ticket is already closed.',
  }).catch(() => {});
  return true;
}

async function handleStaffReport(interaction, channelId) {
  const guild = interaction.guild;
  const channel = interaction.channel;
  const row = getTicketCenterByChannel(channelId) || getTicketCenterByChannel(channel?.id);
  if (!row || !channel || row.channel_id !== channel.id) {
    await interaction.reply({ content: 'This is not a ticket channel.', flags: EPH }).catch(() => {});
    return true;
  }
  if (row.ticket_type !== 'report') {
    await interaction.reply({ content: 'This option works only on Report tickets.', flags: EPH }).catch(() => {});
    return true;
  }
  if (row.status !== 'open') {
    await interaction.reply({ content: 'This ticket is already closed.', flags: EPH }).catch(() => {});
    return true;
  }
  const isOpener = row.opener_id === interaction.user.id;
  if (!isOpener && !canClaimClose(guild, interaction.member)) {
    await interaction.reply({ content: 'Only the ticket creator or staff can use this option.', flags: EPH }).catch(() => {});
    return true;
  }
  await interaction.deferReply({ flags: EPH }).catch(() => {});

  getDb().prepare("UPDATE support_tickets SET ticket_type='report_staff' WHERE channel_id=?").run(row.channel_id);
  const oldAllowed = allowedRoleIdsForType(guild, 'report');
  const restricted = new Set(allowedRoleIdsForType(guild, 'report_staff'));
  for (const roleId of oldAllowed) {
    if (restricted.has(roleId)) continue;
    await channel.permissionOverwrites.edit(roleId, {
      ViewChannel: false,
      SendMessages: false,
      ReadMessageHistory: false,
    }).catch(() => {});
  }
  const staffAllow = {
    ViewChannel: true,
    SendMessages: true,
    EmbedLinks: true,
    AttachFiles: true,
    ReadMessageHistory: true,
    ManageThreads: true,
  };
  for (const roleId of restricted) {
    await channel.permissionOverwrites.edit(roleId, staffAllow).catch(() => {});
  }

  row.ticket_type = 'report_staff';
  if (row.notice_message_id) {
    const notice = await channel.messages?.fetch?.(row.notice_message_id).catch(() => null);
    if (notice?.edit) {
      await notice.edit({ components: ticketComponents(row, { disabled: false, claimedBy: row.claimed_by }) }).catch(() => {});
    }
  }
  await channel.send({
    content: '⚠️ This report is about a staff member. Only **Head Moderator+**, **Admin+** and the **Owner** can view this ticket now.',
    allowedMentions: { parse: [] },
  }).catch(() => {});
  await interaction.editReply({
    content: 'This report is now hidden from lower staff. Only Head Moderator+, Admin+ and Owner can see it.',
  }).catch(() => {});
  return true;
}

/** Dropdown, button and modal handler for the ticket center. Returns true when handled. */
export async function handleTicketCenterComponent(interaction) {
  const id = interaction.customId || '';
  if (!id.startsWith(`${PREFIX}:`)) return false;
  if (!interaction.guild) return false;
  try {
    if (interaction.isStringSelectMenu?.() && id === `${PREFIX}:create`) {
      return await handleCreateSelect(interaction);
    }
    if (interaction.isButton?.()) {
      if (id.startsWith(`${PREFIX}:claim:`)) return await handleClaim(interaction, parseCustomChannelId(id));
      if (id.startsWith(`${PREFIX}:close:`)) return await handleClose(interaction, parseCustomChannelId(id));
      if (id.startsWith(`${PREFIX}:closereason:`)) return await showCloseReasonModal(interaction, parseCustomChannelId(id));
      if (id.startsWith(`${PREFIX}:staffreport:`)) return await handleStaffReport(interaction, parseCustomChannelId(id));
      return false;
    }
    if (interaction.isModalSubmit?.() && id.startsWith(`${PREFIX}:closereason:`)) {
      return await submitCloseReason(interaction, parseCustomChannelId(id));
    }
    return false;
  } catch (error) {
    log.error('ticket center component failed', error);
    try {
      const content = `Ticket action failed: ${error?.message || 'Discord rejected the change.'}`;
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content }).catch(() => {});
      } else {
        await interaction.reply({ content, flags: EPH }).catch(() => {});
      }
    } catch { /* ignore */ }
    return true;
  }
}
