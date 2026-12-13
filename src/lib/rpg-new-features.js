import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getDb, inTransaction } from './db.js';
import { getRpgUser, creditBalance } from './rpg-db.js';
import { getFeatureConfig, logActivity, logTransaction } from './rpg-feature-config.js';
import { duelPower, dummyPower, rollWinner } from './rpg-pvp.js';
import { RPG } from './rpg-config.js';
import { logger } from './logger.js';

const log = logger.child('rpg-new-features');

const MENU_COLOR = 0x5865f2;
const GOOD_COLOR = 0x57f287;
const BAD_COLOR = 0xed4245;
const NEUTRAL_COLOR = 0x95a5a6;

const GIFS = [
  'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
];
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function num(value) { return Number(value || 0).toLocaleString('en-US'); }
function avatarOf(user, size) { return typeof user?.displayAvatarURL === 'function' ? user.displayAvatarURL({ extension: 'png', size }) : null; }
function currency() { return RPG.currency.emoji; }
function shards(n) { return `${currency()} **${num(n)}** Titan Shards`; }

async function reply(message, content, embed, components) {
  const payload = embed
    ? { embeds: [embed], allowedMentions: { parse: [] }, ...(components ? { components } : {}) }
    : { content, allowedMentions: { parse: [] }, ...(components ? { components } : {}) };
  return message.reply(payload).catch(() => {});
}

