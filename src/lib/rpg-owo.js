/**
 * OwO-style extras for the Titan Shards economy.
 *
 *   Chatting  — normal messages pay 5–10 Shards once every 60 seconds.
 *   coinflip  — `coinflip <amount> [heads|tails]`, 50/50 double or nothing.
 *   slots     — `slots <amount>`, three reels with a three-of-a-kind payout.
 *   lootbox   — `lootbox <wooden|iron|golden>`, buy and open a crate.
 *   bless     — `bless @member`, +25% Shard earnings for 1 hour (costs 500).
 *   curse     — `curse @member`, takes 10% of the target's Shards (50–2,000)
 *               and burns them (costs 500). Protected members are safe.
 *
 * All Shards move through `rpg_users` and `rpg_transactions`, the same ledger
 * as the rest of the RPG. Balances stay shared across every server.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb, inTransaction } from './db.js';
import { RPG, formatShards, randomInt } from './rpg-config.js';
import {
  RpgError,
  claimEarning,
  getBalance,
  getRpgUser,
  grantCatalogItem,
  setActiveBoost,
} from './rpg-db.js';
import { itemName, resolveItem } from './rpg-catalog.js';
import { isBotOwner } from './owners.js';
import { isFeatureBlocked } from './guild-features.js';
import { enforceMessageCommandChannel } from './command-channel.js';
import { trackAction } from './rpg-expansion-core.js';
import { logTransaction as logFeatureTransaction } from './rpg-feature-config.js';
import { logger } from './logger.js';

const log = logger.child('rpg-owo');
const nowSeconds = () => Math.floor(Date.now() / 1000);

/* --------------------------------------------------------------- ledger */

function logLedger(guildId, { fromUser = null, toUser = null, amount, kind, memo = null, at = nowSeconds() }) {
  getDb()
    .prepare(
      `INSERT INTO rpg_transactions (guild_id, from_user, to_user, amount, kind, memo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(String(guildId), fromUser ? String(fromUser) : null, toUser ? String(toUser) : null, Math.abs(Math.trunc(amount)), kind, memo, at);
}

function debitStake(guildId, userId, amount, kind, at, memo = null) {
  const res = getDb()
    .prepare(
      `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
       WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
    )
    .run(amount, amount, at, String(guildId), String(userId), amount);
  if (res.changes !== 1) throw new RpgError('insufficient', `${RPG.currency.emoji} You do not have enough Titan Shards.`);
  logLedger(guildId, { fromUser: userId, amount, kind, at, memo });
}

function creditPrize(guildId, userId, amount, kind, at, memo = null) {
  const value = Math.trunc(Number(amount) || 0);
  if (value <= 0) return;
  getDb()
    .prepare(
      `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
       WHERE guild_id = ? AND user_id = ?`,
    )
    .run(value, value, at, String(guildId), String(userId));
  logLedger(guildId, { toUser: userId, amount: value, kind, at, memo });
}

function parseStake(raw, limits) {
  const text = String(raw || '').replace(/,/g, '').trim();
  if (!/^\d+$/.test(text)) return null;
  const amount = Number(text);
  if (!Number.isSafeInteger(amount) || amount < limits.min) return null;
  if (amount > limits.max) return { error: `The largest bet is ${formatShards(limits.max)}.` };
  return { amount };
}

/* ---------------------------------------------------------- chat reward */

/**
 * Pay a chat reward when the member is off cooldown. Silent on purpose: it
 * returns the claim result (or null) and never sends a message.
 */
