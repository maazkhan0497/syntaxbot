/**
 * Carry lobbies, carrier setup and carrier applications.
 *
 * A member with the Free Carry role opens a lobby with `.host free|paid`, other
 * members press Join, and the host starts, kicks, bans, cancels or closes it.
 * The lobby shows the host's vouches, the slots bar and the player list. An
 * inactive lobby closes itself after 7 minutes.
 *
 * Text commands (any of the `,` `.` `?` prefixes):
 *   .host free|paid [type] [difficulty] [price/note]   open a lobby
 *   .lfg [difficulty]                                  free missions lobby
 *   .start                                             start your lobby
 *   .close                                             close your lobby
 *   .kick @user                                        remove a player
 *   .ban @user                                         ban a player from this lobby
 *   .carriersetup                                      create/link the Free Carry role
 *   .carrier                                           carrier application panel
 */
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits,
  StringSelectMenuBuilder,
} from 'discord.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';
import { countVouches } from './vouches.js';

const TTL_MS = 7 * 60 * 1000;
const MAX_SLOTS = 10;
const ANSWER_TIMEOUT_MS = 5 * 60 * 1000;
const REVIEW_TIMEOUT_MS = 15 * 60 * 1000;
const KEY = 'carry';
const log = logger.child('carry');

const DIFFICULTIES = {
  easy: { label: 'Easy', emoji: '🟢' },
  hard: { label: 'Hard', emoji: '🟠' },
  severe: { label: 'Severe', emoji: '🔴' },
  aberrant: { label: 'Aberrant', emoji: '🟣' },
  freedom: { label: 'Freedom', emoji: '🟡' },
};

const TYPES = {
  missions: { label: 'Missions', emoji: '🎯' },
  raids: { label: 'Raids', emoji: '🏰' },
  warbringer: { label: 'Warbringer', emoji: '☠️' },
  waves: { label: 'Waves', emoji: '🌊' },
};

const MODES = {
  free: { label: 'Free', emoji: '🆓' },
  paid: { label: 'Paid', emoji: '💰' },
};

const CARRIER_ROLE_NAME = 'free carry';

const APPLICATION_TYPES = {
  general: { label: 'General Carrier', emoji: '🧭' },
  raid: { label: 'Raid Carrier', emoji: '🏰' },
  warbringer: { label: 'Warbringer Carrier', emoji: '☠️' },
  wave: { label: 'Wave Carrier', emoji: '🌊' },
};

const APPLICATION_QUESTIONS = {
  general: [
    'What is your Roblox username?',
    'What is your Discord username?',
    'What is your current AOTR level?',
    'What is your current rank?',
    'What is your prestige level?',
    'What is your main build? (Strength, Support, Hybrid, etc.)',
    'How long have you been playing AOTR?',
    'How many hours can you dedicate to carrying members daily?',
    'Do you have previous experience as a carrier?',
    'Can you provide proof of your stats and previous carries?',
    'Which types of carries can you provide?',
    'Are you willing to follow the server’s carrier rules?',
  ],
  raid: [
    'How many raids have you successfully completed?',
    'Which raid difficulties can you carry?',
    'What is the highest raid difficulty you can consistently complete?',
    'Which raid maps can you carry?',
    'How many players can you carry simultaneously?',
    'Can you complete raids without dying?',
    'What is your average raid completion time?',
    'Which waves can you consistently clear?',
    'What is the highest wave you have successfully reached?',
    'Can you carry a full party through every wave?',
    'Can you provide proof of your raid completions?',
    'Are you capable of carrying players with weaker builds?',
  ],
  warbringer: [
    'Have you defeated Warbringer before?',
    'How many successful Warbringer completions do you have?',
    'What difficulty can you consistently complete?',
    'What is your average completion time?',
    'How many players can you carry in one run?',
    'Can you defeat Warbringer without assistance?',
    'What is your current build for Warbringer?',
    'Which waves or stages can you consistently complete?',
    'What is the highest wave/stage you have completed?',
    'Can you carry inexperienced players?',
    'Can you complete multiple consecutive runs?',
    'Can you provide proof of your Warbringer completions?',
  ],
  wave: [
    'Which wave-based missions can you carry?',
    'What is the highest wave you have completed?',
    'Which wave can you consistently reach?',
    'Which difficulty levels can you handle?',
    'How many players can you carry per run?',
    'Can you carry players through all waves?',
    'Can you complete the waves without dying?',
    'What is your average time per run?',
    'Can you carry multiple consecutive wave runs?',
    'Can you provide screenshots or recordings proving your highest wave?',
  ],
};

let tablesReady = false;
let timersStarted = false;

function db() {
  const handle = getDb();
  if (!tablesReady) {
    handle.exec(`
      CREATE TABLE IF NOT EXISTS carry_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT,
        host_id TEXT NOT NULL,
        difficulty TEXT NOT NULL DEFAULT 'easy',
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        slots INTEGER NOT NULL DEFAULT 10,
        created_at INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS carry_players (
        session_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        joined_at INTEGER NOT NULL DEFAULT 0,
        UNIQUE (session_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS carry_bans (
        session_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        banned_at INTEGER NOT NULL DEFAULT 0,
        UNIQUE (session_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS carry_settings (
        guild_id TEXT PRIMARY KEY,
        role_id TEXT,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
    `);
    // Older rows have no mode/kind/price columns; add them once.
    const columns = new Set(handle.prepare('PRAGMA table_info(carry_sessions)').all().map((column) => column.name));
    for (const [name, ddl] of [
      ['mode', "TEXT NOT NULL DEFAULT 'free'"],
      ['kind', "TEXT NOT NULL DEFAULT 'missions'"],
      ['price', 'TEXT'],
    ]) {
      if (!columns.has(name)) handle.exec(`ALTER TABLE carry_sessions ADD COLUMN ${name} ${ddl}`);
    }
    tablesReady = true;
  }
  return handle;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);
