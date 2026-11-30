/**
 * Secret giveaway commands: `gstart`, `gend`, `greroll`, `gpause`, `gresume`,
 * `gdelete` and `glist`.
 *
 * They are bare-text triggers (no slash command, no command slot), so the whole
 * system is driven from message content, reactions and a small scheduler that
 * ends giveaways even after a restart.
 *
 * Entry is the 🎉 reaction. A giveaway may require a role and/or a minimum
 * server level, and the same member can only enter once.
 */
import { randomInt } from 'node:crypto';
import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { getXPBalance, levelForXP } from './xp.js';

const log = logger.child('giveaways');

export const ENTRY_EMOJI = '🎉';
const FLAGS = PermissionsBitField.Flags;
const MIN_SECONDS = 10;
const MAX_SECONDS = 60 * 60 * 24 * 60;
const MAX_ACTIVE_PER_GUILD = 25;
const MAX_WINNERS = 20;
const MAX_PRIZE = 180;
const REFRESH_MS = 4000;
const UNITS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

/** Every secret command with its usage, shown in the help menu. */
export const GIVEAWAY_COMMAND_HELP = [
  ['gstart #channel 1h 2 Nitro', 'Start a giveaway. Duration uses s, m, h or d (1h30m works too); the number before the prize is the winner count. Add `--role @Role` and/or `--level 5` for entry requirements.'],
  ['gend <message id or link>', 'End a running giveaway now and draw its winners.'],
  ['greroll <message id or link> [winners]', 'Draw new winners for a giveaway that already ended.'],
  ['gpause <message id or link>', 'Pause entries and stop the countdown.'],
  ['gresume <message id or link>', 'Resume entries and add back the paused time.'],
  ['gdelete <message id or link>', 'Delete the giveaway message and its entries.'],
  ['glist', 'List this server’s running giveaways with jump links.'],
];

const nowSec = () => Math.floor(Date.now() / 1000);
const refreshes = new Map();

/* --------------------------------------------------------------- storage */

export function getGiveaway(messageId) {
  return getDb().prepare('SELECT * FROM giveaways WHERE message_id=?').get(String(messageId)) || null;
}

export function listActiveGiveaways(guildId) {
  return getDb()
    .prepare("SELECT * FROM giveaways WHERE guild_id=? AND status='active' ORDER BY ends_at")
    .all(guildId);
}

export function countEntries(messageId) {
  return getDb().prepare('SELECT COUNT(*) AS n FROM giveaway_entries WHERE message_id=?').get(String(messageId)).n;
}

export function listEntries(messageId) {
  return getDb()
    .prepare('SELECT user_id FROM giveaway_entries WHERE message_id=? ORDER BY entered_at, user_id')
    .all(String(messageId))
    .map((row) => row.user_id);
}

export function hasEntered(messageId, userId) {
  return Boolean(getDb()
    .prepare('SELECT 1 AS yes FROM giveaway_entries WHERE message_id=? AND user_id=?')
    .get(String(messageId), String(userId)));
}

