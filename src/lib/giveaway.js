/**
 * Secret giveaway commands: `gstart`, `gend`, `greroll`, `gpause`, `gresume`,
 * `gdelete`, `glist` and `gwinner`.
 *
 * They are bare-text triggers (no slash command, no command slot), so the whole
 * system is driven from message content, reactions and a small scheduler that
 * ends giveaways even after a restart.
 *
 * Entry is the 🎉 reaction. A giveaway may require a role and/or a minimum
 * server level, and the same member can only enter once.
 */
import { randomInt } from 'node:crypto';
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField } from 'discord.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { primaryOwnerIds } from './owners.js';
import { getXPBalance, levelForXP } from './xp.js';

const log = logger.child('giveaways');

export const ENTRY_EMOJI = '🎉';
export const ENTRY_BUTTON_PREFIX = 'giveaway:enter';
const BLOX_GUILD_ID = '1571249248761028638';
const BLOX_GIVEAWAY_CHANNEL_ID = '1581646081622679603';
const BLOX_ENTRY_ROLES = [
  { id: '1586730388481384675', bonus: 1, label: 'Entry' },
  { id: '1586730390058573927', bonus: 2, label: 'Entries' },
  { id: '1586730391547547699', bonus: 3, label: 'Entries' },
  { id: '1586730393519001892', bonus: 4, label: 'Entries' },
  { id: '1586730395288735926', bonus: 5, label: 'Entries' },
  { id: '1586730396652019898', bonus: 2, label: 'Entries' },
  { id: '1586730398363295766', bonus: 3, label: 'Entries' },
];
const FLAGS = PermissionsBitField.Flags;
const MIN_SECONDS = 10;
const MAX_SECONDS = 60 * 60 * 24 * 60;
const MAX_ACTIVE_PER_GUILD = 25;
const MAX_WINNERS = 20;
const MAX_PRIZE = 180;
const REFRESH_MS = 4000;
const AUTO_DELETE_DELAY_SECONDS = 30;
const cleanupInFlight = new Set();
const UNITS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

/** Every secret command with its usage, shown in the help menu. */
export const GIVEAWAY_COMMAND_HELP = [
  ['gstart #channel 1h 2 Nitro', 'Start a giveaway. Duration uses s, m, h or d (1h30m works too); the number before the prize is the winner count. Add `--role @Role` and/or `--level 5` for entry requirements, `--code XXXX` when the prize is a pass or redeem code, and `--image <url>` (or `--gif`) to show an image or gif on the embed.'],
  ['gend <message id or link>', 'End a running giveaway now and draw its winners.'],
  ['greroll <message id or link> [winners]', 'Draw new winners for a giveaway that already ended.'],
  ['gpause <message id or link>', 'Pause entries and stop the countdown.'],
  ['gresume <message id or link>', 'Resume entries and add back the paused time.'],
  ['gdelete <message id or link>', 'Delete the giveaway message and its entries.'],
  ['glist', 'List this server’s running giveaways with jump links.'],
  ['gextra <message id> @member <count>', 'Give a member extra entries (up to 20) so their reaction counts more than once. Use 0 to remove them.'],
  ['gcode <message id> <code>', 'Attach or replace the pass/redeem code. Winners are DM’d it automatically; `gcode <id> remove` clears it.'],
  ['gclaim <message id>', 'Winners only: get the redeem code again in a DM.'],
  ['giveaway', 'Open the giveaway panel: start, end, list and delete from one card. Use `/giveaway list` to see every running giveaway, `/giveaway winner` to choose a winner now and `/giveaway prepick` to hide a winner for the end.'],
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

export function listEndedGiveaways(guildId) {
  return getDb()
    .prepare("SELECT * FROM giveaways WHERE guild_id=? AND status='ended' ORDER BY ended_at DESC")
    .all(guildId);
}

export function countEntries(messageId) {
  return getDb().prepare('SELECT COUNT(*) AS n FROM giveaway_entries WHERE message_id=?').get(String(messageId)).n;
}

/** Total chances in the draw, including bonus entries. */
export function entryWeight(messageId) {
  const row = getGiveaway(messageId);
  const query = row?.extra_entries_enabled === 0
    ? 'SELECT COUNT(*) AS n FROM giveaway_entries WHERE message_id=?'
    : 'SELECT COALESCE(SUM(1+bonus),0) AS n FROM giveaway_entries WHERE message_id=?';
  return getDb().prepare(query).get(String(messageId)).n;
}

export function roleBonusForMember(row, member) {
  if (!row || row.extra_entries_enabled === 0 || row.guild_id !== BLOX_GUILD_ID
    || row.channel_id !== BLOX_GIVEAWAY_CHANNEL_ID) return 0;
  return BLOX_ENTRY_ROLES.reduce((sum, perk) => sum + (member?.roles?.cache?.has(perk.id) ? perk.bonus : 0), 0);
}

export function giveawayEntryComponents(row) {
  if (!row || row.status !== 'active') return [];
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(ENTRY_BUTTON_PREFIX)
      .setLabel('Enter giveaway')
      .setEmoji(ENTRY_EMOJI)
      .setStyle(ButtonStyle.Success),
  )];
}

