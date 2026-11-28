import { slash, respond, safeExecute } from './util.js';
import { assetsEmbed } from '../lib/rpg-actions.js';

export const data = slash('assets', 'View your estimated net worth and assets by category');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [assetsEmbed(interaction)], ephemeral: true });
  });
}
