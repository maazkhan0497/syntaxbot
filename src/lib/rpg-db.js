import { getDb } from './db.js';
import { RpgError } from './rpg-errors.js';
import { RPG, formatShards } from './rpg-config.js';
import { CATALOG, resolveItem, itemPrice, gearPrice, gearOffer } from './rpg-catalog.js';
import { levelForXp } from './xp.js';
import { grantCardRole } from './rpg-roles.js';
import { nowSeconds } from './time.js';

const inTransaction = (fn) => {
  const db = getDb();
  if (db.inTransaction) return fn();
  return db.transaction(fn)();
};

export function ensureUser(guildId, userId, now = nowSeconds()) {
  const db = getDb();
  db.prepare(
    `INSERT INTO rpg_users (guild_id, user_id, balance, xp, level, total_earned, total_spent, protection_until, updated_at)
     VALUES (?, ?, 0, 0, 1, 0, 0, 0, ?)
     ON CONFLICT (guild_id, user_id) DO NOTHING`,
  ).run(String(guildId), String(userId), now);
  return db.prepare('SELECT * FROM rpg_users WHERE guild_id = ? AND user_id = ?').get(String(guildId), String(userId));
}

export function getTrade(guildId, tradeId) {
  return getDb().prepare('SELECT * FROM rpg_trades WHERE guild_id = ? AND id = ?').get(String(guildId), Number(tradeId)) || null;
}

export function expireStaleTrades(guildId, now = nowSeconds()) {
  getDb()
    .prepare("UPDATE rpg_trades SET status = 'expired', resolved_at = ? WHERE guild_id = ? AND status = 'pending' AND created_at + ? < ?")
    .run(now, String(guildId), 300, now);
}

export function createTrade({ guildId, fromUser, toUser, fromShards = 0, toShards = 0, fromItemKey = null, toItemKey = null, fromGearId = null, toGearId = null, now = nowSeconds() }) {
  if (String(fromUser) === String(toUser)) throw new RpgError('self_trade', 'You cannot trade with yourself.');
  const giveShards = Math.trunc(Number(fromShards)) || 0;
  const wantShards = Math.trunc(Number(toShards)) || 0;
  if (giveShards < 0 || wantShards < 0) throw new RpgError('invalid_amount', 'Trade amounts cannot be negative.');
  if (!giveShards && !wantShards && !fromItemKey && !toItemKey && !fromGearId && !toGearId) {
    throw new RpgError('empty_trade', 'A trade needs at least one item, card, gear or shard amount.');
  }
  return inTransaction(() => {
    ensureUser(guildId, fromUser, now);
    ensureUser(guildId, toUser, now);
    const from = getDb().prepare('SELECT balance FROM rpg_users WHERE guild_id = ? AND user_id = ?').get(String(guildId), String(fromUser));
    const to = getDb().prepare('SELECT balance FROM rpg_users WHERE guild_id = ? AND user_id = ?').get(String(guildId), String(toUser));
    if (giveShards > (from?.balance || 0)) throw new RpgError('insufficient', 'You do not have enough Titan Shards for this trade.');
    if (wantShards > (to?.balance || 0)) throw new RpgError('insufficient', 'The other member does not have enough Titan Shards for this trade.');
    const result = getDb()
      .prepare(
        `INSERT INTO rpg_trades (guild_id, from_user, to_user, from_shards, to_shards, from_item_key, to_item_key, from_gear_id, to_gear_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        String(guildId),
        String(fromUser),
        String(toUser),
        giveShards,
        wantShards,
        fromItemKey ? String(fromItemKey) : null,
        toItemKey ? String(toItemKey) : null,
        fromGearId ? Number(fromGearId) : null,
        toGearId ? Number(toGearId) : null,
        now,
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
    if (Number(trade.created_at) + 300 < now) {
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
        .run(giveShards, giveShards, now, String(guildId), String(trade.to_user));
      logTransaction({ guildId, fromUser: trade.from_user, toUser: trade.to_user, amount: giveShards, kind: 'trade', memo: `trade #${trade.id}`, at: now });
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
        .run(wantShards, wantShards, now, String(guildId), String(trade.from_user));
      logTransaction({ guildId, fromUser: trade.to_user, toUser: trade.from_user, amount: wantShards, kind: 'trade', memo: `trade #${trade.id}`, at: now });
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

/* ------------------------------------------------------------------ */
/* Rank cards (themes rendered by /rank)                               */
/* ------------------------------------------------------------------ */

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
