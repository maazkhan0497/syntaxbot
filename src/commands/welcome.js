import { ChannelType, EmbedBuilder, PermissionsBitField, SlashCommandBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { deleteWelcomeSettings, getWelcomeSettings, saveWelcomeSettings } from '../lib/store.js';

const DEFAULT_TITLE = 'Welcome to {server}!';
const DEFAULT_DESCRIPTION = 'Hello {user}, welcome to **{server}**! We hope you enjoy your time here!';

export const data = slash('welcome', 'Set up a welcome embed for new members')
  .addSubcommand((s) => s.setName('setup').setDescription('Post a welcome embed for every new member')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel for welcome messages').setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addStringOption((o) => o.setName('title').setDescription('Supports {server} and {user}').setMaxLength(256))
    .addStringOption((o) => o.setName('message').setDescription('Supports {user}/{mention}, {server}, {memberCount}/{member_count}, etc.').setMaxLength(3500))
    .addStringOption((o) => o.setName('banner').setDescription('Optional HTTPS banner image URL').setMaxLength(500)))
  .addSubcommand((s) => s.setName('test').setDescription('Preview your saved welcome embed')
    .addBooleanOption((o) => o.setName('public').setDescription('Show the preview to everyone in this channel')))
  .addSubcommand((s) => s.setName('disable').setDescription('Stop automatic welcome embeds'));

function welcomeColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim());
  return match ? parseInt(match[1], 16) : 0x5865f2;
}

export function renderWelcomeEmbed(member, settings, timestamp = Date.now(), inviter = null, inviteCount = null, vanityUrl = null) {
  const ageDays = Math.max(0, Math.floor((timestamp - member.user.createdTimestamp) / 86400000));
  const years = Math.floor(ageDays / 365);
  const months = Math.floor((ageDays % 365) / 30);
  const age = years ? `${years} year${years === 1 ? '' : 's'}${months ? `, ${months} month${months === 1 ? '' : 's'}` : ''}`
    : ageDays >= 30 ? `${months} month${months === 1 ? '' : 's'}` : `${ageDays} day${ageDays === 1 ? '' : 's'}`;
  const joined = member.joinedTimestamp || timestamp;
  const replace = (text) => text
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{mention}', `<@${member.id}>`)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{memberCount}', String(member.guild.memberCount))
    .replaceAll('{member_count}', String(member.guild.memberCount))
    .replaceAll('{accountAge}', age)
    .replaceAll('{joinedAt}', `<t:${Math.floor(joined / 1000)}:R> · <t:${Math.floor(joined / 1000)}:f>`)
    .replaceAll('{invitedBy}', inviter ? `<@${inviter.id}>` : vanityUrl ? `[${vanityUrl.replace('https://', '')}](${vanityUrl})` : '\u200b');
  const inviteLine = vanityUrl && !inviter
    ? `🔗 [${vanityUrl.replace('https://', '')}](${vanityUrl}) · **vanity link**`
    : inviter
      ? `<@${inviter.id}>${Number.isFinite(inviteCount) ? ` · **${inviteCount}** ${inviteCount === 1 ? 'invite' : 'invites'}` : ''}`
      : '\u200b';
  const builder = new EmbedBuilder()
    .setColor(welcomeColor(settings.color))
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }));
  if (settings.layout === 'message') {
    // Message layout: the saved message is the whole embed. No title, detail fields or footer.
    builder.setDescription(replace(settings.description).slice(0, 4096));
  } else {
    builder
      .setTitle(replace(settings.title).slice(0, 256))
      .setDescription(replace(settings.description).slice(0, 4096))
      .addFields(
        { name: '📊 Members', value: `We now have **${member.guild.memberCount}** members`, inline: false },
        { name: '🎟️ Invited by', value: inviteLine, inline: true },
        { name: '🟢 Account age', value: age, inline: true },
        { name: '⏱️ Joined at', value: `<t:${Math.floor(joined / 1000)}:R>\n<t:${Math.floor(joined / 1000)}:f>`, inline: false },
      )
      .setFooter({ text: `${member.guild.name} · ${new Date(timestamp).toISOString()}` });
  }
  if (settings.banner_url) builder.setImage(settings.banner_url);
  return builder;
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
      const isPublic = interaction.options.getBoolean('public') || false;
      await respond(interaction, {
        content: `${isPublic ? 'Public' : 'Private'} preview for <#${settings.channel_id}>. The inviter field is blank in a test preview; real joins show the inviter and their total invites, or the guild's vanity link when the member used it.`,
        embeds: [renderWelcomeEmbed(interaction.member, settings)],
        ephemeral: !isPublic,
        allowedMentions: { parse: [] },
      });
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
    const bannerUrl = interaction.options.getString('banner');
    if (bannerUrl) {
      try { if (new URL(bannerUrl).protocol !== 'https:') throw new Error('https required'); }
      catch { await respond(interaction, { content: 'Banner must be a valid HTTPS image URL.', ephemeral: true }); return; }
    }
    saveWelcomeSettings({ guildId: interaction.guildId, channelId: channel.id, title, description, bannerUrl });
    await respond(interaction, { content: `Welcome embeds will be posted in ${channel}. They include member count, the inviter and their total invites when identifiable, or the vanity link for vanity joins, account age, join time, and avatar${bannerUrl ? ' plus the banner image' : ''}. Placeholders: {user}/{mention}, {server}, {memberCount}/{member_count}, {accountAge}, {joinedAt}, {invitedBy}.`, ephemeral: true });
  });
}