export function awardChatShards(message, { random = Math.random } = {}) {
  try {
    if (!message?.guild || message.author?.bot || message.system) return null;
    if (isFeatureBlocked(message.guild.id, 'economy')) return null;
    const content = String(message.content || '').trim();
    if (content.length < 2 || /^[.,?!\/]/.test(content)) return null;
    const meta = RPG.owo.chat;
    const reward = randomInt(meta.min, meta.max, random);
    const at = Math.floor((Number(message.createdTimestamp) || Date.now()) / 1000);
    const result = claimEarning({
      guildId: message.guild.id,
      userId: message.author.id,
      command: 'chat',
      reward,
      ignoreCooldown: isBotOwner(message.author.id),
      now: at,
    });
    return result?.ok ? result : null;
  } catch (error) {
    log.warn(`chat reward failed: ${error?.message || error}`);
    return null;
  }
}

/* --------------------------------------------------------------- coinflip */

export function playCoinflip({ guildId, userId, amount, side = 'heads', random = Math.random, now = nowSeconds() }) {
  const limits = RPG.owo.coinflip;
  const stake = Math.trunc(Number(amount));
  if (!Number.isFinite(stake) || stake < limits.min) {
    throw new RpgError('invalid_amount', `The smallest bet is ${limits.min} Titan Shards.`);
  }
  if (stake > limits.max) throw new RpgError('invalid_amount', `The largest bet is ${formatShards(limits.max)}.`);
  const pick = String(side || 'heads').toLowerCase();
  if (!['heads', 'tails'].includes(pick)) throw new RpgError('invalid_side', 'Pick `heads` or `tails`.');
  getRpgUser(guildId, userId);
  return inTransaction(() => {
    debitStake(guildId, userId, stake, 'gamble:coinflip', now);
    const result = random() < 0.5 ? 'heads' : 'tails';
    const win = result === pick;
    const payout = win ? stake * 2 : 0;
    if (payout) creditPrize(guildId, userId, payout, 'win:coinflip', now);
    return { win, result, side: pick, stake, payout, balance: getBalance(guildId, userId) };
  });
}

/* ------------------------------------------------------------------ slots */

const SLOT_SYMBOLS = [
  { emoji: '🍒', weight: 30, multiplier: 3 },
  { emoji: '🍋', weight: 25, multiplier: 3 },
  { emoji: '🍇', weight: 20, multiplier: 3 },
  { emoji: '🔔', weight: 12, multiplier: 4 },
  { emoji: '💎', weight: 8, multiplier: 5 },
  { emoji: '7️⃣', weight: 5, multiplier: 10 },
];
const SLOT_WEIGHT = SLOT_SYMBOLS.reduce((sum, symbol) => sum + symbol.weight, 0);

function spinSymbol(random) {
  let roll = random() * SLOT_WEIGHT;
  for (const symbol of SLOT_SYMBOLS) {
    roll -= symbol.weight;
    if (roll < 0) return symbol;
  }
  return SLOT_SYMBOLS[0];
}

export function playSlots({ guildId, userId, amount, random = Math.random, now = nowSeconds() }) {
  const limits = RPG.owo.slots;
  const stake = Math.trunc(Number(amount));
  if (!Number.isFinite(stake) || stake < limits.min) {
    throw new RpgError('invalid_amount', `The smallest bet is ${limits.min} Titan Shards.`);
  }
  if (stake > limits.max) throw new RpgError('invalid_amount', `The largest bet is ${formatShards(limits.max)}.`);
  getRpgUser(guildId, userId);
  return inTransaction(() => {
    debitStake(guildId, userId, stake, 'gamble:slots', now);
    const reels = [spinSymbol(random), spinSymbol(random), spinSymbol(random)];
    const [a, b, c] = reels.map((reel) => reel.emoji);
    let multiplier = 0;
    if (a === b && b === c) multiplier = reels[0].multiplier;
    else if (a === b || b === c || a === c) multiplier = 1.5;
    const payout = Math.round(stake * multiplier);
    if (payout) creditPrize(guildId, userId, payout, 'win:slots', now, multiplier > 0 ? `x${multiplier}` : null);
    return { reels: [a, b, c], multiplier, stake, payout, balance: getBalance(guildId, userId) };
  });
}

/* ---------------------------------------------------------------- lootbox */