function insertGiveaway(row) {
  getDb().prepare(`
    INSERT INTO giveaways (
      message_id, guild_id, channel_id, host_id, prize, winners, ends_at,
      created_at, status, paused, paused_at, required_role_id, required_level, winner_ids
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.message_id, row.guild_id, row.channel_id, row.host_id, row.prize, row.winners,
    row.ends_at, nowSec(), 'active', 0, null, row.required_role_id || null,
    Number(row.required_level) || 0, '',
  );
}

function addEntry(messageId, guildId, userId) {
  getDb().prepare(`
    INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(message_id, user_id) DO NOTHING
  `).run(String(messageId), String(guildId), String(userId), nowSec());
}

function removeEntry(messageId, userId) {
  getDb().prepare('DELETE FROM giveaway_entries WHERE message_id=? AND user_id=?')
    .run(String(messageId), String(userId));
}

/* ---------------------------------------------------------------- parsing */

export function parseDuration(text) {
  const pattern = /(\d{1,4})\s*([smhdw])/gi;
  let total = 0;
  let found = false;
  let match;
  while ((match = pattern.exec(String(text || '')))) {
    found = true;
    total += Number(match[1]) * UNITS[match[2].toLowerCase()];
  }
  return found && total >= MIN_SECONDS && total <= MAX_SECONDS ? total : 0;
}

/** Pull the message id out of a bare id or a Discord jump link. */
export function parseMessageId(text) {
  const match = /(\d{15,25})/.exec(String(text || ''));
  return match ? match[1] : null;
}

/**
 * `#channel 1h 2 Prize [--role @Role] [--level 5]` — the channel and duration
 * are mandatory, the winner count defaults to one.
 */
export function parseStartArgs(text, guild) {
  let rest = String(text || '').trim();
  if (!rest) return null;

  let channel = null;
  const channelMatch = /^(?:<#(\d+)>|(\d{15,25}))/.exec(rest);
  if (channelMatch) {
    const id = channelMatch[1] || channelMatch[2];
    channel = guild?.channels?.cache?.get(id) || null;
    rest = rest.slice(channelMatch[0].length).trim();
  }

  const durationMatch = /^(\d{1,4}\s*[smhdw](?:\s*\d{1,4}\s*[smhdw])*)/i.exec(rest);
  if (!durationMatch) return null;
  const duration = parseDuration(durationMatch[1]);
  rest = rest.slice(durationMatch[0].length).trim();

  let winners = 1;
  const winnersMatch = /^(\d{1,3})(?=\s|$)/.exec(rest);
  if (winnersMatch) {
    winners = Math.max(1, Math.min(MAX_WINNERS, Number(winnersMatch[1])));
    rest = rest.slice(winnersMatch[0].length).trim();
  }

  let requiredRoleId = null;
  const roleMatch = /--role\s+(?:<@&(\d+)>|(\d{15,25}))/i.exec(rest);
  if (roleMatch) {
    requiredRoleId = roleMatch[1] || roleMatch[2];
    rest = rest.replace(roleMatch[0], ' ');
  }

  let requiredLevel = 0;
  const levelMatch = /--level\s+(\d{1,3})/i.exec(rest);
  if (levelMatch) {
    requiredLevel = Math.max(0, Math.min(500, Number(levelMatch[1])));
    rest = rest.replace(levelMatch[0], ' ');
  }

  const prize = rest.replace(/\s+/g, ' ').trim().slice(0, MAX_PRIZE);
  if (!channel || !duration || !prize) return null;
  return { channel, duration, winners, prize, requiredRoleId, requiredLevel };
}

/* ------------------------------------------------------------------ embed */

function requirementLine(row) {
  const parts = [];
  if (Number(row.required_level) > 0) parts.push(`Level ${row.required_level}+`);
  if (row.required_role_id) parts.push(`<@&${row.required_role_id}>`);
  return parts.length ? parts.join(' · ') : 'None';
}

function winnerIdsFor(row, winners = null) {
  if (Array.isArray(winners)) return winners;
  return String(row.winner_ids || '').split(',').filter(Boolean);
}

export function buildGiveawayEmbed(row, { entries = countEntries(row.message_id), winners = null } = {}) {
  const ended = row.status !== 'active';
  const lines = [];
  if (ended) {
    const ids = winnerIdsFor(row, winners);
    lines.push('**Giveaway ended**', '');
    lines.push(ids.length ? `**Winner(s):** ${ids.map((id) => `<@${id}>`).join(', ')}` : '**Winner(s):** *No valid entries*');
    lines.push(`**Host:** <@${row.host_id}>`);
    lines.push(`**Entries:** ${entries}`);
  } else {
    lines.push(`React with ${ENTRY_EMOJI} to enter!`, '');
    lines.push(`**Host:** <@${row.host_id}>`);
    lines.push(`**Winners:** ${row.winners}`);
    lines.push(`**Ends:** <t:${row.ends_at}:R> (<t:${row.ends_at}:f>)`);
    lines.push(`**Entries:** ${entries}`);
    lines.push(`**Requirements:** ${requirementLine(row)}`);
    if (row.paused) lines.push('', '⏸ **Entries are paused.**');
  }

  const footer = ended
    ? `Ended · ${entries} ${entries === 1 ? 'entry' : 'entries'}`
    : `${row.winners} winner${Number(row.winners) === 1 ? '' : 's'} · react ${ENTRY_EMOJI} to enter`;

  return new EmbedBuilder()
    .setColor(ended ? config.colors.muted : config.colors.brand)
    .setTitle(`🎉 ${String(row.prize).slice(0, 250)}`)
    .setDescription(lines.join('\n').slice(0, 4000))
    .setFooter({ text: footer.slice(0, 2000) });
}

async function fetchChannelMessage(client, row) {
  const channel = await client.channels.fetch(row.channel_id).catch(() => null);
  if (!channel?.isTextBased?.()) return { channel: null, message: null };
  const message = await channel.messages.fetch(row.message_id).catch(() => null);
  return { channel, message };
}

async function refreshMessage(client, row) {
  const { message } = await fetchChannelMessage(client, row);
  if (!message) return;
  await message.edit({ embeds: [buildGiveawayEmbed(row)] }).catch(() => {});
}

/** Update the entry count at most once every few seconds per message. */
function scheduleRefresh(client, messageId) {
  const last = refreshes.get(messageId) || 0;
  if (Date.now() - last < REFRESH_MS) return;
  refreshes.set(messageId, Date.now());
  const row = getGiveaway(messageId);
  if (row) refreshMessage(client, row).catch(() => {});
}

/* ---------------------------------------------------------------- winners */

export function pickWinners(entries, count, exclude = new Set()) {
  const pool = entries.filter((id) => !exclude.has(String(id)));
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  return pool.slice(0, Math.max(1, count));
}

/**
 * End a giveaway (or reroll an ended one). Winners are drawn from the stored
 * entries, announced in the channel and written back to the original message.
 */
export async function finishGiveaway(client, messageId, { reroll = false, winnerCount = null } = {}) {
  const row = getGiveaway(messageId);
  if (!row) return { ok: false, reason: 'missing' };
  if (!reroll && row.status !== 'active') return { ok: false, reason: 'not-active' };
  if (reroll && row.status === 'deleted') return { ok: false, reason: 'deleted' };

  const entries = listEntries(row.message_id);
  const previous = new Set(reroll ? String(row.winner_ids || '').split(',').filter(Boolean) : []);
  const wanted = Math.max(1, Math.min(MAX_WINNERS, Number(winnerCount || row.winners || 1)));
  const winners = pickWinners(entries, wanted, previous);

  if (reroll) {
    const merged = [...new Set([...previous, ...winners])];
    getDb().prepare('UPDATE giveaways SET winner_ids=? WHERE message_id=?')
      .run(merged.join(','), row.message_id);
  } else {
    getDb().prepare("UPDATE giveaways SET status='ended', ended_at=?, winner_ids=?, paused=0 WHERE message_id=?")
      .run(nowSec(), winners.join(','), row.message_id);
  }

  const updated = getGiveaway(row.message_id);
  const { channel, message } = await fetchChannelMessage(client, row);
  if (message) {
    // Show the winners of this draw, not every earlier reroll winner.
    await message.edit({ embeds: [buildGiveawayEmbed(updated, { entries, winners })] }).catch(() => {});
  }
  if (channel) {
    const won = winners.length
      ? `Congratulations ${winners.map((id) => `<@${id}>`).join(', ')}! You won **${row.prize}**!`
      : `No valid entries, so **${row.prize}** has no winner.`;
    const content = `${reroll ? '🔄 **Reroll** — ' : '🎉 '}${won}`;
    const payload = {
      content,
      allowedMentions: { users: winners, parse: [] },
      reply: { messageReference: row.message_id, failIfNotExists: false },
    };
    await channel.send(payload).catch(() => channel.send({ content, allowedMentions: { users: winners, parse: [] } }).catch(() => {}));
  }
  return { ok: true, winners, row: updated };
}

/* ------------------------------------------------------------- reactions */

function entryIssue(row, member) {
  if (row.paused) return 'entries are paused right now.';
  if (row.required_role_id && !member.roles?.cache?.has(row.required_role_id)) {
    return `you need the <@&${row.required_role_id}> role.`;
  }
  const level = Number(row.required_level) || 0;
  if (level > 0) {
    const current = levelForXP(getXPBalance(row.guild_id, member.id));
    if (current < level) return `you need to be at least level ${level} (you are level ${current}).`;
  }
  return null;
}

export async function handleGiveawayReaction(reaction, user) {
  if (!user || user.bot) return false;
  if (reaction.emoji?.name !== ENTRY_EMOJI) return false;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  if (reaction.message?.partial) await reaction.message.fetch().catch(() => null);

  const row = getGiveaway(reaction.message?.id);
  if (!row || row.status !== 'active') return false;

  const guild = reaction.message?.guild || null;
  if (!guild) return false;
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return false;

  const issue = entryIssue(row, member);
  if (issue) {
    await reaction.users.remove(user.id).catch(() => {});
    await member.send({ content: `You cannot enter the **${row.prize}** giveaway: ${issue}` }).catch(() => {});
    return true;
  }

  if (hasEntered(row.message_id, user.id)) return true;
  addEntry(row.message_id, row.guild_id, user.id);
  scheduleRefresh(guild.client, row.message_id);
  return true;
}

export async function handleGiveawayReactionRemove(reaction, user) {
  if (!user || user.bot) return false;
  if (reaction.emoji?.name !== ENTRY_EMOJI) return false;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  const row = getGiveaway(reaction.message?.id);
  if (!row || row.status !== 'active') return false;
  removeEntry(row.message_id, user.id);
  scheduleRefresh(reaction.client, row.message_id);
  return true;
}

/* ---------------------------------------------------------------- commands */

export function canManageGiveaways(member) {
  if (!member) return false;
  if (member.permissions?.has?.(FLAGS.ManageGuild) || member.permissions?.has?.(FLAGS.ManageMessages)) return true;
  const roles = member.roles?.cache ? [...member.roles.cache.values()] : [];
  return roles.some((role) => /giveaway/i.test(role.name)
    && /(host|manager|admin|team|staff|moderator|mod)\b/i.test(role.name));
}

function reply(message, content) {
  return message.reply({ content, allowedMentions: { parse: [] } }).catch(() => {});
}

async function startGiveaway(message, parsed) {
  const { channel, duration, winners, prize, requiredRoleId, requiredLevel } = parsed;
  const me = message.guild.members.me;
  const permissions = channel.permissionsFor?.(me);
  if (!permissions?.has?.([FLAGS.ViewChannel, FLAGS.SendMessages, FLAGS.EmbedLinks])) {
    return reply(message, `I need View Channel, Send Messages and Embed Links in ${channel}.`);
  }
  if (listActiveGiveaways(message.guild.id).length >= MAX_ACTIVE_PER_GUILD) {
    return reply(message, `There are already ${MAX_ACTIVE_PER_GUILD} running giveaways in this server.`);
  }

  if (requiredRoleId && !message.guild.roles.cache.has(requiredRoleId)) {
    return reply(message, 'That required role does not exist in this server.');
  }

  const endsAt = nowSec() + duration;
  const draft = {
    message_id: '0',
    guild_id: message.guild.id,
    channel_id: channel.id,
    host_id: message.author.id,
    prize,
    winners,
    ends_at: endsAt,
    status: 'active',
    paused: 0,
    required_role_id: requiredRoleId,
    required_level: requiredLevel,
    winner_ids: '',
  };
  const sent = await channel.send({ embeds: [buildGiveawayEmbed(draft, { entries: 0 })] }).catch((error) => {
    log.warn(`could not post a giveaway in ${channel.id}: ${error.message}`);
    return null;
  });
  if (!sent) return reply(message, 'I could not post the giveaway in that channel.');
  draft.message_id = sent.id;
  insertGiveaway(draft);
  await sent.react(ENTRY_EMOJI).catch(() => {});
  return reply(message, `🎉 Giveaway for **${prize}** started in ${channel}. [Jump to it](${sent.url})`);
}

async function endFromCommand(message, rest) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, 'Usage: `gend <message id or link>`');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  if (row.status !== 'active') return reply(message, 'That giveaway has already ended.');
  const result = await finishGiveaway(message.client, id);
  if (!result.ok) return reply(message, 'I could not end that giveaway.');
  return reply(message, result.winners.length
    ? `🎉 Ended — winner(s): ${result.winners.map((userId) => `<@${userId}>`).join(', ')}.`
    : '🎉 Ended — there were no valid entries.');
}

async function rerollFromCommand(message, rest) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, 'Usage: `greroll <message id or link> [winners]`');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  if (row.status === 'active') return reply(message, 'End that giveaway first, then reroll it.');
  const countMatch = /\s(\d{1,2})\s*$/.exec(String(rest));
  const result = await finishGiveaway(message.client, id, { reroll: true, winnerCount: countMatch ? Number(countMatch[1]) : null });
  if (!result.ok) return reply(message, 'I could not reroll that giveaway.');
  return reply(message, result.winners.length
    ? `🔄 Rerolled — new winner(s): ${result.winners.map((userId) => `<@${userId}>`).join(', ')}.`
    : '🔄 Rerolled — there were no other entries.');
}

