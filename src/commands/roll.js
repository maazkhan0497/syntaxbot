import { createCard } from '../lib/embed-style.js';
import { slash, respond, safeExecute } from './util.js';
import { RARITIES, ROLL_POOL, itemName } from '../lib/rpg-catalog.js';
import { RPG, formatShards } from '../lib/rpg-config.js';
import { ensureRollStock, listRollStock, performRoll } from '../lib/rpg-db.js';
import { trackAction } from '../lib/rpg-expansion-core.js';

export const data = slash('roll', 'Roll for a collectible role, rank card or ring')
  .addStringOption((option) =>
    option
      .setName('action')
      .setDescription('Roll, or just check today’s stock')
      .addChoices({ name: 'Roll (250 Shards)', value: 'roll' }, { name: 'Check stock', value: 'stock' }),
  );

function stockEmbed(guildId) {
  ensureRollStock(guildId);
  const rows = listRollStock(guildId);
  const total = rows.reduce((sum, row) => sum + row.stock, 0);
  const lines = rows
    .filter((row) => row.stock > 0 || row.daily_stock > 0)
    .map((row) => {
      const pooled = ROLL_POOL.find((entry) => entry.key === row.item_key);
      const rarity = RARITIES[pooled?.rarity || 'common'];
      return `${rarity.emoji} **${pooled?.name || itemName(row.item_key)}** — ${row.stock} left of ${row.daily_stock}`;
    });
  return createCard({
    color: 0x9b59b6,
    title: '🎰 Roll stock',
    description: lines.length ? lines.join('\n') : 'The shelves are empty until tomorrow.',
    fields: [
      { name: 'Cost per roll', value: formatShards(RPG.roll.cost), inline: true },
      { name: 'Total remaining', value: `${total}`, inline: true },
      { name: 'Restock', value: 'Daily at 00:00 UTC', inline: true },
    ],
    footer: 'Stock is per server and survives bot restarts.',
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const action = interaction.options.getString('action') || 'roll';
    if (action === 'stock') {
      await respond(interaction, { embeds: [stockEmbed(interaction.guildId)], ephemeral: true });
      return;
    }

    let result;
    try {
      result = performRoll({ guildId: interaction.guildId, userId: interaction.user.id });
    } catch (error) {
      const message = error?.message || 'The roll could not be completed.';
      await respond(interaction, { content: `❌ ${message}`, ephemeral: true });
      return;
    }

    trackAction(interaction.guildId, interaction.user.id);
    const prize = result.prize;
    const rarity = RARITIES[prize.rarity] || RARITIES.common;
    const totalRemaining = listRollStock(interaction.guildId).reduce((sum, row) => sum + row.stock, 0);
    const embed = createCard({
      color: rarity.color,
      title: `${rarity.emoji} ${rarity.label} roll!`,
      description: [
        `You rolled **${prize.name || itemName(prize.key)}**!`,
        result.duplicate
          ? `You already owned this role, so the bot paid you ${formatShards(result.compensation)} instead.`
          : `Added to your ${prize.type === 'gear' ? 'equipment' : 'inventory'}.`,
        '',
        `-# Cost ${formatShards(result.cost)} · balance ${formatShards(result.balance)}`,
      ].join('\n'),
      fields: [
        { name: 'Remaining copies', value: `${result.remaining}`, inline: true },
        { name: 'Total stock left', value: `${totalRemaining}`, inline: true },
        { name: 'Restock', value: '00:00 UTC', inline: true },
      ],
    });
    await respond(interaction, { embeds: [embed] });
  });
}