export function listEntryRows(messageId) {
  return getDb()
    .prepare('SELECT user_id, bonus FROM giveaway_entries WHERE message_id=? ORDER BY entered_at, user_id')
    .all(String(messageId));
}

export function listEntries(messageId) {
  return listEntryRows(messageId).map((row) => row.user_id);
}

/** Grant (or clear) bonus entries for a member, creating their entry if needed. */
export function setBonusEntries(messageId, guildId, userId, bonus) {
  const value = Math.max(0, Math.min(20, Number(bonus) || 0));
  // Clearing a bonus must not turn someone who never entered into an entrant.
  if (value === 0) {
    getDb().prepare('UPDATE giveaway_entries SET bonus=0 WHERE message_id=? AND user_id=?')
      .run(String(messageId), String(userId));
    return 0;
  }
  getDb().prepare(`
    INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at, bonus)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(message_id, user_id) DO UPDATE SET bonus=excluded.bonus
  `).run(String(messageId), String(guildId), String(userId), nowSec(), value);
  return value;
}

export function setPrizeCode(messageId, code) {
  getDb().prepare('UPDATE giveaways SET prize_code=? WHERE message_id=?').run(code || null, String(messageId));
}

/** Attach or clear the image/gif shown on a giveaway embed. */
export function setGiveawayImage(messageId, url) {
  getDb().prepare('UPDATE giveaways SET image_url=? WHERE message_id=?').run(url || null, String(messageId));
}

/** Set or clear the hidden winner that wins when the giveaway ends. */
export function setPrewinner(messageId, userId) {
  getDb().prepare('UPDATE giveaways SET prewinner_id=? WHERE message_id=?')
    .run(userId ? String(userId) : null, String(messageId));
  return getGiveaway(messageId);
}

/** Record that a winner received the code, so the same claim is visible later. */
export function markCodeClaimed(messageId, userId) {
  const row = getGiveaway(messageId);
  if (!row) return false;
  const claimed = new Set(String(row.code_claimed_by || '').split(',').filter(Boolean));
  claimed.add(String(userId));
  getDb().prepare('UPDATE giveaways SET code_claimed_by=? WHERE message_id=?')
    .run([...claimed].join(','), String(messageId));
  return true;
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
      created_at, status, paused, paused_at, required_role_id, required_level, winner_ids, prize_code, image_url, prewinner_id,
      extra_entries_enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.message_id, row.guild_id, row.channel_id, row.host_id, row.prize, row.winners,
    row.ends_at, nowSec(), 'active', 0, null, row.required_role_id || null,
    Number(row.required_level) || 0, '', row.prize_code || null, row.image_url || null,
    row.prewinner_id || null, row.extra_entries_enabled === 0 ? 0 : 1,
  );
}

