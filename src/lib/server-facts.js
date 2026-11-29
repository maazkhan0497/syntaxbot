/**
 * Server facts answered in plain words.
 *
 * When someone asks the bot about the server itself — the owner, member count,
 * boosts, channels, roles, a currency, how to earn — it answers in one or two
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
  return `There are **${total} channels** — ${text} text, ${voice} voice and ${categories} categories.`;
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
  if (!facts.boosts) return `No boosts right now — **${facts.name}** is at boost level 0.`;
  return `**${num(facts.boosts)} boosts** at the moment, which puts the server at **level ${facts.tier}**. Boosters get the booster role and perks.`;
}

function verificationAnswer(facts) {
  return `Verification level is **${facts.verification}**.`;
}

/* ------------------------------------------------------------- the economy */

function currencyAnswer(name) {
  const wanted = name.toLowerCase().replace(/[’']/g, "'");
  const currency = CURRENCIES.find((entry) =>
    entry.name.toLowerCase().replace(/[’']/g, "'").includes(wanted),
  );
  if (!currency) return null;
  return `**${currency.name}** — ${currency.use.replace(/^The /, 'the ')} You get them from: ${currency.obtain.replace(/\.$/, '')}.`;
}

function gemsAnswer() {
  const gems = CURRENCIES.find((entry) => entry.name === 'Gems');
  return [
    '**Gems** are the AOTR premium currency — they pay trade tax, market crates and cosmetics.',
    'You earn them from kill-streak rewards (Hard 10→25, Severe 20→50, Aberrant 30→75 per 50 kills without dying), from missions, and from Robux.',
    gems ? '' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function shardsAnswer() {
  const rows = EARNING_ORDER.slice(0, 5).map((key) => {
    const entry = EARNINGS[key];
    return `\`/${key}\` (${entry.min}–${entry.max})`;
  });
  return [
    '**Titan Shards** are the server currency.',
    `Easiest sources: ${rows.join(', ')}, plus chatting levels you up for more.`,
    '`/earning` shows every cooldown and `/balance` shows your wallet.',
  ].join(' ');
}

function rankAnswer() {
  return 'You earn XP by chatting and sitting in voice channels — no farming commands needed. `/rank` shows your card, `/level` your progress and `/xpleaderboard` the top members. Level roles unlock automatically every few levels.';
}

function shopAnswer() {
  return '`/shop` sells collectible role cards, equipment (swords, helmets, armor, boots, rings), cigarettes, apartments, buildings, jets, yachts and infrastructure. Buying a role card gives you the real Discord role straight away. `/shop restock` and `/market` cover the rest.';
}

function invitesAnswer() {
  return [
    'Invite people with an invite link from the invite screen — `/invites` shows your count, who joined through you and the leaderboard.',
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
  return 'Check any trade with `/aotr trade offer:<what you give> want:<what you get>` — it totals both sides in keys and flags scams. High-value trades should use a middleman, and always check `/vouches` before trusting someone.';
}

function staffAnswer(facts) {
  const staff = facts.roles.filter((role) => /staff|mod|admin|owner|helper/i.test(role));
  return [
    'Staff are the members with the moderation roles.',
    staff.length ? `Here that means: ${staff.slice(0, 6).join(', ')}.` : '',
    'Ping a moderator or open a ticket with `/ticket` if something needs attention.',
  ]
    .filter(Boolean)
    .join(' ');
}

function roleLookup(content, guild) {
  const text = content.toLowerCase();
  const ask = /\b(how (?:do|can) i get|how to get|how do i become|what is|whats|what's)\b/.test(text);
  if (!ask) return null;
  const roles = [...(guild?.roles?.cache?.values?.() || [])].filter((role) => role.id !== guild?.id);
  const match = roles.find((role) => {
    const name = String(role.name || '').toLowerCase();
    return name.length > 2 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text);
  });
  if (!match) return null;
  const name = match.name;
  if (/staff|mod|admin|owner|helper/i.test(name)) return `**${name}** is a staff role — staff give it to members they pick, you cannot buy it.`;
  if (/level|lv/i.test(name)) return `**${name}** unlocks automatically when you reach the level it is tied to. Keep chatting and check \`/level\`.`;
  return `**${name}** is a collectible role card: buy it in \`/shop roles\` and the Discord role is added to you immediately.`;
}

/* ---------------------------------------------------------------- matching */

const CHECKS = [
  { test: /\b(who(?:'s| is) (?:the )?(?:server |discord )?owner|who owns (?:the|this)? ?(?:server|discord)|server owner)\b/, answer: ownerAnswer },
  { test: /\b(how many (?:members|people|users)|member count|how big is (?:the|this) server|how many members)\b/, answer: membersAnswer },
  { test: /\b(how many (?:channels|text channels|voice channels)|channel count)\b/, answer: channelsAnswer },
  { test: /\b(how many roles|what roles|which roles|role list|list (?:the )?roles)\b/, answer: rolesAnswer },
  { test: /\b(when was (?:the|this) server (?:made|created)|server (?:age|created)|how old is (?:the|this) server)\b/, answer: createdAnswer },
  { test: /\b(boosts?|boost level|nitro level)\b/, answer: boostAnswer },
  { test: /\bverification level\b/, answer: verificationAnswer },
  { test: /\bstaff\b|\bmoderators?\b|\bwho are the (?:mods|admins)\b/, answer: staffAnswer },
  { test: /\bgems?\b/, answer: gemsAnswer },
  { test: /\b(titan )?shards?\b|\bcurrency\b|\bhow (?:do|can) i earn\b|\bhow to earn\b/, answer: shardsAnswer },
  { test: /\b(xp|levels?|ranking|rank up)\b/, answer: rankAnswer },
  { test: /\bshop\b|\bwhat can i buy\b/, answer: shopAnswer },
  { test: /\binvites?\b|\bhow (?:do|can) i invite\b/, answer: invitesAnswer },
  { test: /\brules?\b/, answer: rulesAnswer },
  { test: /\btrades?\b|\btrading\b|\btax\b/, answer: tradeAnswer },
];

const CURRENCY_WORDS = /\b(keys?|gold|scrolls?|masks?|spins?|resonance)\b/;

/**
 * Returns a short spoken answer, or null when the message is not a question
 * about the server. `pinged` allows bare topic words ("owner?", "roles") from
 * someone who deliberately addressed the bot.
 */
export function findServerFact(content, guild, { pinged = false } = {}) {
  const text = String(content || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!text) return null;

  // Only questions get facts: a message that merely mentions the shop should
  // stay normal conversation.
  const asked = text.includes('?') || /\b(how|what|who|which|where|when|do you|does)\b/.test(text);
  if (!asked && !pinged) return null;

  const role = roleLookup(text, guild);
  if (role) return role;

  for (const check of CHECKS) {
    if (!check.test.test(text)) continue;
    return check.answer(guildFacts(guild), guild);
  }

  const currency = text.match(CURRENCY_WORDS)?.[0];
  if (currency) {
    const answer = currencyAnswer(currency);
    if (answer) return answer;
  }

  if (pinged) {
    if (/\bowner\b/.test(text)) return ownerAnswer(guildFacts(guild));
    if (/\broles?\b/.test(text)) return rolesAnswer(guildFacts(guild));
    if (/\bchannels?\b/.test(text)) return channelsAnswer(guildFacts(guild));
    if (/\bboosts?\b/.test(text)) return boostAnswer(guildFacts(guild));
  }

  return null;
}
