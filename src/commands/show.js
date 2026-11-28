import { slash, respond, safeExecute } from './util.js';
import { gearEmbed, showOverviewEmbed } from '../lib/rpg-actions.js';

const choices = [
  { name: 'Swords', value: 'sword' },
  { name: 'Helmets', value: 'helmet' },
  { name: 'Armor', value: 'armor' },
  { name: 'Boots', value: 'boots' },
  { name: 'Rings & boosts', value: 'ring' },
];

export const data = slash('show', 'Browse weapons, armor, helmets, boots and rings by category')
  .addStringOption((option) =>
    option.setName('category').setDescription('Equipment category (omit for an overview)').addChoices(...choices),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const category = interaction.options.getString('category');
    const embed = category ? gearEmbed(interaction, category) : showOverviewEmbed(interaction);
    await respond(interaction, { embeds: [embed], ephemeral: true });
  });
}
