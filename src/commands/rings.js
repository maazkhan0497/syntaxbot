import { slash, respond, safeExecute } from './util.js';
import { gearEmbed } from '../lib/rpg-actions.js';

export const data = slash('rings', 'View your rings, boosts and their effects');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [gearEmbed(interaction, 'ring')], ephemeral: true });
  });
}
