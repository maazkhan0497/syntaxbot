/**
 * Titan Shards RPG persistence.
 *
 * All balance changes go through a single SQLite transaction. Conditional
 * `balance >= ?` updates make double-spends and negative balances impossible,
 * and cooldowns are claimed in the same transaction as the reward.
 */
import { getDb, inTransaction } from './db.js';
import { RPG, EARNINGS, EARNING_ORDER, formatShards, randomInt } from './rpg-config.js';
import {
  CATALOG,
  RARITIES,
  ROLL_POOL,
  chooseRollPrize,
  gearOffer,
  gearPrice,
  itemPrice,
  resolveItem,
} from './rpg-catalog.js';

export class RpgError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RpgError';
    this.code = code;
  }
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

export function utcDay(timestamp = Date.now()) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function levelForXp(xp) {
  return 1 + Math.floor(Math.max(0, xp) / RPG.xpPerLevel);
}

function ensureUser(guildId, userId, now = nowSeconds()) {
  getDb()
    .prepare(
      `INSERT INTO rpg_users
         (guild_id, user_id, balance, total_earned, total_spent, xp, level, created_at, updated_at)
       VALUES (?, ?, ?, 0, 0, 0, 1, ?, ?)
       ON CONFLICT (guild_id, user_id) DO NOTHING`,
    )
    .run(String(guildId), String(userId), RPG.startingBalance, now, now);
  return getDb()
    .prepare('SELECT * FROM rpg_users WHERE guild_id = ? AND user_id = ?')
    .get(String(guildId), String(userId));
}

function addXpWithin(guildId, userId, amount) {
  if (!amount) return;
  const row = ensureUser(guildId, userId);
  const xp = Math.max(0, Number(row.xp) + Number(amount));
  getDb()
    .prepare('UPDATE rpg_users SET xp = ?, level = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
    .run(xp, levelForXp(xp), nowSeconds(), String(guildId), String(userId));
}

function logTransaction({ guildId, fromUser = null, toUser = null, amount, kind, memo = null, at = nowSeconds() }) {
  getDb()
    .prepare(
      `INSERT INTO rpg_transactions (guild_id, from_user, to_user, amount, kind, memo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(String(guildId), fromUser ? String(fromUser) : null, toUser ? String(toUser) : null, Math.abs(Math.trunc(amount)), kind, memo, at);
}

function autoEquipGear(guildId, userId, kind, preferredId = null) {
  const best = getDb()
    .prepare(
      `SELECT id FROM rpg_gear WHERE guild_id = ? AND user_id = ? AND kind = ?
       ORDER BY class DESC, id ASC LIMIT 1`,
    )
    .get(String(guildId), String(userId), kind);
  if (!best) return null;
  getDb()
    .prepare('UPDATE rpg_gear SET equipped = 0 WHERE guild_id = ? AND user_id = ? AND kind = ?')
    .run(String(guildId), String(userId), kind);
  const chosen = preferredId && getDb()
    .prepare('SELECT id FROM rpg_gear WHERE id = ? AND guild_id = ? AND user_id = ?')
    .get(preferredId, String(guildId), String(userId))
    ? preferredId
    : best.id;
  getDb().prepare('UPDATE rpg_gear SET equipped = 1 WHERE id = ?').run(chosen);
  return chosen;
}

/* ------------------------------------------------------------------ users */

export function getRpgUser(guildId, userId) {
  const row = inTransaction(() => ensureUser(guildId, userId));
  return {
    ...row,
    nextLevelXp: levelForXp(row.xp) * RPG.xpPerLevel,
  };
}

export function getBalance(guildId, userId) {
  return ensureUser(guildId, userId).balance;
}

export function setActiveBoost(guildId, userId, type, multiplier, seconds, now = nowSeconds()) {
  ensureUser(guildId, userId, now);
  const until = now + Math.max(0, Math.trunc(Number(seconds) || 0));
  const mult = Number(multiplier) || 1;
  if (type === 'xp') {
    getDb().prepare('UPDATE rpg_users SET xp_boost_until = ?, xp_boost_multiplier = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
      .run(until, mult, now, String(guildId), String(userId));
  } else {
    getDb().prepare('UPDATE rpg_users SET gold_boost_until = ?, gold_boost_multiplier = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
      .run(until, mult, now, String(guildId), String(userId));
  }
  return until;
}

export function getActiveBoostMultiplier(guildId, userId, type, now = nowSeconds()) {
  const row = ensureUser(guildId, userId, now);
  const until = type === 'xp' ? row.xp_boost_until : row.gold_boost_until;
  const multiplier = type === 'xp' ? row.xp_boost_multiplier : row.gold_boost_multiplier;
  if (!until || Number(until) <= now) return 1;
  return Number(multiplier) || 1;
}

/** True once anyone has touched the economy in this guild. */
export function guildHasRpgUsers(guildId) {
  return Boolean(getDb().prepare('SELECT 1 AS ok FROM rpg_users WHERE guild_id = ? LIMIT 1').get(String(guildId)));
}

/** Member count and total wallet balance, for the server information panel. */
export function economySummary(guildId) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS members, COALESCE(SUM(balance), 0) AS shards FROM rpg_users WHERE guild_id = ?')
    .get(String(guildId));
  return { members: Number(row?.members || 0), shards: Number(row?.shards || 0) };
}

export function setBoosterRewardState(guildId, userId, active, now = nowSeconds()) {
  getDb().prepare(`INSERT INTO booster_reward_state (guild_id,user_id,active,updated_at) VALUES (?,?,?,?)
    ON CONFLICT(guild_id,user_id) DO UPDATE SET
      setup_changes=CASE WHEN booster_reward_state.active=0 AND excluded.active=1 THEN 0 ELSE booster_reward_state.setup_changes END,
      active=excluded.active,updated_at=excluded.updated_at`)
    .run(String(guildId), String(userId), active ? 1 : 0, now);
}

/** Internal/seeding helper; still logged and constrained like every credit. */
export function creditBalance(guildId, userId, amount, { kind = 'credit', memo = null } = {}) {
  const value = Math.trunc(Number(amount));
  if (!Number.isFinite(value) || value <= 0) throw new RpgError('invalid_amount', 'Amount must be a positive whole number.');
  const excludedKinds = new Set(['grant', 'clan_refund', 'auction_refund']);
  const activeBooster = !excludedKinds.has(String(kind)) && Boolean(getDb()
    .prepare('SELECT active FROM booster_reward_state WHERE guild_id=? AND user_id=? AND active=1')
    .get(String(guildId), String(userId)));
  const credited = activeBooster ? value * 2 : value;
  return inTransaction(() => {
    ensureUser(guildId, userId);
    getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ?`,
      )
      .run(credited, credited, nowSeconds(), String(guildId), String(userId));
    logTransaction({ guildId, toUser: userId, amount: credited, kind, memo: activeBooster ? `${memo || ''} (booster 2×)`.trim() : memo });
    return ensureUser(guildId, userId);
  });
}

