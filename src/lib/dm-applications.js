/**
 * DM-based applications for The Radcat Pirates: Staff, Giveaway Claim and Crew.
 *
 * How it works:
 *   - A panel in #applications (and a crew panel in #crew-apply) holds buttons.
 *     No slash command is added, so the 100-command limit stays untouched.
 *   - A button opens a DM conversation. The bot sends each question in the DM,
 *     one at a time, and waits for the answer as a normal DM message.
 *   - When the last question is answered, the bot posts the application in the
 *     private review channel with 4 buttons: Accept, Decline, Accept with Reason
 *     and Decline with Reason.
 *   - A decision edits the review post, DMs the applicant the result and, for
 *     staff and crew applications, gives the matching role.
 */
import {
  ActionRowBuilder,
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

const log = logger.child('dm-applications');
const PREFIX = 'dmapp';
const EPH = MessageFlags.Ephemeral;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_FILE_BYTES = 24 * 1024 * 1024;

/** Server setup for DM applications. Channel and role IDs are real Discord IDs. */
export const DM_APPLICATION_GUILDS = {
  '1543588285841022976': {
    review: {
      staff: '1586057160784220341', // 📝┃staff-applications (High Staff / Owner)
      giveaway: '1586390253835526154', // 🎉┃giveaway-claims (Staff + Event Manager)
      crew: '1586057160784220341', // 📝┃staff-applications (High Staff / Owner)
    },
    crewRoleId: '1586390255114788904', // ⚓┃Crew
    panels: [
      { key: 'main', kind: 'main', channelId: '1586390252149415958' }, // 『📋』・applications
      { key: 'crew', kind: 'crew', channelId: '1586362638265487510' }, // 『⚓』・crew-apply
    ],
  },
  '1543699030687617214': { // KIZ JR GAMING HUB (adapted: MOD / CO OWNER / OWNER + Support Staff)
    review: {
      staff: '1586477051106435136', // 📝┃staff-applications
      giveaway: '1586477052754923645', // 🎉┃giveaway-claims
      crew: '1586477051106435136', // 📝┃staff-applications
    },
    crewRoleId: '1586477039987331205', // Crew
    reviewKeywords: {
      staff: ['support staff', 'mod', 'co owner', 'owner'],
      giveaway: ['support staff', 'mod', 'co owner', 'owner', 'event manager', 'partnership manager', 'middleman'],
      crew: ['support staff', 'mod', 'co owner', 'owner'],
    },
    panels: [
      { key: 'main', kind: 'main', channelId: '1586477044454133891' }, // 『📝』applications
      { key: 'crew', kind: 'crew', channelId: '1586477046702538752' }, // 『⚓』・crew-apply
    ],
  },
};

/* ------------------------------------------------------------ definitions */

export const APPLICATIONS = {
  staff: {
    label: 'Staff Application',
    short: 'Staff',
    emoji: '🛡️',
    color: 0x3498db,
    buttonLabel: 'Staff Application',
    style: ButtonStyle.Primary,
    reviewTitle: 'Staff Application',
    intro: 'Apply to join the staff team of **{server}**. In question 1, pick one role: Support Staff, Event Manager, Partnership Manager or Middleman.',
    questions: [
      '🎯 Which staff role are you applying for? (Support Staff / Event Manager / Partnership Manager / Middleman)',
      '🎮 What is your Discord username and Roblox username?',
      '🌍 How old are you and what is your timezone?',
      '⏰ How many hours per day can you stay active on the server?',
      '💼 Do you have any previous Discord staff, event hosting, or middleman experience? (Explain)',
      '🌟 Why should we pick you over other applicants?',
      '🤬 How would you handle a member who is spamming or being toxic in chat?',
      '🚨 What would you do if someone reports a trade scammer or exploiter with proof?',
      '⚠️ Have you ever been warned, kicked, or banned from this server before?',
      '⚖️ (Middleman only) Do you have trade vouches/proofs? If applying for another role, write N/A.',
    ],
  },
  giveaway: {
    label: 'Giveaway Claim',
    short: 'Giveaway Claim',
    emoji: '🎉',
    color: 0xe67e22,
    buttonLabel: 'Giveaway Claim',
    style: ButtonStyle.Success,
    reviewTitle: 'Giveaway Claim',
    intro: 'Use this to verify a giveaway win and claim your Blox Fruits prize safely.',
    questions: [
      '🎁 Which giveaway did you win? (Name / prize of the giveaway)',
      '🆔 What is your exact Discord username and User ID?',
      '🎮 What is your exact Roblox username (and display name)?',
      '🌊 What sea are you currently in? (1st / 2nd / 3rd Sea)',
      '📅 What date and time did the giveaway end?',
      '👑 Who hosted the giveaway?',
      '🎒 Do you have storage space / level requirements ready to receive the prize? (Yes / No)',
      "🔗 Can you join the host's private server or add them on Roblox? (Yes / No)",
      '🕒 When are you available to claim your prize? (Include your timezone)',
      { text: '📸 Please upload a screenshot of the giveaway win message as proof.', image: true },
    ],
  },
  crew: {
    label: 'Crew Application',
    short: 'Crew',
    emoji: '⚓',
    color: 0x1abc9c,
    buttonLabel: 'Crew Application',
    style: ButtonStyle.Secondary,
    reviewTitle: 'Crew Application (3M+ Bounty)',
    intro: 'Apply to join the official Blox Fruits crew of **{server}**. You need **3M+ Bounty**.',
    questions: [
      '🎮 What is your exact Roblox username?',
      { text: '💰 What is your current Bounty / Honor? (Must be 3M+ — upload a screenshot as proof)', screenshot: true },
      '🌊 What is your current Level and Sea? (1st / 2nd / 3rd Sea)',
      '🍎 What is your main Fruit, Fighting Style, and PvP build?',
      '📱 What device do you play on? (PC / Mobile / Console)',
    ],
  },
};

const ORDER = ['staff', 'giveaway', 'crew'];

/** Review permissions by application type (role name keywords, lower case). */
const HIGH_STAFF = [
  'founder', 'co-founder', 'community manager', 'deputy community manager',
  'head administrator', 'administrator', 'junior administrator', 'head moderator',
  'support staff',
];
const REVIEW_ROLES = {
  staff: HIGH_STAFF,
  giveaway: [...HIGH_STAFF, 'senior moderator', 'moderator', 'trial moderator', 'support staff', 'event manager', 'partnership manager', 'middleman'],
  crew: [...HIGH_STAFF, 'senior moderator', 'moderator'],
};

/* ------------------------------------------------------------- database */

export function ensureApplicationTable() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS dm_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress',
      step INTEGER NOT NULL DEFAULT 0,
      answers TEXT NOT NULL DEFAULT '[]',
      review_channel_id TEXT,
      review_message_id TEXT,
      reviewer_id TEXT,
      reason TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_dm_applications_user ON dm_applications (user_id, status);
    CREATE INDEX IF NOT EXISTS idx_dm_applications_guild ON dm_applications (guild_id, status);
  `);
}

export function parseApplicationAnswers(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

export function getInProgressApplication(userId) {
  ensureApplicationTable();
  return getDb().prepare("SELECT * FROM dm_applications WHERE user_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1").get(userId);
}

export function getApplicationById(id) {
  ensureApplicationTable();
  return getDb().prepare('SELECT * FROM dm_applications WHERE id=?').get(id);
}

/* ------------------------------------------------------------- helpers */

function normalizeName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function sanitize(text) {
  return String(text || '')
    .replaceAll('@everyone', '@\u200beveryone')
    .replaceAll('@here', '@\u200bhere')
    .replace(/<@[!&]?\d+>/g, (match) => `<@\u200b${match.slice(2).replace(/^[!&]/, '')}>`);
}

function memberRoleIds(member) {
  const roles = member?.roles;
  if (!roles) return [];
  if (roles.cache) return [...roles.cache.keys()];
  if (Array.isArray(roles)) return roles;
  return [];
}

function canManage(member) {
  const perms = member?.permissions;
  if (!perms?.has) return false;
  return Boolean(perms.has(PermissionFlagsBits.Administrator) || perms.has(PermissionFlagsBits.ManageGuild));
}

/** True when the member may accept or deny this application type. */
export function canReviewApplication(guild, member, type) {
  if (!guild || !member) return false;
  if (canManage(member)) return true;
  const guildCfg = guildConfig(guild.id);
  const keywords = guildCfg?.reviewKeywords?.[type] || REVIEW_ROLES[type] || HIGH_STAFF;
  const roleIds = memberRoleIds(member);
  return roleIds.some((roleId) => {
    const role = guild.roles?.cache?.get?.(roleId);
    if (!role) return false;
    const name = normalizeName(role.name);
    return keywords.some((keyword) => name.includes(keyword));
  });
}

/** Match the staff role from the question 1 answer (Support Staff, Event Manager, ...). */
export function staffRoleFromAnswer(guild, answer) {
  const wanted = [
    ['middleman', 'middleman'],
    ['event', 'event manager'],
    ['partner', 'partnership manager'],
    ['support', 'support staff'],
  ];
  const text = normalizeName(answer);
  if (!text) return null;
  for (const [keyword, roleName] of wanted) {
    if (!text.includes(keyword)) continue;
    const role = [...(guild?.roles?.cache?.values?.() || [])].find((entry) => normalizeName(entry.name).includes(roleName));
    if (role) return role;
  }
  return null;
}

function guildConfig(guildId) {
  return DM_APPLICATION_GUILDS[guildId] || null;
}

/* --------------------------------------------------------------- panels */

/** Main applications panel in #applications: dark card, one select menu, no buttons. */
export const MAIN_PANEL_COLOR = 0x2b2d31;
export const MAIN_PANEL_TITLE = 'Applications Center';
export const MAIN_PANEL_DESCRIPTION = [
  'Need to join the staff team, claim a giveaway prize, or apply for our 3M+ Bounty crew? Pick an application type from the dropdown below and our bot will **DM you the questions** one by one.',
  '',
  '**Before you apply**',
  "▸ Keep your **DMs open** so the bot can message you",
  "▸ One application at a time — please don't ping staff",
  '▸ Have screenshots ready for **Crew (3M+)** or **Giveaway Claim**',
  '',
  'Thanks for applying — our team will review it soon.',
].join('\n');
export const MAIN_PANEL_FOOTER = 'Answers are private and go only to the review team.';
export const MAIN_PANEL_IMAGE = 'https://raw.githubusercontent.com/maazkhan0497/syntaxbot/main/assets/applications/application-banner.png';
export const MAIN_PANEL_PLACEHOLDER = 'Choose an application type...';
export const APPLICATION_SELECT_OPTIONS = [
  { label: 'Staff Application', value: 'staff', emoji: '🛡️', description: 'Apply for Support, Event, Partnership, or Middleman' },
  { label: 'Giveaway Claim', value: 'giveaway', emoji: '🎉', description: 'Verify your win and claim your Blox Fruits prize' },
  { label: 'Crew Application', value: 'crew', emoji: '⚓', description: 'Join our official 3M+ Bounty Blox Fruits crew' },
];

function panelEmbed(kind, serverName = 'The Radcat Pirates') {
  if (kind === 'crew') {
    return new EmbedBuilder()
      .setColor(APPLICATIONS.crew.color)
      .setTitle('⚓ Crew Application — 3M+ Bounty')
      .setDescription([
        `Want to join the official Blox Fruits crew of **${serverName}**?`,
        '',
        'Click **Crew Application** below. The bot sends 5 questions to your **DMs**, one by one.',
        'You need **3M+ Bounty** and a screenshot as proof.',
        '',
        '> 📩 Make sure your DMs are open: Server Settings → Privacy Settings → Direct Messages.',
      ].join('\n'))
      .setFooter({ text: 'Answers go only to the Owner and staff team' });
  }
  return new EmbedBuilder()
    .setColor(MAIN_PANEL_COLOR)
    .setTitle(MAIN_PANEL_TITLE)
    .setDescription(MAIN_PANEL_DESCRIPTION)
    .setImage(MAIN_PANEL_IMAGE)
    .setFooter({ text: MAIN_PANEL_FOOTER })
    .setTimestamp();
}

/** Message payload for an applications panel. `kind` is 'main' or 'crew'. */
export function applicationPanelPayload(kind = 'main', serverName = 'The Radcat Pirates') {
  if (kind === 'crew') {
    const buttons = ['crew'].map((type) => {
      const def = APPLICATIONS[type];
      return new ButtonBuilder()
        .setCustomId(`${PREFIX}:start:${type}`)
        .setLabel(def.buttonLabel)
        .setEmoji(def.emoji)
        .setStyle(def.style);
    });
    return {
      embeds: [panelEmbed('crew', serverName)],
      components: [new ActionRowBuilder().addComponents(buttons)],
      allowedMentions: { parse: [] },
    };
  }
  const select = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}:select`)
    .setPlaceholder(MAIN_PANEL_PLACEHOLDER)
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(APPLICATION_SELECT_OPTIONS);
  return {
    embeds: [panelEmbed('main')],
    components: [new ActionRowBuilder().addComponents(select)],
    allowedMentions: { parse: [] },
  };
}

