import { slash, respond, safeExecute, canManageGuild } from './util.js';
import { serverInfoPayload } from '../lib/server-info.js';

export const data = slash('serverinfo', 'Post the server information panel with rules, roles and guidelines')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to post the panel in (needs Manage Server; defaults to here)'),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const payload = serverInfoPayload(interaction.guild);
    const target = interaction.options.getChannel('channel');

    if (!target) {
      await respond(interaction, payload);
      return;
    }
    if (!canManageGuild(interaction)) {
      await respond(interaction, {
        content: 'You need **Manage Server** to post the information panel in another channel.',
        ephemeral: true,
      });
      return;
    }

    const channel = await interaction.guild?.channels?.fetch?.(target.id).catch(() => null);
    const resolved = channel || interaction.guild?.channels?.cache?.get?.(target.id) || null;
    if (!resolved?.isTextBased?.() || typeof resolved.send !== 'function') {
      await respond(interaction, { content: 'I cannot post in that channel.', ephemeral: true });
      return;
    }

    try {
      await resolved.send(payload);
    } catch (error) {
      await respond(interaction, {
        content: `I could not post the panel there: ${error.message}`,
        ephemeral: true,
      });
      return;
    }
    await respond(interaction, { content: `Server information posted in <#${target.id}>.`, ephemeral: true });
  });
}
