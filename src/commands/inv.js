import { slash, respond, safeExecute } from './util.js';
import { inventoryEmbed } from '../lib/rpg-actions.js';

export const data = slash('inv', 'Alias for /inventory');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [inventoryEmbed(interaction)], ephemeral: true });
  });
}
