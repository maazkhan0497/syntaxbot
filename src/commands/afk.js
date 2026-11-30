import { slash, respond, respondError, safeExecute } from './util.js';
import { setAfk } from '../lib/afk.js';

export const data = slash('afk', 'Set an AFK note that pings will show to other members')
  .addStringOption((option) => option
    .setName('reason')
    .setDescription('What you are doing (defaults to AFK)')
    .setMaxLength(200));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'AFK notes only work inside a server.');
      return;
    }
    const reason = interaction.options.getString('reason')?.trim() || 'AFK';
    const note = setAfk(interaction.guildId, interaction.user.id, reason);
    await respond(interaction, {
      content: `You are now AFK: **${note.reason}**. The note clears the next time you speak.`,
      ephemeral: true,
    });
  });
}