/**
 * Keep the application panels posted (run once when the bot is ready).
 * A meta flag stores each posted message id, so a restart does not post again;
 * a deleted panel is posted back.
 */
export async function ensureApplicationPanels(client) {
  for (const [guildId, cfg] of Object.entries(DM_APPLICATION_GUILDS)) {
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) continue;
    ensureApplicationTable();
    for (const panel of cfg.panels) {
      const metaKey = panel.kind === 'main'
        ? `${PREFIX}_panel:${guildId}:${panel.key}:v2`
        : `${PREFIX}_panel:${guildId}:${panel.key}`;
      try {
        const channel = await guild.channels.fetch(panel.channelId).catch(() => null);
        if (!channel?.isTextBased?.()) {
          log.warn(`applications panel channel ${panel.channelId} not found in ${guild.name}`);
          continue;
        }
        const saved = getMeta(metaKey);
        if (saved) {
          const existing = await channel.messages.fetch(saved).catch(() => null);
          if (existing) continue;
        }
        const sent = await channel.send(applicationPanelPayload(panel.kind, guild.name));
        setMeta(metaKey, sent.id);
        log.info(`applications panel (${panel.kind}) posted in #${channel.name} (${channel.id})`);
      } catch (error) {
        log.warn(`could not post applications panel (${panel.kind}) in ${guildId}: ${error.message}`);
      }
    }
  }
}