export function transferBalance({ guildId, fromUser, toUser, amount }) {
  const value = Math.trunc(Number(amount));
  if (!Number.isFinite(value) || value <= 0) throw new RpgError('invalid_amount', 'Amount must be a positive whole number.');
  if (String(fromUser) === String(toUser)) throw new RpgError('self_transfer', 'You cannot send Shards to yourself.');
  return inTransaction(() => {
    ensureUser(guildId, fromUser);
    ensureUser(guildId, toUser);
    const debit = getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
      )
      .run(value, value, nowSeconds(), String(guildId), String(fromUser), value);
    if (debit.changes !== 1) throw new RpgError('insufficient', `${RPG.currency.emoji} You do not have enough Titan Shards.`);
    getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ?`,
      )
      .run(value, value, nowSeconds(), String(guildId), String(toUser));
    logTransaction({ guildId, fromUser, toUser, amount: value, kind: 'transfer' });
    return {
      from: ensureUser(guildId, fromUser),
      to: ensureUser(guildId, toUser),
    };
  });
}

/* ------------------------------------------------------------- cooldowns */

export function getCooldown(guildId, userId, command) {
  return getDb()
    .prepare('SELECT ready_at FROM rpg_cooldowns WHERE guild_id = ? AND user_id = ? AND command = ?')
    .get(String(guildId), String(userId), command) || null;
}

export function setCooldown(guildId, userId, command, seconds) {
  const ready = nowSeconds() + Math.max(0, Math.trunc(seconds));
  getDb()
    .prepare(
      `INSERT INTO rpg_cooldowns (guild_id, user_id, command, ready_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (guild_id, user_id, command) DO UPDATE SET ready_at = excluded.ready_at`,
    )
    .run(String(guildId), String(userId), command, ready);
  return ready;
}

export function listCooldowns(guildId, userId) {
  return getDb()
    .prepare('SELECT command, ready_at FROM rpg_cooldowns WHERE guild_id = ? AND user_id = ? ORDER BY ready_at')
    .all(String(guildId), String(userId));
}

/**
 * Claim an earning command's reward and cooldown atomically. A negative reward
 * (crime penalty) can never take a wallet below zero.
 */
export function claimEarning({
  guildId,
  userId,
  command,
  reward,
  bonusItemKey = null,
  ignoreCooldown = false,
  now = nowSeconds(),
}) {
  const meta = EARNINGS[command];
  if (!meta) throw new RpgError('unknown_earning', 'Unknown earning command.');
  return inTransaction(() => {
    const user = ensureUser(guildId, userId, now);
    const ready = getDb()
      .prepare('SELECT ready_at FROM rpg_cooldowns WHERE guild_id = ? AND user_id = ? AND command = ?')
      .get(String(guildId), String(userId), command);
    if (!ignoreCooldown && ready && ready.ready_at > now) {
      return { ok: false, reason: 'cooldown', remaining: ready.ready_at - now };
    }

    let amount = Math.trunc(Number(reward) || 0);
    if (amount < 0) amount = -Math.min(user.balance, Math.abs(amount));
    if (amount > 0) {
      const goldMultiplier = getActiveBoostMultiplier(guildId, userId, 'gold', now);
      if (goldMultiplier > 1) amount = Math.round(amount * goldMultiplier);
    }
    if (amount !== 0) {
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance + ?,
             total_earned = total_earned + ?, total_spent = total_spent + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(Math.max(0, amount), Math.max(0, amount), Math.max(0, -amount), now, String(guildId), String(userId));
    }
    const xpMultiplier = getActiveBoostMultiplier(guildId, userId, 'xp', now);
    addXpWithin(guildId, userId, Math.round((meta.xp || 0) * xpMultiplier));

    const readyAt = ignoreCooldown ? now : now + meta.cooldown;
    if (!ignoreCooldown) {
      getDb()
        .prepare(
          `INSERT INTO rpg_cooldowns (guild_id, user_id, command, ready_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (guild_id, user_id, command) DO UPDATE SET ready_at = excluded.ready_at`,
        )
        .run(String(guildId), String(userId), command, readyAt);
    }
    if (command === 'daily') {
      getDb()
        .prepare('UPDATE rpg_users SET last_daily = ? WHERE guild_id = ? AND user_id = ?')
        .run(now, String(guildId), String(userId));
    }
    if (bonusItemKey && CATALOG[bonusItemKey]) {
      getDb()
        .prepare(
          `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, 1)
           ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + 1`,
        )
        .run(String(guildId), String(userId), bonusItemKey);
    }
    logTransaction({
      guildId,
      fromUser: amount < 0 ? userId : null,
      toUser: amount > 0 ? userId : null,
      amount: Math.abs(amount),
      kind: amount < 0 ? `penalty:${command}` : `earn:${command}`,
      at: now,
    });
    const updated = ensureUser(guildId, userId, now);
    return {
      ok: true,
      amount,
      balance: updated.balance,
      level: updated.level,
      xp: updated.xp,
      readyAt,
      bonusItem: bonusItemKey ? CATALOG[bonusItemKey] : null,
    };
  });
}

/* --------------------------------------------------------------- inventory */

export function addInventoryItem(guildId, userId, itemKey, quantity = 1) {
  const amount = Math.trunc(quantity);
  if (!CATALOG[itemKey]) throw new RpgError('unknown_item', 'Unknown item.');
  if (amount <= 0) throw new RpgError('invalid_quantity', 'Quantity must be positive.');
  return inTransaction(() => {
    ensureUser(guildId, userId);
    getDb()
      .prepare(
        `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)
         ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
      )
      .run(String(guildId), String(userId), itemKey, amount);
    return getDb()
      .prepare('SELECT * FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
      .get(String(guildId), String(userId), itemKey);
  });
}

/** How many of one item a member holds; 0 when the row is missing. */
export function getInventoryQuantity(guildId, userId, itemKey) {
  const row = getDb()
    .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
    .get(String(guildId), String(userId), itemKey);
  return Math.max(0, Number(row?.quantity) || 0);
}

/** Use one item from the inventory. Returns false when the member has none. */
export function consumeInventoryItem(guildId, userId, itemKey, quantity = 1) {
  const amount = Math.max(1, Math.trunc(quantity));
  return inTransaction(() => {
    const debit = getDb()
      .prepare(
        `UPDATE rpg_inventory SET quantity = quantity - ?
         WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity >= ?`,
      )
      .run(amount, String(guildId), String(userId), itemKey, amount);
    if (debit.changes !== 1) return false;
    getDb()
      .prepare('DELETE FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity <= 0')
      .run(String(guildId), String(userId), itemKey);
    return true;
  });
}

export function listInventory(guildId, userId) {
  return getDb()
    .prepare(
      `SELECT i.*, COALESCE(i.quantity, 0) AS quantity FROM rpg_inventory i
       WHERE i.guild_id = ? AND i.user_id = ? AND i.quantity > 0 ORDER BY i.item_key`,
    )
    .all(String(guildId), String(userId));
}

export function listGear(guildId, userId, kind = null) {
  if (kind) {
    return getDb()
      .prepare(
        `SELECT * FROM rpg_gear WHERE guild_id = ? AND user_id = ? AND kind = ?
         ORDER BY equipped DESC, class DESC, id ASC`,
      )
      .all(String(guildId), String(userId), kind);
  }
  return getDb()
    .prepare('SELECT * FROM rpg_gear WHERE guild_id = ? AND user_id = ? ORDER BY equipped DESC, kind, class DESC')
    .all(String(guildId), String(userId));
}

export function getGear(guildId, userId, gearId) {
  return getDb()
    .prepare('SELECT * FROM rpg_gear WHERE id = ? AND guild_id = ? AND user_id = ?')
    .get(Number(gearId), String(guildId), String(userId)) || null;
}

export function listCollectibles(guildId, userId) {
  return getDb()
    .prepare('SELECT * FROM rpg_collectibles WHERE guild_id = ? AND user_id = ? ORDER BY equipped DESC, item_key')
    .all(String(guildId), String(userId));
}

export function getCollectible(guildId, userId, itemKey) {
  return getDb()
    .prepare('SELECT * FROM rpg_collectibles WHERE guild_id = ? AND user_id = ? AND item_key = ?')
    .get(String(guildId), String(userId), itemKey) || null;
}

/* ---------------------------------------------------------------- purchase */

export function purchaseCatalogItem({ guildId, userId, itemKey, quantity = 1, now = nowSeconds() }) {
  const item = resolveItem(itemKey);
  if (!item) throw new RpgError('unknown_item', 'That item is not in the shop.');
  const amount = quantity === undefined || quantity === null ? 1 : Math.trunc(Number(quantity));
  if (!Number.isFinite(amount) || amount < 1) {
    throw new RpgError('bad_quantity', 'Quantity must be a whole number of 1 or more.');
  }
  if (amount > 100) throw new RpgError('bad_quantity', 'You can buy at most 100 of one item at a time.');
  if (amount > 1) {
    if (item.type === 'rankcard') throw new RpgError('bad_quantity', 'Rank cards can only be bought one at a time.');
    if (item.type === 'role' || item.unique) {
      throw new RpgError('bad_quantity', `You can only own one **${item.name}**, so it can only be bought one at a time.`);
    }
  }
  const total = item.price * amount;
  return inTransaction(() => {
    const user = ensureUser(guildId, userId, now);
    if (item.type === 'role' && getCollectible(guildId, userId, item.key)) {
      throw new RpgError('already_owned', `You already own **${item.name}**.`);
    }
    if (item.type === 'rankcard' && getOwnedRankCard(guildId, userId, item.cardKey)) {
      throw new RpgError('already_owned', `You already own **${item.name}**. Equip it with \`/rank card\`.`);
    }
    if (item.unique && item.type !== 'role' && item.type !== 'gear') {
      const owned = getDb()
        .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .get(String(guildId), String(userId), item.key);
      if (owned?.quantity > 0) throw new RpgError('already_owned', `You already own **${item.name}**.`);
    }
    const debit = getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
      )
      .run(total, total, now, String(guildId), String(userId), total);
    if (debit.changes !== 1) {
      // userId may have enough before a concurrent purchase; re-reading keeps
      // the message accurate without weakening the atomic check above.
      const current = getDb()
        .prepare('SELECT balance FROM rpg_users WHERE guild_id = ? AND user_id = ?')
        .get(String(guildId), String(userId));
      throw new RpgError('insufficient', `You need ${RPG.currency.emoji} **${total - current.balance}** more Titan Shards.`);
    }

    let protectionUntil = user.protection_until;
    if (item.type === 'ward') {
      protectionUntil = Math.max(user.protection_until, now) + amount * RPG.rob.protectionSeconds;
      getDb()
        .prepare('UPDATE rpg_users SET protection_until = ? WHERE guild_id = ? AND user_id = ?')
        .run(protectionUntil, String(guildId), String(userId));
    } else if (item.type === 'boost') {
      // Boosts are stored in the inventory and activated later with
      // `/xpboost item:<key>` instead of firing the moment they are bought.
      getDb()
        .prepare(
          `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)
           ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
        )
        .run(String(guildId), String(userId), item.key, amount);
    } else if (item.type === 'gear') {
      const insertGear = getDb().prepare(
        'INSERT INTO rpg_gear (guild_id, user_id, kind, class, durability, equipped, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      );
      for (let index = 0; index < amount; index += 1) {
        insertGear.run(String(guildId), String(userId), item.kind, item.class, RPG.gearDurability, now);
      }
      autoEquipGear(guildId, userId, item.kind);
    } else if (item.type === 'role') {
      getDb()
        .prepare(
          'INSERT INTO rpg_collectibles (guild_id, user_id, item_key, equipped, created_at) VALUES (?, ?, ?, 0, ?)',
        )
        .run(String(guildId), String(userId), item.key, now);
    } else if (item.type === 'rankcard') {
      getDb()
        .prepare(
          'INSERT INTO rpg_rank_cards (guild_id, user_id, card_key, equipped, created_at) VALUES (?, ?, ?, 0, ?)',
        )
        .run(String(guildId), String(userId), item.cardKey, now);
      // A bought rank card is worn straight away, like the owner's own card.
      equipRankCard(guildId, userId, item.cardKey);
    } else {
      getDb()
        .prepare(
          `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)
           ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
        )
        .run(String(guildId), String(userId), item.key, amount);
    }
    addXpWithin(guildId, userId, 4);
    logTransaction({ guildId, fromUser: userId, amount: total, kind: 'shop_purchase', memo: item.key, at: now });
    return {
      item,
      quantity: amount,
      total,
      balance: ensureUser(guildId, userId, now).balance,
      protectionUntil,
    };
  });
}

