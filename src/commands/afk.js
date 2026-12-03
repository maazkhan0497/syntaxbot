import { embed, slash, respond, respondError, safeExecute } from './util.js';
import { config } from '../lib/config.js';
import { getAfk, setAfk } from '../lib/afk.js';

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
    const previous = getAfk(interaction.guildId, interaction.user.id);
    const note = setAfk(interaction.guildId, interaction.user.id, reason);
    await respond(interaction, {
      embeds: [embed({
        title: previous ? '🌙 AFK note updated' : '🌙 You’re now AFK',
        description: [
          `> ${note.reason}`,
          '',
          'Anyone who pings you gets this note back, and it clears quietly the moment you next speak.',
        ].join('\n'),
        fields: [
          { name: 'Set', value: `<t:${note.createdAt}:R>`, inline: true },
          { name: 'Clears', value: 'Your next message', inline: true },
          { name: 'Private', value: 'Only shown on pings', inline: true },
        ],
        footer: 'Change it any time with /afk',
        color: config.colors.brand,
      })],
      ephemeral: true,
    });
  });
}
