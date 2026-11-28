import { slash, respond, safeExecute } from './util.js';
import { inventoryEmbed } from '../lib/rpg-actions.js';

export const data = slash('inventory', 'View your role cards, gear, items and property');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [inventoryEmbed(interaction)], ephemeral: true });
  });
}
