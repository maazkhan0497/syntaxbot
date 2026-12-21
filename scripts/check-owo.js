#!/usr/bin/env node
/**
 * Functional check for the OwO-style Titan Shards extras.
 *
 * No Discord call is made. The check uses an in-memory database and fixed
 * random rolls to assert:
 *  - chatting pays 5–10 Shards, once per 60 seconds, and ignores commands
 *  - coinflip doubles a winning bet and loses a wrong guess
 *  - slots pays 10x for three sevens, 1.5x for a pair and nothing for no match
 *  - lootbox charges the crate cost, grants Shards or an item, and rejects bad names
 *  - bless raises Shard earnings to 1.25x and keeps longer/stronger boosts
 *  - curse burns part of the target wallet and respects protection
 */
import assert from 'node:assert/strict';

process.env.BOT_OWNER_IDS = '999999999999999999';

const { openDatabase, getDb } = await import('../src/lib/db.js');
const {
  claimEarning, creditBalance, getActiveBoostMultiplier, getBalance, getInventoryQuantity, setActiveBoost,
} = await import('../src/lib/rpg-db.js');
const {
  awardChatShards, playCoinflip, playSlots, openLootbox, applyBlessCurse,
} = await import('../src/lib/rpg-owo.js');

openDatabase(':memory:');

const G = '123456789012345678';
const U = '111111111111111111';
const V = '222222222222222222';

/* ------------------------------------------------------------ chat reward */

{
  const chat = (userId, content, at) => ({
    guild: { id: G },
    author: { id: userId, bot: false },
    system: false,
    content,
    createdTimestamp: at,
  });
  const t0 = Date.UTC(2026, 11, 21, 12, 0, 0);

  const first = awardChatShards(chat(U, 'hello there', t0), { random: () => 0.5 });
  assert.equal(first.ok, true, 'first message pays Shards');
  assert.equal(first.amount, 8, 'reward is 8 Shards for the fixed roll');
  assert.equal(getBalance(G, U), 8);

  const tooSoon = awardChatShards(chat(U, 'hello again', t0 + 30_000), { random: () => 0.5 });
  assert.equal(tooSoon, null, 'no reward during the 60 second cooldown');
  assert.equal(getBalance(G, U), 8, 'balance stays the same on cooldown');

  const later = awardChatShards(chat(U, 'back after a minute', t0 + 61_000), { random: () => 0.5 });
  assert.equal(later.ok, true, 'reward returns after the cooldown');
  assert.equal(getBalance(G, U), 16);

  assert.equal(awardChatShards(chat(U, '.daily', t0 + 200_000)), null, 'command messages do not pay');
  assert.equal(awardChatShards(chat(U, 'x', t0 + 200_000)), null, 'single-letter messages do not pay');
  assert.equal(getBalance(G, U), 16);
}

/* ---------------------------------------------------------------- coinflip */

{
  creditBalance(G, U, 1000, { kind: 'test' });
  const before = getBalance(G, U);

  const win = playCoinflip({ guildId: G, userId: U, amount: 100, side: 'heads', random: () => 0.1, now: 1000 });
  assert.equal(win.result, 'heads');
  assert.equal(win.win, true, 'heads guess wins when the coin lands heads');
  assert.equal(win.payout, 200, 'a win pays double the bet');
  assert.equal(win.balance, before + 100, 'net gain is the stake');

  const loss = playCoinflip({ guildId: G, userId: U, amount: 100, side: 'heads', random: () => 0.9, now: 1001 });
  assert.equal(loss.result, 'tails');
  assert.equal(loss.win, false, 'wrong guess loses');
  assert.equal(loss.payout, 0);
  assert.equal(loss.balance, before, 'net loss is the stake');

  assert.throws(
    () => playCoinflip({ guildId: G, userId: V, amount: 100, side: 'heads', random: () => 0.1, now: 1002 }),
    /enough Titan Shards/,
    'a member without Shards cannot bet',
  );
  assert.throws(
    () => playCoinflip({ guildId: G, userId: U, amount: 5, side: 'heads', random: () => 0.1, now: 1003 }),
    /smallest bet/,
    'bets below the minimum are rejected',
  );
}

/* ------------------------------------------------------------------- slots */

{
  const slotUser = '444444444444444444';
  creditBalance(G, slotUser, 1000, { kind: 'test' });

  const jackpot = playSlots({ guildId: G, userId: slotUser, amount: 100, random: () => 0.99, now: 2000 });
  assert.deepEqual(jackpot.reels, ['7️⃣', '7️⃣', '7️⃣'], 'high rolls land three sevens');
  assert.equal(jackpot.multiplier, 10, 'three sevens pay 10x');
  assert.equal(jackpot.payout, 1000);
  assert.equal(jackpot.balance, 1900);

  const rolls = [0.1, 0.1, 0.4];
  let i = 0;
  const pair = playSlots({ guildId: G, userId: slotUser, amount: 100, random: () => rolls[i++], now: 2001 });
  assert.deepEqual(pair.reels, ['🍒', '🍒', '🍋'], 'a pair with a different third reel');
  assert.equal(pair.multiplier, 1.5, 'a pair pays 1.5x');
  assert.equal(pair.payout, 150, 'pair payout is rounded');
  assert.equal(pair.balance, 1950);

  const missRolls = [0.05, 0.35, 0.65];
  i = 0;
  const miss = playSlots({ guildId: G, userId: slotUser, amount: 100, random: () => missRolls[i++], now: 2002 });
  assert.deepEqual(miss.reels, ['🍒', '🍋', '🍇'], 'three different reels');
  assert.equal(miss.payout, 0, 'no match pays nothing');
  assert.equal(miss.balance, 1850);
}

