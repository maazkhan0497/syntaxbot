import { PermissionsBitField } from 'discord.js';
import { slash, respond, respondError, safeExecute, embed } from './util.js';
import {
  auditReason, botPermissionIssue, dmTarget, hierarchyIssue, resolveMember,
} from '../lib/moderation.js';
import { recordModerationAction } from '../lib/store.js';

export const data = slash('kick', 'Kick a member from the server')
  .setDefaultMemberPermissions(PermissionsBitField.Flags.KickMembers)
  .addUserOption((option) => option.setName('member').setDescription('Member to kick').setRequired(true))
  .addStringOption((option) => option
    .setName('reason')
    .setDescription('Why they are being kicked')
    .setMaxLength(500));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Kicks only work inside a server.');
      return;
    }
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.KickMembers)) {
      await respondError(interaction, 'You need **Kick Members** to kick a member.');
      return;
    }

    const { user, member } = await resolveMember(interaction);
    if (!member) {
      await respondError(interaction, 'That member is not in this server.');
      return;
    }

    const issue = hierarchyIssue(interaction.guild, interaction.member, member, interaction.guild.members.me)
      || botPermissionIssue(interaction.guild, PermissionsBitField.Flags.KickMembers, 'Kick Members');
    if (issue) {
      await respondError(interaction, issue);
      return;
    }

    const reason = interaction.options.getString('reason')?.trim() || 'No reason provided';
    const delivered = await dmTarget(member, {
      guild: interaction.guild,
      title: `Kicked from ${interaction.guild.name}`,
      description: `You were kicked from **${interaction.guild.name}**.\nReason: **${reason}**`,
    });

    try {
      await member.kick(auditReason(reason));
    } catch (error) {
      await respondError(interaction, `Discord rejected the kick: ${error.message}`);
      return;
    }

    recordModerationAction({
      guildId: interaction.guildId,
      userId: user.id,
      moderatorId: interaction.user.id,
      action: 'kicked',
    });

    await respond(interaction, {
      embeds: [embed({
        title: 'Member kicked',
        description: `${user} was kicked by ${interaction.user}.`,
        color: 0xed4245,
        fields: [
          { name: 'Reason', value: reason.slice(0, 1_024), inline: false },
          { name: 'DM', value: delivered ? 'Delivered' : 'Could not deliver', inline: true },
        ],
      })],
      ephemeral: true,
    });
  });
}
