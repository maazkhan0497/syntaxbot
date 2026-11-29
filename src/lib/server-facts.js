/**
 * Server facts answered in plain words.
 *
 * When someone asks the bot about the server itself â€” the owner, member count,
 * boosts, channels, roles, a currency, how to earn â€” it answers in one or two
 * short sentences instead of posting an embed. Everything about the guild is
 * read live, so the numbers are never stale. The embed panel stays on
 * `/serverinfo` for people who want the full card.
 */
import { ChannelType } from 'discord.js';
import { CURRENCIES } from './aotr-data.js';
import { EARNING_ORDER, EARNINGS } from './rpg-config.js';
import { config } from './config.js';

/** Thousands separators without relying on the host's ICU locale data. */
const num = (value) => { let digits = String(Math.trunc(Number(value) || 0)); let out = ''; while (digits.length > 3) { out = ',' + digits.slice(-3) + out; digits = digits.slice(0, -3); } return digits + out; };

const VERIFICATION = {
  0: 'none',
  1: 'low (verified email)',
  2: 'medium (registered 5+ minutes)',
  3: 'high (member for 10+ minutes)',
  4: 'highest (verified phone)',
};

/** Read everything we know about a guild in one pass. */
export function guildFacts(guild) {
  const channels = [...(guild?.channels?.cache?.values?.() || [])];
  const roles = [...(guild?.roles?.cache?.values?.() || [])].filter((role) => role.id !== guild?.id);
  const text = channels.filter(
    (channel) => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement,
  ).length;
  const voice = channels.filter(
    (channel) => channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice,
  ).length;
  const categories = channels.filter((channel) => channel.type === ChannelType.GuildCategory).length;
  const ownerMember = guild?.members?.cache?.get?.(guild?.ownerId);
  return {
    name: guild?.name || 'this server',
    ownerId: guild?.ownerId || null,
    ownerName:
      ownerMember?.user?.username ||
      ownerMember?.displayName ||
      guild?.ownerId ||
      'unknown',
    members: Number(guild?.memberCount || 0),
    boosts: Number(guild?.premiumSubscriptionCount || 0),
    tier: Number(guild?.premiumTier || 0),
    created: Number(guild?.createdTimestamp || 0),
    channels: { total: channels.length, text, voice, categories },
    roles: roles.map((role) => role.name).filter(Boolean),
    verification: VERIFICATION[Number(guild?.verificationLevel || 0)] || 'unknown',
  };
}

/** Compact one-block summary used as AI context. */
export function guildSummary(guild) {
  const facts = guildFacts(guild);
  const created = facts.created ? new Date(facts.created).toISOString().slice(0, 10) : 'unknown';
  return [
    `Server: ${facts.name}`,
    `Owner: ${facts.ownerName}`,
    `Members: ${num(facts.members)} | Boosts: ${num(facts.boosts)} (tier ${facts.tier})`,
    `Created: ${created} | Verification: ${facts.verification}`,
    `Channels: ${facts.channels.total} (${facts.channels.text} text, ${facts.channels.voice} voice, ${facts.channels.categories} categories)`,
    `Roles (${facts.roles.length}): ${facts.roles.slice(0, 30).join(', ') || 'none'}`,
  ].join('\n');
}

function ownerAnswer(facts) {
  return `The owner of **${facts.name}** is **${facts.ownerName}**. They have full admin rights and the final say on staff decisions.`;
}

function membersAnswer(facts) {
  return `**${facts.name}** has **${num(facts.members)} members** right now, with **${num(facts.boosts)} boosts** (level ${facts.tier}).`;
}

function channelsAnswer(facts) {
  const { total, text, voice, categories } = facts.channels;
  return `There are **${total} channels** â€” ${text} text, ${voice} voice and ${categories} categories.`;
}

function rolesAnswer(facts) {
  const list = facts.roles.slice(0, 12);
  return [
    `There are **${facts.roles.length} roles** here.`,
    list.length ? `Main ones: ${list.join(', ')}.` : '',
    'Collectible role cards come from `/shop roles`, level roles unlock automatically, and staff roles are given by staff.',
  ]
    .filter(Boolean)
    .join(' ');
}

