import { PermissionsBitField } from 'discord.js';
import { slash, respond, respondError, safeExecute, embed } from './util.js';
import {
  auditReason, botPermissionIssue, dmTarget, hierarchyIssue, resolveMember,
} from '../lib/moderation.js';
import { recordModerationAction } from '../lib/store.js';

export const data = slash('ban', 'Ban a member and optionally clear their recent messages')
  .setDefaultMemberPermissions(PermissionsBitField.Flags.BanMembers)
  .addUserOption((option) => option.setName('member').setDescription('Member to ban').setRequired(true))
  .addStringOption((option) => option
    .setName('reason')
    .setDescription('Why they are being banned')
    .setMaxLength(500))
  .addIntegerOption((option) => option
    .setName('delete_days')
    .setDescription('Delete their messages from the last N days (0–7)')
    .setMinValue(0)
    .setMaxValue(7));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Bans only work inside a server.');
      return;
    }
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.BanMembers)) {
      await respondError(interaction, 'You need **Ban Members** to ban a member.');
      return;
    }

    const { user, member } = await resolveMember(interaction);
    if (!user) {
      await respondError(interaction, 'Choose a member to ban.');
      return;
    }
    if (String(user.id) === String(interaction.user.id)) {
      await respondError(interaction, 'You cannot ban yourself.');
      return;
    }
    if (String(user.id) === String(interaction.guild.ownerId)) {
      await respondError(interaction, 'You cannot ban the server owner.');
      return;
    }
    if (String(user.id) === String(interaction.guild.members.me?.id)) {
      await respondError(interaction, 'I cannot ban myself.');
      return;
    }

    const issue = (member
      ? hierarchyIssue(interaction.guild, interaction.member, member, interaction.guild.members.me)
      : null) || botPermissionIssue(interaction.guild, PermissionsBitField.Flags.BanMembers, 'Ban Members');
    if (issue) {
      await respondError(interaction, issue);
      return;
    }
    if (typeof interaction.guild.bans?.create !== 'function') {
      await respondError(interaction, 'Banning is not available in this server right now.');
      return;
    }

    const reason = interaction.options.getString('reason')?.trim() || 'No reason provided';
    const days = interaction.options.getInteger('delete_days') ?? 0;
    const delivered = member
      ? await dmTarget(member, {
        guild: interaction.guild,
        title: `Banned from ${interaction.guild.name}`,
        description: `You were banned from **${interaction.guild.name}**.\nReason: **${reason}**`,
      })
      : false;

    try {
      await interaction.guild.bans.create(user.id, {
        reason: auditReason(reason),
        deleteMessageSeconds: days * 86_400,
      });
    } catch (error) {
      await respondError(interaction, `Discord rejected the ban: ${error.message}`);
      return;
    }

    recordModerationAction({
      guildId: interaction.guildId,
      userId: user.id,
      moderatorId: interaction.user.id,
      action: 'banned',
    });

    await respond(interaction, {
      embeds: [embed({
        title: 'Member banned',
        description: `${user} was banned by ${interaction.user}.`,
        color: 0xed4245,
        fields: [
          { name: 'Reason', value: reason.slice(0, 1_024), inline: false },
          { name: 'Messages cleared', value: days ? `Last ${days} day${days === 1 ? '' : 's'}` : 'None', inline: true },
          { name: 'DM', value: member ? (delivered ? 'Delivered' : 'Could not deliver') : 'Not in server', inline: true },
        ],
      })],
      ephemeral: true,
    });
  });
}
