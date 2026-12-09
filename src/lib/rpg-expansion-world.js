/**
 * Titan RPG expansion, part two: expeditions, dungeons, world bosses, the titan
 * bestiary, raids, pets, clans, parties, auctions and property.
 */
import { getDb } from './db.js';
import {
  getRpgUser, listGear, listInventory, addInventoryItem, getInventoryQuantity, consumeInventoryItem, getCooldown, setCooldown,
} from './rpg-db.js';
import { CATALOG, resolveItem, itemName, gearOffer } from './rpg-catalog.js';
import { formatShards } from './rpg-config.js';
import {
  PROFESSIONS, ZONES, DUNGEONS, BOSSES, TITANS, RAIDS, PETS, PROPERTY_CATEGORIES,
} from './rpg-expansion-data.js';
import {
  now, card, show, warn, debit, pay, getShards, unlockAchievement, trackAction, shards, clamp, COLOR,
} from './rpg-expansion-core.js';

function profession(guildId, userId) {
  const row = getDb().prepare('SELECT profession, level FROM rpg_jobs WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  return row ? { key: row.profession, meta: PROFESSIONS[row.profession] || {}, level: row.level } : null;
}

function bestGear(guildId, userId) {
  return listGear(guildId, userId).reduce((max, row) => Math.max(max, row.class + Number(row.enhance || 0)), 0);
}

/* ------------------------------------------------------------- expeditions */

export async function expeditionMap(interaction) {
  const lines = Object.values(ZONES).map((zone) => `${zone.emoji} **${zone.label}** — ${zone.minutes} min · ${formatShards(zone.min)}–${formatShards(zone.max)}`);
  await show(interaction, '🗺️ Expedition map', lines.join('\n'), [
    { name: 'Start', value: '`/expedition start zone:<name>`', inline: true },
    { name: 'Claim', value: '`/expedition claim`', inline: true },
  ]);
}

export async function expeditionStart(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const zoneKey = interaction.options.getString('zone');
  const zone = ZONES[zoneKey];
  if (!zone) return warn(interaction, 'Unknown zone.');
  const active = getDb().prepare("SELECT 1 FROM rpg_expeditions WHERE guild_id=? AND user_id=? AND status='active'").get(String(guildId), String(userId));
  if (active) return warn(interaction, 'You already have an expedition running. Claim it first.');
  const reward = Math.floor(zone.min + Math.random() * (zone.max - zone.min));
  const endsAt = now() + zone.minutes * 60;
  getDb().prepare('INSERT INTO rpg_expeditions (guild_id, user_id, zone_key, status, started_at, ends_at, reward) VALUES (?,?,?,?,?,?,?)')
    .run(String(guildId), String(userId), zoneKey, 'active', now(), endsAt, reward);
  trackAction(guildId, userId);
  await show(interaction, `${zone.emoji} Expedition started`, `You left for **${zone.label}**.\nReturn <t:${endsAt}:R> and run \`/expedition claim\`.`, [], COLOR.good);
}

export async function expeditionClaim(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const row = getDb().prepare("SELECT * FROM rpg_expeditions WHERE guild_id=? AND user_id=? AND status='active' ORDER BY id DESC LIMIT 1")
    .get(String(guildId), String(userId));
  if (!row) return warn(interaction, 'You have no expedition running.');
  if (row.ends_at > now()) return warn(interaction, `Your expedition returns <t:${row.ends_at}:R>.`);
  const job = profession(guildId, userId);
  const bonus = job?.key === 'scout' ? 1.1 : 1;
  const payout = Math.floor(row.reward * bonus);
  getDb().prepare("UPDATE rpg_expeditions SET status='claimed' WHERE id=?").run(row.id);
  pay(guildId, userId, payout, 'expedition');
  unlockAchievement(guildId, userId, 'first_expedition');
  let extra = '';
  const chance = job?.key === 'explorer' ? 0.2 : 0.12;
  if (Math.random() < chance) {
    const titan = pickTitan(guildId, userId);
    if (titan) {
      discoverTitan(guildId, userId, titan);
      extra = `\n🩸 You sighted the **${TITANS[titan].label}** and collected its relic.`;
    }
  }
  trackAction(guildId, userId);
  await show(interaction, '🏕️ Expedition complete', `You returned with ${shards(payout)}.${extra}`, [], COLOR.good);
}

export async function expeditionHistory(interaction) {
  const rows = getDb().prepare("SELECT * FROM rpg_expeditions WHERE guild_id=? AND user_id=? AND status='claimed' ORDER BY id DESC LIMIT 10")
    .all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `• ${ZONES[row.zone_key]?.label || row.zone_key} — ${formatShards(row.reward)}`)
    : ['No completed expeditions yet.'];
  await show(interaction, '🗂️ Expedition history', lines.join('\n'));
}

