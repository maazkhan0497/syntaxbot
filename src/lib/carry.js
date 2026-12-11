/**
 * Free carry lobbies.
 *
 * A host opens a lobby with `.lfg`, players press Join, and the host starts,
 * cancels or closes it. Lobbies show a slot bar, the player list and the host
 * commands. An inactive lobby closes itself after 7 minutes.
 *
 * Text commands (any of the `,` `.` `?` prefixes):
 *   .lfg [difficulty]   open a lobby
 *   .start              start the lobby you host
 *   .close              close the lobby you host
 *   .kick @user         remove a player from your lobby
 */
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, StringSelectMenuBuilder,
} from 'discord.js';
import { getDb } from './db.js';

const TTL_MS = 7 * 60 * 1000;
const MAX_SLOTS = 10;
const KEY = 'carry';

const DIFFICULTIES = {
  normal: { label: 'Normal', emoji: '🟢' },
  hard: { label: 'Hard', emoji: '🟠' },
  nightmare: { label: 'Nightmare', emoji: '🔴' },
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
        difficulty TEXT NOT NULL DEFAULT 'normal',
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
    `);
    tablesReady = true;
  }
  return handle;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function difficultyMeta(key) {
  return DIFFICULTIES[key] || DIFFICULTIES.normal;
}

function difficultyFromInput(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return 'normal';
  const found = Object.keys(DIFFICULTIES).find((key) => key.startsWith(value) || DIFFICULTIES[key].label.toLowerCase() === value);
  return found || 'normal';
}

function getSession(id) {
  return db().prepare('SELECT * FROM carry_sessions WHERE id = ?').get(Number(id)) || null;
}

function playersOf(id) {
  return db().prepare('SELECT user_id FROM carry_players WHERE session_id = ? ORDER BY joined_at, rowid').all(Number(id)).map((row) => row.user_id);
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
  return `ℹ️ **Host Commands**\nType \`${prefix}close\` to close this lobby\nType \`${prefix}kick @user\` to remove a player\nType \`${prefix}start\` to start the carry`;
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
  const meta = difficultyMeta(session.difficulty);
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

function lobbyEmbed(session, players, started) {
  const meta = difficultyMeta(session.difficulty);
  const title = started
    ? `🚀 [STARTED] ${meta.label} Carry`
    : `🌸 ${meta.label} Carry — lobby open`;
  const lines = [
    `Host: <@${session.host_id}>`,
    '',
    `🔧 **Build**\nAny`,
    `👨‍👩‍👧 **Family**\nAny`,
    `⭐ **Prestige**\n${prestigeLine(session.guild_id, session.host_id)}`,
    `📝 **Notes**\n${session.notes || (started ? 'None' : 'Type `.lfg <note>` to add one')}`,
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
    .setTitle(title)
    .setDescription(lines.join('\n'))
    .setFooter({ text: `Carry ${started ? 'started' : 'lobby'} #${session.id} · ${meta.emoji} ${meta.label}` });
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
    components: [buttons(session, started), difficultyRow(session, started)],
  };
}

function carryRole(guild) {
  const roles = guild?.roles?.cache ? [...guild.roles.cache.values()] : [];
  const normalize = (name) => String(name || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return roles.find((role) => normalize(role.name).includes('free carr'))
    || roles.find((role) => normalize(role.name) === 'carrier')
    || null;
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

/** Open a lobby from a prefixed text command. */
async function openLobby(message, args) {
  rememberClient(message.client);
  startTimers();
  const known = ['normal', 'hard', 'nightmare'];
  const first = String(args[0] || '').toLowerCase();
  const difficulty = known.includes(first) ? first : 'normal';
  const noteWords = known.includes(first) ? args.slice(1) : args;
  const notes = noteWords.join(' ').slice(0, 300) || null;

  const existing = openSessionFor(message.guild.id, message.author.id, message.channel.id);
  if (existing) {
    await message.reply({ content: `You already have an open lobby: <#${existing.channel_id}> (#${existing.id}). Close it with \`.close\` first.`, allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  const createdAt = nowSeconds();
  const result = db().prepare(
    'INSERT INTO carry_sessions (guild_id, channel_id, host_id, difficulty, notes, status, slots, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
  ).run(String(message.guild.id), String(message.channel.id), String(message.author.id), difficulty, notes, 'open', MAX_SLOTS, createdAt, createdAt);
  const session = getSession(result.lastInsertRowid);
  const role = carryRole(message.guild);
  const content = role
    ? `<@&${role.id}> — <@${message.author.id}> is hosting a **${difficultyMeta(difficulty).label}** carry!`
    : `<@${message.author.id}> is hosting a **${difficultyMeta(difficulty).label}** carry!`;

  try {
    const sent = await message.channel.send({
      content,
      embeds: [lobbyEmbed(session, [], false)],
      components: [buttons(session, false), difficultyRow(session, false)],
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

async function kickFromLobby(message) {
  const target = message.mentions.users.first();
  const session = openSessionFor(message.guild.id, message.author.id, message.channel.id);
  if (!session) return false;
  if (!target) {
    await message.reply({ content: 'Tag the player to remove: `.kick @user`', allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  const removed = db().prepare('DELETE FROM carry_players WHERE session_id = ? AND user_id = ?').run(session.id, String(target.id));
  touch(session.id);
  await refresh(getSession(session.id));
  await message.reply({
    content: removed.changes ? `<@${target.id}> was removed from the lobby.` : `<@${target.id}> is not in this lobby.`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}

/** Text commands: `.lfg`, `.start`, `.close`, `.kick`. Returns true when handled. */
export async function handleCarryMessage(message, prefix = '.') {
  if (!message?.guild || message.author?.bot) return false;
  const content = String(message.content || '').slice(String(prefix).length).trim();
  if (!content) return false;
  const [word, ...args] = content.split(/\s+/);
  const command = word.toLowerCase();
  if (!['lfg', 'start', 'close', 'kick'].includes(command)) return false;
  rememberClient(message.client);
  startTimers();
  if (command === 'lfg') return openLobby(message, args);
  if (command === 'start') return startLobby(message);
  if (command === 'close') return closeLobby(message);
  return kickFromLobby(message);
}

async function reply(interaction, content) {
  await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }).catch(() => {});
}

/** Buttons and the difficulty menu. Returns true when handled. */
export async function handleCarryComponent(interaction) {
  const customId = interaction?.customId || interaction?.custom_id || '';
  if (!customId.startsWith(`${KEY}:`)) return false;
  rememberClient(interaction.client);
  startTimers();

  const [, action, rawId] = customId.split(':');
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
    const value = typeof interaction.values?.[0] === 'string' ? interaction.values[0] : 'normal';
    db().prepare('UPDATE carry_sessions SET difficulty = ?, updated_at = ? WHERE id = ?').run(difficultyFromInput(value), nowSeconds(), session.id);
    await refresh(getSession(session.id));
    await reply(interaction, `Difficulty set to **${difficultyMeta(difficultyFromInput(value)).label}**.`);
    return true;
  }

  return false;
}