/* ----------------------------------------------------------- DM messages */

function cancelRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:cancel`)
      .setLabel('Cancel application')
      .setEmoji('✖️')
      .setStyle(ButtonStyle.Danger),
  );
}

function introPayload(def, guildName) {
  const count = def.questions.length;
  const embed = new EmbedBuilder()
    .setColor(def.color)
    .setTitle(`${def.emoji} ${def.label}`)
    .setDescription([
      def.intro.replaceAll('{server}', guildName || 'The Radcat Pirates'),
      '',
      `There are **${count} questions**. I send them here in your DMs, one by one.`,
      'Type your answer and send it. Type `cancel` or press **Cancel application** to stop.',
    ].join('\n'))
    .setFooter({ text: 'Your answers go only to the staff review team' });
  return { embeds: [embed], allowedMentions: { parse: [] } };
}

function questionPayload(def, step) {
  const question = def.questions[step];
  const text = typeof question === 'string' ? question : question.text;
  const image = typeof question === 'object' && question.image;
  const screenshot = typeof question === 'object' && question.screenshot;
  const hint = image
    ? '\n\n📎 Upload the screenshot in this DM as an image file.'
    : screenshot
      ? '\n\n📎 You can add a screenshot in this DM with your answer.'
      : '';
  const embed = new EmbedBuilder()
    .setColor(def.color)
    .setTitle(`${def.emoji} ${def.label} — Question ${step + 1} of ${def.questions.length}`)
    .setDescription(`${text}${hint}`)
    .setFooter({ text: 'Type your answer in this DM · Press Cancel to stop' });
  return { embeds: [embed], components: [cancelRow()], allowedMentions: { parse: [] } };
}

async function sendQuestion(dmChannel, def, step) {
  return dmChannel.send(questionPayload(def, step));
}

function isImageAttachment(attachment) {
  const type = String(attachment?.contentType || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|heic)$/i.test(String(attachment?.name || ''));
}

function collectImages(attachments) {
  const list = attachments?.values ? [...attachments.values()] : Array.isArray(attachments) ? attachments : [];
  return list
    .filter(isImageAttachment)
    .filter((item) => !item.size || item.size <= MAX_FILE_BYTES)
    .slice(0, 4)
    .map((item) => ({
      url: item.url || item.proxyURL,
      name: item.name || 'screenshot.png',
      contentType: item.contentType || 'image/png',
      size: item.size || 0,
    }))
    .filter((item) => Boolean(item.url));
}

/** Handle a DM message from a member who has an application in progress. */
export async function handleApplicationDmMessage(message) {
  if (!message || message.author?.bot || message.system) return false;
  const isDm = message.channel?.type === ChannelType.DM || message.channel?.isDMBased?.();
  if (!isDm) return false;
  const row = getInProgressApplication(message.author.id);
  if (!row) return false;
  const def = APPLICATIONS[row.type];
  if (!def) return false;

  const text = String(message.content || '').trim();
  const lower = text.toLowerCase();
  if (lower === 'cancel' || lower === 'stop') {
    await cancelApplication(message.channel, row, def);
    return true;
  }

  const step = Math.min(row.step, def.questions.length - 1);
  const question = def.questions[step];
  const imageNeeded = typeof question === 'object' && Boolean(question.image);
  const images = collectImages(message.attachments);

  if (imageNeeded && images.length === 0) {
    await message.channel.send({
      content: '📎 Please upload a screenshot (an image file) for this question. You can also add text with it.',
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }
  if (!text && images.length === 0) {
    await message.channel.send({
      content: 'Please type an answer for the question above.',
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  const answers = parseApplicationAnswers(row.answers);
  answers[step] = {
    q: typeof question === 'string' ? question : question.text,
    a: text.slice(0, 1000),
    attachments: images,
  };
  const nextStep = step + 1;
  const now = nowSeconds();

  if (nextStep < def.questions.length) {
    getDb().prepare('UPDATE dm_applications SET answers=?, step=?, updated_at=? WHERE id=?')
      .run(JSON.stringify(answers), nextStep, now, row.id);
    await sendQuestion(message.channel, def, nextStep).catch((error) => {
      log.warn(`could not send question ${nextStep + 1} of application #${row.id}: ${error.message}`);
    });
    return true;
  }

  getDb().prepare("UPDATE dm_applications SET answers=?, step=?, status='pending', updated_at=?, completed_at=? WHERE id=?")
    .run(JSON.stringify(answers), nextStep, now, now, row.id);
  const app = getApplicationById(row.id);
  const posted = await postReview(message.client, app, def, message.author);
  if (posted) {
    await message.channel.send({
      content: `✅ Thank you! Your **${def.label}** (#${app.id}) was sent to the staff team for review. I will DM you the result here.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
  } else {
    await message.channel.send({
      content: `⚠️ I saved your **${def.label}** (#${app.id}), but I could not send it to the staff channel. Please tell a staff member.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
  }
  return true;
}

async function cancelApplication(channel, row, def) {
  getDb().prepare("UPDATE dm_applications SET status='cancelled', updated_at=? WHERE id=?").run(nowSeconds(), row.id);
  await channel.send({
    content: `❌ Your **${def.label}** (#${row.id}) was cancelled. You can start a new one from the server any time.`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
}

/* ---------------------------------------------------------- review post */

function extFor(attachment) {
  const type = String(attachment?.contentType || '').toLowerCase();
  if (type === 'image/jpeg' || type === 'image/jpg') return 'jpg';
  if (type === 'image/png') return 'png';
  if (type === 'image/gif') return 'gif';
  if (type === 'image/webp') return 'webp';
  const ext = /\.([a-z0-9]+)$/i.exec(String(attachment?.name || ''))?.[1];
  return ext ? ext.toLowerCase() : 'png';
}

async function downloadAttachment(attachment) {
  try {
    const response = await fetch(attachment.url);
    if (!response.ok) return null;
    const type = String(response.headers.get('content-type') || attachment.contentType || '').toLowerCase();
    if (type && !type.startsWith('image/')) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > MAX_FILE_BYTES) return null;
    return buffer;
  } catch {
    return null;
  }
}

function answerValue(answer) {
  const lines = [];
  const text = sanitize(answer?.a || '').slice(0, 700);
  if (text) lines.push(text);
  for (const attachment of answer?.attachments || []) {
    lines.push(attachment.proofName ? `📎 [Screenshot](attachment://${attachment.proofName})` : `📎 [Screenshot](${attachment.url})`);
  }
  const value = lines.join('\n') || '—';
  return value.length > 1024 ? `${value.slice(0, 1023)}…` : value;
}

function buildReviewEmbed(app, def, extra = {}) {
  const answers = parseApplicationAnswers(app.answers);
  const accepted = extra.accepted;
  const embed = new EmbedBuilder()
    .setColor(accepted === true ? 0x2ecc71 : accepted === false ? 0xe74c3c : def.color)
    .setTitle(`${def.emoji} ${def.reviewTitle} #${app.id}`);
  const lines = [
    `**Applicant:** <@${app.user_id}>`,
    `**Type:** ${def.label}`,
    `**Submitted:** <t:${app.completed_at || app.created_at}:f>`,
  ];
  if (extra.reviewerId) lines.push(`**Decision:** ${accepted ? '✅ Accepted' : '❌ Declined'} by <@${extra.reviewerId}>`);
  if (extra.roleNote) lines.push(extra.roleNote);
  if (extra.reason) lines.push(`**Reason:** ${sanitize(extra.reason).slice(0, 500)}`);
  embed.setDescription(lines.join('\n'));
  answers.forEach((answer, index) => {
    const question = def.questions[index];
    const name = (typeof question === 'string' ? question : question?.text) || answer?.q || `Question ${index + 1}`;
    embed.addFields({ name: name.slice(0, 256), value: answerValue(answer), inline: false });
  });
  if (extra.reviewerId) {
    embed.addFields(
      { name: 'Status', value: accepted ? '✅ Accepted' : '❌ Declined', inline: true },
      { name: 'Reviewed By', value: `<@${extra.reviewerId}>`, inline: true },
    );
    if (extra.reason) {
      embed.addFields({ name: 'Reason', value: sanitize(extra.reason).slice(0, 500), inline: false });
    }
  }
  const firstProof = answers.flatMap((answer) => answer?.attachments || []).find((item) => item.proofName);
  if (firstProof) embed.setImage(`attachment://${firstProof.proofName}`);
  embed.setFooter({ text: extra.reviewerId ? 'Decision saved' : 'Use the buttons to accept or decline · answers are private' });
  return embed;
}

function reviewRow(appId, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}:accept:${appId}`).setLabel('Accept').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`${PREFIX}:decline:${appId}`).setLabel('Decline').setEmoji('❌').setStyle(ButtonStyle.Danger).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`${PREFIX}:acceptreason:${appId}`).setLabel('Accept with Reason').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`${PREFIX}:declinereason:${appId}`).setLabel('Decline with Reason').setEmoji('❌').setStyle(ButtonStyle.Danger).setDisabled(disabled),
  );
}

async function postReview(client, app, def, author) {
  const cfg = guildConfig(app.guild_id);
  const channelId = cfg?.review?.[app.type] || cfg?.review?.staff;
  if (!channelId) {
    log.warn(`no review channel set for application #${app.id} (${app.type}) in ${app.guild_id}`);
    return null;
  }
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased?.()) {
    log.warn(`review channel ${channelId} is not available for application #${app.id}`);
    return null;
  }

  // Keep the proofs: re-upload the screenshots so expiring Discord links do not break the review.
  const answers = parseApplicationAnswers(app.answers);
  const files = [];
  let totalBytes = 0;
  for (const answer of answers) {
    for (const attachment of answer.attachments || []) {
      if (totalBytes >= MAX_TOTAL_FILE_BYTES || files.length >= 10) break;
      const buffer = await downloadAttachment(attachment);
      if (!buffer) continue;
      totalBytes += buffer.length;
      const proofName = `proof-${app.id}-${files.length + 1}.${extFor(attachment)}`;
      files.push({ attachment: buffer, name: proofName });
      attachment.proofName = proofName;
    }
  }
  if (files.length) {
    getDb().prepare('UPDATE dm_applications SET answers=? WHERE id=?').run(JSON.stringify(answers), app.id);
  }

  const authorName = author?.username ? ` (${author.username})` : '';
  const embed = buildReviewEmbed({ ...app, answers: JSON.stringify(answers) }, def);
  if (authorName) embed.setDescription(`${embed.data.description}\n**Discord name:** ${sanitize(authorName.trim())}`);
  const sent = await channel.send({
    embeds: [embed],
    components: [reviewRow(app.id)],
    files,
    allowedMentions: { parse: [] },
  }).catch((error) => {
    log.warn(`could not post review for application #${app.id}: ${error.message}`);
    return null;
  });
  if (!sent) return null;
  getDb().prepare('UPDATE dm_applications SET review_channel_id=?, review_message_id=?, updated_at=? WHERE id=?')
    .run(channel.id, sent.id, nowSeconds(), app.id);
  return sent;
}

