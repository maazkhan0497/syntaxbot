import { PermissionsBitField } from 'discord.js';
import { slash, respond, respondError, safeExecute, embed } from './util.js';
import {
  addWarning, countWarnings, dmTarget, hierarchyIssue, listWarnings, resolveMember,
} from '../lib/moderation.js';

const canWarn = (interaction) => interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageMessages)
  || interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers);

export const data = slash('warn', 'Warn a member, or review warning history with history:true')
  .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageMessages)
  .addUserOption((option) => option
    .setName('member')
    .setDescription('Member to warn, or whose warnings to show (defaults to you)'))
  .addStringOption((option) => option
    .setName('reason')
    .setDescription('Why they are being warned')
    .setMaxLength(500))
  .addBooleanOption((option) => option
    .setName('history')
    .setDescription('Show warning history instead of issuing a warning'));

function historyEmbed(user, warnings, total, avatar) {
  const fields = warnings.map((warning, index) => ({
    name: `#${total - index} · <t:${warning.created_at}:d>`,
    value: `${String(warning.reason || 'No reason provided').slice(0, 300)}\nby <@${warning.moderator_id}>`,
  }));
  const shown = warnings.length < total ? `\nShowing the latest **${warnings.length}** of **${total}**.` : '';
  const builder = embed({
    title: `Warnings · ${user.username}`,
    description: total
      ? `${total} warning${total === 1 ? '' : 's'} on record.${shown}`
      : 'No warnings on record.',
    color: total ? 0xfee75c : 0x57f287,
    fields,
    footer: 'Use /warn with a reason to add a warning.',
  });
  if (avatar) builder.setThumbnail(avatar);
  return builder;
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Warnings only work inside a server.');
      return;
    }

    const user = interaction.options.getUser('member');
    const showHistory = interaction.options.getBoolean('history') ?? false;
    const reasonInput = interaction.options.getString('reason')?.trim();

    if (!showHistory && !user && reasonInput) {
      await respondError(interaction, 'Choose a member to warn, or use history:true to view warnings.');
      return;
    }

    if (showHistory || !user) {
      const target = user || interaction.user;
      if (target.id !== interaction.user.id && !canWarn(interaction)) {
        await respondError(interaction, 'You need **Manage Messages** or **Moderate Members** to view another member’s warnings.');
        return;
      }
      const total = countWarnings(interaction.guildId, target.id);
      const warnings = listWarnings(interaction.guildId, target.id, 10);
      await respond(interaction, {
        embeds: [historyEmbed(target, warnings, total, target.displayAvatarURL?.())],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (!canWarn(interaction)) {
      await respondError(interaction, 'You need **Manage Messages** or **Moderate Members** to warn a member.');
      return;
    }
    const reason = reasonInput || 'No reason provided';

    const { member } = await resolveMember(interaction);
    if (!member) {
      await respondError(interaction, 'That member is not in this server.');
      return;
    }
    if (member.user?.bot) {
      await respondError(interaction, 'Bots cannot be warned.');
      return;
    }

    const issue = hierarchyIssue(interaction.guild, interaction.member, member, interaction.guild.members.me);
    if (issue) {
      await respondError(interaction, issue);
      return;
    }

    const total = addWarning({
      guildId: interaction.guildId,
      userId: user.id,
      moderatorId: interaction.user.id,
      reason,
    });
    const delivered = await dmTarget(member, {
      guild: interaction.guild,
      title: `Warning from ${interaction.guild.name}`,
      description: `You received a warning${reason ? ` for: **${reason}**` : ''}.\nThis is warning **#${total}**.`,
      color: 0xfee75c,
    });

    await respond(interaction, {
      embeds: [embed({
        title: 'Member warned',
        description: `${user} was warned by ${interaction.user}.`,
        color: 0xfee75c,
        fields: [
          { name: 'Reason', value: String(reason).slice(0, 1_024), inline: false },
          { name: 'Total warnings', value: String(total), inline: true },
          { name: 'DM', value: delivered ? 'Delivered' : 'Could not deliver', inline: true },
        ],
      })],
      ephemeral: true,
    });
  });
}
