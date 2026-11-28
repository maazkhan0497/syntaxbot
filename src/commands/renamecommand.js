/**
 * `/renamecommand` — bot owner only.
 *
 * Stores a name override and re-registers the slash payload immediately, so
 * any command can be renamed without a code change or restart. The handler
 * still resolves the registered name back to the canonical command.
 */
import { MessageFlags } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config, isPrivateMode } from '../lib/config.js';
import {
  canonicalCommandName, clearCommandRename, listCommandRenames, setCommandRename,
} from '../lib/command-names.js';
import { allowedGuildIds } from '../lib/guild-access.js';

export const data = slash('renamecommand', 'Rename any slash command (bot owner only)')
  .addStringOption((o) => o.setName('command').setDescription('Command to rename, e.g. values (current names also work)').setMinLength(1).setMaxLength(32))
  .addStringOption((o) => o.setName('new_name').setDescription('New name: lowercase letters, numbers, - or _ (1–32)').setMinLength(1).setMaxLength(32))
  .addBooleanOption((o) => o.setName('reset').setDescription('Restore the command’s original name'));

async function sync(client) {
  const { commandPayload, refreshCommandPayload } = await import('./index.js');
  refreshCommandPayload();
  const scope = [];
  if (isPrivateMode()) {
    const targets = new Set([...allowedGuildIds(), ...client.guilds.cache.keys()]);
    for (const id of targets) {
      const guild = client.guilds.cache.get(id);
      if (!guild) continue;
      await guild.commands.set(commandPayload).catch(() => {});
      scope.push(guild.name);
    }
  } else {
    await client.application.commands.set(commandPayload);
    scope.push('globally');
  }
  return { count: commandPayload.length, scope };
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const input = interaction.options.getString('command');
    const newName = interaction.options.getString('new_name');
    const reset = interaction.options.getBoolean('reset') || false;

    if (!input && !reset) {
      const { canonicalCommandNames } = await import('./index.js');
      const renamed = listCommandRenames(canonicalCommandNames).filter((entry) => entry.renamed);
      await respond(interaction, {
        embeds: [embed({
          title: 'Command names',
          description: renamed.length
            ? renamed.map((entry) => `\`/${entry.canonical}\` → \`/${entry.registered}\``).join('\n')
            : 'No commands are renamed. Use `/renamecommand command:<name> new_name:<name>` to rename one.',
          color: config.colors.brand,
          footer: 'Renames apply bot-wide and are saved in the database',
        })],
        ephemeral: true,
      });
      return;
    }

    if (reset && !input) {
      await respond(interaction, { content: 'Give the `command` you want to restore.', ephemeral: true });
      return;
    }

    const { canonicalCommandNames } = await import('./index.js');
    const canonical = canonicalCommandNames.has(input)
      ? input
      : canonicalCommandName(input);
    if (!canonicalCommandNames.has(canonical)) {
      await respond(interaction, { content: `\`/${input}\` is not one of my commands.`, ephemeral: true });
      return;
    }

    let message;
    if (reset) {
      const cleared = clearCommandRename(canonical);
      message = cleared
        ? `\`/${canonical}\` is back to its original name.`
        : `\`/${canonical}\` was not renamed.`;
    } else {
      if (!newName) {
        await respond(interaction, { content: 'Give a `new_name`, or set `reset:true` to restore the original.', ephemeral: true });
        return;
      }
      try {
        setCommandRename(canonical, newName, canonicalCommandNames);
      } catch (error) {
        await respond(interaction, { content: error.message, ephemeral: true });
        return;
      }
      message = `\`/${canonical}\` is now \`/${String(newName).trim().toLowerCase()}\`.`;
    }

    const { count, scope } = await sync(interaction.client);
    await respond(interaction, {
      embeds: [embed({
        title: reset ? 'Command name restored' : 'Command renamed',
        description: [
          message,
          '',
          `Registered **${count}** commands in ${scope.length ? scope.join(', ') : 'no servers yet'}.`,
          isPrivateMode() ? '' : 'Guild lists refresh instantly; global names can take up to an hour to show everywhere.',
        ].filter(Boolean).join('\n'),
        color: config.colors.success,
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
