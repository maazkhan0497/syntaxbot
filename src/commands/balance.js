import { slash, respond, safeExecute } from './util.js';
import { balanceEmbed, assetsEmbed, earningEmbed, cooldownEmbed } from '../lib/rpg-actions.js';

export const data = slash('balance', 'Check your Titan Shards balance, assets, earnings and cooldowns')
  .addStringOption((option) => option
    .setName('view')
    .setDescription('Pick a detailed view')
    .addChoices(
      { name: 'Balance and level', value: 'balance' },
      { name: 'Net worth by category', value: 'assets' },
      { name: 'Every way to earn Shards', value: 'earning' },
      { name: 'Remaining cooldowns', value: 'cooldowns' },
    ));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const view = interaction.options.getString('view') || 'balance';
    const embed =
      view === 'assets' ? assetsEmbed(interaction)
        : view === 'earning' ? earningEmbed(interaction)
          : view === 'cooldowns' ? cooldownEmbed(interaction)
            : balanceEmbed(interaction);
    await respond(interaction, { embeds: [embed], ephemeral: true });
  });
}