/**
 * Owner grant: add an item without charging the member. Unique role cards and
 * unique property are not duplicated; the caller gets duplicate: true instead.
 */
export function grantCatalogItem({ guildId, userId, itemKey, quantity = 1, now = nowSeconds() }) {
  const item = resolveItem(itemKey);
  if (!item) throw new RpgError('unknown_item', 'Unknown item.');
  const amount = Math.trunc(Number(quantity));
  if (!Number.isFinite(amount) || amount <= 0) throw new RpgError('invalid_quantity', 'Quantity must be positive.');
  if ((item.type === 'role' || item.type === 'gear' || item.type === 'ward' || item.unique) && amount !== 1) {
    throw new RpgError('invalid_quantity', 'That item can only be granted one at a time.');
  }
  return inTransaction(() => {
    const user = ensureUser(guildId, userId, now);
    if (item.type === 'gear') {
      getDb()
        .prepare(
          'INSERT INTO rpg_gear (guild_id, user_id, kind, class, durability, equipped, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
        )
        .run(String(guildId), String(userId), item.kind, item.class, RPG.gearDurability, now);
      autoEquipGear(guildId, userId, item.kind);
      logTransaction({ guildId, toUser: userId, amount: 0, kind: 'owner_grant', memo: item.key, at: now });
      return { item, type: 'gear', duplicate: false, quantity: 1 };
    }
    if (item.type === 'role') {
      if (getCollectible(guildId, userId, item.key)) return { item, type: 'role', duplicate: true, quantity: 0 };
      getDb()
        .prepare(
          'INSERT INTO rpg_collectibles (guild_id, user_id, item_key, equipped, created_at) VALUES (?, ?, ?, 0, ?)',
        )
        .run(String(guildId), String(userId), item.key, now);
      logTransaction({ guildId, toUser: userId, amount: 0, kind: 'owner_grant', memo: item.key, at: now });
      return { item, type: 'role', duplicate: false, quantity: 1 };
    }
    if (item.type === 'ward') {
      const protectionUntil = Math.max(user.protection_until, now) + RPG.rob.protectionSeconds;
      getDb()
        .prepare('UPDATE rpg_users SET protection_until = ? WHERE guild_id = ? AND user_id = ?')
        .run(protectionUntil, String(guildId), String(userId));
      logTransaction({ guildId, toUser: userId, amount: 0, kind: 'owner_grant', memo: item.key, at: now });
      return { item, type: 'ward', duplicate: false, quantity: 1, protectionUntil };
    }
    if (item.type === 'boost') {
      getDb()
        .prepare(
          `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, 1)
           ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + 1`,
        )
        .run(String(guildId), String(userId), item.key);
      logTransaction({ guildId, toUser: userId, amount: 0, kind: 'owner_grant', memo: item.key, at: now });
      return { item, type: 'boost', duplicate: false, quantity: 1 };
    }
    const owned = getDb()
      .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
      .get(String(guildId), String(userId), item.key);
    if (item.unique && owned?.quantity > 0) return { item, type: item.type, duplicate: true, quantity: 0 };
    getDb()
      .prepare(
        `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)
         ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
      )
      .run(String(guildId), String(userId), item.key, amount);
    logTransaction({ guildId, toUser: userId, amount: 0, kind: 'owner_grant', memo: item.key, at: now });
    return { item, type: item.type, duplicate: false, quantity: amount };
  });
}

/* ------------------------------------------------------------- gear merging */

export function mergeGear({ guildId, userId, kind, now = nowSeconds() }) {
  if (!['sword', 'helmet', 'armor', 'boots', 'ring'].includes(kind)) {
    throw new RpgError('bad_gear', 'Unknown gear type.');
  }
  return inTransaction(() => {
    ensureUser(guildId, userId, now);
    const group = getDb()
      .prepare(
        `SELECT class, COUNT(*) AS copies FROM rpg_gear
         WHERE guild_id = ? AND user_id = ? AND kind = ? AND equipped = 0
         GROUP BY class HAVING copies >= ? ORDER BY class ASC LIMIT 1`,
      )
      .get(String(guildId), String(userId), kind, RPG.mergeCopies);
    if (!group) throw new RpgError('need_more', `You need ${RPG.mergeCopies} matching unequipped pieces to merge.`);
    if (group.class >= RPG.maxClass) throw new RpgError('max_class', `Class ${RPG.maxClass} is the maximum.`);
    const rows = getDb()
      .prepare(
        `SELECT id FROM rpg_gear WHERE guild_id = ? AND user_id = ? AND kind = ? AND class = ? AND equipped = 0
         ORDER BY id ASC LIMIT ?`,
      )
      .all(String(guildId), String(userId), kind, group.class, RPG.mergeCopies);
    if (rows.length < RPG.mergeCopies) throw new RpgError('need_more', 'Those pieces are no longer available.');
    const remove = getDb().prepare('DELETE FROM rpg_gear WHERE id = ?');
    for (const row of rows) remove.run(row.id);
    const next = getDb()
      .prepare(
        'INSERT INTO rpg_gear (guild_id, user_id, kind, class, durability, equipped, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      )
      .run(String(guildId), String(userId), kind, group.class + 1, RPG.gearDurability, now);
    const equippedId = autoEquipGear(guildId, userId, kind, Number(next.lastInsertRowid));
    logTransaction({
      guildId,
      fromUser: userId,
      amount: 0,
      kind: 'merge',
      memo: `${kind}:${group.class}->${group.class + 1}`,
      at: now,
    });
    return {
      consumed: group.class,
      created: group.class + 1,
      gear: getDb().prepare('SELECT * FROM rpg_gear WHERE id = ?').get(equippedId),
    };
  });
}

/* ------------------------------------------------------------- collectibles */

export function equipCollectible(guildId, userId, itemKey, roleId = null) {
  return inTransaction(() => {
    const row = getCollectible(guildId, userId, itemKey);
    if (!row) throw new RpgError('not_owned', 'You do not own that role card.');
    getDb()
      .prepare('UPDATE rpg_collectibles SET equipped = 0 WHERE guild_id = ? AND user_id = ?')
      .run(String(guildId), String(userId));
    getDb()
      .prepare('UPDATE rpg_collectibles SET equipped = 1, role_id = COALESCE(?, role_id) WHERE id = ?')
      .run(roleId ? String(roleId) : null, row.id);
    return getCollectible(guildId, userId, itemKey);
  });
}

export function hideCollectible(guildId, userId, itemKey) {
  return inTransaction(() => {
    const row = getCollectible(guildId, userId, itemKey);
    if (!row) throw new RpgError('not_owned', 'You do not own that role card.');
    getDb().prepare('UPDATE rpg_collectibles SET equipped = 0 WHERE id = ?').run(row.id);
    return getCollectible(guildId, userId, itemKey);
  });
}

export function setCollectibleRoleId(guildId, userId, itemKey, roleId) {
  getDb()
    .prepare('UPDATE rpg_collectibles SET role_id = ? WHERE guild_id = ? AND user_id = ? AND item_key = ?')
    .run(String(roleId), String(guildId), String(userId), itemKey);
}

export function getCardRole(guildId, itemKey) {
  return getDb()
    .prepare('SELECT * FROM rpg_card_roles WHERE guild_id = ? AND item_key = ?')
    .get(String(guildId), itemKey) || null;
}

export function saveCardRole(guildId, itemKey, roleId, now = nowSeconds()) {
  getDb()
    .prepare(
      `INSERT INTO rpg_card_roles (guild_id, item_key, role_id, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (guild_id, item_key) DO UPDATE SET role_id = excluded.role_id`,
    )
    .run(String(guildId), itemKey, String(roleId), now);
  return getCardRole(guildId, itemKey);
}

export function transferCollectible(guildId, fromUser, toUser, itemKey) {
  if (String(fromUser) === String(toUser)) throw new RpgError('self_transfer', 'You cannot give an item to yourself.');
  return inTransaction(() => {
    const row = getCollectible(guildId, fromUser, itemKey);
    if (!row) throw new RpgError('not_owned', 'You do not own that role.');
    if (row.equipped) throw new RpgError('equipped', 'Unequip that role before giving it away.');
    if (getCollectible(guildId, toUser, itemKey)) throw new RpgError('already_owned', 'That member already owns this role.');
    ensureUser(guildId, toUser);
    getDb()
      .prepare('UPDATE rpg_collectibles SET user_id = ?, equipped = 0, role_id = NULL WHERE id = ?')
      .run(String(toUser), row.id);
    return getCollectible(guildId, toUser, itemKey);
  });
}

export function transferGear(guildId, fromUser, toUser, gearId) {
  if (String(fromUser) === String(toUser)) throw new RpgError('self_transfer', 'You cannot give an item to yourself.');
  return inTransaction(() => {
    const row = getGear(guildId, fromUser, gearId);
    if (!row) throw new RpgError('not_owned', 'You do not own that gear.');
    if (row.equipped) throw new RpgError('equipped', 'Unequip that gear before giving it away.');
    ensureUser(guildId, toUser);
    getDb().prepare('UPDATE rpg_gear SET user_id = ?, equipped = 0 WHERE id = ?').run(String(toUser), row.id);
    autoEquipGear(guildId, toUser, row.kind);
    return getDb().prepare('SELECT * FROM rpg_gear WHERE id = ?').get(row.id);
  });
}

export function giveInventoryItem(guildId, fromUser, toUser, itemKey, quantity = 1) {
  if (String(fromUser) === String(toUser)) throw new RpgError('self_transfer', 'You cannot give an item to yourself.');
  const amount = Math.max(1, Math.trunc(quantity));
  if (!CATALOG[itemKey]) throw new RpgError('unknown_item', 'Unknown item.');
  return inTransaction(() => {
    const row = getDb()
      .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
      .get(String(guildId), String(fromUser), itemKey);
    if (!row || row.quantity < amount) throw new RpgError('not_owned', 'You do not own enough of that item.');
    const debit = getDb()
      .prepare(
        `UPDATE rpg_inventory SET quantity = quantity - ? WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity >= ?`,
      )
      .run(amount, String(guildId), String(fromUser), itemKey, amount);
    if (debit.changes !== 1) throw new RpgError('not_owned', 'You do not own enough of that item.');
    ensureUser(guildId, toUser);
    getDb()
      .prepare(
        `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)
         ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
      )
      .run(String(guildId), String(toUser), itemKey, amount);
    getDb()
      .prepare('DELETE FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity <= 0')
      .run(String(guildId), String(fromUser), itemKey);
    return { itemKey, quantity: amount };
  });
}