async function pauseFromCommand(message, rest, paused) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, `Usage: \`${paused ? 'gpause' : 'gresume'} <message id or link>\``);
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  if (row.status !== 'active') return reply(message, 'That giveaway has already ended.');
  if (paused && row.paused) return reply(message, 'That giveaway is already paused.');
  if (!paused && !row.paused) return reply(message, 'That giveaway is not paused.');

  if (paused) {
    getDb().prepare('UPDATE giveaways SET paused=1, paused_at=? WHERE message_id=?').run(nowSec(), row.message_id);
  } else {
    const pausedFor = Math.max(0, nowSec() - Number(row.paused_at || nowSec()));
    getDb().prepare('UPDATE giveaways SET paused=0, paused_at=NULL, ends_at=ends_at+? WHERE message_id=?')
      .run(pausedFor, row.message_id);
  }
  const updated = getGiveaway(row.message_id);
  await refreshMessage(message.client, updated);
  return reply(message, paused
    ? `⏸ Entries paused for **${row.prize}**.`
    : `▶️ Entries resumed for **${row.prize}**.`);
}

async function deleteFromCommand(message, rest) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, 'Usage: `gdelete <message id or link>`');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  getDb().prepare("UPDATE giveaways SET status='deleted' WHERE message_id=?").run(row.message_id);
  getDb().prepare('DELETE FROM giveaway_entries WHERE message_id=?').run(row.message_id);
  const { message: posted } = await fetchChannelMessage(message.client, row);
  if (posted) await posted.delete().catch(() => {});
  return reply(message, `🗑 Deleted the giveaway for **${row.prize}**.`);
}

