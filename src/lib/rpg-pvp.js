/**
 * PvP duels and pet power for the Titan RPG.
 *
 * A duel compares two battle powers: the equipped pet, equipped gear, character
 * skills, level and prestige. The stronger side is more likely to win, but luck
 * always has a say. A wager moves Shards from the loser to the winner.
 */
import { EmbedBuilder } from 'discord.js';
import { getDb } from './db.js';
import { getCooldown, setCooldown, transferBalance, getBalance } from './rpg-db.js';
import { isBotOwner } from './owners.js';
import { PETS } from './rpg-expansion-data.js';
import { resolveItem } from './rpg-catalog.js';
import { respond } from '../commands/util.js';
import { now, warn, shards, getCharacter, parseJson, COLOR, trackAction, getShards } from './rpg-expansion-core.js';

/** Base battle power of each pet before level and care bonuses. */
export const PET_BASE_POWER = {
  falcon: 40,
  wolf: 55,
  warhawk: 130,
  direwolf: 160,
};

export const DUEL_COOLDOWN_SECONDS = 60;
export const DUEL_MAX_WAGER = 5000;

/**
 * Practice dummies. They are not real members, so a practice duel has no wager
 * and no cooldown. Pick a harder dummy to test your build.
 */
export const DUMMIES = {
  straw: { label: 'Straw dummy', power: 60, blurb: 'slow and soft' },
  wood: { label: 'Wooden dummy', power: 250, blurb: 'a fair warm-up' },
  iron: { label: 'Iron dummy', power: 800, blurb: 'hits hard' },
  titan: { label: 'Titan dummy', power: 2000, blurb: 'near boss strength' },
};

/** The battle power of one practice dummy. */
export function dummyPower(key = 'wood') {
  const dummy = DUMMIES[key] || DUMMIES.wood;
  return { total: dummy.power, dummy: true, label: dummy.label };
}

function equippedPet(guildId, userId) {
  return getDb()
    .prepare('SELECT * FROM rpg_pets WHERE guild_id=? AND user_id=? AND equipped=1 ORDER BY level DESC, id ASC LIMIT 1')
    .get(String(guildId), String(userId)) || null;
}

/** Battle power of one pet: base + level + care + extra XP. */
export function petPower(pet) {
  if (!pet) return 0;
  const base = PET_BASE_POWER[pet.pet_key] ?? PET_BASE_POWER.falcon;
  const level = Math.max(1, Number(pet.level) || 1);
  const xp = Math.max(0, Number(pet.xp) || 0);
  const hunger = Math.max(0, Math.min(100, Number(pet.hunger) || 0));
  return Math.round(base + level * 12 + xp / 50 + hunger / 4);
}

/** Every part of a member's battle power, for the duel screen. */
export function duelPower(guildId, userId) {
  const pet = equippedPet(guildId, userId);
  const gear = getDb()
    .prepare('SELECT COALESCE(SUM(class),0) AS total, COUNT(*) AS pieces FROM rpg_gear WHERE guild_id=? AND user_id=? AND equipped=1')
    .get(String(guildId), String(userId));
  const character = getCharacter(guildId, userId);
  const skills = parseJson(character?.skills, {});
  const skillTotal = Object.values(skills).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const prestige = getDb()
    .prepare('SELECT level FROM rpg_prestige WHERE guild_id=? AND user_id=?')
    .get(String(guildId), String(userId));
  const user = getDb()
    .prepare('SELECT level FROM rpg_users WHERE guild_id=? AND user_id=?')
    .get(String(guildId), String(userId));
  const level = Math.max(1, Number(user?.level) || 1);
  const gearPower = Number(gear?.total) || 0;
  const petBattlePower = petPower(pet);
  // Relics and duel artifacts add their buff while they stay in the inventory.
  const inventory = getDb()
    .prepare('SELECT item_key, quantity FROM rpg_inventory WHERE guild_id=? AND user_id=? AND quantity > 0')
    .all(String(guildId), String(userId));
  const artifacts = inventory
    .map((row) => ({ item: resolveItem(row.item_key), quantity: Math.max(0, Number(row.quantity) || 0) }))
    .filter(({ item }) => item?.duelPower > 0)
    .map(({ item, quantity }) => ({ name: item.name, rarity: item.rarity, power: item.duelPower * quantity }));
  const artifactPower = artifacts.reduce((sum, entry) => sum + entry.power, 0);
  const total = Math.round(10 + petBattlePower + gearPower * 6 + skillTotal * 8 + level * 3 + (Number(prestige?.level) || 0) * 40 + artifactPower);
  return {
    total,
    level,
    prestige: Number(prestige?.level) || 0,
    pet: pet ? { ...pet, power: petBattlePower, label: PETS[pet.pet_key]?.label || pet.name } : null,
    gearPieces: Number(gear?.pieces) || 0,
    gearPower,
    skillTotal,
    artifacts,
    artifactPower,
  };
}