/* ----------------------------------------------------------------- lootbox */

{
  const boxUser = '555555555555555555';
  creditBalance(G, boxUser, 1000, { kind: 'test' });

  const shardRolls = [0.5, 0.5];
  let i = 0;
  const shards = openLootbox({ guildId: G, userId: boxUser, tier: 'wooden', random: () => shardRolls[i++], now: 3000 });
  assert.equal(shards.prize.type, 'shards', 'roll falls in the Shard band');
  assert.equal(shards.prize.amount, 600, 'reward follows the fixed roll');
  assert.equal(shards.balance, 1100, 'cost is removed and the reward is added');

  const item = openLootbox({ guildId: G, userId: boxUser, tier: 'wooden', random: () => 0.8, now: 3001 });
  assert.equal(item.prize.type, 'item', 'roll falls in an item band');
  assert.equal(item.prize.itemKey, 'boosts:xp_10_30m', 'the first item band is the XP boost');
  assert.equal(getInventoryQuantity(G, boxUser, 'boosts:xp_10_30m'), 1, 'item is added to the inventory');
  assert.equal(item.balance, 600, 'item prize still charges the crate cost');

  assert.throws(
    () => openLootbox({ guildId: G, userId: boxUser, tier: 'diamond', random: () => 0.5, now: 3002 }),
    /Choose a crate/,
    'unknown crate names are rejected',
  );
  assert.throws(
    () => openLootbox({ guildId: G, userId: V, tier: 'wooden', random: () => 0.5, now: 3003 }),
    /enough Titan Shards/,
    'a member without Shards cannot open a crate',
  );
}

/* ---------------------------------------------------------- bless and curse */

{
  const caster = '666666666666666666';
  const target = '777777777777777777';
  creditBalance(G, caster, 2000, { kind: 'test' });

  const bless = applyBlessCurse({ guildId: G, fromUser: caster, targetId: target, kind: 'bless', now: 4000 });
  assert.equal(bless.multiplier, 1.25, 'bless sets the Shard multiplier to 1.25');
  assert.equal(bless.balance, 1500, 'bless costs 500 Shards');
  assert.equal(getActiveBoostMultiplier(G, target, 'gold', 4001), 1.25);

  const blessedEarn = claimEarning({ guildId: G, userId: target, command: 'work', reward: 100, now: 4001 });
  assert.equal(blessedEarn.amount, 125, 'a blessed member earns 25% more');
  assert.equal(getBalance(G, target), 125);

  const curse = applyBlessCurse({ guildId: G, fromUser: caster, targetId: target, kind: 'curse', now: 4002 });
  assert.equal(curse.loss, 50, 'curse burns at least 50 Shards');
  assert.equal(curse.after, 75, 'the target keeps the rest of their balance');
  assert.equal(curse.balance, 1000, 'curse costs 500 Shards');
  assert.equal(getBalance(G, target), 75, 'the burned Shards leave the target wallet');

  assert.throws(
    () => applyBlessCurse({ guildId: G, fromUser: caster, targetId: caster, kind: 'curse', now: 4003 }),
    /cannot curse yourself/,
    'self-curse is rejected',
  );

  getDb().prepare('UPDATE rpg_users SET protection_until = ? WHERE user_id = ?').run(5000, target);
  assert.throws(
    () => applyBlessCurse({ guildId: G, fromUser: caster, targetId: target, kind: 'curse', now: 4004 }),
    /protected/,
    'a protected member cannot be cursed',
  );
  assert.equal(getBalance(G, target), 75, 'protected target loses nothing');
}

/* ---------------------------------------- bless keeps a longer Shard boost */

{
  const caster = '888888888888888888';
  const target = '999999999999999999';
  creditBalance(G, caster, 2000, { kind: 'test' });

  setActiveBoost(G, target, 'gold', 2, 86_400, 5000);
  const keep = applyBlessCurse({ guildId: G, fromUser: caster, targetId: target, kind: 'bless', now: 5001 });
  assert.equal(keep.multiplier, 2, 'a stronger boost multiplier is kept');
  assert.equal(keep.until, 5000 + 86_400, 'a longer boost end time is kept');
  assert.equal(getActiveBoostMultiplier(G, target, 'gold', 5002), 2);
  assert.equal(keep.balance, 1500, 'bless still costs 500 Shards');

  setActiveBoost(G, target, 'gold', 2, 100, 6000);
  const extend = applyBlessCurse({ guildId: G, fromUser: caster, targetId: target, kind: 'bless', now: 6001 });
  assert.equal(extend.multiplier, 2, 'the stronger multiplier is kept when the boost is short');
  assert.equal(extend.until, 6001 + 3600, 'a shorter boost is extended to 1 hour');

  const fresh = '121212121212121212';
  const plain = applyBlessCurse({ guildId: G, fromUser: caster, targetId: fresh, kind: 'bless', now: 7000 });
  assert.equal(plain.multiplier, 1.25, 'a member with no boost gets 1.25x');
  assert.equal(plain.until, 7000 + 3600, 'a member with no boost gets 1 hour');
}

console.log('owo check passed');