function addEntry(messageId, guildId, userId, bonus = 0) {
  getDb().prepare(`
    INSERT INTO giveaway_entries (message_id, guild_id, user_id, entered_at, bonus)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(message_id, user_id) DO NOTHING
  `).run(String(messageId), String(guildId), String(userId), nowSec(), Math.max(0, Number(bonus) || 0));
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

  // A pass or redeem code is stored privately and only sent to the winner.
  let prizeCode = null;
  const codeMatch = /(?:--code|code:)\s*(\S+)/i.exec(rest);
  if (codeMatch) {
    prizeCode = codeMatch[1].slice(0, 200);
    rest = rest.replace(codeMatch[0], ' ');
  }

  // An optional image or gif shown on the giveaway embed.
  let imageUrl = null;
  const imageMatch = /(?:--image|--gif|image:)\s*(\S+)/i.exec(rest);
  if (imageMatch) {
    imageUrl = imageMatch[1].slice(0, 2000);
    rest = rest.replace(imageMatch[0], ' ');
  }

  const prize = rest.replace(/\s+/g, ' ').trim().slice(0, MAX_PRIZE);
  if (!channel || !duration || !prize) return null;
  return { channel, duration, winners, prize, requiredRoleId, requiredLevel, prizeCode, imageUrl };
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

function entriesLine(weight, members) {
  if (weight === members) return `**Entries:** ${weight}`;
  return `**Entries:** ${weight} (${members} member${members === 1 ? '' : 's'}, ${weight - members} bonus)`;
}

export function buildGiveawayEmbed(row, {
  entries = entryWeight(row.message_id),
  members = countEntries(row.message_id),
  winners = null,
} = {}) {
  const ended = row.status !== 'active';
  const lines = [];
  if (ended) {
    const ids = winnerIdsFor(row, winners);
    lines.push('**Giveaway ended**', '');
    lines.push(ids.length ? `**Winner(s):** ${ids.map((id) => `<@${id}>`).join(', ')}` : '**Winner(s):** *No valid entries*');
    lines.push(`**Host:** <@${row.host_id}>`);
    lines.push(entriesLine(entries, members));
    if (row.prize_code) lines.push('', '🎁 A redeem code is attached — the winner has been DM’d it.');
  } else {
    lines.push(`React with ${ENTRY_EMOJI} to enter!`, '');
    lines.push(`**Host:** <@${row.host_id}>`);
    lines.push(`**Winners:** ${row.winners}`);
    lines.push(`**Ends:** <t:${row.ends_at}:R> (<t:${row.ends_at}:f>)`);
    lines.push(entriesLine(entries, members));
    lines.push(`**Requirements:** ${requirementLine(row)}`);
    if (row.prize_code) lines.push('**Redeem code:** attached — sent to the winner in DMs.');
    if (row.paused) lines.push('', '⏸ **Entries are paused.**');
  }

  const footer = ended
    ? `Ended · ${entries} ${entries === 1 ? 'entry' : 'entries'}`
    : `${row.winners} winner${Number(row.winners) === 1 ? '' : 's'} · react ${ENTRY_EMOJI} to enter`;

  const embed = new EmbedBuilder()
    .setColor(ended ? config.colors.muted : config.colors.brand)
    .setTitle(`🎉 ${String(row.prize).slice(0, 250)}`)
    .setDescription(lines.join('\n').slice(0, 4000))
    .setFooter({ text: footer.slice(0, 2000) });
  if (!ended && row.extra_entries_enabled !== 0 && row.guild_id === BLOX_GUILD_ID
    && row.channel_id === BLOX_GIVEAWAY_CHANNEL_ID) {
    embed.addFields({
      name: '🎟️ Extra Entries',
      value: BLOX_ENTRY_ROLES.map((perk) => `▸ <@&${perk.id}> — **+${perk.bonus}** ${perk.label}`).join('\n'),
      inline: false,
    });
  }
  if (row.image_url) embed.setImage(String(row.image_url).slice(0, 2000));
  return embed;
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
  await message.edit({ embeds: [buildGiveawayEmbed(row)], components: giveawayEntryComponents(row) }).catch(() => {});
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

/**
 * Draw winners without duplicates. Entries may be ids or `{ id, weight }`
 * objects; a weight above one is a bonus entry, so that member has more
 * chances while still winning at most once per draw.
 */
export function pickWinners(entries, count, exclude = new Set()) {
  const pool = entries
    .map((entry) => (typeof entry === 'string' ? { id: entry, weight: 1 } : entry))
    .filter((entry) => !exclude.has(String(entry.id)))
    .map((entry) => ({ id: String(entry.id), weight: Math.max(1, Number(entry.weight) || 1) }));
  const picked = [];
  const wanted = Math.max(1, count);
  while (picked.length < wanted && pool.length) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = randomInt(total);
    let index = 0;
    for (; index < pool.length; index += 1) {
      roll -= pool[index].weight;
      if (roll < 0) break;
    }
    const [winner] = pool.splice(Math.min(index, pool.length - 1), 1);
    picked.push(winner.id);
  }
  return picked;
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

  const entryRows = listEntryRows(row.message_id);
  const members = entryRows.length;
  const entryBonus = (entry) => row.extra_entries_enabled === 0 ? 0 : Number(entry.bonus) || 0;
  const entries = entryRows.reduce((sum, entry) => sum + 1 + entryBonus(entry), 0);
  const previous = new Set(reroll ? String(row.winner_ids || '').split(',').filter(Boolean) : []);
  const wanted = Math.max(1, Math.min(MAX_WINNERS, Number(winnerCount || row.winners || 1)));
  const prewinner = !reroll && row.prewinner_id ? String(row.prewinner_id) : null;
  let winners;
  if (prewinner) {
    // The hidden pre-picked winner wins first; extra slots are drawn normally.
    const rest = wanted > 1
      ? pickWinners(
        entryRows.map((entry) => ({ id: entry.user_id, weight: 1 + entryBonus(entry) })),
        wanted - 1,
        new Set([...previous, prewinner]),
      )
      : [];
    winners = [prewinner, ...rest];
  } else {
    winners = pickWinners(
      entryRows.map((entry) => ({ id: entry.user_id, weight: 1 + entryBonus(entry) })),
      wanted,
      previous,
    );
  }

  if (reroll) {
    const merged = [...new Set([...previous, ...winners])];
    getDb().prepare('UPDATE giveaways SET winner_ids=? WHERE message_id=?')
      .run(merged.join(','), row.message_id);
  } else {
    const endedAt = nowSec();
    getDb().prepare("UPDATE giveaways SET status='ended', ended_at=?, winner_ids=?, paused=0, delete_after=? WHERE message_id=?")
      .run(endedAt, winners.join(','), endedAt + AUTO_DELETE_DELAY_SECONDS, row.message_id);
  }

  const updated = getGiveaway(row.message_id);
  const { channel, message } = await fetchChannelMessage(client, row);
  if (message) {
    // Show the winners of this draw, not every earlier reroll winner.
    await message.edit({ embeds: [buildGiveawayEmbed(updated, { entries, members, winners })], components: giveawayEntryComponents(updated) }).catch(() => {});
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
  // A pass or redeem code goes straight to the winner's DMs.
  const codeDelivered = await deliverPrizeCode(channel, updated, winners);
  return { ok: true, winners, row: updated, codeDelivered };
}

/** DM the attached code to each winner; fall back to a channel ping. */
export async function deliverPrizeCode(channel, row, winners) {
  if (!row?.prize_code || !winners.length) return 0;
  const guild = channel?.guild || null;
  let delivered = 0;
  for (const userId of winners) {
    const member = await guild?.members?.fetch(userId).catch(() => null);
    const sent = await member?.send({
      content: [
        `🎉 You won **${row.prize}** in **${guild?.name || 'the server'}**!`,
        '',
        `Your redeem code: ||${row.prize_code}||`,
        `Run \`gclaim ${row.message_id}\` any time to get it again.`,
      ].join('\n'),
      allowedMentions: { parse: [] },
    }).catch(() => null);
    if (sent) {
      delivered += 1;
    } else {
      await channel?.send({
        content: `<@${userId}> your redeem code is ready — open your DMs, or run \`gclaim ${row.message_id}\` here.`,
        allowedMentions: { users: [userId], parse: [] },
      }).catch(() => {});
    }
  }
  return delivered;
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

function entryTotalForMember(row, member) {
  return 1 + roleBonusForMember(row, member);
}

export async function handleGiveawayEntryComponent(interaction) {
  if (!interaction.isButton?.() || interaction.customId !== ENTRY_BUTTON_PREFIX) return false;
  const row = getGiveaway(interaction.message?.id);
  if (!row || row.guild_id !== interaction.guildId || row.status !== 'active') {
    await interaction.reply({ content: 'That giveaway is no longer running.', ephemeral: true }).catch(() => {});
    return true;
  }
  const member = interaction.member;
  const issue = entryIssue(row, member);
  if (issue) {
    await interaction.reply({ content: `You cannot enter this giveaway: ${issue}`, ephemeral: true }).catch(() => {});
    return true;
  }
  const alreadyEntered = hasEntered(row.message_id, interaction.user.id);
  if (!alreadyEntered) addEntry(row.message_id, row.guild_id, interaction.user.id, roleBonusForMember(row, member));
  const stored = getDb().prepare('SELECT bonus FROM giveaway_entries WHERE message_id=? AND user_id=?')
    .get(row.message_id, interaction.user.id);
  const total = 1 + (row.extra_entries_enabled === 0 ? 0 : Number(stored?.bonus) || 0);
  scheduleRefresh(interaction.client, row.message_id);
  await interaction.reply({
    content: alreadyEntered
      ? `You are already entered with **${total} total entries**!`
      : `You entered with **${total} total entries**!`,
    ephemeral: true,
  }).catch(() => {});
  return true;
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
  const bonus = roleBonusForMember(row, member);
  addEntry(row.message_id, row.guild_id, user.id, bonus);
  await member.send({ content: `You entered **${row.prize}** with **${entryTotalForMember(row, member)} total entries**!` })
    .catch(() => {});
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

/**
 * Post and store a giveaway. Shared by `gstart` and the giveaway panel, so
 * both paths validate the same way and store the same row.
 */
export async function createGiveaway({ guild, hostId, parsed }) {
  const { channel, duration, winners, prize, requiredRoleId, requiredLevel, prizeCode } = parsed;
  const permissions = channel.permissionsFor?.(guild.members?.me);
  if (!permissions?.has?.([FLAGS.ViewChannel, FLAGS.SendMessages, FLAGS.EmbedLinks])) {
    return { ok: false, reason: 'permissions' };
  }
  if (listActiveGiveaways(guild.id).length >= MAX_ACTIVE_PER_GUILD) {
    return { ok: false, reason: 'limit' };
  }
  if (requiredRoleId && !guild.roles.cache.has(requiredRoleId)) {
    return { ok: false, reason: 'role' };
  }

  const draft = {
    message_id: '0',
    guild_id: guild.id,
    channel_id: channel.id,
    host_id: hostId,
    prize,
    winners,
    ends_at: nowSec() + duration,
    status: 'active',
    paused: 0,
    required_role_id: requiredRoleId,
    required_level: requiredLevel,
    winner_ids: '',
    prize_code: prizeCode || null,
    image_url: parsed?.imageUrl || parsed?.image || parsed?.image_url || null,
    prewinner_id: parsed?.prewinnerId || parsed?.prewinner_id || null,
  };
  draft.extra_entries_enabled = parsed?.extraEntriesEnabled === false ? 0 : 1;
  const sent = await channel.send({
    embeds: [buildGiveawayEmbed(draft, { entries: 0 })],
    components: giveawayEntryComponents(draft),
    allowedMentions: { parse: [] },
  }).catch((error) => {
    log.warn(`could not post a giveaway in ${channel.id}: ${error.message}`);
    return null;
  });
  if (!sent) return { ok: false, reason: 'send' };
  draft.message_id = sent.id;
  insertGiveaway(draft);
  await sent.react?.(ENTRY_EMOJI).catch(() => {});
  return { ok: true, messageId: sent.id, url: sent.url, prize };
}

async function startGiveaway(message, parsed) {
  const result = await createGiveaway({
    guild: message.guild,
    hostId: message.author.id,
    parsed,
  });
  if (!result.ok) {
    const reasons = {
      permissions: `I need View Channel, Send Messages and Embed Links in ${parsed.channel}.`,
      limit: `There are already ${MAX_ACTIVE_PER_GUILD} running giveaways in this server.`,
      role: 'That required role does not exist in this server.',
      send: 'I could not post the giveaway in that channel.',
    };
    return reply(message, reasons[result.reason] || 'I could not start that giveaway.');
  }
  return reply(message, `🎉 Giveaway for **${parsed.prize}** started in ${parsed.channel}. [Jump to it](${result.url})${parsed.prizeCode ? '\n🎁 The redeem code is attached and will be DM’d to the winner.' : ''}`);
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

/** Delete a giveaway, its entries and the Discord message. */
export async function deleteGiveaway(client, row) {
  getDb().prepare("UPDATE giveaways SET status='deleted', delete_after=NULL, deleted_at=COALESCE(deleted_at, ?) WHERE message_id=?")
    .run(nowSec(), row.message_id);
  getDb().prepare('DELETE FROM giveaway_entries WHERE message_id=?').run(row.message_id);
  const { message: posted } = await fetchChannelMessage(client, row);
  if (posted) await posted.delete().catch(() => {});
  return true;
}

async function deleteFromCommand(message, rest) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, 'Usage: `gdelete <message id or link>`');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  await deleteGiveaway(message.client, row);
  return reply(message, `🗑 Deleted the giveaway for **${row.prize}**.`);
}

async function extraFromCommand(message, rest) {
  const id = parseMessageId(rest);
  const mention = /<@!?(\d+)>/.exec(rest);
  if (!id || !mention) return reply(message, 'Usage: `gextra <message id> @member <count>` — count 0 removes the bonus.');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  if (row.status !== 'active') return reply(message, 'That giveaway has already ended.');
  const member = await message.guild.members.fetch(mention[1]).catch(() => null);
  if (!member) return reply(message, 'I could not find that member in this server.');

  const countText = rest.slice(mention.index + mention[0].length).trim();
  const count = Number.parseInt(countText, 10);
  if (!Number.isFinite(count)) {
    const current = listEntryRows(id).find((entry) => entry.user_id === member.id);
    return reply(message, `<@${member.id}> has **${Number(current?.bonus) || 0}** bonus entr${Number(current?.bonus) === 1 ? 'y' : 'ies'} in that giveaway.`);
  }
  const bonus = setBonusEntries(id, row.guild_id, member.id, count);
  await refreshMessage(message.client, getGiveaway(id));
  return reply(message, bonus
    ? `🎟 <@${member.id}> now has **${bonus}** bonus entr${bonus === 1 ? 'y' : 'ies'} (${bonus + 1} chances in total).`
    : `🎟 Cleared the bonus entries for <@${member.id}>.`);
}

async function codeFromCommand(message, rest) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, 'Usage: `gcode <message id> <code>` — or `gcode <message id> remove`.');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  const code = rest.slice(rest.indexOf(id) + id.length).trim();
  if (!code) {
    return reply(message, row.prize_code
      ? 'A code is attached to that giveaway. Use `gcode <id> <new code>` to replace it or `gcode <id> remove` to clear it.'
      : 'No code is attached yet. Use `gcode <id> <code>`.');
  }
  if (/^remove$/i.test(code)) {
    setPrizeCode(id, null);
    await refreshMessage(message.client, getGiveaway(id));
    return reply(message, '🗑 Removed the redeem code from that giveaway.');
  }
  setPrizeCode(id, code.slice(0, 200));
  await refreshMessage(message.client, getGiveaway(id));
  const winners = String(row.winner_ids || '').split(',').filter(Boolean);
  if (row.status !== 'active' && winners.length) {
    const { channel } = await fetchChannelMessage(message.client, row);
    const delivered = await deliverPrizeCode(channel, getGiveaway(id), winners);
    return reply(message, `🎁 Code saved and sent to **${delivered}** winner(s) by DM.`);
  }
  return reply(message, '🎁 Code attached. It is hidden from the embed and will be DM’d to the winner.');
}

/** End a giveaway with hand-picked winners. */
export async function chooseGiveawayWinners(client, messageId, winnerIds) {
  const row = getGiveaway(messageId);
  if (!row || row.status === 'deleted') return { ok: false, reason: 'missing' };
  const winners = [...new Set(winnerIds.map(String))].slice(0, MAX_WINNERS);
  if (!winners.length) return { ok: false, reason: 'empty' };

  const entryRows = listEntryRows(row.message_id);
  const members = entryRows.length;
  const entries = entryRows.reduce((sum, entry) => sum + 1 + (row.extra_entries_enabled === 0 ? 0 : Number(entry.bonus || 0)), 0);
  const endedAt = nowSec();
  getDb()
    .prepare("UPDATE giveaways SET status='ended', ended_at=COALESCE(ended_at, ?), winner_ids=?, paused=0, delete_after=COALESCE(delete_after, ?) WHERE message_id=?")
    .run(endedAt, winners.join(','), endedAt + AUTO_DELETE_DELAY_SECONDS, row.message_id);

  const updated = getGiveaway(row.message_id);
  const { channel, message } = await fetchChannelMessage(client, row);
  if (message) {
    await message.edit({ embeds: [buildGiveawayEmbed(updated, { entries, members, winners })], components: giveawayEntryComponents(updated) }).catch(() => {});
  }
  if (channel) {
    const content = `🏆 **Winner chosen** — congratulations ${winners.map((id) => `<@${id}>`).join(', ')}! You won **${row.prize}**!`;
    const payload = {
      content,
      allowedMentions: { users: winners, parse: [] },
      reply: { messageReference: row.message_id, failIfNotExists: false },
    };
    await channel.send(payload).catch(() => channel.send({ content, allowedMentions: { users: winners, parse: [] } }).catch(() => {}));
  }
  const codeDelivered = await deliverPrizeCode(channel, updated, winners);
  return { ok: true, winners, row: updated, codeDelivered };
}

async function winnerFromCommand(message, rest) {
  const id = parseMessageId(rest);
  const mentions = [...String(rest).matchAll(/<@!?(\d+)>/g)].map((match) => match[1]);
  if (!id || !mentions.length) return reply(message, 'Usage: `gwinner <message id or link> @member [@member ...]`');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  if (row.status === 'deleted') return reply(message, 'That giveaway was deleted.');
  const winners = [];
  for (const userId of [...new Set(mentions)].slice(0, MAX_WINNERS)) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) return reply(message, `I could not find <@${userId}> in this server.`);
    winners.push(member.id);
  }
  const result = await chooseGiveawayWinners(message.client, id, winners);
  if (!result.ok) return reply(message, 'I could not set the winner for that giveaway.');
  return reply(message, `🏆 Winner(s) for **${row.prize}**: ${winners.map((userId) => `<@${userId}>`).join(', ')}.`);
}