function powerLine(info) {
  return [
    `⚔️ **Power:** ${info.total.toLocaleString('en-US')}`,
    info.pet ? `🐾 **Pet:** ${info.pet.label} · ${info.pet.power.toLocaleString('en-US')} power` : '🐾 **Pet:** none equipped',
    `🗡️ **Gear:** ${info.gearPieces} piece(s) · ${info.gearPower} class`,
    `🏺 **Artifacts:** ${info.artifacts?.length ? `+${info.artifactPower.toLocaleString('en-US')} power` : 'none'}`,
    `💠 **Level:** ${info.level}${info.prestige ? ` · Prestige ${info.prestige}` : ''}`,
  ].join('\n');
}

/** Roll the winner from the two powers, with a little luck. */
export function rollWinner(challenger, opponent, random = Math.random) {
  const share = challenger.total / Math.max(1, challenger.total + opponent.total);
  const luck = (random() - 0.5) * 0.3;
  return random() < Math.min(0.9, Math.max(0.1, share + luck));
}

/** `/character duel` — fight another member, with an optional wager. */
export async function duelOpponent(interaction) {
  const guildId = String(interaction.guildId);
  const challengerId = String(interaction.user.id);
  const opponent = interaction.options.getUser('opponent') || null;
  const dummyKey = interaction.options.getString('dummy') || null;
  let wager = Math.max(0, Math.trunc(Number(interaction.options.getInteger('wager')) || 0));
  if (wager > DUEL_MAX_WAGER) return warn(interaction, `The highest wager is ${shards(DUEL_MAX_WAGER)}.`);

  // Yourself, a bot or a dummy makes a practice duel: no wager, no cooldown.
  const practice = !opponent || opponent.bot || opponent.id === challengerId || Boolean(dummyKey);
  if (practice && wager > 0) return warn(interaction, 'Practice duels have no wager. Set the wager to 0.');
  if (practice) wager = 0;

  if (!practice && !isBotOwner(challengerId)) {
    const cooldown = getCooldown(guildId, challengerId, 'pvp:duel');
    if (cooldown && cooldown.ready_at > now()) {
      return warn(interaction, `Your next duel is ready <t:${cooldown.ready_at}:R>.`);
    }
  }

  if (!practice && wager > 0) {
    if (getBalance(guildId, challengerId) < wager) return warn(interaction, `You need ${shards(wager)} to wager.`);
    if (getBalance(guildId, opponent.id) < wager) {
      return warn(interaction, `<@${opponent.id}> has less than ${shards(wager)} and cannot take that wager.`);
    }
  }

  const challenger = duelPower(guildId, challengerId);
  const mirror = !dummyKey && (!opponent || opponent.id === challengerId);
  const defender = practice
    ? (mirror ? challenger : dummyPower(dummyKey || 'wood'))
    : duelPower(guildId, opponent.id);
  const defenderLabel = practice
    ? (mirror ? 'Your shadow' : `${defender.label}${opponent?.bot ? ` (${opponent.username})` : ''}`)
    : opponent.username;
  const challengerWins = rollWinner(challenger, defender);
  const winnerId = challengerWins ? challengerId : (practice ? null : opponent.id);
  const loserId = challengerWins ? (practice ? null : opponent.id) : challengerId;

  if (!practice && wager > 0) {
    try {
      transferBalance({ guildId, fromUser: loserId, toUser: winnerId, amount: wager });
    } catch {
      return warn(interaction, 'That wager could not be paid. Both wallets must cover it.');
    }
  }

  if (!practice) {
    getDb()
      .prepare('INSERT INTO rpg_duels (guild_id, challenger_id, opponent_id, wager, status, winner_id, created_at, resolved_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(guildId, challengerId, opponent.id, wager, 'resolved', winnerId, now(), now());
    trackAction(guildId, winnerId);
    if (!isBotOwner(challengerId)) setCooldown(guildId, challengerId, 'pvp:duel', DUEL_COOLDOWN_SECONDS);
  }

  const winnerText = challengerWins
    ? 'You win'
    : (practice ? `**${defenderLabel}** wins` : `<@${opponent.id}> wins`);
  const embed = new EmbedBuilder()
    .setColor(challengerWins ? COLOR.good : COLOR.bad)
    .setAuthor({ name: practice ? '⚔️ Practice duel' : '⚔️ Titan PvP duel' })
    .setDescription([
      practice ? `<@${challengerId}> **vs** ${mirror ? 'your shadow' : defenderLabel}` : `<@${challengerId}> **vs** <@${opponent.id}>`,
      '',
      `**${winnerText}** the duel!`,
      practice
        ? 'Practice: no Shards move, no cooldown is used and the duel is not recorded.'
        : (wager > 0
          ? `${challengerWins ? `<@${challengerId}>` : `<@${opponent.id}>`} takes ${shards(wager)} from the loser.`
          : 'No wager: this duel was for pride.'),
    ].join('\n'))
    .addFields(
      { name: `${interaction.user.username}`, value: powerLine(challenger), inline: true },
      practice
        ? { name: defenderLabel, value: mirror ? powerLine(challenger) : `⚔️ **Power:** ${defender.total.toLocaleString('en-US')}\n🎯 **Kind:** practice dummy`, inline: true }
        : { name: `${opponent.username}`, value: powerLine(defender), inline: true },
    )
    .setFooter({
      text: practice
        ? 'Practice dummies: straw, wooden, iron and titan. Pick one with the dummy option.'
        : 'Train your pet, equip gear, raise skills and buy duel artifacts to win more duels.',
    })
    .setTimestamp();

  // Real duels also list the artifacts of both sides.
  if (!practice) {
    embed.addFields({
      name: '🏺 Artifacts',
      value: [challenger, defender]
        .map((side) => side.artifacts.length
          ? `${side === challenger ? interaction.user.username : opponent.username}: ${side.artifacts.map((entry) => `${entry.name} (+${entry.power})`).join(', ')}`
          : `${side === challenger ? interaction.user.username : opponent.username}: none`)
        .join('\n')
        .slice(0, 1024),
    });
  }

  await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
}

/** `/pet power` — show the battle power of every pet you own. */
export async function petPowerView(interaction) {
  const guildId = String(interaction.guildId);
  const userId = String(interaction.user.id);
  const pets = getDb()
    .prepare('SELECT * FROM rpg_pets WHERE guild_id=? AND user_id=? ORDER BY level DESC, id ASC')
    .all(guildId, userId);
  if (!pets.length) return warn(interaction, 'You have no pets. Adopt one with `/pet adopt`.');

  const lines = pets.map((pet) => {
    const meta = PETS[pet.pet_key];
    const power = petPower(pet);
    return `${pet.equipped ? '⭐' : '•'} **${pet.name}** (${meta?.label || pet.pet_key}) · level ${pet.level} · ${power.toLocaleString('en-US')} power`;
  });
  const best = pets.map((pet) => ({ pet, power: petPower(pet) })).sort((a, b) => b.power - a.power)[0];
  const mine = duelPower(guildId, userId);

  const embed = new EmbedBuilder()
    .setColor(COLOR.info)
    .setAuthor({ name: '🐾 Pet power' })
    .setDescription(lines.join('\n').slice(0, 4096))
    .addFields(
      { name: 'Strongest pet', value: `${best.pet.name} · ${best.power.toLocaleString('en-US')} power`, inline: true },
      { name: 'Your duel power', value: `${mine.total.toLocaleString('en-US')}`, inline: true },
      { name: 'Shards in your wallet', value: shards(getShards(guildId, userId)), inline: true },
    )
    .setFooter({ text: 'Power grows with pet level, training and feeding. Equip a pet with /pet equip.' })
    .setTimestamp();

  await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
}