/**
 * Give one boost item to each member in `toUsers` from `fromUser`'s inventory
 * in a single transaction. Fails when the sender does not own enough.
 */
export function giftBoostToMembers({ guildId, fromUser, toUsers, itemKey, now = nowSeconds() }) {
  const item = resolveItem(itemKey);
  if (!item || item.type !== 'boost') throw new RpgError('unknown_item', 'That is not a boost item.');
  const targets = [...new Set((toUsers || []).map(String))].filter((id) => id !== String(fromUser));
  if (!targets.length) throw new RpgError('no_targets', 'There are no members to give the boost to.');
  return inTransaction(() => {
    ensureUser(guildId, fromUser, now);
    const owned = getDb()
      .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
      .get(String(guildId), String(fromUser), item.key);
    const have = Number(owned?.quantity || 0);
    if (have < targets.length) {
      throw new RpgError('not_enough', `You need ${targets.length - have} more **${item.name}**.`);
    }
    const debit = getDb()
      .prepare('UPDATE rpg_inventory SET quantity = quantity - ? WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity >= ?')
      .run(targets.length, String(guildId), String(fromUser), item.key, targets.length);
    if (debit.changes !== 1) {
      throw new RpgError('not_enough', `You need ${targets.length - have} more **${item.name}**.`);
    }
    getDb()
      .prepare('DELETE FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity <= 0')
      .run(String(guildId), String(fromUser), item.key);
    const give = getDb().prepare(
      `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, 1)
       ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + 1`,
    );
    for (const target of targets) {
      ensureUser(guildId, target, now);
      give.run(String(guildId), target, item.key);
    }
    logTransaction({ guildId, fromUser, amount: 0, kind: 'boost_gift', memo: `${item.key} x${targets.length}`, at: now });
    return { item, gave: targets.length, remaining: have - targets.length };
  });
}

/* ------------------------------------------------------------------ trades */

export const TRADE_TTL_SECONDS = 24 * 60 * 60;
/** Trade tax on Shards: the receiver gets the amount minus this share. */
export const TRADE_TAX_RATE = 0.03;
export function tradeTax(amount) {
  return Math.max(0, Math.floor((Number(amount) || 0) * TRADE_TAX_RATE));
}
const MAX_PENDING_TRADES = 10;

function tradeAmount(value) {
  const amount = Math.trunc(Number(value) || 0);
  if (!Number.isFinite(amount) || amount < 0) throw new RpgError('invalid_amount', 'Trade amounts cannot be negative.');
  return amount;
}

export function getGearById(guildId, gearId) {
  return getDb()
    .prepare('SELECT * FROM rpg_gear WHERE guild_id = ? AND id = ?')
    .get(String(guildId), Number(gearId)) || null;
}

/** One trade row, or null when it does not exist in this guild. */
export function getTrade(guildId, tradeId) {
  return getDb()
    .prepare('SELECT * FROM rpg_trades WHERE guild_id = ? AND id = ?')
    .get(String(guildId), Number(tradeId)) || null;
}

/** Pending trades this member is part of, newest first. */
export function listPendingTrades(guildId, userId, now = nowSeconds()) {
  expireStaleTrades(guildId, now);
  return getDb()
    .prepare(
      `SELECT * FROM rpg_trades
       WHERE guild_id = ? AND status = 'pending' AND (from_user = ? OR to_user = ?)
       ORDER BY id DESC`,
    )
    .all(String(guildId), String(userId), String(userId));
}

/** Close offers nobody answered within the trade window. */
export function expireStaleTrades(guildId, now = nowSeconds()) {
  getDb()
    .prepare(
      `UPDATE rpg_trades SET status = 'expired', resolved_at = ?
       WHERE guild_id = ? AND status = 'pending' AND created_at <= ?`,
    )
    .run(now, String(guildId), now - TRADE_TTL_SECONDS);
}

/**
 * Validate one side's catalogue item without moving it. Role cards must be
 * unequipped, stackable items must be in the inventory, and rank cards and
 * protection cannot be traded.
 */
function checkTradeItem(guildId, userId, itemKey, { other = false } = {}) {
  if (!itemKey) return null;
  const item = resolveItem(itemKey);
  if (!item) throw new RpgError('unknown_item', 'That item is not in the shop.');
  if (item.type === 'ward') throw new RpgError('not_tradeable', 'Wallet protection cannot be traded.');
  if (item.type === 'rankcard') throw new RpgError('not_tradeable', 'Rank cards cannot be traded.');
  if (item.type === 'gear') throw new RpgError('not_tradeable', 'Trade gear by its gear ID instead.');
  const owner = other ? 'The other member' : 'You';
  if (item.type === 'role') {
    const owned = getCollectible(guildId, userId, item.key);
    if (!owned) throw new RpgError('not_owned', `${owner} ${other ? 'does' : 'do'} not own **${item.name}**.`);
    if (owned.equipped) throw new RpgError('equipped', `${owner} must unequip **${item.name}** before trading it.`);
    return item;
  }
  const owned = getDb()
    .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
    .get(String(guildId), String(userId), item.key);
  if (!owned || owned.quantity < 1) throw new RpgError('not_owned', `${owner} ${other ? 'does' : 'do'} not own **${item.name}**.`);
  return item;
}

function checkTradeGear(guildId, userId, gearId, { other = false } = {}) {
  if (!gearId) return null;
  const gear = getGear(guildId, userId, gearId);
  const owner = other ? 'The other member' : 'You';
  if (!gear) throw new RpgError('not_owned', `${owner} ${other ? 'does' : 'do'} not own gear #${gearId}.`);
  if (gear.equipped) throw new RpgError('equipped', `${owner} must unequip gear #${gearId} before trading it.`);
  return gear;
}

function moveTradeItem(guildId, fromUser, toUser, itemKey) {
  const item = checkTradeItem(guildId, fromUser, itemKey);
  if (!item) return;
  if (item.type === 'role') {
    if (getCollectible(guildId, toUser, item.key)) {
      throw new RpgError('already_owned', `The other member already owns **${item.name}**.`);
    }
    const moved = getDb()
      .prepare(
        `UPDATE rpg_collectibles SET user_id = ?, equipped = 0, role_id = NULL
         WHERE guild_id = ? AND user_id = ? AND item_key = ?`,
      )
      .run(String(toUser), String(guildId), String(fromUser), item.key);
    if (moved.changes !== 1) throw new RpgError('not_owned', `You no longer own **${item.name}**.`);
    return;
  }
  if (item.unique) {
    const held = getDb()
      .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
      .get(String(guildId), String(toUser), item.key);
    if (held?.quantity > 0) throw new RpgError('already_owned', `The other member already owns **${item.name}**.`);
  }
  const debit = getDb()
    .prepare(
      `UPDATE rpg_inventory SET quantity = quantity - 1
       WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity >= 1`,
    )
    .run(String(guildId), String(fromUser), item.key);
  if (debit.changes !== 1) throw new RpgError('not_owned', `You no longer own **${item.name}**.`);
  getDb()
    .prepare(
      `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, 1)
       ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + 1`,
    )
    .run(String(guildId), String(toUser), item.key);
  getDb()
    .prepare('DELETE FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity <= 0')
    .run(String(guildId), String(fromUser), item.key);
}