async function claimFromCommand(message, rest) {
  const id = parseMessageId(rest);
  if (!id) return reply(message, 'Usage: `gclaim <message id or link>`');
  const row = getGiveaway(id);
  if (!row || row.guild_id !== message.guild.id) return reply(message, 'I could not find that giveaway in this server.');
  const winners = String(row.winner_ids || '').split(',').filter(Boolean);
  if (!winners.includes(message.author.id)) return reply(message, 'Only a winner of that giveaway can claim its prize.');
  if (!row.prize_code) return reply(message, 'That giveaway has no redeem code attached.');

  const sent = await message.author.send({
    content: [
      `🎁 Your prize for **${row.prize}** in **${message.guild.name}**:`,
      '',
      `Redeem code: ||${row.prize_code}||`,
    ].join('\n'),
    allowedMentions: { parse: [] },
  }).catch(() => null);
  if (!sent) return reply(message, 'I could not DM you. Open your DMs from this server and run the command again.');
  markCodeClaimed(id, message.author.id);
  return reply(message, '📬 Sent your redeem code by DM.');
}

/**
 * Change a giveaway's setup after it was posted. Only the fields in `patch`
 * are written; the caller passes the recalculated `endsAt` for a new duration.
 */
export function updateGiveawaySetup(messageId, patch) {
  const row = getGiveaway(messageId);
  if (!row) return null;
  const next = { ...row, ...patch };
  getDb()
    .prepare(`UPDATE giveaways SET
      prize=?, winners=?, required_role_id=?, required_level=?, prize_code=?, image_url=?, ends_at=?, extra_entries_enabled=?
      WHERE message_id=?`)
    .run(
      next.prize,
      next.winners,
      next.required_role_id || null,
      next.required_level || 0,
      next.prize_code || null,
      next.image_url || null,
      Number(next.ends_at),
      next.extra_entries_enabled === 0 ? 0 : 1,
      String(messageId),
    );
  return getGiveaway(messageId);
}

