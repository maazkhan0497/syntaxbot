import { slash, respond, safeExecute } from './util.js';
import { gearEmbed } from '../lib/rpg-actions.js';

export const data = slash('armor', 'View your armor, class, durability and equipped status');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [gearEmbed(interaction, 'armor')], ephemeral: true });
  });
}
