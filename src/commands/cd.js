import { slash, respond, safeExecute } from './util.js';
import { cooldownEmbed } from '../lib/rpg-actions.js';
import { COOLDOWN_LABELS } from '../lib/rpg-config.js';

export const data = slash('cd', 'Check your remaining RPG cooldowns')
  .addStringOption((option) =>
    option
      .setName('command')
      .setDescription('Only show one cooldown')
      .addChoices(...Object.entries(COOLDOWN_LABELS).map(([value, name]) => ({ name, value }))),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const command = interaction.options.getString('command');
    await respond(interaction, { embeds: [cooldownEmbed(interaction, command)], ephemeral: true });
  });
}
