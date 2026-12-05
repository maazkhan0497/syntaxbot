/**
 * /syncperms — make every category and channel visible to @everyone except
 * the private areas (Logs, Staff Central, Applications and #jail).
 */
import { PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { isBotOwner } from '../lib/owners.js';
import { syncChannelVisibility } from '../lib/channel-visibility.js';

const FLAGS = PermissionsBitField.Flags;

export const data = slash('syncperms', 'Sync channel visibility: everything public except the private areas');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const allowed = isBotOwner(interaction.user.id)
      || Boolean(interaction.memberPermissions?.has?.(FLAGS.ManageChannels))
      || Boolean(interaction.memberPermissions?.has?.(FLAGS.Administrator));
    if (!allowed) {
      await respond(interaction, { content: 'You need Manage Channels to sync permissions.', ephemeral: true });
      return;
    }
    const result = await syncChannelVisibility(interaction.guild);
    const hidden = result.hiddenNames.length
      ? `\n🔒 Hidden from @everyone: ${result.hiddenNames.slice(0, 20).map((name) => `\`${name}\``).join(', ')}`
      : '\n🔒 Nothing matched Logs, Staff Central or Applications.';
    await respond(interaction, {
      embeds: [embed({
        title: 'Permissions synced',
        description: `✅ Checked **${result.checked}** categories and channels — **${result.updated}** updated, **${result.visible}** visible, **${result.hidden}** hidden, **${result.failed}** failed.${hidden}\nThe jail cell and the Jail role's denies were left untouched.`,
        footer: 'Private areas: Logs, Staff Central, Applications, #jail',
      })],
      allowedMentions: { parse: [] },
    });
  });
}