function chooseWeighted(list, random) {
  const total = list.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = random() * total;
  for (const entry of list) {
    roll -= entry.weight;
    if (roll < 0) return entry;
  }
  return list[list.length - 1];
}

export function openLootbox({ guildId, userId, tier = 'wooden', random = Math.random, now = nowSeconds() }) {
  const crates = RPG.owo.crates;
  const crate = crates[String(tier || '').toLowerCase()];
  if (!crate) {
    throw new RpgError('unknown_crate', `Choose a crate: ${Object.keys(crates).map((key) => `\`${key}\``).join(', ')}.`);
  }
  getRpgUser(guildId, userId);
  return inTransaction(() => {
    debitStake(guildId, userId, crate.cost, 'lootbox', now, crate.key);
    const prize = chooseWeighted(
      [{ kind: 'shards', weight: crate.shards.weight }, ...crate.items.map((entry) => ({ kind: 'item', ...entry }))],
      random,
    );
    let result;
    if (prize.kind === 'shards') {
      const amount = randomInt(crate.shards.min, crate.shards.max, random);
      creditPrize(guildId, userId, amount, 'lootbox:shards', now, crate.key);
      result = { type: 'shards', amount, name: `${crate.emoji} ${formatShards(amount)}`, text: `You found ${formatShards(amount)}.` };
    } else {
      grantCatalogItem({ guildId, userId, itemKey: prize.key, quantity: 1, now });
      const item = resolveItem(prize.key);
      const name = item?.name || itemName(prize.key);
      const hint = item?.type === 'boost' ? ` Activate it with \`/xpboost item:${prize.key}\`.` : '';
      result = { type: 'item', itemKey: prize.key, item, name, text: `You found **${name}**!${hint}` };
    }
    return { crate, prize: result, balance: getBalance(guildId, userId) };
  });
}

/* ----------------------------------------------------------- bless / curse */

export function applyBlessCurse({ guildId, fromUser, targetId, kind, now = nowSeconds() }) {
  return kind === 'curse'
    ? applyCurse({ guildId, fromUser, targetId, now })
    : applyBless({ guildId, fromUser, targetId, now });
}

/**
 * Blessing: pay 500 Shards to raise the target's Shard earnings to at least
 * 1.25x for at least 1 hour. A longer or stronger boost already on the member
 * is kept: the multiplier never drops and the end time never moves closer.
 */
export function applyBless({ guildId, fromUser, targetId, now = nowSeconds() }) {
  const meta = RPG.owo.bless;
  getRpgUser(guildId, fromUser);
  const target = getRpgUser(guildId, targetId);
  return inTransaction(() => {
    debitStake(guildId, fromUser, meta.cost, 'owo:bless', now, String(targetId));
    const existingUntil = Number(target.gold_boost_until || 0) > now ? Number(target.gold_boost_until) : 0;
    const existingMultiplier = existingUntil ? Number(target.gold_boost_multiplier) || 1 : 1;
    const multiplier = Math.max(existingMultiplier, meta.multiplier);
    const until = Math.max(existingUntil, now + meta.seconds);
    setActiveBoost(guildId, targetId, 'gold', multiplier, until - now, now);
    return { kind: 'bless', multiplier, until, cost: meta.cost, balance: getBalance(guildId, fromUser) };
  });
}