const normalize = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function difficultyMeta(key) {
  return DIFFICULTIES[key] || DIFFICULTIES.easy;
}

function typeMeta(key) {
  return TYPES[key] || TYPES.missions;
}

function modeMeta(key) {
  return MODES[key] || MODES.free;
}

function difficultyFromInput(raw) {
  const value = normalize(raw);
  if (!value) return 'easy';
  const found = Object.keys(DIFFICULTIES).find((key) => key.startsWith(value) || normalize(DIFFICULTIES[key].label) === value);
  return found || 'easy';
}

function typeFromInput(raw) {
  const value = normalize(raw);
  if (!value) return 'missions';
  const found = Object.keys(TYPES).find((key) => key.startsWith(value) || normalize(TYPES[key].label) === value);
  return found || 'missions';
}

function getSession(id) {
  return db().prepare('SELECT * FROM carry_sessions WHERE id = ?').get(Number(id)) || null;
}

function playersOf(id) {
  return db().prepare('SELECT user_id FROM carry_players WHERE session_id = ? ORDER BY joined_at, rowid').all(Number(id)).map((row) => row.user_id);
}

function bansOf(id) {
  return db().prepare('SELECT user_id FROM carry_bans WHERE session_id = ? ORDER BY banned_at, rowid').all(Number(id)).map((row) => row.user_id);
}

function openSessionFor(guildId, hostId, channelId) {
  return db().prepare("SELECT * FROM carry_sessions WHERE guild_id = ? AND host_id = ? AND channel_id = ? AND status IN ('open', 'started') ORDER BY id DESC LIMIT 1")
    .get(String(guildId), String(hostId), String(channelId)) || null;
}

function touch(id) {
  db().prepare('UPDATE carry_sessions SET updated_at = ? WHERE id = ?').run(nowSeconds(), Number(id));
}

function bar(count) {
  const filled = Math.min(MAX_SLOTS, Math.max(0, Number(count) || 0));
  return `${'🟦'.repeat(filled)}${'⬛'.repeat(MAX_SLOTS - filled)}`;
}

function playerLines(players) {
  if (!players.length) return ['No players yet. Press **Join** to take a slot.'];
  return players.map((id) => `<@${id}>`);
}

function hostCommands(prefix = '.') {
  return [
    'ℹ️ **Host Commands**',
    `Type \`${prefix}close\` to close this lobby`,
    `Type \`${prefix}kick @user\` to remove a player`,
    `Type \`${prefix}ban @user\` to ban them from this carry`,
    `Type \`${prefix}start\` to start the carry`,
  ].join('\n');
}

function buttons(session, started) {
  const id = session.id;
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`carry:join:${id}`).setLabel('Join').setEmoji('➕').setStyle(ButtonStyle.Success).setDisabled(started),
    new ButtonBuilder().setCustomId(`carry:leave:${id}`).setLabel('Leave').setEmoji('➖').setStyle(ButtonStyle.Secondary).setDisabled(started),
    new ButtonBuilder().setCustomId(`carry:start:${id}`).setLabel('Start').setEmoji('▶️').setStyle(ButtonStyle.Primary).setDisabled(started),
    new ButtonBuilder().setCustomId(`carry:cancel:${id}`).setLabel('Cancel').setEmoji('❌').setStyle(ButtonStyle.Danger),
  );
}

function difficultyRow(session, started) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`carry:diff:${session.id}`)
    .setPlaceholder('Select Difficulty')
    .setDisabled(Boolean(started))
    .addOptions(Object.entries(DIFFICULTIES).map(([key, value]) => ({
      label: value.label,
      value: key,
      emoji: value.emoji,
      default: key === session.difficulty,
    })));
  return new ActionRowBuilder().addComponents(menu);
}

function typeRow(session, started) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`carry:type:${session.id}`)
    .setPlaceholder('Select Mission or Raid')
    .setDisabled(Boolean(started))
    .addOptions(Object.entries(TYPES).map(([key, value]) => ({
      label: value.label,
      value: key,
      emoji: value.emoji,
      default: key === (session.kind || 'missions'),
    })));
  return new ActionRowBuilder().addComponents(menu);
}

function vouchLine(guildId, hostId) {
  try {
    const total = countVouches(String(guildId), String(hostId));
    return `⭐ **Vouches:** ${total}`;
  } catch {
    return '⭐ **Vouches:** 0';
  }
}