/* ---------------------------------------------------- start / cancel / decide */

async function startApplication(interaction, type) {
  const def = APPLICATIONS[type];
  if (!def) return false;
  const guild = interaction.guild;
  if (!guild) return false;

  await interaction.deferReply({ flags: EPH }).catch(() => {});

  const existing = getInProgressApplication(interaction.user.id);
  if (existing) {
    const other = APPLICATIONS[existing.type];
    const step = Math.min(existing.step, other.questions.length - 1);
    const dm = await interaction.user.createDM().catch(() => null);
    if (dm) await sendQuestion(dm, other, step).catch(() => {});
    await interaction.editReply({
      content: `You already have a **${other.label}** in progress (question ${step + 1} of ${other.questions.length}). I sent it to your DMs again. Finish it there, or send \`cancel\` in the DM to stop it.`,
    }).catch(() => {});
    return true;
  }

  const dm = await interaction.user.createDM().catch(() => null);
  if (!dm) {
    await interaction.editReply({ content: 'I could not open a DM with you. Turn on direct messages in your privacy settings and try again.' }).catch(() => {});
    return true;
  }

  const now = nowSeconds();
  const info = getDb().prepare(
    'INSERT INTO dm_applications (guild_id, user_id, type, status, step, answers, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
  ).run(guild.id, interaction.user.id, type, 'in_progress', 0, '[]', now, now);
  const app = getApplicationById(info.lastInsertRowid);
  try {
    await dm.send(introPayload(def, guild.name));
    await sendQuestion(dm, def, 0);
  } catch (error) {
    log.warn(`could not start ${type} application for ${interaction.user.id}: ${error.message}`);
    getDb().prepare('DELETE FROM dm_applications WHERE id=?').run(app.id);
    await interaction.editReply({ content: 'I could not send a DM to you. Turn on direct messages from server members and try again.' }).catch(() => {});
    return true;
  }
  await interaction.editReply({
    content: `📩 I sent the **${def.label}** to your DMs. Answer the questions there, one by one.`,
  }).catch(() => {});
  return true;
}