function createdAnswer(facts) {
  if (!facts.created) return `I could not read when **${facts.name}** was created.`;
  const date = new Date(facts.created).toISOString().slice(0, 10);
  return `**${facts.name}** was created on **${date}**.`;
}

function boostAnswer(facts) {
  if (!facts.boosts) return `No boosts right now â€” **${facts.name}** is at boost level 0.`;
  return `**${num(facts.boosts)} boosts** at the moment, which puts the server at **level ${facts.tier}**. Boosters get the booster role and perks.`;
}

function verificationAnswer(facts) {
  return `Verification level is **${facts.verification}**.`;
}

/* ------------------------------------------------------------- the economy */

function currencyAnswer(name) {
  const wanted = name.toLowerCase().replace(/[â€™']/g, "'");
  const currency = CURRENCIES.find((entry) =>
    entry.name.toLowerCase().replace(/[â€™']/g, "'").includes(wanted),
  );
  if (!currency) return null;
  return `**${currency.name}** â€” ${currency.use.replace(/^The /, 'the ')} You get them from: ${currency.obtain.replace(/\.$/, '')}.`;
}

function gemsAnswer() {
  const gems = CURRENCIES.find((entry) => entry.name === 'Gems');
  return [
    '**Gems** are the AOTR premium currency â€” they pay trade tax, market crates and cosmetics.',
    'You earn them from kill-streak rewards (Hard 10â†’25, Severe 20â†’50, Aberrant 30â†’75 per 50 kills without dying), from missions, and from Robux.',
    gems ? '' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function shardsAnswer() {
  const rows = EARNING_ORDER.slice(0, 5).map((key) => {
    const entry = EARNINGS[key];
    return `\`/${key}\` (${entry.min}â€“${entry.max})`;
  });
  return [
    '**Titan Shards** are the server currency.',
    `Easiest sources: ${rows.join(', ')}, plus chatting levels you up for more.`,
    '`/earning` shows every cooldown and `/balance` shows your wallet.',
  ].join(' ');
}

function rankAnswer() {
  return 'You earn XP by chatting and sitting in voice channels â€” no farming commands needed. `/rank` shows your card, `/level` your progress and `/xpleaderboard` the top members. Level roles unlock automatically every few levels.';
}

function shopAnswer() {
  return '`/shop` sells collectible role cards, equipment (swords, helmets, armor, boots, rings), cigarettes, apartments, buildings, jets, yachts and infrastructure. Buying a role card gives you the real Discord role straight away. `/shop restock` and `/market` cover the rest.';
}

function invitesAnswer() {
  return [
    'Invite people with an invite link from the invite screen â€” `/invites` shows your count, who joined through you and the leaderboard.',
    'Invite rewards are handed out by staff.',
  ].join(' ');
}

function rulesAnswer() {
  return [
    'Short version: be respectful, no NSFW, no advertising or DM spam, no scamming, and follow Discord + AOTR ToS.',
    'Trades go through `/values` and a middleman for anything big; carries are paid in Titan Shards only.',
    'The full rules, moderation ladder, carry and trading guidelines are under `/serverinfo`.',
  ].join(' ');
}

function tradeAnswer() {
  return 'Check any trade with `/aotr trade offer:<what you give> want:<what you get>` â€” it totals both sides in keys and flags scams. High-value trades should use a middleman, and always check `/vouches` before trusting someone.';
}

function staffAnswer(facts) {
  const staff = facts.roles.filter((role) => /staff|mod|admin|owner|helper/i.test(role));
  return [
    'Staff are the members with the moderation roles.',
    staff.length ? `Here that means: ${staff.slice(0, 69).join(', ')}.` : '',
    'Ping a moderator or open a ticket with `/ticket` If something needs attention.',
  ]
    .filter(Boolean)
    .join(' ');
}

function roleLookup(content, guild) {
  const text = content.toLowerCase();
  const ask = /\b(how (?:do|can) (?:the )?(?:sserver |discord )?owner|who owns (?:the|this)? ?(?:server|discord)|server owner)\b/.test(text);
  if (!ask) return null;
  const roles = [...(guild?.roles?.cache?.values?.() || [])];
  const match = roles.find((role) => {
    const name = String(role.name || '').toLowerCase();
    return name.length > 2 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text);
  });
  if (!match) return null;
  const name = match.name;
  if (/staff|mod|admin|owner|helper/i.test(name)) return `**${name}** is a staff role â€” staff give it to members they pick, you cannot buy it.`;
  if (/level|lv/i.test(name)) return `**${name}** unlocks automatically when you reach the level it is tied to. Keep chatting and check \`/level\`.`;
  return `**${name}** is a collectible role card: buy it in \`/shop roles\` and the Discord role is added to you immediately.`;
}

/* ---------------------------------------------------------------- matching */

const CHECKS = [
  { test: /\b(who(?:'s| is) (?:the )?(?:sserver |discord )?owner|who owns (?:the|this)? ?(?:server|discord)|server owner)\b/, answer: ownerAnswer },
  { test: /\b(how many (?:channels|people|users)|member count|how members)‹Ë[œİÙ\ˆY[X™\œĞ[œİÙ\ˆKˆÈ\İˆ×ŠİÈX[H
Î˜Ú[›™[ß^Ú[›™[ß›ÚXÙHÚ[›™[Ê_Ú[›™[Ûİ[
W‹Ë[œİÙ\ˆÚ[›™[Ğ[œİÙ\ˆKˆÈ\İˆ×ŠİÈX[H›Û\ßÚ]›Û\ßÚXÚ›Û\ß›ÛH\İ\İ
ÎH
OÜ›Û\ÊW‹Ë[œİÙ\ˆ›Û\Ğ[œİÙ\ˆKˆÈ\İˆ×ŠÚ[ˆØ\È
Î_\ÊHÙ\™\ˆ
Î›XY_Ü™X]Y
_Ù\™\ˆ
Î˜YÙ_Ü™X]Y
_İÈÛ\È
Î_\ÊHÙ\™\ŠW‹Ë[œİÙ\ˆÜ™X]Y[œİÙ\ˆKˆÈ\İˆ×Š›ÛÜİÏß›ÛÜİ]™[š]›È]™[
W‹Ë[œİÙ\ˆ›ÛÜİ[œİÙ\ˆKˆÈ\İˆ×™\šYšXØ][Ûˆ]™[‹Ë[œİÙ\ˆ™\šYšXØ][Û[œİÙ\ˆKˆÈ\İˆ×œİY™—Ÿ›[Ù\˜]ÜœÏ×ŸÚÈ\™HH
Î›[ÙßYZ[œÊW‹Ë[œİÙ\ˆİY™[œİÙ\ˆKˆÈ\İˆ×™Ù[\Ï×‹Ë[œİÙ\ˆÙ[\Ğ[œİÙ\ˆKˆÈ\İˆ×Š][ˆ
OÜÚ\™Ï×Ÿ˜İ\œ™[˜ŞWŸšİÈ
Î™ßØ[ŠHHX\›—ŸšİÈÈX\›—‹Ë[œİÙ\ˆÚ\™Ğ[œİÙ\ˆKˆÈ\İˆ×Š]™[Ïß˜[šÚ[™ß˜[šÈ\
W‹Ë[œİÙ\ˆ˜[šĞ[œİÙ\ˆKˆÈ\İˆ×œÚÜŸÚ]Ø[ˆH^W‹Ë[œİÙ\ˆÚÜ[œİÙ\ˆKˆÈ\İˆ×š[š]\Ï×ŸšİÈ
Î™ßØ[ŠHH[š]W‹Ë[œİÙ\ˆ[š]\Ğ[œİÙ\ˆKˆÈ\İˆ×œ[\Ï×‹Ë[œİÙ\ˆ[\Ğ[œİÙ\ˆKˆÈ\İˆ×˜Y\Ï×Ÿ˜Y[™×Ÿ^‹Ë[œİÙ\ˆ˜YP[œİÙ\ˆK—NÂ‚˜ÛÛœİÕT”‘SÖWÕÓÔ‘ÈH×ŠÙ^\ÏßÛÛØÜ›ÛÏßX\ÚÜÏßÜ[œÏß™\ÛÛ˜[˜ÙJW‹ÎÂ‚‹ÊŠ‚ˆ
ˆ™]\›œÈHÚÜÜÚÙ[ˆ[œİÙ\‹Üˆ[Ú[ˆHY\ÜØYÙH\È›İH]Y\İ[Û‚ˆ
ˆX›İ]HÙ\™\‹ˆ[™ÙY[İÜÈ˜\™HÜXÈÛÜ™È
›İÛ™\È‹œ›Û\ÈŠHœ›ÛBˆ
ˆÛÛY[Û™HÚÈ[X™\˜][HY™\ÜÙYH›İ‚ˆ
‹Â™^Ü[˜İ[Ûˆš[™Ù\™\‘˜Xİ
ÛÛ[İZ[È[™ÙYH˜[ÙHHHßJHÂˆÛÛœİ^Hİš[™ÊÛÛ[	ÉÊKÓİÙ\Ø\ÙJ
Kœ™\XÙJ×ÊËÙË	È	ÊKš[J
NÂˆYˆ
]^
H™]\›ˆ[Â‚ˆËÈÛ›H]Y\İ[ÛœÈÙ]˜XİÎˆHY\ÜØYÙH]Y\™[HY[[ÛœÈHÚÜÚİ[ˆËÈİ^H›Ü›X[ÛÛ™\œØ][Û‹‚ˆÛÛœİ\ÚÙYH^š[˜ÛY\Ê	ÏÉÊH×ŠİßÚ]ÚßÚXÚÚ\™_Ú[ŸÈ[İ_Ù\ÊW‹Ë\İ
^
NÂˆYˆ
X\ÚÙY	‰ˆ\[™ÙY
H™]\›ˆ[Â‚ˆÛÛœİ›ÛHH›ÛSÛÚİ\
^İZ[
NÂˆYˆ
›ÛJH™]\›ˆ›ÛNÂ‚ˆ›Üˆ
ÛÛœİÚXÚÈÙˆÒPÒÔÊHÂˆYˆ
XÚXÚË\İ\İ
^
JHÛÛ[YNÂˆ™]\›ˆÚXÚË˜[œİÙ\ŠİZ[˜XİÊİZ[
KİZ[
NÂˆB‚ˆÛÛœİİ\œ™[˜ŞHH^›X]Ú
ÕT”‘SÖWÕÓÔ‘ÊOË–ÌNÂˆYˆ
İ\œ™[˜ŞJHÂˆÛÛœİ[œİÙ\ˆHİ\œ™[˜ŞP[œİÙ\Šİ\œ™[˜ŞJNÂˆYˆ
[œİÙ\ŠH™]\›ˆ[œİÙ\ÂˆB‚ˆYˆ
[™ÙY
HÂˆYˆ
×›İÛ™\—‹Ë\İ
^
JH™]\›ˆİÛ™\[œİÙ\ŠİZ[˜XİÊİZ[
JNÂˆYˆ
×œ›Û\Ï×‹Ë\İ
^
JH™]\›ˆ›Û\Ğ[œİÙ\ŠİZ[˜XİÊİZ[
JNÂˆYˆ
×˜Ú[›™[Ï×‹Ë\İ
^
JH™]\›ˆÚ[›™[Ğ[œİÙ\ŠİZ[˜XİÊİZ[
JNÂˆYˆ
×˜›ÛÜİÏ×‹Ë\İ
^
JH™]\›ˆ›ÛÜİ[œİÙ\ŠİZ[˜XİÊİZ[
JNÂˆB‚ˆ™]\›ˆ[ÂŸB