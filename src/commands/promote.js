import { ChannelType, MessageFlags, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import {
  getStaffSettings, listStaffRanks, previousRanksFor, promoteMember, roleAssignError,
} from '../lib/staff.js';

export const data = slash('promote', 'Promote a staff member, move their roles and post the announcement')
  .addUserOption((o) => o.setName('member').setDescription('Staff member to promote').setRequired(true))
  .addRoleOption((o) => o.setName('rank').setDescription('New rank role').setRequired(true))
  .addRoleOption((o) => o.setName('previous').setDescription('Previous rank role (auto-detected from /staff rank)'))
  .addStringOption((o) => o.setName('reason').setDescription('Why they are being promoted').setMaxLength(500))
  .addChannelOption((o) => o.setName('channel').setDescription('Where to post the announcement')
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
  .addBooleanOption((o) => o.setName('announce').setDescription('Post the announcement (default comes from /staff config)'))
  .addBooleanOption((o) => o.setName('ping').setDescription('Ping the member in the announcement'))
  .addBooleanOption((o) => o.setName('remove_previous').setDescription('Remove their previous staff rank roles (default yes)'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageRoles)) {
      await respond(interaction, { content: 'You need the Manage Roles permission to promote staff.', ephemeral: true });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const targetUser = interaction.options.getUser('member', true);
    const rankRole = interaction.options.getRole('rank', true);
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
      await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
      return;
    }
    if (member.user.bot) {
      await respond(interaction, { content: 'Bots cannot hold staff ranks.', ephemeral: true });
      return;
    }
    const cannotAssign = roleAssignError(interaction.guild, rankRole);
    if (cannotAssign) {
      await respond(interaction, { content: cannotAssign, ephemeral: true });
      return;
    }

    const settings = getStaffSettings(interaction.guildId);
    const ranks = listStaffRanks(interaction.guildId);
    const previousOption = interaction.options.getRole('previous');
    const previousRanks = previousOption
      ? [previousOption]
      : previousRanksFor({ ranks, member, newRank: rankRole });
    const removePrevious = interaction.options.getBoolean('remove_previous') ?? true;
    const reason = interaction.options.getString('reason') || '';

    const result = await promoteMember({
      guild: interaction.guild,
      member,
      rankRole,
      previousRanks,
      reason,
      promotedBy: interaction.member,
      announce: interaction.options.getBoolean('announce') ?? Boolean(settings.announce_default),
      ping: interaction.options.getBoolean('ping') ?? Boolean(settings.ping_default),
      channel: interaction.options.getChannel('channel'),
      removePrevious,
      settings,
    });

    const lines = [`${member} was promoted to ${rankRole}.`];
    lines.push(`Previous rank: ${previousRanks.length ? previousRanks.map((role) => role.name).join(', ') : 'none'}`);
    if (removePrevious) {
      lines.push(`Removed: ${result.removed.length ? result.removed.map((role) => role.name).join(', ') : 'no other staff roles'}`);
    } else {
      lines.push('Previous staff roles were kept.');
    }
    lines.push(result.announced ? 'Announcement posted.' : 'Announcement not posted.');
    if (result.warning) lines.push(`⚠️ ${result.warning}`);
    for (const error of result.errors) lines.push(`⚠️ ${error}`);

    await respond(interaction, {
      embeds: [embed({
        title: 'Promotion applied',
        description: lines.join('\n'),
        color: result.errors.length ? config.colors.warn : config.colors.success,
        footer: `Promotion #${result.promotionId}`,
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
