/**
 * /channel lock|unlock|syncperms — stop or allow @everyone sending messages in
 * a channel, or sync every channel's visibility. Same permission overwrites as
 * the bare `lock` / `unlock` / `syncperms` triggers.
 */
import { PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { isBotOwner } from '../lib/owners.js';

const FLAGS = PermissionsBitField.Flags;

export const data = slash('channel', 'Lock or unlock a channel for @everyone')
  .addSubcommand((s) => s.setName('lock').setDescription('Stop members sending messages in a channel')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to lock (defaults to this one)')))
  .addSubcommand((s) => s.setName('unlock').setDescription('Allow members to send messages again in a channel')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to unlock (defaults to this one)')))
  .addSubcommand((s) => s.setName('syncperms').setDescription('Make everything public except the private areas'));

async function setLock(interaction, locked) {
  const allowed = isBotOwner(interaction.user.id)
    || Boolean(interaction.memberPermissions?.has?.(FLAGS.ManageChannels));
  if (!allowed) {
    await respond(interaction, { content: 'You need Manage Channels to lock or unlock channels.', ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel('channel') || interaction.channel;
  if (!channel?.permissionOverwrites?.edit) {
    await respond(interaction, { content: 'That channel cannot be locked.', ephemeral: true });
    return;
  }
  const me = interaction.guild?.members?.me;
  if (!me?.permissions?.has?.(FLAGS.ManageChannels)) {
    await respond(interaction, { content: 'I need the **Manage Channels** permission to lock or unlock a channel.', ephemeral: true });
    return;
  }
  try {
    await channel.permissionOverwrites.edit(
      interaction.guild.roles.everyone,
      { SendMessages: locked ? false : null },
      { reason: `${locked ? 'Locked' : 'Unlocked'} by ${interaction.user.tag}` },
    );
    await respond(interaction, {
      content: locked
        ? `🔒 ${channel} is now locked — members cannot send messages.`
        : `🔓 ${channel} is open for messages again.`,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    await respond(interaction, { content: `Could not ${locked ? 'lock' : 'unlock'}: ${error.message}`, ephemeral: true });
  }
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'syncperms') {
      const module = await import('./syncperms.js');
      await module.execute(interaction);
      return;
    }
    await setLock(interaction, sub === 'lock');
  });
}
