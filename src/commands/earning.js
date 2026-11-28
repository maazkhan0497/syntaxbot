import { slash, respond, safeExecute } from './util.js';
import { earningEmbed } from '../lib/rpg-actions.js';

export const data = slash('earning', 'View every way to earn Titan Shards');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [earningEmbed(interaction)], ephemeral: true });
  });
}