async function cancelFromButton(interaction) {
  const row = getInProgressApplication(interaction.user.id);
  if (!row) {
    await interaction.reply({ content: 'You have no application in progress.', flags: EPH }).catch(() => {});
    return true;
  }
  const def = APPLICATIONS[row.type];
  getDb().prepare("UPDATE dm_applications SET status='cancelled', updated_at=? WHERE id=?").run(nowSeconds(), row.id);
  await interaction.update({ components: [] }).catch(() => {});
  await interaction.user.send({
    content: `❌ Your **${def.label}** (#${row.id}) was cancelled. You can start a new one from the server any time.`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}

function acceptedDmContent(app, def, answers, role, reason = '') {
  const reasonLine = reason ? `**Reason:** ${sanitize(reason).slice(0, 400)}` : '';
  if (app.type === 'giveaway') {
    const giveaway = sanitize(answers[0]?.a || '').slice(0, 200) || 'your giveaway';
    const host = sanitize(answers[5]?.a || '').slice(0, 100) || 'the host';
    return [
      `🎉 **Congratulations!** Your **Giveaway Claim** (#${app.id}) was accepted.`,
      `🎁 Giveaway: **${giveaway}**`,
      `👑 Host: **${host}**`,
      '',
      '**To claim your prize:** join the host\'s private server or add the host on Roblox, then meet the host at the time you gave us.',
      'If you need help, message a staff member in the server.',
      reasonLine,
    ].filter(Boolean).join('\n');
  }
  if (app.type === 'crew') {
    return [
      `🎉 **Congratulations!** Your **Crew Application** (#${app.id}) was accepted.`,
      role ? `You now have the **${role.name.replace(/^[^A-Za-z0-9]+/, '')}** role in the server. Welcome aboard! ⚓` : 'The staff team will add your Crew role soon. Welcome aboard! ⚓',
      reasonLine,
    ].filter(Boolean).join('\n');
  }
  const choice = sanitize(answers[0]?.a || '').trim().slice(0, 80);
  return [
    `🎉 **Congratulations!** Your **Staff Application** (#${app.id}) was accepted${role ? ` for **${role.name.replace(/^[^A-Za-z0-9]+/, '')}**` : choice ? ` for **${choice}**` : ''}.`,
    'The staff team will contact you soon. Welcome to the team!',
    reasonLine,
  ].filter(Boolean).join('\n');
}

async function applyDecision(client, guild, app, def, reviewerId, accepted, reason = '') {
  const cfg = guildConfig(app.guild_id);
  const answers = parseApplicationAnswers(app.answers);
  const now = nowSeconds();
  const status = accepted ? 'accepted' : 'denied';
  getDb().prepare('UPDATE dm_applications SET status=?, reviewer_id=?, reason=?, updated_at=? WHERE id=?')
    .run(status, reviewerId, reason || null, now, app.id);

  // Roles: crew role for accepted crew, matching staff role for accepted staff.
  let roleNote = '';
  let role = null;
  let dmUser = await client.users.fetch(app.user_id).catch(() => null);
  let member = null;
  if (accepted && (app.type === 'crew' || app.type === 'staff')) {
    member = await guild.members.fetch(app.user_id).catch(() => null);
    if (!dmUser && member?.user) dmUser = member.user;
    if (app.type === 'crew') {
      role = guild.roles.cache.get(cfg?.crewRoleId) || null;
      if (!role) roleNote = '⚠️ Crew role not found; assign it manually.';
    } else {
      role = staffRoleFromAnswer(guild, answers[0]?.a);
      if (!role) roleNote = '⚠️ No staff role matched the question 1 answer; assign it manually.';
    }
    if (role && member) {
      const added = await member.roles.add(role, `Application #${app.id} accepted`).then(() => true).catch((error) => {
        log.warn(`could not assign role ${role.id} to ${app.user_id}: ${error.message}`);
        return false;
      });
      if (added) roleNote = `🪪 Role assigned: **${role.name.replace(/^[^A-Za-z0-9]+/, '')}**`;
      else roleNote = `⚠️ Could not assign the role **${role.name.replace(/^[^A-Za-z0-9]+/, '')}**; assign it manually.`;
    } else if (role && !member) {
      roleNote = '⚠️ Applicant is no longer in the server; no role was assigned.';
    }
  }
  if (!dmUser && !member) dmUser = await client.users.fetch(app.user_id).catch(() => null);

  // Update the review post: decision line, colour and disabled buttons.
  let edited = false;
  const channelId = app.review_channel_id || cfg?.review?.[app.type];
  const messageId = app.review_message_id;
  if (channelId && messageId) {
    const channel = await guild.channels.fetch(channelId).catch(() => null)
      || await client.channels.fetch(channelId).catch(() => null);
    const message = channel?.messages?.fetch
      ? await channel.messages.fetch(messageId).catch(() => null)
      : null;
    if (message) {
      const updated = getApplicationById(app.id);
      const embed = buildReviewEmbed(updated, def, { reviewerId, accepted, roleNote, reason });
      edited = await message.edit({ embeds: [embed], components: [reviewRow(app.id, true)], allowedMentions: { parse: [] } })
        .then(() => true)
        .catch((error) => {
          log.warn(`could not edit review post for application #${app.id}: ${error.message}`);
          return false;
        });
    }
  }

  // DM the applicant the result.
  let dmNote = '';
  if (dmUser) {
    const content = accepted
      ? acceptedDmContent(app, def, answers, role, reason)
      : `❌ Your **${def.label}** (#${app.id}) was declined.${reason ? `\n**Reason:** ${sanitize(reason).slice(0, 400)}` : ''}\nYou can try again later.`;
    const sent = await dmUser.send({ content, allowedMentions: { parse: [] } }).then(() => true).catch(() => false);
    dmNote = sent ? 'The applicant was notified in DMs.' : '⚠️ I could not send a DM to the applicant (DMs closed).';
  } else {
    dmNote = '⚠️ I could not find the applicant to send a DM.';
  }
  if (!edited) roleNote = roleNote || '⚠️ I could not update the review post; edit it by hand.';
  return { roleNote, dmNote };
}

async function decideApplication(interaction, customId, accepted) {
  const appId = Number(customId.split(':')[2]);
  if (!Number.isFinite(appId)) return false;
  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({ content: 'Decide applications inside the server.', flags: EPH }).catch(() => {});
    return true;
  }
  const app = getApplicationById(appId);
  if (!app || app.guild_id !== guild.id) {
    await interaction.reply({ content: 'That application no longer exists.', flags: EPH }).catch(() => {});
    return true;
  }
  const def = APPLICATIONS[app.type];
  if (!def) return false;
  if (!canReviewApplication(guild, interaction.member, app.type)) {
    await interaction.reply({ content: 'Only the review team can decide applications.', flags: EPH }).catch(() => {});
    return true;
  }
  if (app.status !== 'pending') {
    await interaction.reply({ content: `This application is already ${app.status}.`, flags: EPH }).catch(() => {});
    return true;
  }
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  const result = await applyDecision(interaction.client, guild, app, def, interaction.user.id, accepted);
  await interaction.editReply({
    content: `Application #${appId} ${accepted ? 'accepted' : 'declined'}. ${[result.roleNote, result.dmNote].filter(Boolean).join(' ')}`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}

async function openReasonModal(interaction, customId, accepted) {
  const appId = Number(customId.split(':')[2]);
  if (!Number.isFinite(appId)) return false;
  const guild = interaction.guild;
  if (!guild) return false;
  const app = getApplicationById(appId);
  if (!app || app.guild_id !== guild.id) {
    await interaction.reply({ content: 'That application no longer exists.', flags: EPH }).catch(() => {});
    return true;
  }
  const def = APPLICATIONS[app.type];
  if (!def) return false;
  if (!canReviewApplication(guild, interaction.member, app.type)) {
    await interaction.reply({ content: 'Only the review team can decide applications.', flags: EPH }).catch(() => {});
    return true;
  }
  if (app.status !== 'pending') {
    await interaction.reply({ content: `This application is already ${app.status}.`, flags: EPH }).catch(() => {});
    return true;
  }
  const modal = new ModalBuilder()
    .setCustomId(`${PREFIX}:${accepted ? 'acceptreason' : 'declinereason'}:${appId}`)
    .setTitle(`${accepted ? 'Accept' : 'Decline'} ${def.label} #${appId}`.slice(0, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('reason')
          .setLabel('Reason (sent to the applicant)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(400),
      ),
    );
  await interaction.showModal(modal).catch(() => {});
  return true;
}

async function openAcceptModal(interaction, customId) {
  return openReasonModal(interaction, customId, true);
}

async function openDenyModal(interaction, customId) {
  return openReasonModal(interaction, customId, false);
}

async function submitAccept(interaction, customId) {
  return submitReason(interaction, customId, true);
}

async function submitDeny(interaction, customId) {
  return submitReason(interaction, customId, false);
}

async function submitReason(interaction, customId, accepted) {
  const appId = Number(customId.split(':')[2]);
  if (!Number.isFinite(appId)) return false;
  const guild = interaction.guild;
  if (!guild) return false;
  const app = getApplicationById(appId);
  if (!app || app.guild_id !== guild.id) {
    await interaction.reply({ content: 'That application no longer exists.', flags: EPH }).catch(() => {});
    return true;
  }
  const def = APPLICATIONS[app.type];
  if (!def) return false;
  if (!canReviewApplication(guild, interaction.member, app.type)) {
    await interaction.reply({ content: 'Only the review team can decide applications.', flags: EPH }).catch(() => {});
    return true;
  }
  if (app.status !== 'pending') {
    await interaction.reply({ content: `This application is already ${app.status}.`, flags: EPH }).catch(() => {});
    return true;
  }
  let reason = '';
  try { reason = String(interaction.fields.getTextInputValue('reason') || '').trim().slice(0, 400); } catch { reason = ''; }
  if (!reason) {
    await interaction.reply({ content: 'Please give a reason.', flags: EPH }).catch(() => {});
    return true;
  }
  await interaction.deferReply({ flags: EPH }).catch(() => {});
  const result = await applyDecision(interaction.client, guild, app, def, interaction.user.id, accepted, reason);
  await interaction.editReply({
    content: `Application #${appId} ${accepted ? 'accepted' : 'declined'}. ${[result.roleNote, result.dmNote].filter(Boolean).join(' ')}`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}

/** Button and modal handler for DM applications. Returns true when handled. */
export async function handleDmApplicationComponent(interaction) {
  const id = interaction?.customId || '';
  if (!id.startsWith(`${PREFIX}:`)) return false;
  try {
    if (interaction.isStringSelectMenu?.() && id === `${PREFIX}:select`) {
      return await startApplication(interaction, interaction.values?.[0]);
    }
    if (interaction.isButton()) {
      if (id.startsWith(`${PREFIX}:start:`)) return await startApplication(interaction, id.split(':')[2]);
      if (id === `${PREFIX}:cancel`) return await cancelFromButton(interaction);
      const lower = id.toLowerCase();
      const isAccept = lower.includes('accept');
      const isDecline = lower.includes('decline') || lower.includes('deny');
      const isReason = lower.includes('reason');
      if (isAccept && isReason) return await openReasonModal(interaction, id, true);
      if (isDecline && isReason) return await openReasonModal(interaction, id, false);
      // Backward compat: old review posts use the 'deny' button/modal, which asks for a reason.
      if (id.toLowerCase().includes('deny')) return await openReasonModal(interaction, id, false);
      if (isAccept) return await decideApplication(interaction, id, true);
      if (isDecline) return await decideApplication(interaction, id, false);
    }
    if (interaction.isModalSubmit()) {
      const lower = id.toLowerCase();
      const isAccept = lower.includes('accept');
      if (isAccept && lower.includes('reason')) return await submitReason(interaction, id, true);
      if (lower.includes('reason')) return await submitReason(interaction, id, false);
      // backward compat: old deny modal without 'reason' in id
      return await submitReason(interaction, id, false);
    }
  } catch (error) {
    log.error('application component failed', error);
    try {
      const payload = { content: `Application action failed: ${error.message || 'Discord rejected the change.'}`, flags: EPH };
      if (interaction.deferred || interaction.replied) await interaction.editReply(payload).catch(() => {});
      else await interaction.reply(payload).catch(() => {});
    } catch { /* ignore */ }
    return true;
  }
  return false;
}
