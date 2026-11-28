import { slash, respond, safeExecute } from './util.js';
import { gearEmbed } from '../lib/rpg-actions.js';

export const data = slash('foot', 'View your boots, class, durability and equipped status');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [gearEmbed(interaction, 'boots')], ephemeral: true });
  });
}