/** The running-giveaway list, shared by `glist`, `/giveaway list` and the panel. */
export function buildGiveawayListEmbeds(rows) {
  if (!rows?.length) return [];
  const lines = rows.map((row) => {
    const prize = String(row.prize || 'Giveaway').slice(0, 70);
    const ends = `<t:${row.ends_at}:R>`;
    const paused = row.paused ? ' · ⏸ paused' : '';
    return `• **${prize}** — ${countEntries(row.message_id)} entries · ends ${ends}${paused} · [open](https://discord.com/channels/${row.guild_id}/${row.channel_id}/${row.message_id})`;
  });
  const chunks = [];
  let current = [];
  let length = 0;
  for (const line of lines) {
    if (current.length && length + line.length + 1 > 3800) {
      chunks.push(current);
      current = [];
      length = 0;
    }
    current.push(line);
    length += line.length + 1;
  }
  if (current.length) chunks.push(current);
  return chunks.map((chunk, index) => {
    const part = chunks.length > 1 ? ` · ${index + 1}/${chunks.length}` : '';
    return new EmbedBuilder()
      .setColor(config.colors.brand)
      .setTitle(`🎉 Running giveaways (${rows.length})${part}`)
      .setDescription(chunk.join('\n'));
  });
}

/** Single-embed helper kept for older callers. */
export function buildGiveawayListEmbed(rows) {
  return buildGiveawayListEmbeds(rows)[0] || null;
}

