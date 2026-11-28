import { slash, respond, safeExecute } from './util.js';
import { balanceEmbed } from '../lib/rpg-actions.js';

export const data = slash('bal', 'Alias for /balance');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [balanceEmbed(interaction)], ephemeral: true });
  });
}
