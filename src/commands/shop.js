import { EmbedBuilder } from 'discord.js';
import { slash, respond, respondError, safeExecute, canManageGuild } from './util.js';
import { SHOP_CATEGORIES } from '../lib/rpg-catalog.js';
import { shopPayload } from '../lib/rpg-ui.js';
import { ensureRollStock, listRollStock } from '../lib/rpg-db.js';
import { formatShards } from '../lib/rpg-config.js';

const builder = slash('shop', 'Browse and buy Titan Shards shop categories');
for (const category of SHOP_CATEGORIES) {
  builder.addSubcommand((sub) =>
    sub.setName(category.key).setDescription(`${category.emoji} ${category.label} — ${category.blurb}`),
  );
}
builder.addSubcommand((sub) =>
  sub.setName('restock').setDescription('Administrator: refill the roll stock for this server'),
);

export const data = builder;

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const category = interaction.options.getSubcommand();
    if (category === 'restock') {
      if (!canManageGuild(interaction)) {
        await respondError(interaction, 'You need **Manage Server** to restock the roll pool.');
        return;
      }
      ensureRollStock(interaction.guildId, { force: true });
      const rows = listRollStock(interaction.guildId);
      const total = rows.reduce((sum, row) => sum + row.stock, 0);
      const embed = new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle('✅ Roll stock restocked')
        .setDescription(
          rows.length
            ? rows.map((row) => `• \`${row.item_key}\` — **${row.stock}/${row.daily_stock}**`).join('\n').slice(0, 4096)
            : 'No roll items are configured.',
        )
        .setFooter({ text: `${total} rolls available · resets automatically at 00:00 UTC` });
      await respond(interaction, { embeds: [embed], ephemeral: true });
      return;
    }

    const payload = shopPayload(interaction, category, 0);
    if (!payload) {
      await respondError(interaction, 'That shop category is not available.');
      return;
    }
    await respond(interaction, payload);
  });
}