async function listFromCommand(message) {
  const embeds = buildGiveawayListEmbeds(listActiveGiveaways(message.guild.id));
  if (!embeds.length) return reply(message, 'There are no running giveaways in this server.');
  return message.reply({ embeds, allowedMentions: { parse: [] } }).catch(() => {});
}

/**
 * Handles the bare `gstart` / `gend` / … triggers. Returns true when the
 * message was a giveaway command. Non-managers get no reply at all, so the
 * commands stay secret.
 */
export async function handleGiveawayMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const match = /^(gstart|gend|greroll|gpause|gresume|gdelete|glist|gextra|gcode|gclaim|gwinner)(?:\s+([\s\S]*))?$/i.exec(message.content.trim());
  if (!match) return false;

  const command = match[1].toLowerCase();
  const rest = String(match[2] || '').trim();
  // `gclaim` is for winners; every other giveaway command is staff-only.
  if (command !== 'gclaim' && !canManageGiveaways(message.member)) return false;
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
    if (command === 'gextra') { await extraFromCommand(message, rest); return true; }
    if (command === 'gcode') { await codeFromCommand(message, rest); return true; }
    if (command === 'gclaim') { await claimFromCommand(message, rest); return true; }
    if (command === 'gwinner') { await winnerFromCommand(message, rest); return true; }
    await listFromCommand(message);
    return true;
  } catch (error) {
    log.error(`${command} failed in ${message.guild.id}`, error);
    await reply(message, `That giveaway command failed: ${error.message || 'Discord rejected the change.'}`);
    return true;
  }
}

