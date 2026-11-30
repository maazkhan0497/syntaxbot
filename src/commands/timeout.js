import { PermissionsBitField } from 'discord.js';
import { slash, respond, respondError, safeExecute, embed } from './util.js';
import {
  auditReason, botPermissionIssue, dmTarget, formatDuration, hierarchyIssue, resolveMember,
} from '../lib/moderation.js';
import { recordModerationAction } from '../lib/store.js';

const DURATIONS = [
  ['60 seconds', 60],
  ['5 minutes', 5 * 60],
  ['10 minutes', 10 * 60],
  ['30 minutes', 30 * 60],
  ['1 hour', 60 * 60],
  ['6 hours', 6 * 60 * 60],
  ['1 day', 24 * 60 * 60],
  ['3 days', 3 * 24 * 60 * 60],
  ['7 days', 7 * 24 * 60 * 60],
  ['14 days', 14 * 24 * 60 * 60],
  ['28 days', 28 * 24 * 60 * 60],
];

export const data = slash('timeout', 'Time out a member so they cannot speak for a while')
  .setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers)
  .addUserOption((option) => option.setName('member').setDescription('Member to time out').setRequired(true))
  .addStringOption((option) => option
    .setName('duration')
    .setDescription('How long the timeout lasts')
    .setRequired(true)
    .addChoices(...DURATIONS.map(([name, seconds]) => ({ name, value: String(seconds) }))))
  .addStringOption((option) => option
    .setName('reason')
    .setDescription('Why they are being timed out')
    .setMaxLength(500));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Timeouts only work inside a server.');
      return;
    }
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
      await respondError(interaction, 'You need **Moderate Members** to time out a member.');
      return;
    }

    const seconds = Number(interaction.options.getString('duration', true));
    const duration = DURATIONS.find(([, value]) => value === seconds);
    if (!duration) {
      await respondError(interaction, 'Pick one of the listed timeout durations.');
      return;
    }

    const { user, member } = await resolveMember(interaction);
    if (!member) {
      await respondError(interaction, 'That member is not in this server.');
      return;
    }
    if (member.user?.bot) {
      await respondError(interaction, 'Bots cannot be timed out.');
      return;
    }

    const issue = hierarchyIssue(interaction.guild, interaction.member, member, interaction.guild.members.me)
      || botPermissionIssue(interaction.guild, PermissionsBitField.Flags.ModerateMembers, 'Moderate Members');
    if (issue) {
      await respondError(interaction, issue);
      return;
    }

    const reason = interaction.options.getString('reason')?.trim() || 'No reason provided';
    const delivered = await dmTarget(member, {
      guild: interaction.guild,
      title: `Timed out in ${interaction.guild.name}`,
      description: `You were timed out for **${formatDuration(seconds)}**.\nReason: **${reason}**`,
    });

    try {
      await member.timeout(seconds * 1_000, auditReason(reason));
    } catch (error) {
      await respondError(interaction, `Discord rejected the timeout: ${error.message}`);
      return;
    }

    recordModerationAction({
      guildId: interaction.guildId,
      userId: user.id,
      moderatorId: interaction.user.id,
      action: 'timed_out',
    });

    await respond(interaction, {
      embeds: [embed({
        title: 'Member timed out',
        description: `${user} is timed out for **${formatDuration(seconds)}**.`,
        color: 0xfee75c,
        fields: [
          { name: 'Reason', value: reason.slice(0, 1_024), inline: false },
          { name: 'DM', value: delivered ? 'Delivered' : 'Could not deliver', inline: true },
        ],
        footer: `Timeout ends <t:${Math.floor(Date.now() / 1000) + seconds}:R>`,
      })],
      ephemeral: true,
    });
  });
}
