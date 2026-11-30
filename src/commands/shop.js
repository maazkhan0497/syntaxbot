import { EmbedBuilder } from 'discord.js';
import { slash, respond, respondError, safeExecute, canManageGuild } from './util.js';
import { SHOP_CATEGORIES } from '../lib/rpg-catalog.js';
import { shopPayload } from '../lib/rpg-ui.js';
import { ensureRollStock, listRollStock } from '../lib/rpg-db.js';
import { syncCardRoles } from '../lib/rpg-roles.js';
import { collectionRanks } from '../lib/rpg-ranks.js';
import { formatShards } from '../lib/rpg-config.js';

const builder = slash('shop', 'Browse and buy Titan Shards shop categories');
for (const category of SHOP_CATEGORIES) {
  builder.addSubcommand((sub) =>
    sub.setName(category.key).setDescription(`${category.emoji} ${category.label} — ${category.blurb}`),
  );
}
builder.addSubcommand((sub) =>
  sub
    .setName('rank')
    .setDescription('Your collector ranks across every shop category')
    .addUserOption((option) => option.setName('member').setDescription('Member to view (defaults to you)')),
);
builder.addSubcommand((sub) =>
  sub.setName('restock').setDescription('Administrator: refill the roll stock for this server'),
);
builder.addSubcommand((sub) =>
  sub.setName('syncroles').setDescription('Administrator: create every collectible role shown in /shop roles'),
);

export const data = builder;

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const category = interaction.options.getSubcommand();
    if (category === 'rank') {
      if (!interaction.guildId) {
        await respondError(interaction, 'Collector ranks only work inside a server.');
        return;
      }
      const user = interaction.options.getUser('member') || interaction.user;
      const ranks = collectionRanks(interaction.guildId, user.id);
      const lines = ranks.map((entry) => {
        const progress = `${entry.owned}/${entry.total} collected`;
        const next = entry.nextAt ? ` · next rank at ${entry.nextAt}` : ' · complete';
        return `${entry.emoji} **${entry.label}** — ${entry.title} · ${progress}${next}`;
      });
      const embed = new EmbedBuilder()
        .setColor(0xf1c40f)
        .setTitle(`🏅 ${user.username}’s collector ranks`)
        .setDescription(lines.join('\n').slice(0, 4096))
        .setFooter({ text: 'Buy and trade items to climb each category · /shop rank [member]' });
      await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }
    if (category === 'syncroles') {
      if (!canManageGuild(interaction)) {
        await respondError(interaction, 'You need **Manage Server** to create the shop roles.');
        return;
      }
      if (!interaction.guild) {
        await respondError(interaction, 'Shop roles can only be created inside a server.');
        return;
      }
      // Creating a dozen roles takes several seconds; Discord only waits three.
      await interaction.deferReply({ ephemeral: true });
      const result = await syncCardRoles(interaction.guild);
      if (!result.ok && result.reason) {
        await respondError(interaction, result.reason);
        return;
      }
      const lines = [
        result.created.length ? `**Created:** ${result.created.join(', ')}` : null,
        result.existing.length ? `**Already there:** ${result.existing.length} role(s)` : null,
        result.failed.length ? `❌ **Failed:** ${result.failed.join('; ')}` : null,
        'Members get the matching role the moment they buy the card in `/shop roles`.',
      ].filter(Boolean);
      const embed = new EmbedBuilder()
        .setColor(result.failed.length ? 0xfee75c : 0x57f287)
        .setTitle('🎭 Collectible roles ready')
        .setDescription(lines.join('\n').slice(0, 4096));
      await respond(interaction, { embeds: [embed], ephemeral: true });
      return;
    }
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
