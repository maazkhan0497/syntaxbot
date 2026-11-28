import { slash, respond, safeExecute } from './util.js';
import { balanceEmbed, earningEmbed } from '../lib/rpg-actions.js';

export const data = slash('b', 'Balance and earning guide in one place');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, {
      embeds: [balanceEmbed(interaction), earningEmbed(interaction)],
      ephemeral: true,
    });
  });
}