function lobbyEmbed(session, players, started) {
  const meta = difficultyMeta(session.difficulty);
  const type = typeMeta(session.kind);
  const mode = modeMeta(session.mode);
  const title = `${started ? '🚀 [STARTED]' : '🌸'} ${meta.label} ${type.label} — ${mode.label} carry`;
  const cost = session.mode === 'paid'
    ? `Paid${session.price ? ` — ${session.price}` : ' — ask the host'}`
    : 'Free';
  const lines = [
    `Host: <@${session.host_id}>`,
    vouchLine(session.guild_id, session.host_id),
    '',
    `${type.emoji} **Type**\n${type.label}`,
    `${meta.emoji} **Difficulty**\n${meta.label}`,
    `${mode.emoji} **Cost**\n${cost}`,
    `🔧 **Build**\nAny`,
    `👨‍👩‍👧 **Family**\nAny`,
    `⭐ **Prestige**\n${prestigeLine(session.guild_id, session.host_id)}`,
    `📝 **Notes**\n${session.notes || (started ? 'None' : 'Type `.host` with a note to add one')}`,
    '',
    `👥 **Slots (${Math.min(players.length, MAX_SLOTS)}/${MAX_SLOTS})**`,
    bar(players.length),
    '**Players**',
    ...playerLines(players).map((line, index) => `${index + 1}. ${line}`),
    '',
    hostCommands(),
    '',
    started ? 'Good luck. Ping the host if you have a problem.' : 'Click **Join** to participate! • Auto-delete in 7m if inactive',
  ];
  return new EmbedBuilder()
    .setColor(started ? 0x57f287 : 0x5865f2)
    .setTitle(title.slice(0, 256))
    .setDescription(lines.join('\n').slice(0, 4096))
    .setFooter({ text: `Carry ${started ? 'started' : 'lobby'} #${session.id} · ${meta.emoji} ${meta.label} · ${type.label}` });
}

function prestigeLine(guildId, userId) {
  try {
    const row = db().prepare('SELECT level FROM rpg_prestige WHERE guild_id = ? AND user_id = ?').get(String(guildId), String(userId));
    return row?.level ? `p${row.level}` : 'Any';
  } catch {
    return 'Any';
  }
}

function payload(session, players, started = session.status === 'started') {
  return {
    embeds: [lobbyEmbed(session, players, started)],
    components: [buttons(session, started), difficultyRow(session, started), typeRow(session, started)],
  };
}

function carryRole(guild) {
  const roles = guild?.roles?.cache ? [...guild.roles.cache.values()] : [];
  const stored = db().prepare('SELECT role_id FROM carry_settings WHERE guild_id = ?').get(String(guild?.id));
  if (stored?.role_id) {
    const role = roles.find((entry) => entry.id === stored.role_id);
    if (role) return role;
  }
  return roles.find((role) => normalize(role.name).includes(CARRIER_ROLE_NAME))
    || roles.find((role) => normalize(role.name) === 'carrier')
    || null;
}

function isCarrier(member, guild) {
  if (!member) return false;
  if (isBotOwner(member.id)) return true;
  const role = carryRole(guild);
  if (!role) return false;
  return Boolean(member.roles?.cache?.has(role.id));
}

function canManage(member) {
  if (!member) return false;
  if (isBotOwner(member.id)) return true;
  const perms = member.permissions;
  if (!perms?.has) return false;
  return Boolean(perms.has(PermissionFlagsBits.Administrator) || perms.has(PermissionFlagsBits.ManageGuild));
}

async function refresh(session) {
  if (!session?.message_id) return;
  try {
    const channel = await sessionClient()?.channels?.fetch(session.channel_id);
    const message = await channel.messages.fetch(session.message_id);
    await message.edit(payload(session, playersOf(session.id)));
  } catch {
    // The message is gone, so there is nothing to refresh.
  }
}

let cachedClient = null;
function sessionClient() {
  return cachedClient;
}

function rememberClient(client) {
  if (client) cachedClient = client;
}

function startTimers() {
  if (timersStarted) return;
  timersStarted = true;
  setInterval(() => {
    try {
      sweep().catch(() => {});
    } catch {
      // Ignore a sweep failure and try again next minute.
    }
  }, 60 * 1000).unref?.();
}

async function sweep() {
  const cutoff = nowSeconds() - Math.floor(TTL_MS / 1000);
  const stale = db().prepare("SELECT * FROM carry_sessions WHERE status = 'open' AND updated_at < ?").all(cutoff);
  for (const session of stale) {
    db().prepare("UPDATE carry_sessions SET status = 'expired' WHERE id = ?").run(session.id);
    try {
      const channel = await sessionClient()?.channels?.fetch(session.channel_id);
      const message = await channel?.messages?.fetch(session.message_id);
      await message?.edit({ content: '⌛ This lobby closed after 7 minutes of inactivity.', embeds: [], components: [] });
    } catch {
      // Message already gone.
    }
  }
}

/** Parse `.host free raids severe 50k note` into its parts. */
function parseHostArgs(args) {
  const words = [...args];
  const mode = MODES[normalize(words[0])] ? normalize(words.shift()) : 'free';
  const kind = TYPES[normalize(words[0])] ? normalize(words.shift()) : 'missions';
  const difficulty = DIFFICULTIES[normalize(words[0])] ? normalize(words.shift()) : 'easy';
  let price = null;
  if (mode === 'paid' && words.length) {
    const candidate = words[0];
    if (/^\d+(?:[.,]\d+)?(?:k|m|b)?$/i.test(candidate)) price = words.shift().slice(0, 40);
  }
  const notes = words.join(' ').slice(0, 300) || null;
  return { mode, kind, difficulty, price, notes };
}

