import { EmbedBuilder } from 'discord.js';
import { slash, respond, respondError, safeExecute } from './util.js';
import { shopOverviewPayload } from '../lib/rpg-ui.js';

export const data = slash('shop', 'Browse and buy from the full Titan Shards shop');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const payload = shopOverviewPayload(interaction);
    if (!payload) {
      await respondError(interaction, 'The shop is not available right now.');
      return;
    }
    await respond(interaction, payload);
  });
}