function moveTradeGear(guildId, fromUser, toUser, gearId) {
  const gear = checkTradeGear(guildId, fromUser, gearId);
  if (!gear) return;
  const moved = getDb()
    .prepare('UPDATE rpg_gear SET user_id = ?, equipped = 0 WHERE guild_id = ? AND user_id = ? AND id = ?')
    .run(String(toUser), String(guildId), String(fromUser), gear.id);
  if (moved.changes !== 1) throw new RpgError('not_owned', `You no longer own gear #${gearId}.`);
}

/**
 * Open a trade. Both sides are checked immediately so an invalid offer never
 * reaches the other member; the checks run again when it is accepted.
 */
export function createTrade({
  guildId,
  fromUser,
  toUser,
  fromShards = 0,
  toShards = 0,
  fromItemKey = null,
  fromGearId = null,
  toItemKey = null,
  toGearId = null,
  now = nowSeconds(),
}) {
  if (String(fromUser) === String(toUser)) throw new RpgError('self_trade', 'You cannot trade with yourself.');
  const giveShards = tradeAmount(fromShards);
  const wantShards = tradeAmount(toShards);
  const giveGear = fromGearId ? Math.trunc(Number(fromGearId)) : null;
  const wantGear = toGearId ? Math.trunc(Number(toGearId)) : null;
  if (!giveShards && !wantShards && !fromItemKey && !toItemKey && !giveGear && !wantGear) {
    throw new RpgError('empty_trade', 'Offer at least one thing from either side.');
  }
  if (fromItemKey && toItemKey && fromItemKey === toItemKey) {
    throw new RpgError('duplicate_item', 'Both sides cannot offer the same item.');
  }
  return inTransaction(() => {
    const from = ensureUser(guildId, fromUser, now);
    const to = ensureUser(guildId, toUser, now);
    if (giveShards > from.balance) throw new RpgError('insufficient', 'You do not have enough Titan Shards for that offer.');
    if (wantShards > to.balance) throw new RpgError('insufficient', 'The other member does not have enough Titan Shards for that request.');
    checkTradeItem(guildId, fromUser, fromItemKey);
    checkTradeItem(guildId, toUser, toItemKey, { other: true });
    checkTradeGear(guildId, fromUser, giveGear);
    checkTradeGear(guildId, toUser, wantGear, { other: true });
    const pending = getDb()
      .prepare("SELECT COUNT(*) AS total FROM rpg_trades WHERE guild_id = ? AND status = 'pending' AND from_user = ?")
      .get(String(guildId), String(fromUser));
    if (Number(pending?.total || 0) >= MAX_PENDING_TRADES) {
      throw new RpgError('too_many_trades', `You already have ${MAX_PENDING_TRADES} trades waiting. Cancel or finish one first.`);
    }
    const created = getDb()
      .prepare(
        `INSERT INTO rpg_trades
           (guild_id, from_user, to_user, from_shards, to_shards, from_item_key, from_gear_id,
            to_item_key, to_gear_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        String(guildId), String(fromUser), String(toUser), giveShards, wantShards,
        fromItemKey || null, giveGear, toItemKey || null, wantGear, now,
      );
    return getTrade(guildId, created.lastInsertRowid);
  });
}

/**
 * Accept an open trade and move both sides in one transaction. Everything is
 * revalidated here, so an offer cannot be used after either member spent or
 * traded away what it promised.
 */
export function acceptTrade({ guildId, tradeId, userId, now = nowSeconds() }) {
  expireStaleTrades(guildId, now);
  return inTransaction(() => {
    const trade = getTrade(guildId, tradeId);
    if (!trade) throw new RpgError('not_found', 'That trade no longer exists.');
    if (trade.status !== 'pending') throw new RpgError('trade_closed', 'That trade is no longer open.');
    if (String(trade.to_user) !== String(userId)) {
      throw new RpgError('not_yours', 'Only the member who was offered the trade can accept it.');
    }
    if (Number(trade.created_at) + TRADE_TTL_SECONDS < now) {
      throw new RpgError('expired', 'That trade offer expired. Ask for a new one.');
    }

    const from = ensureUser(guildId, trade.from_user, now);
    const to = ensureUser(guildId, trade.to_user, now);
    const giveShards = Number(trade.from_shards) || 0;
    const wantShards = Number(trade.to_shards) || 0;
    if (giveShards > from.balance) throw new RpgError('insufficient', 'The other member no longer has enough Titan Shards for this trade.');
    if (wantShards > to.balance) throw new RpgError('insufficient', 'You do not have enough Titan Shards for this trade.');

    if (giveShards) {
      const debit = getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
        )
        .run(giveShards, giveShards, now, String(guildId), String(trade.from_user), giveShards);
      if (debit.changes !== 1) throw new RpgError('insufficient', 'The other member no longer has enough Titan Shards for this trade.');
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(giveShards - tradeTax(giveShards), giveShards - tradeTax(giveShards), now, String(guildId), String(trade.to_user));
      logTransaction({ guildId, fromUser: trade.from_user, toUser: trade.to_user, amount: giveShards, kind: 'trade', memo: `trade #${trade.id} (tax ${tradeTax(giveShards)})`, at: now });
    }
    if (wantShards) {
      const debit = getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
        )
        .run(wantShards, wantShards, now, String(guildId), String(trade.to_user), wantShards);
      if (debit.changes !== 1) throw new RpgError('insufficient', 'You do not have enough Titan Shards for this trade.');
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(wantShards - tradeTax(wantShards), wantShards - tradeTax(wantShards), now, String(guildId), String(trade.from_user));
      logTransaction({ guildId, fromUser: trade.to_user, toUser: trade.from_user, amount: wantShards, kind: 'trade', memo: `trade #${trade.id} (tax ${tradeTax(wantShards)})`, at: now });
    }

    // Side-aware validation keeps "you" and "the other member" messages honest
    // for the member clicking Accept.
    checkTradeItem(guildId, trade.from_user, trade.from_item_key, { other: true });
    checkTradeItem(guildId, trade.to_user, trade.to_item_key);
    checkTradeGear(guildId, trade.from_user, trade.from_gear_id, { other: true });
    checkTradeGear(guildId, trade.to_user, trade.to_gear_id);
    moveTradeItem(guildId, trade.from_user, trade.to_user, trade.from_item_key);
    moveTradeItem(guildId, trade.to_user, trade.from_user, trade.to_item_key);
    moveTradeGear(guildId, trade.from_user, trade.to_user, trade.from_gear_id);
    moveTradeGear(guildId, trade.to_user, trade.from_user, trade.to_gear_id);

    const closed = getDb()
      .prepare("UPDATE rpg_trades SET status = 'accepted', resolved_at = ? WHERE id = ? AND guild_id = ? AND status = 'pending'")
      .run(now, trade.id, String(guildId));
    if (closed.changes !== 1) throw new RpgError('trade_closed', 'That trade is no longer open.');
    return { ...trade, status: 'accepted', resolved_at: now };
  });
}

export function declineTrade({ guildId, tradeId, userId, now = nowSeconds() }) {
  return inTransaction(() => {
    const trade = getTrade(guildId, tradeId);
    if (!trade) throw new RpgError('not_found', 'That trade no longer exists.');
    if (trade.status !== 'pending') throw new RpgError('trade_closed', 'That trade is no longer open.');
    if (String(trade.to_user) !== String(userId)) throw new RpgError('not_yours', 'Only the member who was offered the trade can decline it.');
    getDb()
      .prepare("UPDATE rpg_trades SET status = 'declined', resolved_at = ? WHERE id = ? AND guild_id = ?")
      .run(now, trade.id, String(guildId));
    return { ...trade, status: 'declined', resolved_at: now };
  });
}

export function cancelTrade({ guildId, tradeId, userId, now = nowSeconds() }) {
  return inTransaction(() => {
    const trade = getTrade(guildId, tradeId);
    if (!trade) throw new RpgError('not_found', 'That trade no longer exists.');
    if (trade.status !== 'pending') throw new RpgError('trade_closed', 'That trade is no longer open.');
    if (String(trade.from_user) !== String(userId)) throw new RpgError('not_yours', 'Only the member who made the offer can cancel it.');
    getDb()
      .prepare("UPDATE rpg_trades SET status = 'cancelled', resolved_at = ? WHERE id = ? AND guild_id = ?")
      .run(now, trade.id, String(guildId));
    return { ...trade, status: 'cancelled', resolved_at: now };
  });
}

/* ------------------------------------------------------------------- rolls */

function dailyStockFor(entry) {
  return RPG.roll.dailyStock[entry.rarity] ?? 1;
}

export function ensureRollStock(guildId, { now = Date.now(), force = false } = {}) {
  const day = utcDay(now);
  const at = Math.floor(now / 1000);
  return inTransaction(() => {
    const state = getDb().prepare('SELECT * FROM rpg_roll_state WHERE guild_id = ?').get(String(guildId));
    const freshDay = !state || state.last_restock_day !== day;
    if (freshDay || force) {
      for (const entry of ROLL_POOL) {
        const daily = dailyStockFor(entry);
        getDb()
          .prepare(
            `INSERT INTO rpg_roll_stock (guild_id, item_key, stock, daily_stock) VALUES (?, ?, ?, ?)
             ON CONFLICT (guild_id, item_key) DO UPDATE SET stock = excluded.stock, daily_stock = excluded.daily_stock`,
          )
          .run(String(guildId), entry.key, daily, daily);
      }
      getDb()
        .prepare(
          `INSERT INTO rpg_roll_state (guild_id, last_restock_day, last_restock_at) VALUES (?, ?, ?)
           ON CONFLICT (guild_id) DO UPDATE SET last_restock_day = excluded.last_restock_day, last_restock_at = excluded.last_restock_at`,
        )
        .run(String(guildId), day, at);
    } else {
      // Catalogue additions between restocks get their starting stock.
      for (const entry of ROLL_POOL) {
        const daily = dailyStockFor(entry);
        getDb()
          .prepare(
            `INSERT INTO rpg_roll_stock (guild_id, item_key, stock, daily_stock) VALUES (?, ?, ?, ?)
             ON CONFLICT (guild_id, item_key) DO NOTHING`,
          )
          .run(String(guildId), entry.key, daily, daily);
      }
    }
    return getDb()
      .prepare('SELECT * FROM rpg_roll_stock WHERE guild_id = ? ORDER BY item_key')
      .all(String(guildId));
  });
}