function debit(guildId, userId, amount) {
  const value = Math.trunc(Number(amount));
  if (value <= 0) return true;
  const res = getDb().prepare(
    `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ? WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
  ).run(value, value, Math.floor(Date.now() / 1000), String(guildId), String(userId), value);
  return res.changes === 1;
}

export async function handleRpgNewFeature(message, featureKey, rest, cfg) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  switch (featureKey) {
    case 'profile': return handleProfile(message, guildId, userId, rest, cfg);
    case 'quests': return handleQuests(message, guildId, userId, rest, cfg);
    case 'achievements': return handleAchievements(message, guildId, userId, rest, cfg);
    case 'craft': return handleCraft(message, guildId, userId, rest, cfg);
    case 'clan': return handleClan(message, guildId, userId, rest, cfg);
    case 'duel': return handleDuel(message, guildId, userId, rest, cfg);
    case 'auction': return handleAuction(message, guildId, userId, rest, cfg);
    case 'season': return handleSeason(message, guildId, userId, rest, cfg);
    case 'prestige': return handlePrestige(message, guildId, userId, rest, cfg);
    default:
      await reply(message, `Unknown RPG feature: ${featureKey}`);
  }
}

async function handleProfile(message, guildId, userId, rest, cfg) {
  const user = getRpgUser(guildId, userId);
  const prestige = getDb().prepare('SELECT level FROM rpg_prestige WHERE guild_id=? AND user_id=?').get(guildId, userId);
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setThumbnail(avatarOf(message.author, 256) || undefined)
    .setDescription(`### 👤 Profile\n${message.author} · Level **${num(user.level || 1)}**`)
    .addFields(
      { name: 'Balance', value: shards(user.balance), inline: true },
      { name: 'Total Earned', value: shards(user.total_earned), inline: true },
      { name: 'XP', value: `💫 **${num(user.xp || 0)}**`, inline: true },
      { name: 'Prestige', value: `✨ **${num(prestige?.level || 0)}**`, inline: true },
    )
    .setFooter({ text: 'SyntaxBot · RPG Profile' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
  if (cfg.rewardAmount > 0) {
    creditBalance(guildId, userId, cfg.rewardAmount, { kind: 'profile' });
    logTransaction(guildId, userId, 'profile', cfg.rewardAmount, cfg.rewardItem, 'credit');
  }
}

async function handleQuests(message, guildId, userId, rest, cfg) {
  const db = getDb();
  const sub = (rest.split(/\s+/)[0] || '').toLowerCase();
  if (sub === 'claim') {
    const row = db.prepare("SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND status='active' AND progress>=target LIMIT 1").get(guildId, userId);
    if (!row) {
      await reply(message, 'No completed quest to claim. Keep playing!');
      return;
    }
    db.prepare("UPDATE rpg_quests SET status='claimed', completed_at=? WHERE id=?").run(Math.floor(Date.now()/1000), row.id);
    const reward = cfg.rewardAmount || 100;
    creditBalance(guildId, userId, reward, { kind: 'quest' });
    logTransaction(guildId, userId, 'quests', reward, cfg.rewardItem, 'credit');
    const embed = new EmbedBuilder()
      .setColor(GOOD_COLOR)
      .setDescription(`**Quest claimed!**\n\nYou earned ${shards(reward)}`)
      .setFooter({ text: 'SyntaxBot · Quests' })
      .setTimestamp()
      .setImage(pick(GIFS));
    await reply(message, null, embed);
    return;
  }
  let active = db.prepare("SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND status='active'").all(guildId, userId);
  if (active.length === 0) {
    db.prepare("INSERT INTO rpg_quests (guild_id, user_id, quest_key, status, progress, target, created_at) VALUES (?,?,?,?,?,?,?)")
      .run(guildId, userId, 'starter_play', 'active', 0, 3, Math.floor(Date.now()/1000));
    active = db.prepare("SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND status='active'").all(guildId, userId);
  }
  const lines = active.map((q) => `• ${q.quest_key}: **${q.progress}/${q.target}**`).join('\n');
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setThumbnail(avatarOf(message.author, 256) || undefined)
    .setDescription(`### 📜 Quests\n${message.author} · Active quests`)
    .addFields({ name: 'Progress', value: lines || 'No active quests.', inline: false })
    .setFooter({ text: 'Use `quests claim` to claim completed quests' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
}

async function handleAchievements(message, guildId, userId, rest, cfg) {
  const db = getDb();
  const rows = db.prepare('SELECT achievement_key, unlocked_at FROM rpg_achievements WHERE guild_id=? AND user_id=?').all(guildId, userId);
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setThumbnail(avatarOf(message.author, 256) || undefined)
    .setDescription(`### 🏆 Achievements\n${message.author}`)
    .addFields({ name: 'Unlocked', value: rows.length ? rows.map((r) => `🏆 ${r.achievement_key}`).join('\n') : 'No achievements unlocked yet.' })
    .setFooter({ text: 'SyntaxBot · Achievements' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
  if (rows.length === 0) {
    db.prepare('INSERT OR IGNORE INTO rpg_achievements (guild_id, user_id, achievement_key, unlocked_at) VALUES (?,?,?,?)')
      .run(guildId, userId, 'first_steps', Math.floor(Date.now()/1000));
    if (cfg.rewardAmount > 0) {
      creditBalance(guildId, userId, cfg.rewardAmount, { kind: 'achievement' });
      logTransaction(guildId, userId, 'achievements', cfg.rewardAmount, cfg.rewardItem, 'credit');
    }
  }
}

async function handleCraft(message, guildId, userId, rest, cfg) {
  const item = rest.trim() || 'basic';
  const cost = cfg.cost || 50;
  if (!debit(guildId, userId, cost)) {
    await reply(message, `You need ${shards(cost)} to craft.`);
    return;
  }
  logTransaction(guildId, userId, 'craft', cost, item, 'debit');
  const embed = new EmbedBuilder()
    .setColor(GOOD_COLOR)
    .setDescription(`**Crafted!**\n\nYou crafted **${item}** for ${shards(cost)}`)
    .setFooter({ text: 'SyntaxBot · Crafting' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
}

async function handleClan(message, guildId, userId, rest, cfg) {
  const db = getDb();
  const sub = (rest.split(/\s+/)[0] || '').toLowerCase();
  const args = rest.split(/\s+/).slice(1).join(' ').trim();
  if (sub === 'create') {
    const name = args || 'Clan';
    const cost = cfg.settings?.createCost || cfg.cost || 5000;
    if (!debit(guildId, userId, cost)) {
      await reply(message, `You need ${shards(cost)} to create a clan.`);
      return;
    }
    try {
      const info = db.prepare('INSERT INTO rpg_clans (guild_id, name, owner_id, created_at) VALUES (?,?,?,?)')
        .run(guildId, name, userId, Math.floor(Date.now()/1000));
      db.prepare('INSERT OR REPLACE INTO rpg_clan_members (guild_id, clan_id, user_id, role, joined_at) VALUES (?,?,?,?,?)')
        .run(guildId, info.lastInsertRowid, userId, 'owner', Math.floor(Date.now()/1000));
      logTransaction(guildId, userId, 'clan', cost, name, 'debit');
      const embed = new EmbedBuilder()
        .setColor(GOOD_COLOR)
        .setDescription(`**Clan created!**\n\n**${name}** is now yours.`)
        .setFooter({ text: 'SyntaxBot · Clans' })
        .setTimestamp()
        .setImage(pick(GIFS));
      await reply(message, null, embed);
    } catch (e) {
      creditBalance(guildId, userId, cost, { kind: 'clan_refund' });
      await reply(message, 'That clan name is already taken.');
    }
    return;
  }
  if (sub === 'join') {
    const name = args;
    const clan = db.prepare('SELECT * FROM rpg_clans WHERE guild_id=? AND name=?').get(guildId, name);
    if (!clan) { await reply(message, 'Clan not found.'); return; }
    const maxMembers = cfg.settings?.maxMembers || 20;
    const count = db.prepare('SELECT COUNT(*) c FROM rpg_clan_members WHERE guild_id=? AND clan_id=?').get(guildId, clan.id).c;
    if (count >= maxMembers) { await reply(message, 'That clan is full.'); return; }
    db.prepare('INSERT OR REPLACE INTO rpg_clan_members (guild_id, clan_id, user_id, role, joined_at) VALUES (?,?,?,?,?)')
      .run(guildId, clan.id, userId, 'member', Math.floor(Date.now()/1000));
    const embed = new EmbedBuilder()
      .setColor(GOOD_COLOR)
      .setDescription(`**Joined clan!**\n\nWelcome to **${name}**.`)
      .setFooter({ text: 'SyntaxBot · Clans' })
      .setTimestamp()
      .setImage(pick(GIFS));
    await reply(message, null, embed);
    return;
  }
  const member = db.prepare('SELECT cm.*, c.name FROM rpg_clan_members cm JOIN rpg_clans c ON c.id=cm.clan_id WHERE cm.guild_id=? AND cm.user_id=?').get(guildId, userId);
  if (!member) {
    await reply(message, 'You are not in a clan. Use `clan create <name>` or `clan join <name>`.');
    return;
  }
  const count = db.prepare('SELECT COUNT(*) c FROM rpg_clan_members WHERE guild_id=? AND clan_id=?').get(guildId, member.clan_id).c;
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setThumbnail(avatarOf(message.author, 256) || undefined)
    .setDescription(`### 🛡️ Clan\n**${member.name}**`)
    .addFields(
      { name: 'Members', value: `👥 **${num(count)}**`, inline: true },
      { name: 'Your Role', value: `**${member.role}**`, inline: true },
    )
    .setFooter({ text: 'SyntaxBot · Clans' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
}

async function handleDuel(message, guildId, userId, rest, cfg) {
  const db = getDb();
  const target = message.mentions.users.first() || null;
  const dummyKey = /titan/i.test(rest) ? 'titan'
    : /iron/i.test(rest) ? 'iron'
      : /straw/i.test(rest) ? 'straw'
        : /wood/i.test(rest) ? 'wood'
          : null;
  // Yourself, a bot or a dummy makes a practice duel: no wager, no record.
  const practice = !target || target.bot || target.id === userId || Boolean(dummyKey);
  const wager = practice ? 0 : Math.max(0, Number((rest.match(/\\d+/) || [0])[0]) || 0);
  const mine = duelPower(guildId, userId);

  if (practice) {
    const mirror = !dummyKey && (!target || target.id === userId);
    const foe = mirror ? mine : dummyPower(dummyKey || 'wood');
    const foeLabel = mirror ? 'your shadow' : `${foe.label}${target?.bot ? ` (${target.username})` : ''}`;
    const challengerWins = rollWinner(mine, foe);
    const embed = new EmbedBuilder()
      .setColor(challengerWins ? GOOD_COLOR : NEUTRAL_COLOR)
      .setDescription(`### ⚔️ Practice duel\n**${challengerWins ? message.author.username : foeLabel}** wins\n\nYour power: **${num(mine.total)}** · ${mirror ? 'mirror match' : foe.label}: **${num(foe.total)}**\nNo Shards move and no cooldown is used.`)
      .setFooter({ text: 'SyntaxBot · Practice dummies: straw, wood, iron, titan' })
      .setTimestamp()
      .setImage(pick(GIFS));
    await reply(message, null, embed);
    return;
  }

  const maxWager = cfg.settings?.wagerMax || 5000;
  if (wager > maxWager) { await reply(message, `Max wager is ${shards(maxWager)}.`); return; }
  if (wager > 0 && !debit(guildId, userId, wager)) {
    await reply(message, `You need ${shards(wager)} to wager.`);
    return;
  }
  const info = db.prepare('INSERT INTO rpg_duels (guild_id, challenger_id, opponent_id, wager, status, created_at) VALUES (?,?,?,?,?,?)')
    .run(guildId, userId, target.id, wager, 'pending', Math.floor(Date.now()/1000));
  const challengerWins = rollWinner(mine, duelPower(guildId, target.id));
  const winnerId = challengerWins ? userId : target.id;
  db.prepare('UPDATE rpg_duels SET status=?, winner_id=?, resolved_at=? WHERE id=?')
    .run('resolved', winnerId, Math.floor(Date.now()/1000), info.lastInsertRowid);
  if (wager > 0) {
    creditBalance(guildId, winnerId, wager * 2, { kind: 'duel' });
    logTransaction(guildId, winnerId, 'duel', wager * 2, null, 'credit');
  }
  const winner = challengerWins ? message.author.username : target.username;
  const embed = new EmbedBuilder()
    .setColor(challengerWins ? GOOD_COLOR : NEUTRAL_COLOR)
    .setDescription(`### ⚔️ Duel\n**${winner}** wins${wager > 0 ? ` ${shards(wager * 2)}` : ''}`)
    .setFooter({ text: 'SyntaxBot · Duels' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
}

async function handleAuction(message, guildId, userId, rest, cfg) {
  const db = getDb();
  const sub = (rest.split(/\s+/)[0] || '').toLowerCase();
  if (sub === 'create') {
    const item = rest.split(/\s+/).slice(1).join(' ').trim() || 'item';
    const minBid = cfg.settings?.minBid || cfg.cost || 10;
    const duration = (cfg.settings?.durationMinutes || 60) * 60;
    const info = db.prepare('INSERT INTO rpg_auctions (guild_id, seller_id, item_key, quantity, min_bid, current_bid, ends_at, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(guildId, userId, item, 1, minBid, 0, Math.floor(Date.now()/1000) + duration, 'active', Math.floor(Date.now()/1000));
    const embed = new EmbedBuilder()
      .setColor(GOOD_COLOR)
      .setDescription(`**Auction created!**\n\n#${info.lastInsertRowid} · **${item}** · min bid ${shards(minBid)}`)
      .setFooter({ text: 'SyntaxBot · Auctions' })
      .setTimestamp()
      .setImage(pick(GIFS));
    await reply(message, null, embed);
    return;
  }
  if (sub === 'bid') {
    const parts = rest.split(/\s+/).slice(1);
    const auctionId = Number(parts[0]);
    const amount = Number(parts[1]);
    const auction = db.prepare("SELECT * FROM rpg_auctions WHERE id=? AND guild_id=? AND status='active'").get(auctionId, guildId);
    if (!auction) { await reply(message, 'Auction not found.'); return; }
    if (!Number.isFinite(amount) || amount <= (auction.current_bid || auction.min_bid - 1)) {
      await reply(message, `Bid must be higher than ${shards(auction.current_bid || auction.min_bid)}.`);
      return;
    }
    if (!debit(guildId, userId, amount)) { await reply(message, `You need ${shards(amount)}.`); return; }
    if (auction.current_bidder) {
      creditBalance(guildId, auction.current_bidder, auction.current_bid, { kind: 'auction_refund' });
    }
    db.prepare('UPDATE rpg_auctions SET current_bid=?, current_bidder=? WHERE id=?').run(amount, userId, auctionId);
    const embed = new EmbedBuilder()
      .setColor(GOOD_COLOR)
      .setDescription(`**Bid placed!**\n\nYou bid ${shards(amount)} on auction #${auctionId}.`)
      .setFooter({ text: 'SyntaxBot · Auctions' })
      .setTimestamp()
      .setImage(pick(GIFS));
    await reply(message, null, embed);
    return;
  }
  const rows = db.prepare("SELECT * FROM rpg_auctions WHERE guild_id=? AND status='active' ORDER BY id DESC LIMIT 10").all(guildId);
  const lines = rows.map((a) => `#${a.id} **${a.item_key}** — current ${shards(a.current_bid || a.min_bid)}${a.current_bidder ? ` by <@${a.current_bidder}>` : ''}`).join('\n');
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setThumbnail(avatarOf(message.author, 256) || undefined)
    .setDescription(`### 🏷️ Auctions\n${message.author} · Active auctions`)
    .addFields({ name: 'Listings', value: lines || 'No active auctions.' })
    .setFooter({ text: 'SyntaxBot · Auctions' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
}

async function handleSeason(message, guildId, userId, rest, cfg) {
  const db = getDb();
  let season = db.prepare('SELECT * FROM rpg_seasons WHERE guild_id=? AND active=1 LIMIT 1').get(guildId);
  if (!season) {
    const now = Math.floor(Date.now()/1000);
    const days = cfg.settings?.lengthDays || 30;
    db.prepare('INSERT INTO rpg_seasons (guild_id, season_key, name, started_at, ends_at, active) VALUES (?,?,?,?,?,1)')
      .run(guildId, 's1', cfg.settings?.name || 'Season 1', now, now + days*86400);
    season = db.prepare('SELECT * FROM rpg_seasons WHERE guild_id=? AND active=1 LIMIT 1').get(guildId);
  }
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setThumbnail(avatarOf(message.author, 256) || undefined)
    .setDescription(`### 🌟 ${season.name}`)
    .addFields({ name: 'Ends', value: `<t:${season.ends_at}:R>`, inline: true })
    .setFooter({ text: 'SyntaxBot · Season' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
}

async function handlePrestige(message, guildId, userId, rest, cfg) {
  const db = getDb();
  const user = getRpgUser(guildId, userId);
  const requiredLevel = cfg.settings?.requiredLevel || 50;
  if ((user.level || 1) < requiredLevel) {
    await reply(message, `You need level ${requiredLevel} to prestige (you are ${user.level || 1}).`);
    return;
  }
  const current = db.prepare('SELECT level FROM rpg_prestige WHERE guild_id=? AND user_id=?').get(guildId, userId)?.level || 0;
  db.prepare('INSERT INTO rpg_prestige (guild_id, user_id, level, prestige_at) VALUES (?,?,?,?) ON CONFLICT(guild_id, user_id) DO UPDATE SET level=level+1, prestige_at=excluded.prestige_at')
    .run(guildId, userId, current + 1, Math.floor(Date.now()/1000));
  const bonus = cfg.settings?.bonusPercent || 10;
  const embed = new EmbedBuilder()
    .setColor(GOOD_COLOR)
    .setDescription(`### ✨ Prestige\nPrestige **${current + 1}** achieved! +${bonus}% permanent bonus.`)
    .setFooter({ text: 'SyntaxBot · Prestige' })
    .setTimestamp()
    .setImage(pick(GIFS));
  await reply(message, null, embed);
  logActivity(guildId, userId, 'prestige', 'prestige', `level ${current + 1}`);
}