/* ------------------------------------------------------------- auto-delete */

function splitIds(value) {
  return String(value || '').split(',').map((id) => id.trim()).filter(Boolean);
}

function isoFromSeconds(value) {
  const seconds = Number(value);
  return seconds > 0 ? new Date(seconds * 1000).toISOString() : null;
}

function inlineCode(value) {
  return `\`${String(value || '').replace(/`/g, "'")}\``;
}

async function fetchLogUser(client, guild, userId) {
  const cached = client.users?.cache?.get?.(userId);
  if (cached) return cached;
  const fetched = await client.users?.fetch?.(userId).catch?.(() => null);
  if (fetched) return fetched;
  const member = await guild?.members?.fetch?.(userId).catch?.(() => null);
  return member?.user || null;
}

/** DM the full giveaway record to the bot owner, with a JSON file attached. */
async function sendGiveawayLog(client, row, { channel, guild, messageDeleted = false } = {}) {
  const entries = listEntryRows(row.message_id);
  const winners = splitIds(row.winner_ids);
  const claimed = splitIds(row.code_claimed_by);
  const prize = String(row.prize || 'Giveaway');
  const guildName = guild?.name || row.guild_id;
  const channelText = channel?.name ? `#${channel.name}` : row.channel_id;
  const chances = entries.reduce((sum, entry) => sum + 1 + (row.extra_entries_enabled === 0 ? 0 : Number(entry.bonus || 0)), 0);
  const url = `https://discord.com/channels/${row.guild_id}/${row.channel_id}/${row.message_id}`;
  const loggedAt = nowSec();
  const participantLines = entries.slice(0, 15).map((entry) => {
    const bonus = row.extra_entries_enabled === 0 ? 0 : Number(entry.bonus) || 0;
    return `• <@${entry.user_id}>${bonus ? ` (+${bonus} bonus)` : ''}`;
  });
  if (entries.length > 15) participantLines.push(`…and ${entries.length - 15} more in the attached JSON.`);

  const fields = [
    {
      name: 'Server & channel',
      value: `${guildName.slice(0, 100)} · ${channelText.slice(0, 100)}\n[Giveaway message](${url}) · ID ${inlineCode(row.message_id)}`,
    },
    {
      name: 'Prize & host',
      value: `**${prize.slice(0, 180)}**\nHost: <@${row.host_id}>\nRequirements: ${requirementLine(row)}${row.prewinner_id ? `\nHidden winner: <@${row.prewinner_id}>` : ''}`,
    },
    {
      name: 'Winners',
      value: winners.length ? winners.map((id) => `<@${id}>`).join(', ') : 'No valid entries',
    },
    {
      name: 'Entries',
      value: `${entries.length} member${entries.length === 1 ? '' : 's'} · ${chances} total chance${chances === 1 ? '' : 's'} · wanted ${row.winners}\n${participantLines.length ? participantLines.join('\n') : 'No entries.'}`,
    },
    {
      name: 'Timeline',
      value: `Created: <t:${row.created_at}:f>\nEnded: <t:${row.ended_at || loggedAt}:f>\nAuto-deleted: <t:${loggedAt}:f>`,
    },
  ];
  if (row.prize_code) {
    fields.push({
      name: 'Redeem code',
      value: `Code: ${inlineCode(row.prize_code)}\nClaimed by: ${claimed.length ? claimed.map((id) => `<@${id}>`).join(', ') : 'nobody recorded'}`,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(config.colors.muted)
    .setTitle(`📋 Giveaway log — ${prize}`.slice(0, 256))
    .setDescription(`**${row.status === 'ended' ? 'Ended' : row.status}** · The giveaway message was ${messageDeleted ? 'deleted' : 'already gone'} automatically.`)
    .addFields(fields)
    .setFooter({ text: 'Full giveaway row and every entry are in the attached JSON file.' });

  const record = {
    version: 1,
    logged_at: isoFromSeconds(loggedAt),
    guild: { id: row.guild_id, name: guildName },
    channel: { id: row.channel_id, name: channel?.name || null },
    giveaway: {
      ...row,
      created_at_iso: isoFromSeconds(row.created_at),
      ended_at_iso: isoFromSeconds(row.ended_at || loggedAt),
      auto_deleted_at: loggedAt,
      auto_deleted_at_iso: isoFromSeconds(loggedAt),
    },
    winners,
    entries: entries.map((entry) => ({ ...entry, entered_at_iso: isoFromSeconds(entry.entered_at) })),
    code_claimed_by: claimed,
    message_deleted: Boolean(messageDeleted),
  };
  const json = Buffer.from(JSON.stringify(record, null, 2), 'utf8');
  const fileName = `giveaway-${row.message_id}-log.json`;
  let delivered = 0;
  for (const ownerId of primaryOwnerIds()) {
    const user = await fetchLogUser(client, guild, ownerId);
    if (!user?.send) {
      log.warn(`could not find giveaway log recipient ${ownerId}`);
      continue;
    }
    const sent = await user.send({
      content: `📋 **Giveaway log — ${prize}** ended in **${guildName}**. The giveaway message was deleted automatically. Full data is attached.`,
      embeds: [embed],
      files: [new AttachmentBuilder(json, { name: fileName })],
      allowedMentions: { parse: [] },
    }).catch((error) => {
      log.warn(`could not DM giveaway log to ${ownerId}: ${error.message}`);
      return null;
    });
    if (sent) delivered += 1;
  }
  if (!delivered) log.warn(`giveaway ${row.message_id} log was not delivered to any owner`);
  return delivered;
}

/** Delete an ended giveaway's message once, then DM its full log to the owner. */
export async function cleanupEndedGiveaway(client, messageId) {
  const id = String(messageId || '');
  if (!id || cleanupInFlight.has(id)) return { ok: false, reason: 'busy' };
  cleanupInFlight.add(id);
  try {
    const row = getGiveaway(id);
    if (!row || row.status !== 'ended') return { ok: false, reason: 'not-ended' };
    if (row.deleted_at) return { ok: false, reason: 'already-deleted' };
    if (row.delete_after && Number(row.delete_after) > nowSec()) return { ok: false, reason: 'not-due' };

    const { channel, message } = await fetchChannelMessage(client, row);
    let messageDeleted = false;
    if (message) {
      try {
        await message.delete();
        messageDeleted = true;
      } catch (error) {
        if (error?.code === 10008) {
          messageDeleted = true;
        } else {
          log.warn(`could not auto-delete giveaway ${id}: ${error.message}`);
          return { ok: false, reason: 'delete-failed' };
        }
      }
    }

    const guild = channel?.guild || client.guilds?.cache?.get?.(row.guild_id) || null;
    const delivered = await sendGiveawayLog(client, row, { channel, guild, messageDeleted });
    getDb().prepare('UPDATE giveaways SET deleted_at=?, delete_after=NULL WHERE message_id=?')
      .run(nowSec(), id);
    return { ok: true, delivered, messageDeleted };
  } finally {
    cleanupInFlight.delete(id);
  }
}

/* -------------------------------------------------------------- scheduler */

/** Ends due giveaways, then auto-deletes ended ones and DMs their logs. */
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

    let ended = [];
    try {
      ended = getDb()
        .prepare("SELECT message_id FROM giveaways WHERE status='ended' AND deleted_at IS NULL AND COALESCE(delete_after, COALESCE(ended_at, created_at) + ?) <= ?")
        .all(AUTO_DELETE_DELAY_SECONDS, nowSec());
    } catch (error) {
      log.warn(`ended giveaway lookup failed: ${error.message}`);
      return;
    }
    for (const row of ended) {
      await cleanupEndedGiveaway(client, row.message_id).catch((error) => {
        log.warn(`could not clean up giveaway ${row.message_id}: ${error.message}`);
      });
    }
  };
  const timer = setInterval(() => { tick().catch(() => {}); }, 20_000);
  timer.unref?.();
  tick().catch(() => {});
  return timer;
}

/** Pause an active giveaway's entries and countdown. */
export async function pauseGiveaway(client, row) {
  if (!row || row.status !== 'active' || row.paused) return { ok: false, reason: 'not-pausable' };
  getDb().prepare('UPDATE giveaways SET paused=1, paused_at=? WHERE message_id=?').run(nowSec(), row.message_id);
  const updated = getGiveaway(row.message_id);
  await refreshMessage(client, updated);
  return { ok: true, row: updated };
}

/** Resume a paused giveaway and add the paused time back to its deadline. */
export async function resumeGiveaway(client, row) {
  if (!row || row.status !== 'active' || !row.paused) return { ok: false, reason: 'not-paused' };
  const pausedFor = Math.max(0, nowSec() - Number(row.paused_at || nowSec()));
  getDb().prepare('UPDATE giveaways SET paused=0, paused_at=NULL, ends_at=ends_at+? WHERE message_id=?')
    .run(pausedFor, row.message_id);
  const updated = getGiveaway(row.message_id);
  await refreshMessage(client, updated);
  return { ok: true, row: updated };
}

/** Refresh a giveaway message's embed; exported for the panel. */
export async function refreshGiveawayMessage(client, row) {
  await refreshMessage(client, row);
}

export const __testing = { parseDuration, parseMessageId, parseStartArgs, pickWinners, buildGiveawayEmbed };