export function listRollStock(guildId, options = {}) {
  ensureRollStock(guildId, options);
  return getDb()
    .prepare('SELECT * FROM rpg_roll_stock WHERE guild_id = ? ORDER BY item_key')
    .all(String(guildId));
}

function grantPrizeWithin(guildId, userId, prize, now) {
  if (prize.type === 'gear') {
    getDb()
      .prepare(
        'INSERT INTO rpg_gear (guild_id, user_id, kind, class, durability, equipped, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      )
      .run(String(guildId), String(userId), prize.kind, prize.class, RPG.gearDurability, now);
    autoEquipGear(guildId, userId, prize.kind);
    return { duplicate: false, compensation: 0 };
  }
  if (prize.type === 'role') {
    const existing = getCollectible(guildId, userId, prize.key);
    if (existing) {
      const compensation = Math.max(50, Math.floor(itemPrice(prize.key) * 0.25));
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(compensation, compensation, now, String(guildId), String(userId));
      logTransaction({ guildId, toUser: userId, amount: compensation, kind: 'roll_duplicate', memo: prize.key, at: now });
      return { duplicate: true, compensation };
    }
    getDb()
      .prepare(
        'INSERT INTO rpg_collectibles (guild_id, user_id, item_key, equipped, created_at) VALUES (?, ?, ?, 0, ?)',
      )
      .run(String(guildId), String(userId), prize.key, now);
    return { duplicate: false, compensation: 0 };
  }
  getDb()
    .prepare(
      `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, 1)
       ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + 1`,
    )
    .run(String(guildId), String(userId), prize.key);
  return { duplicate: false, compensation: 0 };
}

export function performRoll({ guildId, userId, now = Date.now(), random = Math.random }) {
  ensureRollStock(guildId, { now });
  const at = Math.floor(now / 1000);
  return inTransaction(() => {
    const user = ensureUser(guildId, userId, at);
    if (user.balance < RPG.roll.cost) throw new RpgError('insufficient', `A roll costs ${formatShards(RPG.roll.cost)}.`);
    const stockRows = getDb()
      .prepare('SELECT * FROM rpg_roll_stock WHERE guild_id = ? AND stock > 0')
      .all(String(guildId));
    const prize = chooseRollPrize(stockRows, random);
    if (!prize) throw new RpgError('out_of_stock', 'The roll stock is empty. Wait for the daily restock.');
    const debit = getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
      )
      .run(RPG.roll.cost, RPG.roll.cost, at, String(guildId), String(userId), RPG.roll.cost);
    if (debit.changes !== 1) throw new RpgError('insufficient', `A roll costs ${formatShards(RPG.roll.cost)}.`);
    const stock = getDb()
      .prepare(
        'UPDATE rpg_roll_stock SET stock = stock - 1 WHERE guild_id = ? AND item_key = ? AND stock > 0',
      )
      .run(String(guildId), prize.key);
    if (stock.changes !== 1) throw new RpgError('out_of_stock', 'That item just sold out. Try again.');
    const granted = grantPrizeWithin(guildId, userId, prize, at);
    addXpWithin(guildId, userId, 10);
    getDb()
      .prepare(
        'INSERT INTO rpg_rolls (guild_id, user_id, item_key, rarity, price, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(String(guildId), String(userId), prize.key, prize.rarity, RPG.roll.cost, at);
    logTransaction({ guildId, fromUser: userId, amount: RPG.roll.cost, kind: 'roll', memo: prize.key, at });
    const remaining = getDb()
      .prepare('SELECT stock FROM rpg_roll_stock WHERE guild_id = ? AND item_key = ?')
      .get(String(guildId), prize.key)?.stock ?? 0;
    return {
      prize,
      ...granted,
      balance: ensureUser(guildId, userId, at).balance,
      remaining,
      cost: RPG.roll.cost,
    };
  });
}

export function listRollHistory(guildId, userId = null, limit = 10) {
  if (userId) {
    return getDb()
      .prepare('SELECT * FROM rpg_rolls WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?')
      .all(String(guildId), String(userId), limit);
  }
  return getDb()
    .prepare('SELECT * FROM rpg_rolls WHERE guild_id = ? ORDER BY id DESC LIMIT ?')
    .all(String(guildId), limit);
}

/* --------------------------------------------------------------- market */

function validMarketItem(guildId, userId, itemRef) {
  const numericGear = String(itemRef).match(/^gear:(\d+)$/);
  if (numericGear) {
    const gear = getGear(guildId, userId, numericGear[1]);
    if (!gear) throw new RpgError('not_owned', 'You do not own that gear.');
    if (gear.kind !== 'ring') throw new RpgError('not_tradeable', 'Only spare rings, role cards and rank cards can be traded.');
    if (gear.equipped) throw new RpgError('equipped', 'Unequip that ring before listing it.');
    return { itemType: 'gear', gear, itemKey: null };
  }
  const item = CATALOG[itemRef];
  if (!item || (item.type !== 'role' && item.category !== 'cards')) {
    throw new RpgError('not_tradeable', 'Only member roles, rings and rank cards can be traded.');
  }
  const owned = item.type === 'role'
    ? getCollectible(guildId, userId, item.key)
    : getDb()
        .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .get(String(guildId), String(userId), item.key);
  if (!owned) throw new RpgError('not_owned', 'You do not own that item.');
  if (item.type === 'role' && owned.equipped) throw new RpgError('equipped', 'Unequip that role before listing it.');
  return { itemType: item.type === 'role' ? 'collectible' : 'card', item, itemKey: item.key };
}

export function createMarketListing({ guildId, userId, itemRef, price, now = nowSeconds() }) {
  const value = Math.trunc(Number(price));
  if (!Number.isFinite(value) || value < 1 || value > 1_000_000_000) {
    throw new RpgError('invalid_price', 'Price must be a whole number between 1 and 1,000,000,000.');
  }
  return inTransaction(() => {
    const resolved = validMarketItem(guildId, userId, itemRef);
    const duplicate = resolved.itemType === 'gear'
      ? getDb().prepare('SELECT id FROM rpg_market WHERE gear_id = ?').get(resolved.gear.id)
      : getDb()
          .prepare(
            'SELECT id FROM rpg_market WHERE guild_id = ? AND seller_id = ? AND item_key = ? AND item_type = ?',
          )
          .get(String(guildId), String(userId), resolved.itemKey, resolved.itemType);
    if (duplicate) throw new RpgError('already_listed', 'That item is already listed.');
    const result = getDb()
      .prepare(
        `INSERT INTO rpg_market (guild_id, seller_id, item_type, item_key, gear_id, price, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        String(guildId),
        String(userId),
        resolved.itemType,
        resolved.itemKey,
        resolved.gear?.id || null,
        value,
        now,
      );
    return getDb().prepare('SELECT * FROM rpg_market WHERE id = ?').get(Number(result.lastInsertRowid));
  });
}

export function listMarket(guildId) {
  return getDb()
    .prepare('SELECT * FROM rpg_market WHERE guild_id = ? ORDER BY price ASC, id ASC')
    .all(String(guildId));
}

export function getMarketListing(guildId, id) {
  return getDb()
    .prepare('SELECT * FROM rpg_market WHERE id = ? AND guild_id = ?')
    .get(Number(id), String(guildId)) || null;
}

export function buyMarketListing({ guildId, buyerId, listingId, now = nowSeconds() }) {
  return inTransaction(() => {
    const listing = getMarketListing(guildId, listingId);
    if (!listing) throw new RpgError('not_found', 'That listing no longer exists.');
    if (String(listing.seller_id) === String(buyerId)) throw new RpgError('self_trade', 'You cannot buy your own listing.');
    ensureUser(guildId, buyerId, now);
    ensureUser(guildId, listing.seller_id, now);

    if (listing.item_type === 'gear') {
      const gear = getDb().prepare('SELECT * FROM rpg_gear WHERE id = ?').get(listing.gear_id);
      if (!gear || String(gear.user_id) !== String(listing.seller_id)) {
        throw new RpgError('not_found', 'The seller no longer owns that ring.');
      }
      if (gear.equipped) throw new RpgError('equipped', 'The seller equipped that ring; the listing is invalid.');
    } else if (listing.item_type === 'collectible') {
      if (!getCollectible(guildId, listing.seller_id, listing.item_key)) {
        throw new RpgError('not_found', 'The seller no longer owns that card.');
      }
      if (getCollectible(guildId, buyerId, listing.item_key)) {
        throw new RpgError('already_owned', 'You already own that role.');
      }
    } else {
      const sellerCard = getDb()
        .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .get(String(guildId), String(listing.seller_id), listing.item_key);
      if (!sellerCard || sellerCard.quantity < 1) throw new RpgError('not_found', 'The seller no longer owns that card.');
    }

    const debit = getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
      )
      .run(listing.price, listing.price, now, String(guildId), String(buyerId), listing.price);
    if (debit.changes !== 1) throw new RpgError('insufficient', `${RPG.currency.emoji} You do not have enough Titan Shards.`);
    getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ?`,
      )
      .run(listing.price, listing.price, now, String(guildId), String(listing.seller_id));

    if (listing.item_type === 'gear') {
      getDb().prepare('UPDATE rpg_gear SET user_id = ?, equipped = 0 WHERE id = ?').run(String(buyerId), listing.gear_id);
      const gear = getDb().prepare('SELECT kind FROM rpg_gear WHERE id = ?').get(listing.gear_id);
      autoEquipGear(guildId, buyerId, gear.kind);
    } else if (listing.item_type === 'collectible') {
      getDb()
        .prepare('UPDATE rpg_collectibles SET user_id = ?, equipped = 0, role_id = NULL WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .run(String(buyerId), String(guildId), String(listing.seller_id), listing.item_key);
    } else {
      const removed = getDb()
        .prepare(
          `UPDATE rpg_inventory SET quantity = quantity - 1
           WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity >= 1`,
        )
        .run(String(guildId), String(listing.seller_id), listing.item_key);
      if (removed.changes !== 1) throw new RpgError('not_found', 'The seller no longer owns that card.');
      getDb()
        .prepare(
          `INSERT INTO rpg_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, 1)
           ON CONFLICT (guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + 1`,
        )
        .run(String(guildId), String(buyerId), listing.item_key);
      getDb()
        .prepare('DELETE FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity <= 0')
        .run(String(guildId), String(listing.seller_id), listing.item_key);
    }
    getDb().prepare('DELETE FROM rpg_market WHERE id = ?').run(listing.id);
    logTransaction({
      guildId,
      fromUser: buyerId,
      toUser: listing.seller_id,
      amount: listing.price,
      kind: 'market_sale',
      memo: listing.item_key || `gear:${listing.gear_id}`,
      at: now,
    });
    return {
      listing,
      balance: ensureUser(guildId, buyerId, now).balance,
    };
  });
}

export function cancelMarketListing({ guildId, userId, listingId }) {
  return inTransaction(() => {
    const listing = getMarketListing(guildId, listingId);
    if (!listing) throw new RpgError('not_found', 'That listing no longer exists.');
    if (String(listing.seller_id) !== String(userId)) throw new RpgError('not_owner', 'Only the seller can cancel that listing.');
    getDb().prepare('DELETE FROM rpg_market WHERE id = ?').run(listing.id);
    return listing;
  });
}

/* ------------------------------------------------------------------ bracket */

function bracketItem(guildId, userId, itemRef) {
  const numericGear = String(itemRef).match(/^gear:(\d+)$/);
  if (numericGear) {
    const gear = getGear(guildId, userId, numericGear[1]);
    if (!gear) throw new RpgError('not_owned', 'You do not own that ring.');
    if (gear.kind !== 'ring') throw new RpgError('not_sellable', 'The bot only buys spare rings, roles and rank cards.');
    if (gear.equipped) throw new RpgError('equipped', 'Unequip that ring before selling it.');
    return { itemType: 'gear', gear, name: gearOffer(gear.kind, gear.class)?.name, value: gearPrice(gear.class) };
  }
  const item = CATALOG[itemRef];
  if (!item || (item.type !== 'role' && item.category !== 'cards')) {
    throw new RpgError('not_sellable', 'The bot only buys spare rings, roles and rank cards.');
  }
  if (item.type === 'role') {
    const owned = getCollectible(guildId, userId, item.key);
    if (!owned) throw new RpgError('not_owned', 'You do not own that role.');
    if (owned.equipped) throw new RpgError('equipped', 'Unequip that role before selling it.');
  } else {
    const owned = getDb()
      .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
      .get(String(guildId), String(userId), item.key);
    if (!owned?.quantity) throw new RpgError('not_owned', 'You do not own that card.');
  }
  return { itemType: item.type === 'role' ? 'role' : 'inventory', item, name: item.name, value: item.price };
}

export function bracketQuote(guildId, userId, itemRef) {
  const item = bracketItem(guildId, userId, itemRef);
  return { ...item, payout: Math.max(1, Math.floor(item.value * RPG.bracketRate)) };
}

export function sellToBot({ guildId, userId, itemRef, now = nowSeconds() }) {
  return inTransaction(() => {
    const quote = bracketQuote(guildId, userId, itemRef);
    if (quote.itemType === 'gear') {
      getDb().prepare('DELETE FROM rpg_gear WHERE id = ?').run(quote.gear.id);
    } else if (quote.itemType === 'role') {
      getDb()
        .prepare('DELETE FROM rpg_collectibles WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .run(String(guildId), String(userId), quote.item.key);
    } else {
      const owned = getDb()
        .prepare('SELECT quantity FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .get(String(guildId), String(userId), quote.item.key);
      if (!owned || owned.quantity < 1) throw new RpgError('not_owned', 'You do not own that card.');
      getDb()
        .prepare('UPDATE rpg_inventory SET quantity = quantity - 1 WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .run(String(guildId), String(userId), quote.item.key);
      getDb()
        .prepare('DELETE FROM rpg_inventory WHERE guild_id = ? AND user_id = ? AND item_key = ? AND quantity <= 0')
        .run(String(guildId), String(userId), quote.item.key);
    }
    getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ?`,
      )
      .run(quote.payout, quote.payout, now, String(guildId), String(userId));
    logTransaction({ guildId, toUser: userId, amount: quote.payout, kind: 'bracket_sale', memo: itemRef, at: now });
    return { ...quote, balance: ensureUser(guildId, userId, now).balance };
  });
}

export function listBracketItems(guildId, userId) {
  const rows = [];
  for (const entry of listCollectibles(guildId, userId)) {
    const item = CATALOG[entry.item_key];
    if (item && !entry.equipped) {
      rows.push({ ref: entry.item_key, name: item.name, type: 'Role', payout: Math.max(1, Math.floor(item.price * RPG.bracketRate)) });
    }
  }
  for (const gear of listGear(guildId, userId, 'ring')) {
    if (!gear.equipped) {
      rows.push({
        ref: `gear:${gear.id}`,
        name: gearOffer('ring', gear.class)?.name || `Ring #${gear.id}`,
        type: 'Ring',
        payout: Math.max(1, Math.floor(gearPrice(gear.class) * RPG.bracketRate)),
      });
    }
  }
  for (const entry of listInventory(guildId, userId)) {
    const item = CATALOG[entry.item_key];
    if (item?.category === 'cards') {
      rows.push({
        ref: entry.item_key,
        name: item.name,
        type: 'Rank card',
        payout: Math.max(1, Math.floor(item.price * RPG.bracketRate)),
      });
    }
  }
  return rows;
}

/* ------------------------------------------------------------- investments */

export function investShards({ guildId, userId, amount, ignoreCooldown = false, now = nowSeconds(), random = Math.random }) {
  const stake = Math.trunc(Number(amount));
  if (!Number.isFinite(stake) || stake < RPG.invest.min || stake > RPG.invest.max) {
    throw new RpgError('invalid_amount', `Invest between ${formatShards(RPG.invest.min)} and ${formatShards(RPG.invest.max)}.`);
  }
  return inTransaction(() => {
    const user = ensureUser(guildId, userId, now);
    const ready = getDb()
      .prepare('SELECT ready_at FROM rpg_cooldowns WHERE guild_id = ? AND user_id = ? AND command = ?')
      .get(String(guildId), String(userId), 'invest');
    if (!ignoreCooldown && ready && ready.ready_at > now) return { ok: false, reason: 'cooldown', remaining: ready.ready_at - now };
    if (user.balance < stake) throw new RpgError('insufficient', `${RPG.currency.emoji} You do not have that many Titan Shards.`);

    let ticket = random();
    let outcome = RPG.invest.outcomes[0];
    for (const candidate of RPG.invest.outcomes) {
      ticket -= candidate.chance;
      if (ticket <= 0) {
        outcome = candidate;
        break;
      }
    }
    const payout = Math.floor(stake * outcome.multiplier);
    const debit = getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
      )
      .run(stake, stake, now, String(guildId), String(userId), stake);
    if (debit.changes !== 1) throw new RpgError('insufficient', `${RPG.currency.emoji} You do not have that many Titan Shards.`);
    getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ?`,
      )
      .run(payout, payout, now, String(guildId), String(userId));
    addXpWithin(guildId, userId, 8);
    const readyAt = ignoreCooldown ? now : now + RPG.invest.cooldown;
    if (!ignoreCooldown) {
      getDb()
        .prepare(
          `INSERT INTO rpg_cooldowns (guild_id, user_id, command, ready_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (guild_id, user_id, command) DO UPDATE SET ready_at = excluded.ready_at`,
        )
        .run(String(guildId), String(userId), 'invest', readyAt);
    }
    logTransaction({ guildId, fromUser: userId, amount: stake, kind: 'invest', memo: outcome.label, at: now });
    if (payout) logTransaction({ guildId, toUser: userId, amount: payout, kind: 'invest_payout', at: now });
    return {
      ok: true,
      stake,
      payout,
      profit: payout - stake,
      label: outcome.label,
      balance: ensureUser(guildId, userId, now).balance,
      readyAt,
    };
  });
}

/* --------------------------------------------------------------------- rob */

export function robUser({ guildId, robberId, targetId, ignoreCooldown = false, now = nowSeconds(), random = Math.random }) {
  if (String(robberId) === String(targetId)) throw new RpgError('self_rob', 'You cannot rob yourself.');
  return inTransaction(() => {
    const robber = ensureUser(guildId, robberId, now);
    const target = ensureUser(guildId, targetId, now);
    const ready = getDb()
      .prepare('SELECT ready_at FROM rpg_cooldowns WHERE guild_id = ? AND user_id = ? AND command = ?')
      .get(String(guildId), String(robberId), 'rob');
    if (!ignoreCooldown && ready && ready.ready_at > now) return { ok: false, reason: 'cooldown', remaining: ready.ready_at - now };
    if (target.protection_until > now) {
      return { ok: false, reason: 'protected', protectionUntil: target.protection_until };
    }
    if (target.balance <= 0) return { ok: false, reason: 'target_broke' };

    const readyAt = ignoreCooldown ? now : now + RPG.rob.cooldown;
    if (!ignoreCooldown) {
      getDb()
        .prepare(
          `INSERT INTO rpg_cooldowns (guild_id, user_id, command, ready_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (guild_id, user_id, command) DO UPDATE SET ready_at = excluded.ready_at`,
        )
        .run(String(guildId), String(robberId), 'rob', readyAt);
    }

    if (random() < RPG.rob.successChance) {
      const min = Math.max(1, Math.floor(target.balance * RPG.rob.minPercent));
      const max = Math.max(min, Math.min(RPG.rob.cap, Math.floor(target.balance * RPG.rob.maxPercent)));
      const amount = randomInt(min, max, random);
      const debit = getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
        )
        .run(amount, amount, now, String(guildId), String(targetId), amount);
      if (debit.changes !== 1) return { ok: false, reason: 'target_broke' };
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(amount, amount, now, String(guildId), String(robberId));
      addXpWithin(guildId, robberId, 10);
      logTransaction({ guildId, fromUser: targetId, toUser: robberId, amount, kind: 'rob', at: now });
      return {
        ok: true,
        success: true,
        amount,
        balance: ensureUser(guildId, robberId, now).balance,
        targetBalance: ensureUser(guildId, targetId, now).balance,
        readyAt,
      };
    }

    const penalty = Math.min(robber.balance, Math.max(10, Math.floor(robber.balance * RPG.rob.penaltyPercent)));
    if (penalty > 0) {
      getDb()
        .prepare(
          `UPDATE rpg_users SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ? AND balance >= ?`,
        )
        .run(penalty, penalty, now, String(guildId), String(robberId), penalty);
      logTransaction({ guildId, fromUser: robberId, amount: penalty, kind: 'rob_penalty', at: now });
    }
    return {
      ok: true,
      success: false,
      penalty,
      balance: ensureUser(guildId, robberId, now).balance,
      targetBalance: ensureUser(guildId, targetId, now).balance,
      readyAt,
    };
  });
}

/* ------------------------------------------------------------------- drops */

export function createDrop({ guildId, channelId = null, amount, now = Date.now() }) {
  const value = Math.trunc(Number(amount));
  if (!Number.isFinite(value) || value <= 0) throw new RpgError('invalid_amount', 'Drop amount must be positive.');
  const at = Math.floor(now / 1000);
  const result = getDb()
    .prepare(
      'INSERT INTO rpg_drops (guild_id, channel_id, amount, expires_at, claimed_by, created_at) VALUES (?, ?, ?, ?, NULL, ?)',
    )
    .run(String(guildId), channelId ? String(channelId) : null, value, at + RPG.drop.lifetimeSeconds, at);
  return getDb().prepare('SELECT * FROM rpg_drops WHERE id = ?').get(Number(result.lastInsertRowid));
}

export function claimDrop({ guildId, userId, now = Date.now() }) {
  const at = Math.floor(now / 1000);
  return inTransaction(() => {
    const drop = getDb()
      .prepare(
        `SELECT * FROM rpg_drops WHERE guild_id = ? AND claimed_by IS NULL AND expires_at > ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(String(guildId), at);
    if (!drop) return { ok: false, reason: 'no_drop' };
    const claim = getDb()
      .prepare('UPDATE rpg_drops SET claimed_by = ? WHERE id = ? AND claimed_by IS NULL')
      .run(String(userId), drop.id);
    if (claim.changes !== 1) return { ok: false, reason: 'claimed' };
    ensureUser(guildId, userId, at);
    getDb()
      .prepare(
        `UPDATE rpg_users SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ?
         WHERE guild_id = ? AND user_id = ?`,
      )
      .run(drop.amount, drop.amount, at, String(guildId), String(userId));
    addXpWithin(guildId, userId, 5);
    logTransaction({ guildId, toUser: userId, amount: drop.amount, kind: 'drop', at });
    return { ok: true, amount: drop.amount, balance: ensureUser(guildId, userId, at).balance };
  });
}

/* ----------------------------------------------------------------- assets */

/* ------------------------------------------------------------------ *
 * Rank cards (themes rendered by /rank)
 * ------------------------------------------------------------------ */

export function getOwnedRankCard(guildId, userId, cardKey) {
  return getDb()
    .prepare('SELECT * FROM rpg_rank_cards WHERE guild_id = ? AND user_id = ? AND card_key = ?')
    .get(String(guildId), String(userId), String(cardKey)) || null;
}

export function listOwnedRankCards(guildId, userId) {
  return getDb()
    .prepare('SELECT * FROM rpg_rank_cards WHERE guild_id = ? AND user_id = ? ORDER BY created_at ASC')
    .all(String(guildId), String(userId));
}

export function getEquippedRankCard(guildId, userId) {
  return getDb()
    .prepare('SELECT * FROM rpg_rank_cards WHERE guild_id = ? AND user_id = ? AND equipped = 1 LIMIT 1')
    .get(String(guildId), String(userId)) || null;
}

/** Only one card can be equipped; returns a RpgError when it is not owned. */
export function equipRankCard(guildId, userId, cardKey) {
  const owned = getOwnedRankCard(guildId, userId, cardKey);
  if (!owned) throw new RpgError('not_owned', 'You do not own that rank card yet. Buy it in `/shop rankcards` first.');
  const db = getDb();
  inTransaction(() => {
    db.prepare('UPDATE rpg_rank_cards SET equipped = 0 WHERE guild_id = ? AND user_id = ?').run(String(guildId), String(userId));
    db.prepare('UPDATE rpg_rank_cards SET equipped = 1 WHERE guild_id = ? AND user_id = ? AND card_key = ?')
      .run(String(guildId), String(userId), String(cardKey));
  });
  return getEquippedRankCard(guildId, userId);
}

export function grantAura(guildId, userId, amount) {
  const value = Math.trunc(Number(amount));
  if (!Number.isFinite(value) || value <= 0) throw new RpgError('invalid_amount', 'Amount must be a positive whole number.');
  return inTransaction(() => {
    const user = ensureUser(guildId, userId);
    const xp = Math.max(0, Number(user.xp) + value);
    getDb()
      .prepare('UPDATE rpg_users SET xp = ?, level = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
      .run(xp, levelForXp(xp), nowSeconds(), String(guildId), String(userId));
    return ensureUser(guildId, userId);
  });
}

export function removeAura(guildId, userId, amount) {
  const value = Math.trunc(Number(amount));
  if (!Number.isFinite(value) || value <= 0) throw new RpgError('invalid_amount', 'Amount must be a positive whole number.');
  return inTransaction(() => {
    const user = ensureUser(guildId, userId);
    const xp = Math.max(0, Number(user.xp) - value);
    getDb()
      .prepare('UPDATE rpg_users SET xp = ?, level = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
      .run(xp, levelForXp(xp), nowSeconds(), String(guildId), String(userId));
    return ensureUser(guildId, userId);
  });
}

export function netWorth(guildId, userId) {
  const user = ensureUser(guildId, userId);
  const gear = listGear(guildId, userId);
  const collectibles = listCollectibles(guildId, userId);
  const inventory = listInventory(guildId, userId);
  const gearValue = gear.reduce((sum, entry) => sum + Math.floor(gearPrice(entry.class) * RPG.assetValueRate), 0);
  const roleValue = collectibles.reduce((sum, entry) => sum + Math.floor(itemPrice(entry.item_key) * RPG.assetValueRate), 0);
  const inventoryValue = inventory.reduce(
    (sum, entry) => sum + Math.floor(itemPrice(entry.item_key) * RPG.assetValueRate * entry.quantity),
    0,
  );
  return {
    balance: user.balance,
    gearValue,
    roleValue,
    inventoryValue,
    total: user.balance + gearValue + roleValue + inventoryValue,
    gear,
    collectibles,
    inventory,
    level: user.level,
    xp: user.xp,
    protectionUntil: user.protection_until,
  };
}

export function richest(guildId, limit = 10) {
  return getDb()
    .prepare('SELECT * FROM rpg_users WHERE guild_id = ? ORDER BY balance DESC, user_id ASC LIMIT ?')
    .all(String(guildId), limit);
}

export function earningSummary() {
  return EARNING_ORDER.map((key) => ({ key, ...EARNINGS[key] }));
}
