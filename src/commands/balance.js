import { slash, respond, safeExecute } from './util.js';
import { balanceEmbed } from '../lib/rpg-actions.js';

export const data = slash('balance', 'Check your Titan Shards balance and level');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [balanceEmbed(interaction)], ephemeral: true });
  });
}
