/**
 * Shared command bodies for the RPG. Keeping the output here means every
 * earning command, alias and gear view stays consistent.
 */
import { EmbedBuilder } from 'discord.js';
import { respond } from '../commands/util.js';
import { getGuildSettings } from './store.js';
import {
  CATALOG,
  GEAR_KINDS,
  RARITIES,
  gearOffer,
  itemName,
  itemPrice,
} from './rpg-catalog.js';
import {
  COOLDOWN_LABELS,
  EARNINGS,
  EARNING_ORDER,
  RPG,
  formatShards,
  randomInt,
} from './rpg-config.js';
import {
  claimEarning,
  createDrop,
  getRpgUser,
  listCooldowns,
  listCollectibles,
  listGear,
  listInventory,
  netWorth,
  richest,
} from './rpg-db.js';
import { isBotOwner } from './owners.js';
import { isDmScope } from './dm.js';
import { trackAction } from './rpg-expansion-core.js';

export function humanDuration(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function cooldownLine(timestamp) {
  return `<t:${timestamp}:R> · <t:${timestamp}:t>`;
}

export async function runEarning(interaction, key, random = Math.random) {
  const meta = EARNINGS[key];
  if (!meta) throw new Error(`Unknown earning command ${key}`);
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const owner = isBotOwner(userId);

  let reward = randomInt(meta.min, meta.max, random);
  let failed = false;
  if (meta.failChance && random() < meta.failChance) {
    failed = true;
    reward = -randomInt(meta.penaltyMin, meta.penaltyMax, random);
  }
  const bonusItemKey = meta.bonusItemChance && random() < meta.bonusItemChance ? meta.bonusItemKey : null;
  const result = claimEarning({
    guildId,
    userId,
    command: key,
    reward,
    bonusItemKey,
    ignoreCooldown: owner,
  });

  const upcoming = nextEarning(guildId, userId, key);
  const upcomingLabel = upcoming ? nextEarningLabel(guildId, upcoming.key) : null;

  if (!result.ok) {
    await respond(interaction, {
      content: [
        `⏳ **${meta.label}** is still on cooldown. Ready ${cooldownLine(result.remaining + Math.floor(Date.now() / 1000))}.`,
        upcomingLabel ? `Try \`${upcomingLabel}\` meanwhile.` : null,
      ].filter(Boolean).join('\n'),
      ephemeral: true,
    });
    return;
  }

  let drop = null;
  if (meta.dropChance && random() < meta.dropChance) {
    drop = createDrop({
      guildId,
      channelId: interaction.channelId,
      amount: randomInt(RPG.drop.min, RPG.drop.max, random),
    });
  }

  // Every earning command counts towards quests, missions, streaks and titles.
  trackAction(guildId, userId);

  const resultLine = failed
    ? `The job went wrong. You lost ${formatShards(Math.abs(result.amount))}.`
    : `You earned ${formatShards(result.amount)}.`;
  const embed = new EmbedBuilder()
    .setColor(failed ? 0xed4245 : 0x57f287)
    .setTitle(`${meta.emoji} ${meta.label}`)
    .setDescription([meta.flavour, '', resultLine].join('\n'))
    .addFields(
      { name: 'Balance', value: formatShards(result.balance), inline: true },
      { name: 'Level', value: `**${result.level}** · ${result.xp} XP`, inline: true },
      { name: 'Next claim', value: owner ? 'No cooldown — bot owner bypass' : cooldownLine(result.readyAt), inline: true },
      ...(upcomingLabel
        ? [{ name: 'Next available', value: `\`${upcomingLabel}\`${upcoming.ready ? '' : ` · ${cooldownLine(upcoming.readyAt)}`}`, inline: true }]
        : []),
    )
    .setFooter({
      text: owner
        ? 'Bot owner bypass: earning cooldowns are disabled for your account.'
        : 'Cooldowns are saved in the database and survive restarts.',
    });
  if (result.bonusItem) {
    embed.addFields({ name: 'Bonus find', value: `${RARITIES[result.bonusItem.rarity]?.emoji || '📦'} **${result.bonusItem.name}**` });
  }
  if (drop) {
    embed.addFields({
      name: `${RPG.currency.emoji} Titan Shard drop`,
      value: `A drop of ${formatShards(drop.amount)} appeared! Use \`/pick\` within 5 minutes.`,
    });
  }
  await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
}

/* --------------------------------------------------------------- gear/show */

export function normalizeGearKind(kind) {
  if (kind === 'foot' || kind === 'feet') return 'boots';
  if (kind === 'rings') return 'ring';
  return kind;
}

export function gearEmbed(interaction, kind) {
  const normalized = normalizeGearKind(kind);
  const meta = GEAR_KINDS[normalized];
  if (!meta) return null;
  const rows = listGear(interaction.guildId, interaction.user.id, normalized);
  const equipped = rows.find((row) => row.equipped);
  return new EmbedBuilder()
    .setColor(equipped ? 0x57f287 : 0xc0392b)
    .setTitle(`${meta.emoji} Your ${meta.label.toLowerCase()}s`)
    .setDescription(
      rows.length
        ? rows
            .slice(0, 20)
            .map((row) => {
              const offer = gearOffer(row.kind, row.class);
              return `${row.equipped ? '✅' : '▫️'} **${offer?.name || `Class ${row.class}`}**\n` +
                `-# Class ${row.class} · ${offer?.effect || meta.effect} · durability ${row.durability}/100 · ID ${row.id}`;
            })
            .join('\n')
        : `You do not own any ${meta.label.toLowerCase()}s yet. Browse \`/shop equipment\`.`,
    )
    .setFooter({
      text: rows.length
        ? `${rows.length} owned · merge ${RPG.mergeCopies} matching unequipped pieces with /merge`
        : 'Equipment is bought from /shop equipment',
    });
}

export function showOverviewEmbed(interaction) {
  const gear = listGear(interaction.guildId, interaction.user.id);
  const lines = Object.values(GEAR_KINDS).map((meta) => {
    const owned = gear.filter((row) => row.kind === meta.key);
    const equipped = owned.find((row) => row.equipped);
    return `${meta.emoji} **${meta.label}** — ${owned.length} owned${equipped ? ` · equipped class ${equipped.class}` : ''}`;
  });
  return new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle('⚔️ Equipment overview')
    .setDescription([...lines, '', '-# View one category with `/sword`, `/helmet`, `/armor`, `/foot`, `/rings` or `/show category:<type>`. Wearables auto-equip their best class.'].join('\n'));
}

/* --------------------------------------------------------------- inventory */

export function inventoryEmbed(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const gear = listGear(guildId, userId);
  const collectibles = listCollectibles(guildId, userId);
  const inventory = listInventory(guildId, userId);
  const gearLines = gear.length
    ? gear.slice(0, 15).map((row) => `${row.equipped ? '✅' : '▫️'} ${gearOffer(row.kind, row.class)?.name || `Class ${row.class}`} · ID ${row.id}`)
    : ['No gear.'];
  const roleLines = collectibles.length
    ? collectibles.slice(0, 15).map((row) => `${row.equipped ? '✅' : '▫️'} ${itemName(row.item_key)}`)
    : ['No role cards.'];
  const itemLines = inventory.length
    ? inventory.slice(0, 15).map((row) => `• **${itemName(row.item_key)}** ×${row.quantity}`)
    : ['No items.'];
  return new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle('🎒 Inventory')
    .addFields(
      { name: 'Role cards', value: roleLines.join('\n').slice(0, 1024) },
      { name: 'Gear', value: gearLines.join('\n').slice(0, 1024) },
      { name: 'Items & property', value: itemLines.join('\n').slice(0, 1024) },
    )
    .setFooter({ text: 'Equip roles with /role manage · trade with /market · sell spare items with /bracket' });
}

/* --------------------------------------------------------------- balance */

export function balanceEmbed(interaction, detailed = false) {
  const worth = netWorth(interaction.guildId, interaction.user.id);
  const user = getRpgUser(interaction.guildId, interaction.user.id);
  const next = (user.level) * RPG.xpPerLevel;
  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle(`${RPG.currency.emoji} ${interaction.user.username}’s Titan Shards`)
    .setDescription(
      [
        `**Balance:** ${formatShards(worth.balance)}`,
        `**Level:** ${worth.level} · ${worth.xp}/${next} XP`,
        worth.protectionUntil > Math.floor(Date.now() / 1000)
          ? `**Robbery protection:** <t:${worth.protectionUntil}:R>`
          : null,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({ text: 'Earn with /daily, /work, /fish and more · /earning for the full list' });
  if (detailed) {
    embed.addFields(
      { name: 'Wallet', value: formatShards(worth.balance), inline: true },
      { name: 'Gear value', value: formatShards(worth.gearValue), inline: true },
      { name: 'Role cards', value: formatShards(worth.roleValue), inline: true },
      { name: 'Items & property', value: formatShards(worth.inventoryValue), inline: true },
      { name: 'Estimated net worth', value: formatShards(worth.total), inline: true },
    );
  }
  return embed;
}

export function assetsEmbed(interaction) {
  const worth = netWorth(interaction.guildId, interaction.user.id);
  const ownedRoles = worth.collectibles.map((row) => itemName(row.item_key));
  const ownedGear = worth.gear.map((row) => `${GEAR_KINDS[row.kind]?.emoji || '⚔️'} ${gearOffer(row.kind, row.class)?.name || `Class ${row.class}`}${row.equipped ? ' (equipped)' : ''}`);
  const ownedItems = worth.inventory.map((row) => `${itemName(row.item_key)} ×${row.quantity}`);
  const list = (values, fallback) => (values.length ? values.slice(0, 12).join('\n') : fallback);
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('📊 Assets & net worth')
    .setDescription(`Estimated total: ${formatShards(worth.total)} · balance ${formatShards(worth.balance)}`)
    .addFields(
      { name: 'Wallet', value: formatShards(worth.balance), inline: true },
      { name: 'Gear', value: `${formatShards(worth.gearValue)}\n${list(ownedGear, 'None')}`.slice(0, 1024), inline: true },
      { name: 'Role cards', value: `${formatShards(worth.roleValue)}\n${list(ownedRoles, 'None')}`.slice(0, 1024), inline: true },
      { name: 'Items & property', value: `${formatShards(worth.inventoryValue)}\n${list(ownedItems, 'None')}`.slice(0, 1024) },
    )
    .setFooter({ text: `Asset values use ${Math.round(RPG.assetValueRate * 100)}% of catalogue value` });
}

/* -------------------------------------------------------------- cooldowns */

export function cooldownEmbed(interaction, entryLabel = null) {
  if (isBotOwner(interaction.user.id)) {
    return new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('⏱️ Your cooldowns')
      .setDescription('✅ **Bot owner bypass** — every cooldown is disabled for your account. All earning, invest and rob commands can be used back to back.')
      .setFooter({ text: 'Owner accounts are exempt from RPG cooldowns.' });
  }
  const rows = listCooldowns(interaction.guildId, interaction.user.id);
  const byCommand = new Map(rows.map((row) => [row.command, row.ready_at]));
  const now = Math.floor(Date.now() / 1000);
  const commands = entryLabel ? [entryLabel] : Object.keys(COOLDOWN_LABELS);
  const lines = commands.map((command) => {
    const ready = byCommand.get(command);
    const label = COOLDOWN_LABELS[command] || command;
    if (!ready || ready <= now) return `✅ **${label}** — ready now`;
    return `⏳ **${label}** — <t:${ready}:R> · ${humanDuration(ready - now)} left`;
  });
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('⏱️ Your cooldowns')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'RPG cooldowns are stored in the database, so restarting the bot does not reset them.' });
}

/**
 * The next earning command to suggest after `usedKey`.
 *
 * It walks the earning rotation from the command just used and prefers one
 * that is ready right now; when everything is on cooldown it names the one
 * that comes back soonest, so the line is never empty.
 */
export function nextEarning(guildId, userId, usedKey, now = Math.floor(Date.now() / 1000)) {
  const ready = new Map(listCooldowns(guildId, userId).map((row) => [row.command, row.ready_at]));
  const start = EARNING_ORDER.indexOf(usedKey);
  const rotation = start >= 0
    ? [...EARNING_ORDER.slice(start + 1), ...EARNING_ORDER.slice(0, start)]
    : [...EARNING_ORDER];
  if (!rotation.length) return null;

  const readyNow = rotation.find((key) => (ready.get(key) || 0) <= now);
  if (readyNow) return { key: readyNow, readyAt: now, ready: true };

  const soonest = rotation.reduce(
    (best, key) => ((ready.get(key) || 0) < (ready.get(best) || 0) ? key : best),
    rotation[0],
  );
  return { key: soonest, readyAt: ready.get(soonest) || now, ready: false };
}

/** The command as members actually type it (legacy prefix when this server has one). */
export function nextEarningLabel(guildId, key) {
  const prefix = (() => {
    // DMs have no server prefix: the label is always the slash command.
    if (isDmScope(guildId)) return null;
    try {
      return getGuildSettings(guildId)?.prefix || null;
    } catch {
      return null;
    }
  })();
  return prefix ? `${prefix}${key}` : `/${key}`;
}

/* ---------------------------------------------------------------- earning */

export function earningEmbed(interaction) {
  const owner = isBotOwner(interaction.user.id);
  const rows = EARNING_ORDER.map((key) => {
    const meta = EARNINGS[key];
    const risk = meta.failChance
      ? ` · ${Math.round(meta.failChance * 100)}% failure, penalty ${meta.penaltyMin}–${meta.penaltyMax}`
      : '';
    return `${meta.emoji} **${meta.label}** \`/${key}\` — ${RPG.currency.emoji} ${meta.min}–${meta.max} Shards · ${owner ? 'no cooldown for you' : humanDuration(meta.cooldown)}${risk}`;
  });
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle(`${RPG.currency.emoji} Earning guide`)
    .setDescription(
      [
        `Currency: ${formatShards(0)} · every reward is paid in Titan Shards.`,
        '',
        ...rows,
        '',
        `**Extras:** \`/invest\` risky stake, \`/rob\` steal from a member, \`/pick\` claim an active drop.`,
        `**Bonuses:** \`/daily\` is the largest reliable payout; fishing can find cigarette packs.`,
      ].join('\n'),
    )
    .setFooter({
      text: owner
        ? 'Bot owner bypass: cooldowns are disabled for your account.'
        : 'Cooldowns are per member, per server, and persist across restarts.',
    });
}

/* ------------------------------------------------------------------- rich */

export function richEmbed(interaction) {
  const rows = richest(interaction.guildId, 10);
  return new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle('🏆 Richest Titan Shard holders')
    .setDescription(
      rows.length
        ? rows
            .map((row, index) => {
              const medal = ['🥇', '🥈', '🥉'][index] || `**${index + 1}.**`;
              return `${medal} <@${row.user_id}> — ${formatShards(row.balance)} · level ${row.level}`;
            })
            .join('\n')
        : `Nobody has earned ${RPG.currency.emoji} Titan Shards yet. Try \`/daily\`.`,
    )
    .setFooter({ text: 'Ranked by wallet balance in this server' });
}

export function itemLine(key) {
  const item = CATALOG[key];
  return item ? `${item.name} — ${formatShards(item.price)}` : `${key} — ${formatShards(itemPrice(key))}`;
}
