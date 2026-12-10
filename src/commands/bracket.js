import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { CARD_ITEMS, ROLE_ITEMS, itemName } from '../lib/rpg-catalog.js';
import { formatShards } from '../lib/rpg-config.js';
import { bracketQuote, listBracketItems } from '../lib/rpg-db.js';
import { bracketPayload } from '../lib/rpg-ui.js';

// Discord allows 25 choices. Keep the most valuable ones, which are the roles
// a member is most likely to sell.
const choices = [...ROLE_ITEMS, ...CARD_ITEMS]
  .sort((a, b) => (b.price || 0) - (a.price || 0))
  .slice(0, 25)
  .map((entry) => ({ name: entry.name.slice(0, 100), value: entry.key }));

export const data = slash('bracket', 'Sell spare roles, rings and rank cards directly to the bot')
  .addStringOption((option) =>
    option.setName('item').setDescription('Role card or rank card to sell').addChoices(...choices),
  )
  .addIntegerOption((option) =>
    option.setName('ring_id').setDescription('Spare ring gear ID from /rings').setMinValue(1),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const itemKey = interaction.options.getString('item');
    const ringId = interaction.options.getInteger('ring_id');
    if (itemKey && ringId) {
      await respond(interaction, { content: 'Choose one item per sale.', ephemeral: true });
      return;
    }
    const ref = itemKey || (ringId ? `gear:${ringId}` : null);
    if (!ref) {
      const rows = listBracketItems(interaction.guildId, interaction.user.id);
      await respond(interaction, {
        embeds: [
          new EmbedBuilder()
            .setColor(0xc0392b)
            .setTitle('💼 Sell to the bot')
            .setDescription(
              rows.length
                ? rows
                    .slice(0, 25)
                    .map((row) => `• **${row.name}** (${row.type}) — ${formatShards(row.payout)}\n-# \`/bracket ${row.ref.startsWith('gear:') ? `ring_id:${row.ref.slice(5)}` : `item:${row.ref}`}\``)
                    .join('\n')
                : 'You have no spare roles, rings or rank cards to sell.',
            )
            .setFooter({ text: 'The bot pays 50% of catalogue value · equipped items cannot be sold' }),
        ],
        ephemeral: true,
      });
      return;
    }

    try {
      const quote = bracketQuote(interaction.guildId, interaction.user.id, ref);
      await respond(interaction, {
        ...bracketPayload(interaction, ref),
        embeds: [
          new EmbedBuilder()
            .setColor(0xfee75c)
            .setTitle('Confirm sale to the bot')
            .setDescription(
              `Sell **${quote.name}** to the bot for ${formatShards(quote.payout)}?\n\n-# This cannot be undone.`,
            ),
        ],
      });
    } catch (error) {
      await respond(interaction, { content: `❌ ${error.message || 'That item cannot be sold to the bot.'}`, ephemeral: true });
    }
  });
}