async function listFromCommand(message) {
  const rows = listActiveGiveaways(message.guild.id);
  if (!rows.length) return reply(message, 'There are no running giveaways in this server.');
  const lines = rows.slice(0, 15).map((row) => {
    const ends = `<t:${row.ends_at}:R>`;
    const paused = row.paused ? ' · ⏸ paused' : '';
    return `• **${row.prize}** — ${countEntries(row.message_id)} entries · ends ${ends}${paused} · [open](https://discord.com/channels/${row.guild_id}/${row.channel_id}/${row.message_id})`;
  });
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setTitle(`🎉 Running giveaways (${rows.length})`)
    .setDescription(lines.join('\n').slice(0, 4000));
  return message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}

/**
 * Handles the bare `gstart` / `gend` / … triggers. Returns true when the
 * message was a giveaway command. Non-managers get no reply at all, so the
 * commands stay secret.
 */
export async function handleGiveawayMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const match = /^(gstart|gend|greroll|gpause|gresume|gdelete|glist)(?:\s+([\s\S]*))?$/i.exec(message.content.trim());
  if (!match) return false;
  if (!canManageGiveaways(message.member)) return false;

  const command = match[1].toLowerCase();
  const rest = String(match[2] || '').trim();
  // Hosts already passed a moderation check, so the giveaway commands work in
  // the giveaway channel itself instead of only in #bot-commands.

  try {
    if (command === 'gstart') {
      const parsed = parseStartArgs(rest, message.guild);
      if (!parsed) {
        await reply(message, 'Usage: `gstart #channel 1h 2 Nitro [--role @Role] [--level 5]` — duration uses s, m, h or d.');
        return true;
      }
      await startGiveaway(message, parsed);
      return true;
    }
    if (command === 'gend') { await endFromCommand(message, rest); return true; }
    if (command === 'greroll') { await rerollFromCommand(message, rest); return true; }
    if (command === 'gpause') { await pauseFromCommand(message, rest, true); return true; }
    if (command === 'gresume') { await pauseFromCommand(message, rest, false); return true; }
    if (command === 'gdelete') { await deleteFromCommand(message, rest); return true; }
    await listFromCommand(message);
    return true;
  } catch (error) {
    log.error(`${command} failed in ${message.guild.id}`, error);
    await reply(message, `That giveaway command failed: ${error.message || 'Discord rejected the change.'}`);
    return true;
  }
}

/* -------------------------------------------------------------- scheduler */

/** Ends giveaways whose timer ran out, including after a restart. */
export function startGiveawayScheduler(client) {
  const tick = async () => {
    let due = [];
    try {
      due = getDb()
        .prepare("SELECT message_id FROM giveaways WHERE status='active' AND paused=0 AND ends_at<=?")
        .all(nowSec());
    } catch (error) {
      log.warn(`giveaway lookup failed: ${error.message}`);
      return;
    }
    for (const row of due) {
      await finishGiveaway(client, row.message_id).catch((error) => {
        log.warn(`could not end giveaway ${row.message_id}: ${error.message}`);
      });
    }
  };
  const timer = setInterval(() => { tick().catch(() => {}); }, 20_000);
  timer.unref?.();
  tick().catch(() => {});
  return timer;
}

export const __testing = { parseDuration, parseMessageId, parseStartArgs, pickWinners, buildGiveawayEmbed };
