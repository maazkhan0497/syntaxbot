import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { RPG, formatShards } from '../lib/rpg-config.js';
import { investShards } from '../lib/rpg-db.js';
import { isBotOwner } from '../lib/owners.js';

export const data = slash('invest', 'Stake Titan Shards on a risky venture')
  .addIntegerOption((option) =>
    option
      .setName('amount')
      .setDescription(`Titan Shards to invest (${RPG.invest.min}–${RPG.invest.max})`)
      .setRequired(true)
      .setMinValue(RPG.invest.min)
      .setMaxValue(RPG.invest.max),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const amount = interaction.options.getInteger('amount');
    const owner = isBotOwner(interaction.user.id);
    let result;
    try {
      result = investShards({ guildId: interaction.guildId, userId: interaction.user.id, amount, ignoreCooldown: owner });
    } catch (error) {
      await respond(interaction, { content: `❌ ${error.message || 'That investment could not be made.'}`, ephemeral: true });
      return;
    }
    if (!result.ok) {
      await respond(interaction, {
        content: `⏳ Your last venture is still settling. Try again <t:${Math.floor(Date.now() / 1000) + result.remaining}:R>.`,
        ephemeral: true,
      });
      return;
    }
    const victory = result.profit > 0;
    await respond(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(victory ? 0x57f287 : 0xed4245)
          .setTitle(victory ? '📈 Venture returned a profit' : '📉 Venture lost money')
          .setDescription(
            [
              `**${result.label}.**`,
              '',
              `Staked: ${formatShards(result.stake)}`,
              `Returned: ${formatShards(result.payout)}`,
              `Net result: ${formatShards(result.profit)}`,
              `Balance: ${formatShards(result.balance)}`,
            ].join('\n'),
          )
          .setFooter({
            text: owner
              ? 'Bot owner bypass: no investment cooldown is applied to your account.'
              : 'Investments have a 2 hour cooldown and can lose part of the stake.',
          }),
      ],
    });
  });
}
