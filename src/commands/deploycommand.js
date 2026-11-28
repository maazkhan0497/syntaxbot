/**
 * `/deploy` — re-register the slash-command payload without restarting the bot.
 *
 * Kept in its own file because `deploy.js` is the command-line registration
 * script and is excluded from the loader. The owner gate lives in
 * `lib/owners.js` (the owner-only command list), so this command only runs for
 * bot owners unless an owner removes it from that list in the owner panel.
 */
import { MessageFlags } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { config, isPrivateMode } from '../lib/config.js';

export const data = slash('deploy', 'Re-register the slash commands (bot owner only)');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    // Imported lazily: the loader imports every command file, so a static
    // import of ./index.js would be circular.
    const { commandPayload, refreshCommandPayload } = await import('./index.js');
    const { applyCommandRenames } = await import('../lib/command-names.js');
    applyCommandRenames();
    refreshCommandPayload();
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const scope = [`this server (${interaction.guild.name})`];
    await interaction.guild.commands.set(commandPayload);

    if (!isPrivateMode() && !config.devGuildId) {
      await interaction.client.application.commands.set(commandPayload);
      scope.push('globally');
    }

    await respond(interaction, {
      content: [
        `Registered **${commandPayload.length}** commands in ${scope.join(' and ')}.`,
        'Guild commands appear immediately; global commands can take up to an hour and Discord caches the list until you press Ctrl+R.',
      ].join('\n'),
    });
  });
}
