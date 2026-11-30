import { ChannelType, MessageFlags, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { demoteMember, getStaffSettings, roleAssignError } from '../lib/staff.js';

export const data = slash('demote', 'Demote a staff member, update their roles and post the announcement')
  .addUserOption((o) => o.setName('member').setDescription('Staff member to demote').setRequired(true))
  .addRoleOption((o) => o.setName('rank').setDescription('Current staff rank to remove').setRequired(true))
  .addRoleOption((o) => o.setName('new_rank').setDescription('Lower staff rank to give them (optional)'))
  .addStringOption((o) => o.setName('reason').setDescription('Why they are being demoted').setMaxLength(500))
  .addChannelOption((o) => o.setName('channel').setDescription('Where to post the announcement')
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
  .addBooleanOption((o) => o.setName('announce').setDescription('Post the announcement (default comes from /staff config)'))
  .addBooleanOption((o) => o.setName('ping').setDescription('Ping the member in the announcement'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageRoles)) {
      await respond(interaction, { content: 'You need the Manage Roles permission to demote staff.', ephemeral: true });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const targetUser = interaction.options.getUser('member', true);
    const rankRole = interaction.options.getRole('rank', true);
    const newRank = interaction.options.getRole('new_rank');
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
      await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
      return;
    }
    if (member.user.bot) {
      await respond(interaction, { content: 'Bots cannot hold staff ranks.', ephemeral: true });
      return;
    }
    if (newRank) {
      if (newRank.id === rankRole.id) {
        await respond(interaction, { content: 'The new rank must be different from the rank being removed.', ephemeral: true });
        return;
      }
      const cannotAssign = roleAssignError(interaction.guild, newRank);
      if (cannotAssign) {
        await respond(interaction, { content: cannotAssign, ephemeral: true });
        return;
      }
    }
    if (!member.roles.cache.has(rankRole.id)) {
      await respond(interaction, {
        content: `${member} does not currently hold ${rankRole.name}, so there is nothing to demote.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const settings = getStaffSettings(interaction.guildId);
    let result;
    try {
      result = await demoteMember({
        guild: interaction.guild,
        member,
        rankRole,
        newRank,
        reason: interaction.options.getString('reason') || '',
        demotedBy: interaction.member,
        announce: interaction.options.getBoolean('announce') ?? Boolean(settings.announce_default),
        ping: interaction.options.getBoolean('ping') ?? Boolean(settings.ping_default),
        channel: interaction.options.getChannel('channel'),
        settings,
      });
    } catch (error) {
      await respond(interaction, { content: error.message, ephemeral: true });
      return;
    }

    const lines = [
      `${member} was demoted from ${rankRole.name}.`,
      `New rank: ${newRank ? newRank.toString() : 'no staff rank'}`,
      result.announced ? 'Announcement posted.' : 'Announcement not posted.',
    ];
    if (result.warning) lines.push(`⚠️ ${result.warning}`);
    for (const error of result.errors) lines.push(`⚠️ ${error}`);

    await respond(interaction, {
      embeds: [embed({
        title: 'Demotion applied',
        description: lines.join('\n'),
        color: result.errors.length ? config.colors.warn : config.colors.danger,
        footer: `Demotion #${result.demotionId}`,
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