/** Curse: pay 500 Shards to burn part of the target's wallet. */
export function applyCurse({ guildId, fromUser, targetId, now = nowSeconds() }) {
  const meta = RPG.owo.curse;
  if (String(fromUser) === String(targetId)) throw new RpgError('self_curse', 'You cannot curse yourself.');
  getRpgUser(guildId, fromUser);
  const target = getRpgUser(guildId, targetId);
  if (Number(target.protection_until || 0) > now) {
    throw new RpgError('protected', 'That member is protected from theft right now.');
  }
  return inTransaction(() => {
    debitStake(guildId, fromUser, meta.cost, 'owo:curse', now, String(targetId));
    const before = getBalance(guildId, targetId);
    const loss = before > 0
      ? Math.min(meta.max, before, Math.max(meta.min, Math.floor(before * meta.percent)))
      : 0;
    if (loss > 0) {
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
        )
        .run(loss, loss, now, String(guildId), String(targetId), loss);
      logLedger(guildId, { fromUser: targetId, amount: loss, kind: 'curse:loss', at: now, memo: String(fromUser) });
    }
    return { kind: 'curse', loss, before, after: before - loss, cost: meta.cost, balance: getBalance(guildId, fromUser) };
  });
}

/* ------------------------------------------------------- text command UI */

function reply(message, payload) {
  return message.reply({ allowedMentions: { parse: [] }, ...payload }).catch(() => {});
}

const CRATE_LIST = () => Object.values(RPG.owo.crates)
  .map((crate) => `\`${crate.key}\` (${crate.emoji} ${crate.name}, ${formatShards(crate.cost)})`)
  .join(' · ');

const OWO_TRIGGERS = {
  coinflip: 'coinflip',
  cf: 'coinflip',
  slots: 'slots',
  slot: 'slots',
  lootbox: 'lootbox',
  crate: 'lootbox',
  bless: 'bless',
  curse: 'curse',
};

/** Route bare-text OwO commands (`coinflip 100`, `slots 50`, ...). */
export async function handleOwoTextCommand(message) {
  if (!message?.guild || message.author?.bot || message.system) return false;
  if (isFeatureBlocked(message.guild.id, 'economy')) return false;
  const content = String(message.content || '').trim();
  if (!content) return false;
  const [first, ...rest] = content.split(/\s+/);
  const feature = OWO_TRIGGERS[String(first || '').toLowerCase()];
  if (!feature) return false;
  if (!(await enforceMessageCommandChannel(message))) return true;
  await handleOwoFeature(message, feature, rest.join(' '));
  return true;
}

