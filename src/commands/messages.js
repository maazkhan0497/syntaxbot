import { slash, respond, safeExecute, embed } from './util.js';
import { getMessageCounts } from '../lib/store.js';

export const data = slash('messages', 'Show message totals for you or another member').addUserOption((o) =>
  o.setName('user').setDescription('Member to count (defaults to you)'),
);

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const user = interaction.options.getUser('user') || interaction.user;
    const counts = getMessageCounts(interaction.guildId, user.id);
    await respond(interaction, { embeds: [embed({ title: `Message count · ${user.username}`, fields: [
      { name: 'Today', value: String(counts.today), inline: true },
      { name: '7 days', value: String(counts.week), inline: true },
      { name: '30 days', value: String(counts.month), inline: true },
      { name: 'All time', value: String(counts.total), inline: true },
    ] })] });
  });
}
