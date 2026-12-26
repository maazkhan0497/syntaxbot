import { slash, respond, respondError, safeExecute } from './util.js';
import { MAX_SHOP_QUANTITY, shopOverviewPayload } from '../lib/rpg-ui.js';

export const data = slash('shop', 'Browse and buy items from the Titan Shards shop')
  .addIntegerOption((option) => option
    .setName('quantity')
    .setDescription('How many of one item to buy at a time (default 1, rank cards always 1)')
    .setMinValue(1)
    .setMaxValue(MAX_SHOP_QUANTITY));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const quantity = interaction.options?.getInteger?.('quantity') ?? 1;
    const payload = shopOverviewPayload(interaction, quantity);
    if (!payload) {
      await respondError(interaction, 'The shop is not available right now.');
      return;
    }
    await respond(interaction, payload);
  });
}
