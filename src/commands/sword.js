import { slash, respond, safeExecute } from './util.js';
import { gearEmbed } from '../lib/rpg-actions.js';

export const data = slash('sword', 'View your swords, class, durability and equipped status');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [gearEmbed(interaction, 'sword')], ephemeral: true });
  });
}
