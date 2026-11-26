import { ChannelType, PermissionsBitField, SlashCommandBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { deleteWelcomeSettings, saveWelcomeSettings } from '../lib/store.js';

const DEFAULT_TITLE = 'Welcome to {server}!';
const DEFAULT_DESCRIPTION = 'Hello {user}, welcome to **{server}**! We now have **{memberCount}** members.\n\nAccount age: {accountAge}\nJoined: {joinedAt}\n\nWe hope you enjoy your time here!';

export const data = slash('welcome', 'Set up a welcome embed for new members')
  .addSubcommand((s) => s.setName('setup').setDescription('Post a welcome embed for every new member')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel for welcome messages').setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addStringOption((o) => o.setName('title').setDescription('Supports {server} and {user}').setMaxLength(256))
    .addStringOption((o) => o.setName('message').setDescription('Supports {user}, {server}, {memberCount}, {accountAge}, {joinedAt}').setMaxLength(3500)))
  .addSubcommand((s) => s.setName('disable').setDescription('Stop automatic welcome embeds'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
      await respond(interaction, { content: 'You need Manage Server permission to configure welcome messages.', ephemeral: true }); return;
    }
    if (interaction.options.getSubcommand() === 'disable') {
      deleteWelcomeSettings(interaction.guildId);
      await respond(interaction, { content: 'Automatic welcome embeds are disabled.', ephemeral: true }); return;
    }
    const channel = interaction.options.getChannel('channel', true);
    const me = interaction.guild.members.me;
    const permissions = channel.permissionsFor(me);
    if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks])) {
      await respond(interaction, { content: 'I need View Channel, Send Messages, and Embed Links in that channel.', ephemeral: true }); return;
    }
    const title = interaction.options.getString('title') || DEFAULT_TITLE;
    const description = interaction.options.getString('message') || DEFAULT_DESCRIPTION;
    saveWelcomeSettings({ guildId: interaction.guildId, channelId: channel.id, title, description });
    await respond(interaction, { content: `Welcome embeds will be posted in ${channel}. Placeholders: {user}, {server}, {memberCount}, {accountAge}, {joinedAt}.`, ephemeral: true });
  });
}
