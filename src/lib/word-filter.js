/**
 * Bad-word protection: deletes messages with slurs or strong profanity and
 * tells the author why in the channel.
 *
 * On for every server by default (like anti-nuke protection). A server manager
 * turns it off or on with `/protection words action:off|on`.
 *
 * Matching is word based, so normal words that only contain a bad word (for
 * example "class", "cook" or "scrap") are never flagged. Leetspeak, long
 * repeated letters, punctuation between letters and spaced-out letters are
 * handled.
 */
import { PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';

const log = logger.child('word-filter');

/** Slurs and strong profanity that are never allowed in chat. */
export const BAD_WORDS = [
  // profanity
  'fuck', 'fucks', 'fucked', 'fucker', 'fuckers', 'fucking', 'fuckin', 'fuckin', 'fuckface', 'fuckhead', 'fuckboy', 'fucktard',
  'motherfucker', 'motherfuckers', 'motherfucking', 'motherfuck',
  'fuk', 'fukk', 'fuking', 'fux', 'fuxk', 'fck', 'fcking', 'fckin', 'fuq', 'phuck', 'phuk',
  'shit', 'shits', 'shitty', 'shitting', 'bullshit',
  'bitch', 'bitches', 'bitching', 'bitchy', 'sonofabitch',
  'bastard', 'bastards', 'asshole', 'assholes', 'arsehole', 'dick', 'dicks', 'dickhead', 'dickheads',
  'pussy', 'pussies', 'cunt', 'cunts', 'slut', 'sluts', 'slutty', 'whore', 'whores', 'twat', 'wanker',
  'bollocks', 'prick', 'pricks', 'douche', 'douchebag', 'jackass', 'dumbass', 'dumbasses',
  'cock', 'cocks', 'cocksucker', 'blowjob', 'handjob', 'porn', 'porno', 'horny',
  'rape', 'raped', 'raping', 'rapist', 'rapists', 'molest', 'pedo', 'pedophile', 'incest',
  'damn', 'damned', 'goddamn',
  // slurs
  'nigga', 'niggas', 'niggaz', 'nigger', 'niggers', 'niggah', 'nigguh', 'nigg',
  'fag', 'fags', 'faggot', 'faggots', 'fagot', 'fagots', 'dyke', 'dykes', 'tranny', 'trannies', 'shemale',
  'retard', 'retards', 'retarded', 'retardation',
  'spic', 'spics', 'chink', 'chinks', 'kike', 'kikes', 'wetback', 'beaner', 'coon', 'coons',
  'towelhead', 'raghead', 'gook', 'paki', 'wop', 'dago', 'cripple', 'crippled',
];

const LEET = {
  0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g',
  '@': 'a', $: 's', '!': 'i', '|': 'i',
};

/** Compare form of one word: lowercase, with 3+ repeated letters shortened. */
export function canonicalWord(word) {
  return String(word || '').toLowerCase().replace(/(.)\1{2,}/g, '$1');
}

const BAD_SET = new Set(BAD_WORDS.map(canonicalWord));

function normalizeText(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[013456789@$!|]/g, (char) => LEET[char] || char);
}

/** Words in a message, with punctuation between letters removed (f.u.c.k → fuck). */
export function wordTokens(text) {
  return normalizeText(text)
    .replace(/([a-z])[^a-z0-9\s]+(?=[a-z])/g, '$1')
    .split(/[^a-z]+/)
    .filter((token) => token.length >= 2);
}

/** Bad words found in a message. Empty list when the message is clean. */
export function findBadWords(text) {
  const found = [];
  for (const token of wordTokens(text)) {
    if (BAD_SET.has(canonicalWord(token))) found.push(token);
  }
  if (found.length) return found;

  // Spaced-out letters: "n i g g a", "f u c k".
  const spaced = normalizeText(text).replace(/[^a-z]+/g, ' ');
  for (const run of spaced.match(/(?:\b[a-z]\s+){2,}[a-z]\b/g) || []) {
    if (BAD_SET.has(canonicalWord(run.replace(/\s+/g, '')))) found.push(run.trim());
  }
  return found;
}

export function containsBadWord(text) {
  return findBadWords(text).length > 0;
}

/* ---------------------------------------------------------------- settings */

function nowSec() { return Math.floor(Date.now() / 1000); }

export function getWordFilterSettings(guildId) {
  const db = getDb();
  const id = String(guildId);
  db.prepare('INSERT INTO word_filter_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(id, nowSec());
  return db.prepare('SELECT * FROM word_filter_settings WHERE guild_id = ?').get(id)
    || { guild_id: id, enabled: 1, updated_at: 0 };
}

export function updateWordFilterSettings(guildId, patch) {
  getWordFilterSettings(guildId);
  const entries = Object.entries(patch).filter(([key]) => key === 'enabled');
  if (entries.length) {
    getDb()
      .prepare(`UPDATE word_filter_settings SET ${entries.map(([key]) => `${key} = ?`).join(', ')}, updated_at = ? WHERE guild_id = ?`)
      .run(...entries.map(([, value]) => value), nowSec(), String(guildId));
  }
  return getWordFilterSettings(guildId);
}

/** On unless a manager turned it off for this server. */
export function isWordFilterEnabled(guildId) {
  try {
    const row = getDb().prepare('SELECT enabled FROM word_filter_settings WHERE guild_id = ?').get(String(guildId));
    if (!row) return true;
    return Number(row.enabled) !== 0;
  } catch {
    return true;
  }
}

/** Admins, managers, moderators and bots are not filtered. */
export function isWordFilterExempt(member, guild) {
  if (!member) return false;
  if (member.user?.bot) return true;
  if (String(member.id) === String(guild?.ownerId)) return true;
  if (isBotOwner(member.id)) return true;
  const permissions = member.permissions;
  return Boolean(
    permissions?.has?.(PermissionsBitField.Flags.Administrator)
    || permissions?.has?.(PermissionsBitField.Flags.ManageGuild)
    || permissions?.has?.(PermissionsBitField.Flags.ManageMessages)
    || permissions?.has?.(PermissionsBitField.Flags.ModerateMembers),
  );
}

/**
 * Handles one message. Returns true when the message was a bad-word message
 * that this module took care of, so the caller stops normal message handling.
 */
export async function handleWordFilterMessage(message) {
  const guild = message?.guild;
  if (!guild || !message.content) return false;
  if (!isWordFilterEnabled(guild.id)) return false;
  if (!containsBadWord(message.content)) return false;

  const member = message.member || await guild.members?.fetch?.(message.author.id).catch(() => null);
  if (isWordFilterExempt(member, guild)) return false;

  try {
    await message.delete();
  } catch (error) {
    log.warn(`could not delete a bad-word message in ${guild.name} (${guild.id}): ${error?.message || error}`);
    return true;
  }

  const notice = await message.channel?.send?.({
    content: `⚠️ <@${message.author.id}>, that word is not allowed in **${guild.name}**.`,
    allowedMentions: { parse: [] },
  }).catch(() => null);
  if (notice?.delete) {
    const timer = setTimeout(() => { notice.delete().catch(() => {}); }, 6000);
    timer.unref?.();
  }
  return true;
}

export const __testing = { canonicalWord, BAD_SET, findBadWords, wordTokens, normalizeText };
