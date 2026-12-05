/**
 * /snipe — the most recently deleted messages in this channel. Same cache and
 * ten-minute window as the bare `snipe` trigger.
 */
import { slash, respond, safeExecute } from './util.js';
import { recentSnipes, snipeEmbed } from '../lib/snipe.js';

export const data = slash('snipe', 'Show recently deleted messages in this channel')
  .addIntegerOption((option) => option
    .setName('count')
    .setDescription('Which snipe to show, newest first (default 1)')
    .setMinValue(1)
    .setMaxValue(5));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const snipes = recentSnipes(interaction.channelId);
    if (!snipes.length) {
      await respond(interaction, { content: 'Nothing to snipe in this channel in the last 10 minutes.', ephemeral: true });
      return;
    }
    const count = interaction.options.getInteger('count') || 1;
    if (count > snipes.length) {
      await respond(interaction, {
        content: `There ${snipes.length === 1 ? 'is' : 'are'} only **${snipes.length}** snipe${snipes.length === 1 ? '' : 's'} cached here.`,
        ephemeral: true,
      });
      return;
    }
    await respond(interaction, {
      embeds: [snipeEmbed(snipes[count - 1], count, snipes.length)],
      allowedMentions: { parse: [] },
    });
  });
}