export async function handleOwoFeature(message, featureKey, rest) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const args = String(rest || '').trim();
  const parts = args.split(/\s+/).filter(Boolean);
  try {
    if (featureKey === 'coinflip') {
      const stake = parseStake(parts[0], RPG.owo.coinflip);
      if (!stake || stake.error) {
        await reply(message, {
          content: stake?.error || `Usage: \`coinflip <amount> [heads|tails]\` — bet ${RPG.owo.coinflip.min} to ${RPG.owo.coinflip.max.toLocaleString('en-US')} Shards.`,
        });
        return;
      }
      const side = (parts[1] || 'heads').toLowerCase();
      if (!['heads', 'tails'].includes(side)) {
        await reply(message, { content: 'Pick `heads` or `tails`. Example: `coinflip 100 heads`.' });
        return;
      }
      const result = playCoinflip({ guildId, userId, amount: stake.amount, side });
      trackAction(guildId, userId);
      logFeatureTransaction(guildId, userId, 'coinflip', result.win ? result.payout : -result.stake, null, result.win ? 'credit' : 'debit');
      const embed = new EmbedBuilder()
        .setColor(result.win ? 0x57f287 : 0xed4245)
        .setTitle(result.win ? '🪙 Coinflip — you won!' : '🪙 Coinflip — you lost')
        .setDescription(`The coin landed on **${result.result}**. You picked **${result.side}**.`)
        .addFields(
          { name: result.win ? 'Winnings' : 'Lost', value: formatShards(result.win ? result.payout : result.stake), inline: true },
          { name: 'Balance', value: formatShards(result.balance), inline: true },
        );
      await reply(message, { embeds: [embed] });
      return;
    }

    if (featureKey === 'slots') {
      const stake = parseStake(parts[0], RPG.owo.slots);
      if (!stake || stake.error) {
        await reply(message, {
          content: stake?.error || `Usage: \`slots <amount>\` — bet ${RPG.owo.slots.min} to ${RPG.owo.slots.max.toLocaleString('en-US')} Shards.`,
        });
        return;
      }
      const result = playSlots({ guildId, userId, amount: stake.amount });
      trackAction(guildId, userId);
      logFeatureTransaction(guildId, userId, 'slots', result.payout ? result.payout - result.stake : -result.stake, null, result.payout > result.stake ? 'credit' : 'debit');
      const win = result.payout > 0;
      const embed = new EmbedBuilder()
        .setColor(result.payout > result.stake ? 0x57f287 : win ? 0xfee75c : 0xed4245)
        .setTitle('🎰 Slots')
        .setDescription(`# ${result.reels.join(' | ')}\n\n${win ? `You won ${formatShards(result.payout)} (×${result.multiplier}).` : `No match. You lost ${formatShards(result.stake)}.`}`)
        .addFields({ name: 'Balance', value: formatShards(result.balance), inline: true });
      await reply(message, { embeds: [embed] });
      return;
    }

    if (featureKey === 'lootbox') {
      const tier = (parts[0] || 'wooden').toLowerCase();
      if (!RPG.owo.crates[tier]) {
        await reply(message, { content: `Usage: \`lootbox <crate>\` — pick one of ${CRATE_LIST()}.` });
        return;
      }
      const result = openLootbox({ guildId, userId, tier });
      trackAction(guildId, userId);
      logFeatureTransaction(guildId, userId, 'lootbox', -result.crate.cost, result.prize.itemKey || null, 'debit');
      const embed = new EmbedBuilder()
        .setColor(result.prize.type === 'shards' ? 0x57f287 : 0x9b59b6)
        .setTitle(`${result.crate.emoji} ${result.crate.name}`)
        .setDescription(result.prize.text)
        .addFields(
          { name: 'Crate cost', value: formatShards(result.crate.cost), inline: true },
          { name: 'Balance', value: formatShards(result.balance), inline: true },
        );
      await reply(message, { embeds: [embed] });
      return;
    }

    if (featureKey === 'bless' || featureKey === 'curse') {
      const target = message.mentions?.users?.first?.() || null;
      const usage = featureKey === 'bless'
        ? 'Usage: `bless @member` — +25% Shard earnings for 1 hour. Costs 500 Shards.'
        : 'Usage: `curse @member` — burns 10% of the target’s Shards (50–2,000). Costs 500 Shards.';
      if (!target) {
        await reply(message, { content: usage });
        return;
      }
      if (target.bot) {
        await reply(message, { content: 'Choose a human member.' });
        return;
      }
      const result = applyBlessCurse({ guildId, fromUser: userId, targetId: target.id, kind: featureKey });
      const embed = new EmbedBuilder()
        .setColor(featureKey === 'bless' ? 0xf1c40f : 0x5865f2)
        .setTitle(featureKey === 'bless' ? '✨ Blessing' : '🌑 Curse')
        .setDescription(
          featureKey === 'bless'
            ? `<@${target.id}> is blessed. Shard earnings are **×${result.multiplier}** (at least +25%). Boost ends <t:${result.until}:R>.`
            : result.loss > 0
              ? `<@${target.id}> is cursed. **${result.loss.toLocaleString('en-US')}** Shards burned. They have ${formatShards(result.after)} left.`
              : `<@${target.id}> is cursed, but they had no Shards to lose.`,
        )
        .addFields(
          { name: 'Cost', value: formatShards(result.cost), inline: true },
          { name: 'Your balance', value: formatShards(result.balance), inline: true },
        );
      await reply(message, { embeds: [embed], allowedMentions: { users: [target.id] } });
      return;
    }
  } catch (error) {
    await reply(message, { content: `❌ ${error?.message || 'That command failed.'}` });
  }
}

export const __testing = { SLOT_SYMBOLS, chooseWeighted, spinSymbol };