function pickTitan(guildId, userId) {
  const owned = new Set(getDb().prepare('SELECT titan_key FROM rpg_titans WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId)).map((row) => row.titan_key));
  const left = Object.keys(TITANS).filter((key) => !owned.has(key));
  return left.length ? left[Math.floor(Math.random() * left.length)] : null;
}

function discoverTitan(guildId, userId, key) {
  getDb().prepare('INSERT OR IGNORE INTO rpg_titans (guild_id, user_id, titan_key, discovered_at) VALUES (?,?,?,?)')
    .run(String(guildId), String(userId), key, now());
  addInventoryItem(guildId, userId, TITANS[key].relic, 1);
  unlockAchievement(guildId, userId, 'first_titan');
}

/* ---------------------------------------------------------------- dungeons */

export async function dungeonList(interaction) {
  const rows = getDb().prepare('SELECT dungeon_key, progress, cleared FROM rpg_dungeons WHERE guild_id=? AND user_id=?')
    .all(String(interaction.guildId), String(interaction.user.id));
  const owned = new Map(rows.map((row) => [row.dungeon_key, row]));
  const lines = Object.values(DUNGEONS).map((dungeon) => {
    const state = owned.get(dungeon.key);
    return `${dungeon.emoji} **${dungeon.label}** — ${dungeon.stages} stages · ${formatShards(dungeon.cost)} · ${state ? `${state.progress}/${dungeon.stages}${state.cleared ? ' ✅' : ''}` : 'not entered'}`;
  });
  await show(interaction, '🏚️ Dungeons', lines.join('\n'), [{ name: 'Enter', value: '`/expedition dungeon enter dungeon:<name>`', inline: true }]);
}

export async function dungeonEnter(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('dungeon');
  const dungeon = DUNGEONS[key];
  if (!dungeon) return warn(interaction, 'Unknown dungeon.');
  if (getShards(guildId, userId) < dungeon.cost) return warn(interaction, `Entering costs ${shards(dungeon.cost)}.`);
  debit(guildId, userId, dungeon.cost);
  getDb().prepare(
    `INSERT INTO rpg_dungeons (guild_id, user_id, dungeon_key, progress, cleared, updated_at) VALUES (?,?,?,0,0,?)
     ON CONFLICT(guild_id, user_id, dungeon_key) DO UPDATE SET progress=0, cleared=0, updated_at=excluded.updated_at`,
  ).run(String(guildId), String(userId), key, now());
  trackAction(guildId, userId);
  await show(interaction, `${dungeon.emoji} Dungeon entered`, `You paid ${shards(dungeon.cost)} to enter **${dungeon.label}**.\nAdvance with \`/expedition dungeon progress\`.`, [], COLOR.good);
}

export async function dungeonProgress(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('dungeon');
  if (!key) {
    const rows = getDb().prepare('SELECT * FROM rpg_dungeons WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId));
    const lines = rows.length
      ? rows.map((row) => `${DUNGEONS[row.dungeon_key]?.emoji || '🏚️'} **${DUNGEONS[row.dungeon_key]?.label || row.dungeon_key}** — ${row.progress}/${DUNGEONS[row.dungeon_key]?.stages || '?'}${row.cleared ? ' ✅ cleared' : ''}`)
      : ['No dungeon runs. Enter one with `/expedition dungeon enter`.'];
    await show(interaction, '🧭 Dungeon progress', lines.join('\n'));
    return;
  }
  const dungeon = DUNGEONS[key];
  const row = getDb().prepare('SELECT * FROM rpg_dungeons WHERE guild_id=? AND user_id=? AND dungeon_key=?').get(String(guildId), String(userId), key);
  if (!row) return warn(interaction, 'Enter that dungeon first.');
  if (row.progress >= dungeon.stages) return warn(interaction, 'That run is finished. Claim it with `/expedition dungeon rewards`.');
  const job = profession(guildId, userId);
  const step = job?.key === 'engineer' ? 2 : 1;
  const progress = clamp(row.progress + step, 0, dungeon.stages);
  getDb().prepare('UPDATE rpg_dungeons SET progress=?, updated_at=? WHERE guild_id=? AND user_id=? AND dungeon_key=?')
    .run(progress, now(), String(guildId), String(userId), key);
  trackAction(guildId, userId);
  await show(interaction, `${dungeon.emoji} Stage cleared`, `**${dungeon.label}** is now **${progress}/${dungeon.stages}**.`, [], COLOR.good);
}

export async function dungeonRewards(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const row = getDb().prepare('SELECT * FROM rpg_dungeons WHERE guild_id=? AND user_id=? AND cleared=0 ORDER BY updated_at DESC LIMIT 1').get(String(guildId), String(userId));
  if (!row) return warn(interaction, 'No finished dungeon run to claim.');
  const dungeon = DUNGEONS[row.dungeon_key];
  if (!dungeon || row.progress < dungeon.stages) return warn(interaction, `**${dungeon?.label || row.dungeon_key}** is not finished (${row.progress}/${dungeon?.stages}).`);
  getDb().prepare('UPDATE rpg_dungeons SET cleared=1 WHERE guild_id=? AND user_id=? AND dungeon_key=?').run(String(guildId), String(userId), row.dungeon_key);
  pay(guildId, userId, dungeon.reward, 'dungeon');
  unlockAchievement(guildId, userId, 'first_dungeon');
  trackAction(guildId, userId);
  await show(interaction, `${dungeon.emoji} Dungeon cleared`, `You cleared **${dungeon.label}** and earned ${shards(dungeon.reward)}.`, [], COLOR.good);
}

/* ------------------------------------------------------------------- bosses */

function ensureBoss(guildId, key) {
  const meta = BOSSES[key];
  const db = getDb();
  const row = db.prepare('SELECT * FROM rpg_bosses WHERE guild_id=? AND boss_key=?').get(String(guildId), key);
  if (!row) {
    db.prepare('INSERT INTO rpg_bosses (guild_id, boss_key, hp, max_hp, spawned_at) VALUES (?,?,?,?,?)')
      .run(String(guildId), key, meta.hp, meta.hp, now());
    return db.prepare('SELECT * FROM rpg_bosses WHERE guild_id=? AND boss_key=?').get(String(guildId), key);
  }
  if (row.hp <= 0 && now() - (row.defeated_at || 0) > 6 * 3600) {
    db.prepare('UPDATE rpg_bosses SET hp=max_hp, spawned_at=?, defeated_at=NULL WHERE guild_id=? AND boss_key=?').run(now(), String(guildId), key);
    db.prepare('DELETE FROM rpg_boss_hits WHERE guild_id=? AND boss_key=?').run(String(guildId), key);
    return db.prepare('SELECT * FROM rpg_bosses WHERE guild_id=? AND boss_key=?').get(String(guildId), key);
  }
  return row;
}

export async function bossList(interaction) {
  const db = getDb();
  const lines = Object.values(BOSSES).map((boss) => {
    const row = ensureBoss(interaction.guildId, boss.key);
    return `${boss.emoji} **${boss.label}** — ${Math.max(0, row.hp)}/${row.max_hp} HP · ${formatShards(boss.reward)}`;
  });
  await show(interaction, '👹 World bosses', lines.join('\n'), [{ name: 'Fight', value: '`/expedition boss attack boss:<name>`', inline: true }]);
}

export async function bossInfo(interaction) {
  const key = interaction.options.getString('boss');
  const boss = BOSSES[key];
  if (!boss) return warn(interaction, 'Unknown boss.');
  const row = ensureBoss(interaction.guildId, key);
  await show(interaction, `${boss.emoji} ${boss.label}`, [
    `HP **${Math.max(0, row.hp)}/${row.max_hp}**`,
    `Reward pool ${shards(boss.reward)}`,
    row.hp <= 0 ? 'Defeated. It returns 6 hours after the kill.' : 'Alive and ready to fight.',
  ].join('\n'), [], boss.hp <= 0 ? COLOR.good : COLOR.bad);
}

export async function bossAttack(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('boss');
  const boss = BOSSES[key];
  if (!boss) return warn(interaction, 'Unknown boss.');
  const row = ensureBoss(guildId, key);
  if (row.hp <= 0) return warn(interaction, 'That boss is already defeated.');
  const cooldown = getCooldown(guildId, userId, `boss:${key}`);
  if (cooldown && cooldown.ready_at > now()) return warn(interaction, `You can attack again <t:${cooldown.ready_at}:R>.`);
  const job = profession(guildId, userId);
  const level = getRpgUser(guildId, userId).level;
  let damage = 120 + level * 12 + bestGear(guildId, userId) * 25;
  if (job?.key === 'hunter') damage = Math.floor(damage * 1.1);
  damage += Math.floor(Math.random() * 60);
  setCooldown(guildId, userId, `boss:${key}`, 60);
  getDb().prepare(
    `INSERT INTO rpg_boss_hits (guild_id, boss_key, user_id, damage, claimed) VALUES (?,?,?,?,0)
     ON CONFLICT(guild_id, boss_key, user_id) DO UPDATE SET damage = damage + excluded.damage`,
  ).run(String(guildId), key, String(userId), damage);
  getDb().prepare('UPDATE rpg_bosses SET hp = hp - ? WHERE guild_id=? AND boss_key=?').run(damage, String(guildId), key);
  const after = ensureBoss(guildId, key);
  if (after.hp <= 0) getDb().prepare('UPDATE rpg_bosses SET defeated_at=? WHERE guild_id=? AND boss_key=?').run(now(), String(guildId), key);
  trackAction(guildId, userId);
  await show(interaction, '⚔️ Boss attack', `You dealt **${damage}** damage to **${boss.label}**.\nYour cooldown is 60 seconds.`, [], COLOR.info);
}

export async function bossRewards(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const hit = getDb().prepare(
    'SELECT * FROM rpg_boss_hits WHERE guild_id=? AND user_id=? AND claimed=0 ORDER BY damage DESC LIMIT 1',
  ).get(String(guildId), String(userId));
  if (!hit) return warn(interaction, 'No boss reward is waiting for you.');
  const boss = BOSSES[hit.boss_key];
  const state = ensureBoss(guildId, hit.boss_key);
  if (state.hp > 0) return warn(interaction, `**${boss?.label || hit.boss_key}** is still alive. Keep attacking.`);
  const total = getDb().prepare('SELECT SUM(damage) AS total FROM rpg_boss_hits WHERE guild_id=? AND boss_key=?').get(String(guildId), hit.boss_key)?.total || 1;
  const payout = Math.max(1, Math.floor((boss?.reward || 0) * (hit.damage / total)));
  getDb().prepare('UPDATE rpg_boss_hits SET claimed=1 WHERE guild_id=? AND boss_key=? AND user_id=?').run(String(guildId), hit.boss_key, String(userId));
  pay(guildId, userId, payout, 'boss');
  unlockAchievement(guildId, userId, 'first_boss');
  await show(interaction, '👹 Boss reward', `You earned ${shards(payout)} for **${payout === 0 ? 0 : Math.round((hit.damage / total) * 100)}%** of the damage.`, [], COLOR.gold);
}

export async function bossLeaderboard(interaction) {
  const rows = getDb().prepare(
    'SELECT boss_key, user_id, damage FROM rpg_boss_hits WHERE guild_id=? ORDER BY damage DESC LIMIT 10',
  ).all(String(interaction.guildId));
  const lines = rows.length
    ? rows.map((row, index) => `**${index + 1}.** <@${row.user_id}> — ${row.damage} damage on ${BOSSES[row.boss_key]?.label || row.boss_key}`)
    : ['No boss damage recorded yet.'];
  await show(interaction, '🏆 Boss leaderboard', lines.join('\n'));
}

/* ------------------------------------------------------------------- titans */

export async function titanBestiary(interaction) {
  const owned = new Set(getDb().prepare('SELECT titan_key FROM rpg_titans WHERE guild_id=? AND user_id=?').all(String(interaction.guildId), String(interaction.user.id)).map((row) => row.titan_key));
  const lines = Object.values(TITANS).map((titan) => `${owned.has(titan.key) ? '✅' : '🔒'} ${titan.emoji} **${titan.label}** — relic ${itemName(titan.relic)}`);
  await show(interaction, '📖 Bestiary', lines.join('\n'), [{ name: 'Discover', value: '`/expedition titan discover`', inline: true }]);
}

export async function titanDiscover(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const cost = 250;
  if (getShards(guildId, userId) < cost) return warn(interaction, `A discovery run costs ${shards(cost)}.`);
  const key = pickTitan(guildId, userId);
  if (!key) return warn(interaction, 'You have already discovered every titan.');
  debit(guildId, userId, cost);
  const job = profession(guildId, userId);
  if (job?.key === 'explorer' || Math.random() < 0.7) {
    discoverTitan(guildId, userId, key);
    trackAction(guildId, userId);
    await show(interaction, '🩸 Titan discovered', `You found the **${TITANS[key].label}** and recovered ${itemName(TITANS[key].relic)}.`, [], COLOR.gold);
    return;
  }
  trackAction(guildId, userId);
  await show(interaction, '🌫️ Nothing found', `You spent ${shards(cost)} and found only old tracks. Try again.`, [], COLOR.bad);
}

export async function titanRelics(interaction) {
  const relics = Object.values(TITANS).map((titan) => [titan, getInventoryQuantity(interaction.guildId, interaction.user.id, titan.relic)]);
  const lines = relics.map(([titan, quantity]) => `${titan.emoji} **${titan.label} relic** — ${quantity} owned`);
  await show(interaction, '🏺 Titan relics', lines.join('\n'));
}

export async function titanCollection(interaction) {
  const rows = getDb().prepare('SELECT titan_key FROM rpg_titans WHERE guild_id=? AND user_id=?').all(String(interaction.guildId), String(interaction.user.id));
  await show(interaction, '🩸 Titan collection', [
    `Discovered **${rows.length}/${Object.keys(TITANS).length}** titans.`,
    rows.length ? rows.map((row) => `• ${TITANS[row.titan_key]?.label || row.titan_key}`).join('\n') : 'Use `/expedition titan discover` to start.',
  ].join('\n'));
}

/* -------------------------------------------------------------------- raids */

function ensureRaid(guildId, key) {
  const meta = RAIDS[key];
  const db = getDb();
  const row = db.prepare('SELECT * FROM rpg_raids WHERE guild_id=? AND raid_key=?').get(String(guildId), key);
  if (!row) {
    db.prepare('INSERT INTO rpg_raids (guild_id, raid_key, status, damage, started_at, ends_at) VALUES (?,?,?,?,?,?)')
      .run(String(guildId), key, 'active', 0, now(), now() + meta.minutes * 60);
    return db.prepare('SELECT * FROM rpg_raids WHERE guild_id=? AND raid_key=?').get(String(guildId), key);
  }
  if (row.ends_at <= now() && row.status === 'active') {
    db.prepare("UPDATE rpg_raids SET status='ended' WHERE guild_id=? AND raid_key=?").run(String(guildId), key);
    db.prepare('INSERT INTO rpg_raids (guild_id, raid_key, status, damage, started_at, ends_at) VALUES (?,?,?,?,?,?)')
      .run(String(guildId), key, 'active', 0, now(), now() + meta.minutes * 60);
    return db.prepare('SELECT * FROM rpg_raids WHERE guild_id=? AND raid_key=?').get(String(guildId), key);
  }
  return row;
}

export async function raidStatus(interaction) {
  const lines = Object.values(RAIDS).map((raid) => {
    const row = ensureRaid(interaction.guildId, raid.key);
    return `${raid.emoji} **${raid.label}** — ${row.damage}/${raid.target} damage · ends <t:${row.ends_at}:R> · ${formatShards(raid.reward)}`;
  });
  await show(interaction, '⚔️ Raids', lines.join('\n'), [{ name: 'Join', value: '`/expedition raid join raid:<name>`', inline: true }]);
}

export async function raidJoin(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('raid');
  const raid = RAIDS[key];
  if (!raid) return warn(interaction, 'Unknown raid.');
  const row = ensureRaid(guildId, key);
  if (row.status !== 'active') return warn(interaction, 'That raid has ended.');
  const existing = getDb().prepare('SELECT 1 FROM rpg_raid_members WHERE guild_id=? AND raid_key=? AND user_id=?').get(String(guildId), key, String(userId));
  if (existing) return warn(interaction, 'You already joined that raid.');
  const level = getRpgUser(guildId, userId).level;
  const damage = 150 + level * 15 + bestGear(guildId, userId) * 20;
  getDb().prepare('INSERT INTO rpg_raid_members (guild_id, raid_key, user_id, damage, claimed, joined_at) VALUES (?,?,?,?,0,?)')
    .run(String(guildId), key, String(userId), damage, now());
  getDb().prepare('UPDATE rpg_raids SET damage = damage + ? WHERE guild_id=? AND raid_key=?').run(damage, String(guildId), key);
  trackAction(guildId, userId);
  await show(interaction, `${raid.emoji} Raid joined`, `You dealt **${damage}** damage to the **${raid.label}**.`, [], COLOR.good);
}

export async function raidRewards(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const member = getDb().prepare('SELECT * FROM rpg_raid_members WHERE guild_id=? AND user_id=? AND claimed=0 ORDER BY joined_at DESC LIMIT 1')
    .get(String(guildId), String(userId));
  if (!member) return warn(interaction, 'No raid reward is waiting for you.');
  const raid = RAIDS[member.raid_key];
  const row = getDb().prepare('SELECT * FROM rpg_raids WHERE guild_id=? AND raid_key=?').get(String(guildId), member.raid_key);
  if (!row || row.damage < (raid?.target || 0)) return warn(interaction, `**${raid?.label || member.raid_key}** is not finished yet.`);
  const total = getDb().prepare('SELECT SUM(damage) AS total FROM rpg_raid_members WHERE guild_id=? AND raid_key=?').get(String(guildId), member.raid_key)?.total || 1;
  const payout = Math.max(1, Math.floor((raid.reward || 0) * (member.damage / total)));
  getDb().prepare('UPDATE rpg_raid_members SET claimed=1 WHERE guild_id=? AND raid_key=? AND user_id=?').run(String(guildId), member.raid_key, String(userId));
  pay(guildId, userId, payout, 'raid');
  await show(interaction, '🏆 Raid reward', `You earned ${shards(payout)} from **${raid.label}**.`, [], COLOR.gold);
}

/* --------------------------------------------------------------------- pets */

export async function petView(interaction) {
  const pets = getDb().prepare('SELECT * FROM rpg_pets WHERE guild_id=? AND user_id=? ORDER BY id').all(String(interaction.guildId), String(interaction.user.id));
  if (!pets.length) {
    await show(interaction, '🐾 Pets', 'You have no pets. Adopt one with `/pet adopt pet:<name>`.', [
      { name: 'Falcon', value: formatShards(PETS.falcon.cost), inline: true },
      { name: 'Wolf', value: formatShards(PETS.wolf.cost), inline: true },
    ]);
    return;
  }
  const lines = pets.map((pet) => {
    const meta = PETS[pet.pet_key] || { label: pet.pet_key, emoji: '🐾' };
    return `${pet.equipped ? '✅' : '▫️'} ${meta.emoji} **${pet.name}** (${meta.label}) — level ${pet.level} · XP ${pet.xp} · hunger ${pet.hunger}`;
  });
  await show(interaction, '🐾 Your pets', lines.join('\n'));
}

export async function petAdopt(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('pet');
  const meta = PETS[key];
  if (!meta || !meta.cost) return warn(interaction, 'That pet cannot be adopted.');
  if (getShards(guildId, userId) < meta.cost) return warn(interaction, `Adopting costs ${shards(meta.cost)}.`);
  debit(guildId, userId, meta.cost);
  const equipped = getDb().prepare('SELECT COUNT(*) AS n FROM rpg_pets WHERE guild_id=? AND user_id=? AND equipped=1').get(String(guildId), String(userId))?.n || 0;
  getDb().prepare('INSERT INTO rpg_pets (guild_id, user_id, pet_key, name, level, xp, hunger, equipped, created_at) VALUES (?,?,?,?,1,0,100,?,?)')
    .run(String(guildId), String(userId), key, meta.label, equipped ? 0 : 1, now());
  unlockAchievement(guildId, userId, 'first_pet');
  trackAction(guildId, userId);
  await show(interaction, `${meta.emoji} Pet adopted`, `**${meta.label}** joined you for ${shards(meta.cost)}.`, [], COLOR.good);
}

function ownedPet(interaction, petId) {
  const pet = getDb().prepare('SELECT * FROM rpg_pets WHERE id=? AND guild_id=? AND user_id=?')
    .get(petId, String(interaction.guildId), String(interaction.user.id));
  return pet || null;
}

function levelPet(pet) {
  let level = pet.level;
  let xp = pet.xp;
  while (xp >= level * 50) {
    xp -= level * 50;
    level += 1;
  }
  getDb().prepare('UPDATE rpg_pets SET level=?, xp=? WHERE id=?').run(level, xp, pet.id);
  return { level, xp };
}

export async function petFeed(interaction) {
  const pet = ownedPet(interaction, interaction.options.getInteger('pet_id'));
  if (!pet) return warn(interaction, 'That pet is not yours.');
  const cost = 100;
  if (getShards(interaction.guildId, interaction.user.id) < cost) return warn(interaction, `Feeding costs ${shards(cost)}.`);
  debit(interaction.guildId, interaction.user.id, cost);
  const next = levelPet({ ...pet, xp: pet.xp + 15 });
  getDb().prepare('UPDATE rpg_pets SET hunger = MIN(100, hunger + 25) WHERE id=?').run(pet.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '🍖 Pet fed', `**${pet.name}** is happy. Level **${next.level}** · XP **${next.xp}**.`, [], COLOR.good);
}

export async function petTrain(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const pet = ownedPet(interaction, interaction.options.getInteger('pet_id'));
  if (!pet) return warn(interaction, 'That pet is not yours.');
  const cooldown = getCooldown(guildId, userId, `pet_train:${pet.id}`);
  if (cooldown && cooldown.ready_at > now()) return warn(interaction, `**${pet.name}** can train again <t:${cooldown.ready_at}:R>.`);
  setCooldown(guildId, userId, `pet_train:${pet.id}`, 3600);
  const job = profession(guildId, userId);
  const gain = job?.key === 'medic' ? 35 : 30;
  const next = levelPet({ ...pet, xp: pet.xp + gain });
  trackAction(guildId, userId);
  await show(interaction, '🎾 Pet trained', `**${pet.name}** gained **${gain} XP**. Level **${next.level}** · XP **${next.xp}**.`, [], COLOR.good);
}

export async function petEquip(interaction) {
  const pet = ownedPet(interaction, interaction.options.getInteger('pet_id'));
  if (!pet) return warn(interaction, 'That pet is not yours.');
  getDb().prepare('UPDATE rpg_pets SET equipped=0 WHERE guild_id=? AND user_id=?').run(String(interaction.guildId), String(interaction.user.id));
  getDb().prepare('UPDATE rpg_pets SET equipped=1 WHERE id=?').run(pet.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '✅ Pet equipped', `**${pet.name}** now follows you.`, [], COLOR.good);
}

export async function petCollection(interaction) {
  const rows = getDb().prepare('SELECT pet_key, COUNT(*) AS n FROM rpg_pets WHERE guild_id=? AND user_id=? GROUP BY pet_key')
    .all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length ? rows.map((row) => `${PETS[row.pet_key]?.emoji || '🐾'} **${PETS[row.pet_key]?.label || row.pet_key}** — ${row.n}`) : ['No pets yet.'];
  await show(interaction, '📚 Pet collection', lines.join('\n'));
}

export async function petEvolve(interaction) {
  const petId = interaction.options.getInteger('pet_id');
  const pet = ownedPet(interaction, petId);
  if (!pet) return warn(interaction, 'That pet is not yours.');
  const meta = PETS[pet.pet_key];
  if (!meta?.evolvesTo) return warn(interaction, 'That pet has no evolution.');
  if (pet.level < meta.atLevel) return warn(interaction, `**${pet.name}** must reach level ${meta.atLevel} first.`);
  getDb().prepare('UPDATE rpg_pets SET pet_key=?, name=?, level=1, xp=0 WHERE id=?').run(meta.evolvesTo, PETS[meta.evolvesTo].label, pet.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '✨ Evolution', `**${pet.name}** evolved into a **${PETS[meta.evolvesTo].label}**!`, [], COLOR.gold);
}

/* -------------------------------------------------------------------- clans */

function clanOf(guildId, userId) {
  const row = getDb().prepare('SELECT c.* FROM rpg_clan_members m JOIN rpg_clans c ON c.id = m.clan_id WHERE m.guild_id=? AND m.user_id=?')
    .get(String(guildId), String(userId));
  return row || null;
}

export async function clanCreate(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const name = interaction.options.getString('name').trim().slice(0, 40);
  if (!name) return warn(interaction, 'Give the clan a name.');
  if (clanOf(guildId, userId)) return warn(interaction, 'Leave your current clan first.');
  const cost = 5000;
  if (getShards(guildId, userId) < cost) return warn(interaction, `Creating a clan costs ${shards(cost)}.`);
  const exists = getDb().prepare('SELECT 1 FROM rpg_clans WHERE guild_id=? AND name=? COLLATE NOCASE').get(String(guildId), name);
  if (exists) return warn(interaction, 'That clan name is taken.');
  debit(guildId, userId, cost);
  const info = getDb().prepare('INSERT INTO rpg_clans (guild_id, name, owner_id, created_at, level, xp, vault) VALUES (?,?,?,?,1,0,0)')
    .run(String(guildId), name, String(userId), now());
  getDb().prepare('INSERT INTO rpg_clan_members (guild_id, clan_id, user_id, role, joined_at) VALUES (?,?,?,?,?)')
    .run(String(guildId), info.lastInsertRowid, String(userId), 'leader', now());
  unlockAchievement(guildId, userId, 'clan_member');
  trackAction(guildId, userId);
  await show(interaction, '🛡️ Clan created', `**${name}** is yours for ${shards(cost)}. Members can join with \`/clan join name:${name}\` after an invite.`, [], COLOR.good);
}

export async function clanInvite(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const clan = clanOf(guildId, userId);
  if (!clan) return warn(interaction, 'You are not in a clan.');
  if (clan.owner_id !== String(userId)) return warn(interaction, 'Only the clan leader can invite.');
  const target = interaction.options.getUser('member');
  if (!target || target.bot) return warn(interaction, 'Pick a member to invite.');
  if (clanOf(guildId, target.id)) return warn(interaction, 'That member is already in a clan.');
  getDb().prepare('INSERT OR IGNORE INTO rpg_clan_invites (guild_id, clan_id, user_id, invited_by, created_at) VALUES (?,?,?,?,?)')
    .run(String(guildId), clan.id, String(target.id), String(userId), now());
  await show(interaction, '📨 Invite sent', `<@${target.id}> can join **${clan.name}** with \`/clan join name:${clan.name}\`.`, [], COLOR.good);
}

export async function clanJoin(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  if (clanOf(guildId, userId)) return warn(interaction, 'Leave your current clan first.');
  const name = interaction.options.getString('name').trim();
  const clan = getDb().prepare('SELECT * FROM rpg_clans WHERE guild_id=? AND name=? COLLATE NOCASE').get(String(guildId), name);
  if (!clan) return warn(interaction, 'No clan has that name.');
  const invited = getDb().prepare('SELECT 1 FROM rpg_clan_invites WHERE guild_id=? AND clan_id=? AND user_id=?').get(String(guildId), clan.id, String(userId));
  if (!invited && clan.owner_id !== String(userId)) return warn(interaction, 'You need an invite from the clan leader.');
  getDb().prepare('INSERT INTO rpg_clan_members (guild_id, clan_id, user_id, role, joined_at) VALUES (?,?,?,?,?)')
    .run(String(guildId), clan.id, String(userId), 'member', now());
  getDb().prepare('DELETE FROM rpg_clan_invites WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId));
  unlockAchievement(guildId, userId, 'clan_member');
  trackAction(guildId, userId);
  await show(interaction, '🛡️ Clan joined', `You joined **${clan.name}**.`, [], COLOR.good);
}

export async function clanLeave(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const clan = clanOf(guildId, userId);
  if (!clan) return warn(interaction, 'You are not in a clan.');
  const members = getDb().prepare('SELECT COUNT(*) AS n FROM rpg_clan_members WHERE guild_id=? AND clan_id=?').get(String(guildId), clan.id)?.n || 1;
  if (clan.owner_id === String(userId) && members > 1) return warn(interaction, 'The leader cannot leave while the clan has members.');
  getDb().prepare('DELETE FROM rpg_clan_members WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId));
  if (members <= 1) getDb().prepare('DELETE FROM rpg_clans WHERE id=?').run(clan.id);
  await show(interaction, '🚪 Clan left', `You left **${clan.name}**.`, [], COLOR.bad);
}

export async function clanInfo(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const name = interaction.options.getString('name');
  const clan = name
    ? getDb().prepare('SELECT * FROM rpg_clans WHERE guild_id=? AND name=? COLLATE NOCASE').get(String(guildId), name.trim())
    : clanOf(guildId, userId);
  if (!clan) return warn(interaction, 'No clan found. Create one with `/clan create`.');
  const members = getDb().prepare('SELECT user_id, role FROM rpg_clan_members WHERE guild_id=? AND clan_id=? ORDER BY joined_at').all(String(guildId), clan.id);
  await show(interaction, `🛡️ ${clan.name}`, [
    `Leader: <@${clan.owner_id}>`,
    `Level **${clan.level}** · XP **${clan.xp}**`,
    `Vault: ${formatShards(clan.vault)}`,
    '',
    ...members.map((member) => `• <@${member.user_id}> — ${member.role}`),
  ].join('\n'));
}

export async function clanUpgrade(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const clan = clanOf(guildId, userId);
  if (!clan) return warn(interaction, 'You are not in a clan.');
  if (clan.owner_id !== String(userId)) return warn(interaction, 'Only the clan leader can upgrade.');
  const cost = clan.level * 2000;
  if (clan.vault < cost) return warn(interaction, `The vault needs ${shards(cost)} (has ${shards(clan.vault)}).`);
  getDb().prepare('UPDATE rpg_clans SET level = level + 1, vault = vault - ?, xp = xp + 100 WHERE id=?').run(cost, clan.id);
  trackAction(guildId, userId);
  await show(interaction, '⬆️ Clan upgraded', `**${clan.name}** is now level **${clan.level + 1}**.`, [], COLOR.good);
}

export async function clanVault(interaction) {
  const clan = clanOf(interaction.guildId, interaction.user.id);
  if (!clan) return warn(interaction, 'You are not in a clan.');
  await show(interaction, '🏦 Clan vault', `**${clan.name}** holds ${shards(clan.vault)}.`, [], COLOR.info);
}

export async function clanDonate(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const clan = clanOf(guildId, userId);
  if (!clan) return warn(interaction, 'You are not in a clan.');
  const amount = Math.max(1, interaction.options.getInteger('amount') || 0);
  if (getShards(guildId, userId) < amount) return warn(interaction, 'You do not have that many Shards.');
  debit(guildId, userId, amount);
  getDb().prepare('UPDATE rpg_clans SET vault = vault + ?, xp = xp + ? WHERE id=?').run(amount, Math.floor(amount / 10), clan.id);
  trackAction(guildId, userId);
  await show(interaction, '💰 Donation', `You gave ${shards(amount)} to **${clan.name}**.`, [], COLOR.good);
}

export async function clanLeaderboard(interaction) {
  const rows = getDb().prepare('SELECT * FROM rpg_clans WHERE guild_id=? ORDER BY level DESC, xp DESC, vault DESC LIMIT 10').all(String(interaction.guildId));
  const lines = rows.length
    ? rows.map((row, index) => `**${index + 1}.** **${row.name}** — level ${row.level} · ${formatShards(row.vault)} vault`)
    : ['No clans yet.'];
  await show(interaction, '🏆 Clan leaderboard', lines.join('\n'));
}

/* -------------------------------------------------------------------- party */

export async function partyCreate(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  if (getDb().prepare('SELECT 1 FROM rpg_party_members WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))) {
    return warn(interaction, 'Leave your current party first.');
  }
  const name = (interaction.options.getString('name') || 'Titan Hunt').slice(0, 40);
  const info = getDb().prepare('INSERT INTO rpg_parties (guild_id, name, leader_id, created_at) VALUES (?,?,?,?)')
    .run(String(guildId), name, String(userId), now());
  getDb().prepare('INSERT INTO rpg_party_members (guild_id, party_id, user_id, joined_at) VALUES (?,?,?,?)')
    .run(String(guildId), info.lastInsertRowid, String(userId), now());
  trackAction(guildId, userId);
  await show(interaction, '🧑‍🤝‍🧑 Party created', `**${name}** is ready. Invite members with \`/clan party invite member:@user\`.`, [], COLOR.good);
}

export async function partyInvite(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const party = getDb().prepare('SELECT * FROM rpg_party_members WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  if (!party) return warn(interaction, 'Create a party first.');
  const target = interaction.options.getUser('member');
  if (!target || target.bot) return warn(interaction, 'Pick a member to invite.');
  const info = getDb().prepare('SELECT * FROM rpg_parties WHERE id=?').get(party.party_id);
  if (info.leader_id !== String(userId)) return warn(interaction, 'Only the party leader can invite.');
  getDb().prepare('INSERT OR IGNORE INTO rpg_clan_invites (guild_id, clan_id, user_id, invited_by, created_at) VALUES (?,?,?,?,?)')
    .run(String(guildId), -party.party_id, String(target.id), String(userId), now());
  await show(interaction, '📨 Party invite sent', `<@${target.id}> can join with \`/clan party join party_id:${party.party_id}\`.`, [], COLOR.good);
}

export async function partyJoin(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  if (getDb().prepare('SELECT 1 FROM rpg_party_members WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))) {
    return warn(interaction, 'Leave your current party first.');
  }
  const partyId = interaction.options.getInteger('party_id');
  const info = getDb().prepare('SELECT * FROM rpg_parties WHERE id=? AND guild_id=?').get(partyId, String(guildId));
  if (!info) return warn(interaction, 'No party has that ID.');
  getDb().prepare('INSERT INTO rpg_party_members (guild_id, party_id, user_id, joined_at) VALUES (?,?,?,?)')
    .run(String(guildId), partyId, String(userId), now());
  getDb().prepare('DELETE FROM rpg_clan_invites WHERE guild_id=? AND clan_id=? AND user_id=?').run(String(guildId), -partyId, String(userId));
  trackAction(guildId, userId);
  await show(interaction, '🧑‍🤝‍🧑 Party joined', `You joined **${info.name}**.`, [], COLOR.good);
}

export async function partyLeave(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const member = getDb().prepare('SELECT * FROM rpg_party_members WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  if (!member) return warn(interaction, 'You are not in a party.');
  const info = getDb().prepare('SELECT * FROM rpg_parties WHERE id=?').get(member.party_id);
  getDb().prepare('DELETE FROM rpg_party_members WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId));
  if (info?.leader_id === String(userId)) {
    getDb().prepare('DELETE FROM rpg_party_members WHERE party_id=?').run(member.party_id);
    getDb().prepare('DELETE FROM rpg_parties WHERE id=?').run(member.party_id);
  }
  await show(interaction, '🚪 Party left', 'You left your party.', [], COLOR.bad);
}

export async function partyInfo(interaction) {
  const member = getDb().prepare('SELECT * FROM rpg_party_members WHERE guild_id=? AND user_id=?').get(String(interaction.guildId), String(interaction.user.id));
  if (!member) return warn(interaction, 'You are not in a party.');
  const info = getDb().prepare('SELECT * FROM rpg_parties WHERE id=?').get(member.party_id);
  const members = getDb().prepare('SELECT user_id FROM rpg_party_members WHERE party_id=?').all(member.party_id);
  await show(interaction, `🧑‍🤝‍🧑 ${info.name}`, [`Leader: <@${info.leader_id}>`, `Members: **${members.length}**`, '', ...members.map((row) => `• <@${row.user_id}>`)].join('\n'));
}

export async function partyMembers(interaction) {
  await partyInfo(interaction);
}

/* ------------------------------------------------------------------ auctions */

const AUCTION_MS = 24 * 3600;

function settleAuctions(guildId) {
  const db = getDb();
  const due = db.prepare("SELECT * FROM rpg_auctions WHERE guild_id=? AND status='active' AND ends_at<=?").all(String(guildId), now());
  for (const row of due) {
    if (!row.current_bidder) {
      db.prepare("UPDATE rpg_auctions SET status='expired' WHERE id=?").run(row.id);
      addInventoryItem(guildId, row.seller_id, row.item_key, row.quantity);
      continue;
    }
    const fee = Math.floor(row.current_bid * 0.05);
    addInventoryItem(guildId, row.current_bidder, row.item_key, row.quantity);
    pay(guildId, row.seller_id, row.current_bid - fee, 'auction', `auction ${row.id}`);
    db.prepare("UPDATE rpg_auctions SET status='sold', fee=? WHERE id=?").run(fee, row.id);
  }
}

export async function auctionList(interaction) {
  settleAuctions(interaction.guildId);
  const rows = getDb().prepare("SELECT * FROM rpg_auctions WHERE guild_id=? AND status='active' ORDER BY ends_at LIMIT 10").all(String(interaction.guildId));
  const lines = rows.length
    ? rows.map((row) => `**#${row.id}** ${itemName(row.item_key)} ×${row.quantity} — bid ${formatShards(row.current_bid || row.min_bid)} · <@${row.seller_id}> · <t:${row.ends_at}:R>`)
    : ['No active auctions. Start one with `/auction create`.'];
  await show(interaction, '🔨 Auctions', lines.join('\n'), [{ name: 'Fees', value: '5% of the final bid (Merchant: -25%)', inline: true }]);
}

export async function auctionCreate(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  settleAuctions(guildId);
  const key = interaction.options.getString('item');
  const price = interaction.options.getInteger('price');
  if (!resolveItem(key)) return warn(interaction, 'Unknown item key. Use the key shown by `/inventory`.');
  if (!price || price < 10) return warn(interaction, 'Set a starting price of at least 10 Shards.');
  if (getInventoryQuantity(guildId, userId, key) < 1) return warn(interaction, 'You do not own that item.');
  consumeInventoryItem(guildId, userId, key, 1);
  getDb().prepare('INSERT INTO rpg_auctions (guild_id, seller_id, item_key, quantity, min_bid, current_bid, current_bidder, ends_at, status, created_at) VALUES (?,?,?,1,?,0,NULL,?,?,?)')
    .run(String(guildId), String(userId), key, price, now() + AUCTION_MS, 'active', now());
  trackAction(guildId, userId);
  await show(interaction, '🔨 Auction created', `**${itemName(key)}** is listed from ${formatShards(price)} for 24 hours.`, [], COLOR.good);
}

export async function auctionBid(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  settleAuctions(guildId);
  const id = interaction.options.getInteger('auction_id');
  const amount = interaction.options.getInteger('amount');
  const row = getDb().prepare("SELECT * FROM rpg_auctions WHERE id=? AND guild_id=? AND status='active'").get(id, String(guildId));
  if (!row) return warn(interaction, 'That auction is not active.');
  if (row.seller_id === String(userId)) return warn(interaction, 'You cannot bid on your own auction.');
  const minimum = Math.max(row.min_bid, row.current_bid + 1);
  if (!amount || amount < minimum) return warn(interaction, `The minimum bid is ${formatShards(minimum)}.`);
  if (getShards(guildId, userId) < amount) return warn(interaction, 'You do not have that many Shards.');
  debit(guildId, userId, amount);
  if (row.current_bidder) pay(guildId, row.current_bidder, row.current_bid, 'auction_refund', `auction ${row.id}`);
  getDb().prepare('UPDATE rpg_auctions SET current_bid=?, current_bidder=? WHERE id=?').run(amount, String(userId), row.id);
  trackAction(guildId, userId);
  await show(interaction, '🔨 Bid placed', `You bid ${shards(amount)} on **${itemName(row.item_key)}**.`, [], COLOR.good);
}

export async function auctionCancel(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const id = interaction.options.getInteger('auction_id');
  const row = getDb().prepare("SELECT * FROM rpg_auctions WHERE id=? AND guild_id=? AND status='active'").get(id, String(guildId));
  if (!row) return warn(interaction, 'That auction is not active.');
  if (row.seller_id !== String(userId)) return warn(interaction, 'Only the seller can cancel.');
  if (row.current_bidder) return warn(interaction, 'You cannot cancel an auction that already has a bid.');
  getDb().prepare("UPDATE rpg_auctions SET status='cancelled' WHERE id=?").run(row.id);
  addInventoryItem(guildId, userId, row.item_key, row.quantity);
  await show(interaction, '↩️ Auction cancelled', `**${itemName(row.item_key)}** is back in your inventory.`, [], COLOR.bad);
}

export async function auctionHistory(interaction) {
  const guildId = interaction.guildId;
  settleAuctions(guildId);
  const rows = getDb().prepare(
    "SELECT * FROM rpg_auctions WHERE guild_id=? AND (seller_id=? OR current_bidder=?) AND status!='active' ORDER BY ends_at DESC LIMIT 10",
  ).all(String(guildId), String(interaction.user.id), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `**#${row.id}** ${itemName(row.item_key)} — ${row.status} · ${formatShards(row.current_bid || row.min_bid)}`)
    : ['No auction history yet.'];
  await show(interaction, '🧾 Auction history', lines.join('\n'));
}

/* ------------------------------------------------------------------ property */

function ownedProperty(guildId, userId, key) {
  return getDb().prepare('SELECT * FROM rpg_properties WHERE guild_id=? AND user_id=? AND property_key=?').get(String(guildId), String(userId), key) || null;
}

export async function propertyView(interaction) {
  const rows = getDb().prepare('SELECT * FROM rpg_properties WHERE guild_id=? AND user_id=? ORDER BY property_key').all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `**${itemName(row.property_key)}** — level ${row.level} · income ${formatShards(propertyIncome(row))} per day`)
    : ['You own no property. Browse with `/property list`.'];
  await show(interaction, '🏠 Your property', lines.join('\n'));
}

function propertyIncome(row) {
  const price = resolveItem(row.property_key)?.price || 0;
  return Math.floor(price * 0.02 * row.level);
}

export async function propertyList(interaction) {
  const category = interaction.options.getString('category');
  const items = Object.values(CATALOG).filter((entry) => PROPERTY_CATEGORIES.includes(entry.category) && (!category || entry.category === category));
  const lines = items.slice(0, 20).map((entry) => `${entry.name} — ${formatShards(resolveItem(entry.key)?.price || entry.price)} · \`${entry.key}\``);
  await show(interaction, '🏘️ Property market', lines.join('\n'), [{ name: 'Buy', value: '`/property buy property:<key>`', inline: true }]);
}

export async function propertyBuy(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('property');
  const item = resolveItem(key);
  if (!item || !PROPERTY_CATEGORIES.includes(item.category)) return warn(interaction, 'That is not a property key. Use `/property list`.');
  if (ownedProperty(guildId, userId, key)) return warn(interaction, 'You already own that property.');
  if (getShards(guildId, userId) < item.price) return warn(interaction, `That property costs ${formatShards(item.price)}.`);
  debit(guildId, userId, item.price);
  getDb().prepare('INSERT INTO rpg_properties (guild_id, user_id, property_key, level, last_collect, created_at) VALUES (?,?,?,1,0,?)')
    .run(String(guildId), String(userId), key, now());
  unlockAchievement(guildId, userId, 'property_owner');
  trackAction(guildId, userId);
  await show(interaction, '🏠 Property bought', `You own **${item.name}** for ${formatShards(item.price)}.`, [], COLOR.good);
}

export async function propertyUpgrade(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('property');
  const row = ownedProperty(guildId, userId, key);
  if (!row) return warn(interaction, 'You do not own that property.');
  if (row.level >= 5) return warn(interaction, 'That property is at the maximum level.');
  const cost = 2500 * row.level;
  if (getShards(guildId, userId) < cost) return warn(interaction, `Upgrading costs ${formatShards(cost)}.`);
  debit(guildId, userId, cost);
  getDb().prepare('UPDATE rpg_properties SET level=level+1 WHERE guild_id=? AND user_id=? AND property_key=?').run(String(guildId), String(userId), key);
  trackAction(guildId, userId);
  await show(interaction, '⬆️ Property upgraded', `**${itemName(key)}** is now level **${row.level + 1}**.`, [], COLOR.good);
}

export async function propertyCollect(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const rows = getDb().prepare('SELECT * FROM rpg_properties WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId));
  if (!rows.length) return warn(interaction, 'You own no property.');
  let total = 0;
  for (const row of rows) {
    if (now() - row.last_collect < 24 * 3600) continue;
    total += propertyIncome(row);
    getDb().prepare('UPDATE rpg_properties SET last_collect=? WHERE guild_id=? AND user_id=? AND property_key=?')
      .run(now(), String(guildId), String(userId), row.property_key);
  }
  if (!total) return warn(interaction, 'Your properties have no income ready yet. Collect once every 24 hours.');
  pay(guildId, userId, total, 'property_income');
  trackAction(guildId, userId);
  await show(interaction, '💰 Property income', `You collected ${shards(total)} from your properties.`, [], COLOR.gold);
}

export async function propertySell(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('property');
  const row = ownedProperty(guildId, userId, key);
  if (!row) return warn(interaction, 'You do not own that property.');
  const price = Math.floor((resolveItem(key)?.price || 0) * 0.5);
  getDb().prepare('DELETE FROM rpg_properties WHERE guild_id=? AND user_id=? AND property_key=?').run(String(guildId), String(userId), key);
  pay(guildId, userId, price, 'property_sale');
  await show(interaction, '🏚️ Property sold', `You sold **${itemName(key)}** for ${formatShards(price)}.`, [], COLOR.bad);
}
