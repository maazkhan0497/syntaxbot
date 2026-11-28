import { slash, respond, safeExecute } from './util.js';
import { gearEmbed } from '../lib/rpg-actions.js';

export const data = slash('helmet', 'View your helmets, class, durability and equipped status');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [gearEmbed(interaction, 'helmet')], ephemeral: true });
  });
}
