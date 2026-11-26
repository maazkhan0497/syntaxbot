import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionsBitField,
  SlashCommandBuilder,
} from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';

export const data = slash('verify', 'Post a same-server verification button')
  .addRoleOption((o) => o.setName('role').setDescription('Role granted after the member clicks verify').setRequired(true))
  .addChannelOption((o) => o.setName('channel').setDescription('Where to post the verification embed').addChannelTypes(ChannelType.GuildText));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
      await respond(interaction, { content: 'You need Manage Server permission to set up verification.', ephemeral: true });
      return;
    }
    const role = interaction.options.getRole('role', true);
    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const me = interaction.guild.members.me;
    if (role.id === interaction.guildId || role.managed || !me?.permissions.has(PermissionsBitField.Flags.ManageRoles) || me.roles.highest.comparePositionTo(role) <= 0) {
      await respond(interaction, { content: 'I cannot assign that role. Give me Manage Roles and move my highest role above the verification role.', ephemeral: true });
      return;
    }
    if (!channel?.isTextBased() || !channel.permissionsFor(me)?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks])) {
      await respond(interaction, { content: 'I need permission to view, send messages, and embed links in that channel.', ephemeral: true });
      return;
    }
    const customId = `verify:${interaction.guildId}:${role.id}`;
    await channel.send({
      embeds: [embed({
        title: 'Server verification',
        description: `Click the button below to receive <@&${role.id}> and access this server. This only verifies you in this server. It will never ask for your password, token, or external account access.`,
        footer: 'Verification is handled by this server’s bot.',
      })],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(customId).setLabel('Verify').setStyle(ButtonStyle.Success))],
      allowedMentions: { parse: [], roles: [] },
    });
    await respond(interaction, { content: `Verification posted in ${channel}.`, ephemeral: true });
  });
}
