import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { RPG, formatShards } from '../lib/rpg-config.js';
import { robUser } from '../lib/rpg-db.js';
import { isBotOwner } from '../lib/owners.js';

export const data = slash('rob', 'Attempt to steal Titan Shards from another member')
  .addUserOption((option) => option.setName('member').setDescription('Member to rob').setRequired(true));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const target = interaction.options.getUser('member');
    if (!target || target.bot) {
      await respond(interaction, { content: 'Choose a human member to rob.', ephemeral: true });
      return;
    }
    if (target.id === interaction.user.id) {
      await respond(interaction, { content: 'You cannot rob yourself.', ephemeral: true });
      return;
    }

    const owner = isBotOwner(interaction.user.id);
    let result;
    try {
      result = robUser({
        guildId: interaction.guildId,
        robberId: interaction.user.id,
        targetId: target.id,
        ignoreCooldown: owner,
      });
    } catch (error) {
      await respond(interaction, { content: `❌ ${error.message || 'That robbery could not be attempted.'}`, ephemeral: true });
      return;
    }

    if (!result.ok) {
      const messages = {
        cooldown: `⏳ You are still lying low. Try again <t:${Math.floor(Date.now() / 1000) + result.remaining}:R>.`,
        protected: `🛡️ <@${target.id}> has robbery protection active (<t:${result.protectionUntil}:R>). Nothing was taken.`,
        target_broke: `😶 <@${target.id}> has no ${RPG.currency.emoji} Titan Shards to steal.`,
      };
      await respond(interaction, { content: messages[result.reason] || 'That robbery could not be attempted.', ephemeral: true });
      return;
    }

    const embed = result.success
      ? new EmbedBuilder()
          .setColor(0x57f287)
          .setTitle('🕶️ Robbery successful')
          .setDescription(
            [
              `You stole ${formatShards(result.amount)} from <@${target.id}>.`,
              '',
              `**Your balance:** ${formatShards(result.balance)}`,
              `**Their balance:** ${formatShards(result.targetBalance)}`,
            ].join('\n'),
          )
          .setFooter({
            text: owner
              ? 'Bot owner bypass: no robbery cooldown is applied to your account.'
              : 'Robbery has a 50% success chance and a 1 hour cooldown.',
          })
      : new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle('🚨 Robbery failed')
          .setDescription(
            [
              `You were caught and fined ${formatShards(result.penalty)}.`,
              '',
              `**Your balance:** ${formatShards(result.balance)}`,
              `**Target balance:** ${formatShards(result.targetBalance)}`,
            ].join('\n'),
          )
          .setFooter({
            text: owner
              ? 'Bot owner bypass: no robbery cooldown is applied to your account.'
              : 'Robbery has a 50% success chance and a 1 hour cooldown.',
          });
    await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
  });
}