/** Open a lobby from a prefixed text command. */
async function openLobby(message, args, forcedMode = null) {
  rememberClient(message.client);
  startTimers();

  if (!isCarrier(message.member, message.guild)) {
    const role = carryRole(message.guild);
    await message.reply({
      content: role
        ? `Only carriers can host a carry. You need the ${role} role — open a carrier ticket with \`.carrier\` to apply.`
        : 'Only carriers can host a carry. A manager must run `.carriersetup` first, then apply with `.carrier`.',
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  const parsed = parseHostArgs(args);
  if (forcedMode) parsed.mode = forcedMode;
  const { mode, kind, difficulty, price, notes } = parsed;

  const existing = openSessionFor(message.guild.id, message.author.id, message.channel.id);
  if (existing) {
    await message.reply({ content: `You already have an open lobby: <#${existing.channel_id}> (#${existing.id}). Close it with \`.close\` first.`, allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  const createdAt = nowSeconds();
  const result = db().prepare(
    'INSERT INTO carry_sessions (guild_id, channel_id, host_id, difficulty, notes, status, slots, created_at, updated_at, mode, kind, price) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run(String(message.guild.id), String(message.channel.id), String(message.author.id), difficulty, notes, 'open', MAX_SLOTS, createdAt, createdAt, mode, kind, price);
  const session = getSession(result.lastInsertRowid);
  const role = carryRole(message.guild);
  const meta = difficultyMeta(difficulty);
  const type = typeMeta(kind);
  const label = `${modeMeta(mode).label} ${meta.label} ${type.label}`;
  const content = role
    ? `<@&${role.id}> — <@${message.author.id}> is hosting a **${label}** carry!`
    : `<@${message.author.id}> is hosting a **${label}** carry!`;

  try {
    const sent = await message.channel.send({
      content,
      embeds: [lobbyEmbed(session, [], false)],
      components: [buttons(session, false), difficultyRow(session, false), typeRow(session, false)],
      allowedMentions: { roles: role ? [role.id] : [], parse: ['users'] },
    });
    db().prepare('UPDATE carry_sessions SET message_id = ? WHERE id = ?').run(String(sent.id), session.id);
  } catch (error) {
    db().prepare('DELETE FROM carry_sessions WHERE id = ?').run(session.id);
    await message.reply({ content: `I could not post the lobby: ${error.message}`, allowedMentions: { parse: [] } }).catch(() => {});
  }
  return true;
}

async function startLobby(message) {
  const session = openSessionFor(message.guild.id, message.author.id, message.channel.id);
  if (!session) return false;
  db().prepare("UPDATE carry_sessions SET status = 'started', updated_at = ? WHERE id = ?").run(nowSeconds(), session.id);
  await refresh(getSession(session.id));
  return true;
}

async function closeLobby(message) {
  const session = openSessionFor(message.guild.id, message.author.id, message.channel.id);
  if (!session) return false;
  db().prepare("UPDATE carry_sessions SET status = 'closed', updated_at = ? WHERE id = ?").run(nowSeconds(), session.id);
  try {
    const channel = await message.client.channels.fetch(session.channel_id);
    const sent = await channel.messages.fetch(session.message_id);
    await sent.edit({ content: '🔒 This lobby was closed by the host.', embeds: [], components: [] });
    setTimeout(() => sent.delete().catch(() => {}), 5000);
  } catch {
    // Message already gone.
  }
  return true;
}

async function removePlayer(message, ban) {
  const target = message.mentions.users.first();
  const session = openSessionFor(message.guild.id, message.author.id, message.channel.id);
  if (!session) return false;
  if (!target) {
    await message.reply({ content: `Tag the player: \`.${ban ? 'ban' : 'kick'} @user\``, allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  if (target.id === message.author.id) {
    await message.reply({ content: 'You cannot remove yourself from your own carry.', allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  const removed = db().prepare('DELETE FROM carry_players WHERE session_id = ? AND user_id = ?').run(session.id, String(target.id));
  if (ban) {
    db().prepare('INSERT INTO carry_bans (session_id, user_id, banned_at) VALUES (?,?,?) ON CONFLICT(session_id, user_id) DO NOTHING')
      .run(session.id, String(target.id), nowSeconds());
  }
  touch(session.id);
  await refresh(getSession(session.id));
  const action = ban ? 'banned from this carry' : 'removed from the lobby';
  await message.reply({
    content: removed.changes || ban ? `<@${target.id}> was ${action}.` : `<@${target.id}> is not in this lobby.`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}

/** Create or link the Free Carry ping role and store it for this server. */
async function carrierSetup(message) {
  if (!canManage(message.member)) {
    await message.reply({ content: 'Only a manager can run `.carriersetup`.', allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  const guild = message.guild;
  let role = carryRole(guild);
  if (!role) {
    role = await guild.roles.create({
      name: 'Free Carry',
      color: 0xf1c40f,
      mentionable: true,
      reason: 'Carrier setup: free carry ping role',
    }).catch(() => null);
  }
  if (!role) {
    await message.reply({ content: 'I could not create the role. Check my Manage Roles permission.', allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  db().prepare('INSERT INTO carry_settings (guild_id, role_id, updated_at) VALUES (?,?,?) ON CONFLICT(guild_id) DO UPDATE SET role_id=excluded.role_id, updated_at=excluded.updated_at')
    .run(String(guild.id), String(role.id), nowSeconds());
  await message.reply({
    content: [
      `✅ Carrier setup is done.`,
      `Role: ${role}`,
      'This role is pinged when a carry opens, and only members with it can host.',
      'New members can pick it in onboarding: **Carry pings**.',
      'Members apply with `.carrier`, and staff approve the ticket to give the role.',
    ].join('\n'),
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}

function applicationPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle('🎫 Carrier Applications')
    .setDescription([
      'Want to carry for the server? Pick the application that fits you.',
      '',
      ...Object.entries(APPLICATION_TYPES).map(([key, value]) => `${value.emoji} **${value.label}** — ${APPLICATION_QUESTIONS[key].length} questions`),
      '',
      'I ask the questions one at a time in a private thread. At the end, press **Submit** and a ticket opens for staff.',
    ].join('\n'))
    .setFooter({ text: 'Carriers host free and paid carries' });
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${KEY}:apptype`)
    .setPlaceholder('Choose an application')
    .addOptions(Object.entries(APPLICATION_TYPES).map(([key, value]) => ({
      label: value.label,
      value: key,
      emoji: value.emoji,
      description: `${APPLICATION_QUESTIONS[key].length} questions`,
    })));
  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)],
    allowedMentions: { parse: [] },
  };
}

/** Applications in progress, keyed by the private thread id. */
const activeApplications = new Map();

function findApplication(guildId, userId) {
  for (const app of activeApplications.values()) {
    if (String(app.guildId) === String(guildId) && String(app.userId) === String(userId)) return app;
  }
  return null;
}

function progressBar(step, total) {
  const size = 10;
  const filled = Math.max(0, Math.min(size, Math.round((step / Math.max(total, 1)) * size)));
  return `${'🟨'.repeat(filled)}${'⬛'.repeat(size - filled)}  \`${step} / ${total}\``;
}

function applicationHeader({ type, user, total }) {
  return new EmbedBuilder()
    .setColor(0xf1c40f)
    .setAuthor({ name: 'Carrier Application' })
    .setTitle(`${type.emoji} ${type.label}`)
    .setDescription([
      `${user} — this is your private application.`,
      '',
      `I will ask **${total}** questions, one at a time. Answer each one in this thread.`,
      'You can type `cancel` at any time to stop.',
      '',
      'At the end you can check your answers, then press **Submit**.',
    ].join('\n'))
    .setFooter({ text: 'Only you and staff can see this thread' });
}

function questionEmbed({ type, guild, question, step, total }) {
  return new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle(`${type.emoji} ${type.label} — Question ${step} of ${total}`)
    .setDescription(`**${question}**\n\nAnswer in this thread.`)
    .addFields({ name: 'Progress', value: progressBar(step, total) })
    .setFooter({ text: guild?.name || 'Carrier application' });
}

function reviewEmbed({ type, user, questions, answers }) {
  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle(`${type.emoji} ${type.label} — Check your answers`)
    .setDescription(`${user}, read your answers below. Press **Submit** to open a staff ticket, or **Cancel** to stop.`)
    .setFooter({ text: `${questions.length} answers · Submit within 15 minutes` });
  questions.forEach((question, index) => {
    embed.addFields({
      name: `${index + 1}. ${question}`.slice(0, 256),
      value: String(answers[index] || '—').slice(0, 300),
    });
  });
  return embed;
}

function reviewButtons(threadId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${KEY}:appsubmit:${threadId}`).setLabel('Submit').setEmoji('📨').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${KEY}:appcancel:${threadId}`).setLabel('Cancel').setEmoji('❌').setStyle(ButtonStyle.Danger),
  );
}

function answerEmbed(type, user, body) {
  return new EmbedBuilder()
    .setColor(0xf1c40f)
    .setAuthor({ name: 'Carrier Application' })
    .setTitle(`${type.emoji} ${type.label} — Answers`)
    .setDescription(String(body || '').slice(0, 4096))
    .setFooter({ text: `Applicant: ${user.tag || user.username || user.id}` });
}

/** Post the finished answers in the ticket, then the accept/decline buttons. */
async function postApplication(channel, { type, questions, answers, user }) {
  let buffer = '';
  for (const [index, question] of questions.entries()) {
    const block = `**${index + 1}. ${question}**\n${answers[index] || '—'}\n\n`;
    if (buffer.length + block.length > 3500) {
      await channel.send({ embeds: [answerEmbed(type, user, buffer)] }).catch(() => {});
      buffer = '';
    }
    buffer += block;
  }
  if (buffer.trim()) await channel.send({ embeds: [answerEmbed(type, user, buffer)] }).catch(() => {});
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${KEY}:approve:${channel.id}`).setLabel('Accept as carrier').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${KEY}:decline:${channel.id}`).setLabel('Decline').setEmoji('❌').setStyle(ButtonStyle.Danger),
  );
  await channel.send({
    content: 'Staff: review the answers above, then accept or decline.',
    components: [row],
    allowedMentions: { parse: [] },
  }).catch(() => {});
}

async function endApplication(app, note) {
  activeApplications.delete(app.threadId);
  clearTimeout(app.timer);
  app.state = 'closed';
  try {
    app.collector?.stop('closed');
  } catch {
    // The collector may already be stopped.
  }
  const thread = app.thread;
  if (!thread) return;
  if (note) await thread.send({ content: note, allowedMentions: { parse: [] } }).catch(() => {});
  await thread.setLocked(true).catch(() => {});
  await thread.setArchived(true).catch(() => {});
}

/** Open the staff ticket from the reviewed answers. */
async function submitApplication(app, origin = {}) {
  if (app.state !== 'review') return true;
  app.state = 'submitting';
  try {
    app.collector?.stop('submitted');
  } catch {
    // The collector may already be stopped.
  }

  const thread = app.thread;
  const guild = app.guild;
  const user = app.user;

  try {
    const member = app.member || await guild.members.fetch(user.id).catch(() => null);
    if (!member) throw new Error('applicant is not in the server');
    const { createTicket } = await import('./support-tickets.js');
    const result = await createTicket({
      guild,
      opener: member,
      answers: [`Carrier application: ${app.type.label}`],
    });
    if (!result.ok) {
      app.state = 'review';
      log.warn(`carrier ticket failed for ${user.id} in ${guild.id}: ${result.reason}`);
      const content = result.reason === 'limit'
        ? 'You already have an open ticket. Close it, then press **Submit** again.'
        : 'I could not open a ticket. Check my permissions and the ticket category.';
      if (origin.interaction) await origin.interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
      else await thread.send({ content, allowedMentions: { parse: [] } }).catch(() => {});
      return true;
    }

    const channel = result.channel;
    await postApplication(channel, { type: app.type, questions: app.questions, answers: app.answers, user });
    activeApplications.delete(app.threadId);
    clearTimeout(app.timer);
    app.state = 'done';
    if (origin.interaction) await origin.interaction.message?.edit({ components: [] }).catch(() => {});
    await thread.send({
      content: `✅ Submitted. Staff can see your answers in ${channel}. This thread closes in 15 seconds.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
    setTimeout(() => { thread.delete().catch(() => {}); }, 15000);
    return true;
  } catch (error) {
    log.error('carrier application submit failed', error);
    app.state = 'review';
    const content = '❌ Something went wrong, so no ticket opened. Press **Submit** to try again.';
    if (origin.interaction) await origin.interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    else await thread.send({ content, allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
}

async function cancelApplication(app, origin = {}) {
  if (app.state === 'closed' || app.state === 'submitting' || app.state === 'done') return true;
  app.state = 'cancelled';
  if (origin.interaction) await origin.interaction.message?.edit({ components: [] }).catch(() => {});
  await endApplication(app, '❌ Application cancelled. Start again with `.carrier`.');
  return true;
}

async function openCarrierTicket(interaction, typeKey) {
  const type = APPLICATION_TYPES[typeKey];
  if (!type) {
    log.warn(`unknown carrier application type: ${typeKey}`);
    await interaction.editReply({ content: 'That application type is not available.' }).catch(() => {});
    return true;
  }
  const guild = interaction.guild;
  const user = interaction.user;
  const questions = APPLICATION_QUESTIONS[typeKey];
  log.info(`carrier application ${typeKey} started by ${user?.id} in ${guild?.id}`);

  if (findApplication(guild.id, user.id)) {
    await interaction.editReply({ content: 'You already have an application open. Finish that one first.' }).catch(() => {});
    return true;
  }
  if (typeof interaction.channel?.threads?.create !== 'function') {
    await interaction.editReply({ content: 'I cannot start an application in this channel. Ask staff to open a ticket for you.' }).catch(() => {});
    return true;
  }

  let thread;
  try {
    const slug = String(user.username || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user';
    thread = await interaction.channel.threads.create({
      name: `carrier-app-${slug}`.slice(0, 95),
      type: ChannelType.PrivateThread,
      invitable: false,
      reason: `Carrier application: ${type.label}`,
    });
    await thread.members.add(user.id);
  } catch (error) {
    log.error('could not create the carrier application thread', error);
    await interaction.editReply({ content: 'I could not start a private application. Check that I have the Create Private Threads permission.' }).catch(() => {});
    return true;
  }

  const app = {
    threadId: thread.id,
    thread,
    guild,
    guildId: guild.id,
    userId: user.id,
    member: interaction.member || null,
    user,
    typeKey,
    type,
    questions,
    answers: [],
    state: 'questions',
    collector: null,
    timer: null,
  };
  activeApplications.set(thread.id, app);
  await interaction.editReply({ content: `Your ${type.label} application is open here: ${thread}` }).catch(() => {});

  try {
    await thread.send({
      content: `${user}`,
      embeds: [applicationHeader({ type, user, total: questions.length })],
      allowedMentions: { users: [user.id], parse: [] },
    });

    for (const [index, question] of questions.entries()) {
      await thread.send({ embeds: [questionEmbed({ type, guild, question, step: index + 1, total: questions.length })] });
      const collected = await thread.awaitMessages({
        filter: (message) => message.author.id === user.id && !message.author.bot,
        max: 1,
        time: ANSWER_TIMEOUT_MS,
      });
      const answer = collected.first();
      if (!answer) {
        await endApplication(app, '⏳ No answer came in 5 minutes, so I closed this application. Start again with `.carrier`.');
        return true;
      }
      if (String(answer.content).trim().toLowerCase() === 'cancel') {
        await endApplication(app, '❌ Application cancelled. Start again with `.carrier`.');
        return true;
      }
      app.answers.push(String(answer.content).slice(0, 1000));
      await answer.react('✅').catch(() => {});
    }

    app.state = 'review';
    await thread.send({
      embeds: [reviewEmbed({ type, user, questions, answers: app.answers })],
      components: [reviewButtons(thread.id)],
      allowedMentions: { parse: [] },
    });

    app.collector = thread.createMessageCollector({
      filter: (message) => message.author.id === user.id && !message.author.bot,
      time: REVIEW_TIMEOUT_MS,
    });
    app.collector.on('collect', (message) => {
      const word = String(message.content || '').trim().toLowerCase();
      if (word === 'submit') {
        submitApplication(app, {}).catch((error) => log.error('carrier submit from text failed', error));
        return;
      }
      if (word === 'cancel') {
        cancelApplication(app, {}).catch((error) => log.error('carrier cancel from text failed', error));
        return;
      }
      thread.send({ content: 'Press **Submit** to send your application, or **Cancel** to stop.', allowedMentions: { parse: [] } }).catch(() => {});
    });
    app.collector.on('end', () => {
      if (app.state !== 'review') return;
      endApplication(app, '⏳ No submit came in 15 minutes, so I closed this application. Start again with `.carrier`.')
        .catch((error) => log.error('carrier review timeout failed', error));
    });
    return true;
  } catch (error) {
    log.error('carrier application failed', error);
    await endApplication(app, '❌ Something went wrong, so this application stopped. Ask staff for help.');
    return true;
  }
}

async function decideCarrier(interaction, channelId, approve) {
  if (!canManage(interaction.member)) {
    await interaction.reply({ content: 'Only staff can decide carrier applications.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }
  const guild = interaction.guild;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    await interaction.reply({ content: 'That ticket channel no longer exists.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }
  let role = carryRole(guild);
  if (approve && !role) {
    role = await guild.roles.create({ name: 'Free Carry', color: 0xf1c40f, mentionable: true, reason: 'Carrier application accepted' }).catch(() => null);
    if (role) {
      db().prepare('INSERT INTO carry_settings (guild_id, role_id, updated_at) VALUES (?,?,?) ON CONFLICT(guild_id) DO UPDATE SET role_id=excluded.role_id, updated_at=excluded.updated_at')
        .run(String(guild.id), String(role.id), nowSeconds());
    }
  }
  const opening = getDb().prepare('SELECT * FROM support_tickets WHERE channel_id=?').get(channelId);
  const applicantId = opening?.opener_id || null;
  const applicant = applicantId ? await guild.members.fetch(applicantId).catch(() => null) : null;

  if (approve) {
    if (!role || !applicant) {
      await interaction.reply({ content: 'I could not give the role. Check the carrier role and that the applicant is still in the server.', flags: MessageFlags.Ephemeral }).catch(() => {});
      return true;
    }
    await applicant.roles.add(role, 'Carrier application accepted').catch(() => {});
    await channel.send({ content: `✅ ${applicant} is now a carrier. Role: ${role}.`, allowedMentions: { parse: [] } }).catch(() => {});
  } else {
    await channel.send({ content: `❌ This carrier application was declined by ${interaction.user}.`, allowedMentions: { parse: [] } }).catch(() => {});
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${KEY}:approve:${channelId}`).setLabel('Accept as carrier').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(true),
    new ButtonBuilder().setCustomId(`${KEY}:decline:${channelId}`).setLabel('Decline').setEmoji('❌').setStyle(ButtonStyle.Danger).setDisabled(true),
  );
  await interaction.update({ components: [row] }).catch(async () => {
    await interaction.reply({ content: approve ? 'Carrier accepted.' : 'Application declined.', flags: MessageFlags.Ephemeral }).catch(() => {});
  });
  return true;
}

/** Text commands: `.host`, `.lfg`, `.start`, `.close`, `.kick`, `.ban`, `.carriersetup`, `.carrier`. */
export async function handleCarryMessage(message, prefix = '.') {
  if (!message?.guild || message.author?.bot) return false;
  const content = String(message.content || '').slice(String(prefix).length).trim();
  if (!content) return false;
  const [word, ...args] = content.split(/\s+/);
  const command = word.toLowerCase();
  if (!['lfg', 'host', 'start', 'close', 'kick', 'ban', 'carriersetup', 'carrier'].includes(command)) return false;
  rememberClient(message.client);
  startTimers();
  if (command === 'lfg') return openLobby(message, args, 'free');
  if (command === 'host') return openLobby(message, args);
  if (command === 'start') return startLobby(message);
  if (command === 'close') return closeLobby(message);
  if (command === 'kick') return removePlayer(message, false);
  if (command === 'ban') return removePlayer(message, true);
  if (command === 'carriersetup') return carrierSetup(message);
  if (!canManage(message.member)) {
    await message.reply({ content: 'Only a manager can post the carrier application panel.', allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  await message.channel.send(applicationPanelPayload()).catch(() => {});
  return true;
}

async function reply(interaction, content) {
  const body = { content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } };
  if (interaction.deferred || interaction.replied) await interaction.followUp(body).catch(() => {});
  else await interaction.reply(body).catch(() => {});
}

/** Buttons, menus and the carrier application flow. Returns true when handled. */
export async function handleCarryComponent(interaction) {
  const customId = interaction?.customId || interaction?.custom_id || '';
  if (!customId.startsWith(`${KEY}:`)) return false;
  try {
    log.info(`carry component ${customId} by ${interaction.user?.id || 'unknown'}`);
    return await runCarryComponent(interaction, customId);
  } catch (error) {
    log.error(`carry component ${customId} failed`, error);
    const body = {
      content: 'That carry action failed. Please try again. The error is in my log.',
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    };
    if (interaction.deferred || interaction.replied) await interaction.followUp(body).catch(() => {});
    else await interaction.reply(body).catch(() => {});
    return true;
  }
}

async function runCarryComponent(interaction, customId) {
  rememberClient(interaction.client);
  startTimers();

  const [, action, rawId] = customId.split(':');

  // Carrier applications run in their own private thread, not a lobby.
  if (action === 'apptype') {
    if (!interaction.isStringSelectMenu()) return false;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    const value = typeof interaction.values?.[0] === 'string' ? interaction.values[0] : 'general';
    return openCarrierTicket(interaction, value);
  }
  if (action === 'appsubmit' || action === 'appcancel') {
    if (!interaction.isButton()) return false;
    const app = activeApplications.get(String(rawId));
    if (!app) {
      await reply(interaction, 'This application is closed.');
      return true;
    }
    if (String(interaction.user.id) !== String(app.userId)) {
      await reply(interaction, 'Only the applicant can use these buttons.');
      return true;
    }
    await interaction.deferUpdate().catch(() => {});
    return action === 'appsubmit'
      ? submitApplication(app, { interaction })
      : cancelApplication(app, { interaction });
  }
  if (action === 'approve' || action === 'decline') {
    if (!interaction.isButton()) return false;
    return decideCarrier(interaction, rawId, action === 'approve');
  }

  const session = getSession(rawId);
  if (!session) {
    await reply(interaction, 'That lobby no longer exists.');
    return true;
  }
  if (session.message_id && interaction.message?.id && String(interaction.message.id) !== String(session.message_id)) {
    await reply(interaction, 'This lobby is out of date. Use the newest message.');
    return true;
  }
  if (session.status !== 'open' && session.status !== 'started') {
    await reply(interaction, 'This lobby is closed.');
    return true;
  }

  const userId = String(interaction.user.id);
  const isHost = userId === String(session.host_id);

  if (action === 'join') {
    if (session.status === 'started') {
      await reply(interaction, 'This carry already started.');
      return true;
    }
    if (bansOf(session.id).includes(userId)) {
      await reply(interaction, 'The host banned you from this carry.');
      return true;
    }
    const players = playersOf(session.id);
    if (players.includes(userId)) {
      await reply(interaction, 'You are already in this lobby.');
      return true;
    }
    if (players.length >= MAX_SLOTS) {
      await reply(interaction, 'This lobby is full.');
      return true;
    }
    db().prepare('INSERT INTO carry_players (session_id, user_id, joined_at) VALUES (?,?,?)').run(session.id, userId, nowSeconds());
    touch(session.id);
    await refresh(getSession(session.id));
    await reply(interaction, `You joined the lobby (${Math.min(players.length + 1, MAX_SLOTS)}/${MAX_SLOTS}).`);
    return true;
  }

  if (action === 'leave') {
    const removed = db().prepare('DELETE FROM carry_players WHERE session_id = ? AND user_id = ?').run(session.id, userId);
    if (!removed.changes) {
      await reply(interaction, 'You are not in this lobby.');
      return true;
    }
    touch(session.id);
    await refresh(getSession(session.id));
    await reply(interaction, 'You left the lobby.');
    return true;
  }

  if (!isHost) {
    await reply(interaction, 'Only the host can do that.');
    return true;
  }

  if (action === 'start') {
    db().prepare("UPDATE carry_sessions SET status = 'started', updated_at = ? WHERE id = ?").run(nowSeconds(), session.id);
    await refresh(getSession(session.id));
    await reply(interaction, 'Carry started.');
    return true;
  }

  if (action === 'cancel') {
    db().prepare("UPDATE carry_sessions SET status = 'closed', updated_at = ? WHERE id = ?").run(nowSeconds(), session.id);
    try {
      await interaction.update({ content: '🔒 This lobby was cancelled by the host.', embeds: [], components: [] });
    } catch {
      await reply(interaction, 'Lobby cancelled.');
    }
    return true;
  }

  if (action === 'diff') {
    const value = typeof interaction.values?.[0] === 'string' ? interaction.values[0] : 'easy';
    db().prepare('UPDATE carry_sessions SET difficulty = ?, updated_at = ? WHERE id = ?').run(difficultyFromInput(value), nowSeconds(), session.id);
    await refresh(getSession(session.id));
    await reply(interaction, `Difficulty set to **${difficultyMeta(difficultyFromInput(value)).label}**.`);
    return true;
  }

  if (action === 'type') {
    const value = typeof interaction.values?.[0] === 'string' ? interaction.values[0] : 'missions';
    db().prepare('UPDATE carry_sessions SET kind = ?, updated_at = ? WHERE id = ?').run(typeFromInput(value), nowSeconds(), session.id);
    await refresh(getSession(session.id));
    await reply(interaction, `Carry type set to **${typeMeta(typeFromInput(value)).label}**.`);
    return true;
  }

  return false;
}
