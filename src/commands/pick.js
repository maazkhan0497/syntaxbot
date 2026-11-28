import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { RPG, formatShards } from '../lib/rpg-config.js';
import { claimDrop } from '../lib/rpg-db.js';

export const data = slash('pick', 'Claim an active Titan Shard drop in this server');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const result = claimDrop({ guildId: interaction.guildId, userId: interaction.user.id });
    if (!result.ok) {
      await respond(interaction, {
        content:
          result.reason === 'claimed'
            ? 'Someone else claimed that drop first.'
            : 'There is no active drop right now. Exploring and scavenging can create one.',
        ephemeral: true,
      });
      return;
    }
    await respond(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(0x57f287)
          .setTitle(`${RPG.currency.emoji} Drop claimed`)
          .setDescription(
            `You grabbed ${formatShards(result.amount)} from the drop.\n**New balance:** ${formatShards(result.balance)}`,
          ),
      ],
    });
  });
}
