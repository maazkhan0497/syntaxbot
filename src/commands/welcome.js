import { ChannelType, EmbedBuilder, PermissionsBitField, SlashCommandBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { deleteWelcomeSettings, getWelcomeSettings, saveWelcomeSettings } from '../lib/store.js';

const DEFAULT_TITLE = 'Welcome to {server}!';
const DEFAULT_DESCRIPTION = 'Hello {user}, welcome to **{server}**! We now have **{memberCount}** members.\n\nAccount age: {accountAge}\nJoined: {joinedAt}\n\nWe hope you enjoy your time here!';

export const data = slash('welcome', 'Set up a welcome embed for new members')
  .addSubcommand((s) => s.setName('setup').setDescription('Post a welcome embed for every new member')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel for welcome messages').setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addStringOption((o) => o.setName('title').setDescription('Supports {server} and {user}').setMaxLength(256))
    .addStringOption((o) => o.setName('message').setDescription('Supports {user}, {server}, {memberCount}, {accountAge}, {joinedAt}').setMaxLength(3500)))
  .addSubcommand((s) => s.setName('test').setDescription('Preview your saved welcome embed privately'))
  .addSubcommand((s) => s.setName('disable').setDescription('Stop automatic welcome embeds'));

export function renderWelcomeEmbed(member, settings, timestamp = Date.now()) {
  const ageDays = Math.max(0, Math.floor((timestamp - member.user.createdTimestamp) / 86400000));
  const age = ageDays >= 365 ? `${Math.floor(ageDays / 365)} years` : ageDays >= 30 ? `${Math.floor(ageDays / 30)} months` : `${ageDays} days`;
  const joined = member.joinedTimestamp || timestamp;
  const replace = (text) => text
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{memberCount}', String(member.guild.memberCount))
    .replaceAll('{accountAge}', age)
    .replaceAll('{joinedAt}', `<t:${Math.floor(joined / 1000)}:R>`);
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(replace(settings.title).slice(0, 256))
    .setDescription(replace(settings.description).slice(0, 4096))
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .setFooter({ text: `${member.guild.name} · ${new Date(timestamp).toISOString()}` });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
      await respond(interaction, { content: 'You need Manage Server permission to configure welcome messages.', ephemeral: true }); return;
    }
    const subcommand = interaction.options.getSubcommand();
    if (subcommand === 'disable') {
      deleteWelcomeSettings(interaction.guildId);
      await respond(interaction, { content: 'Automatic welcome embeds are disabled.', ephemeral: true }); return;
    }
    if (subcommand === 'test') {
      const settings = getWelcomeSettings(interaction.guildId);
      if (!settings) {
        await respond(interaction, { content: 'Set up welcome embeds first with `/welcome setup`.', ephemeral: true }); return;
      }
      await respond(interaction, { content: `Private preview of the welcome embed configured for <#${settings.channel_id}>:`, embeds: [renderWelcomeEmbed(interaction.member, settings)], ephemeral: true });
      return;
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
