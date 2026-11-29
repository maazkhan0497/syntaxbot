import { ChannelType, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import {
  VERIFY_DEFAULTS, getVerifySettings, updateVerifySettings, verifyPayload, verifyColor,
} from '../lib/verify.js';

function summary(settings) {
  return [
    `Role granted: ${settings.role_id ? `<@&${settings.role_id}>` : 'not set'}`,
    `Channel: ${settings.channel_id ? `<#${settings.channel_id}>` : 'not posted yet'}`,
    `Title: ${settings.title}`,
    `Button: ${settings.button_label}`,
    `Colour: ${settings.color}`,
  ].join('\n');
}

export const data = slash('verify', 'Post or edit the server verification message')
  .addRoleOption((o) => o.setName('role').setDescription('Role granted after the member clicks verify'))
  .addChannelOption((o) => o.setName('channel').setDescription('Channel that holds the verification message').addChannelTypes(ChannelType.GuildText))
  .addStringOption((o) => o.setName('title').setDescription('Embed title').setMaxLength(256))
  .addStringOption((o) => o.setName('description').setDescription('Embed text — the message members read').setMaxLength(4000))
  .addStringOption((o) => o.setName('button').setDescription('Button label, e.g. Update my roles').setMaxLength(80))
  .addStringOption((o) => o.setName('color').setDescription('Embed colour as a hex code, e.g. #5865f2').setMinLength(6).setMaxLength(7))
  .addBooleanOption((o) => o.setName('reset').setDescription('Restore the default wording, colour and button label'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
      await respond(interaction, { content: 'You need Manage Server permission to set up verification.', ephemeral: true });
      return;
    }

    const current = getVerifySettings(interaction.guildId);
    const role = interaction.options.getRole('role');
    const channel = interaction.options.getChannel('channel');
    const title = interaction.options.getString('title');
    const description = interaction.options.getString('description');
    const button = interaction.options.getString('button');
    const color = interaction.options.getString('color');
    const reset = interaction.options.getBoolean('reset');

    const patch = {};
    if (role) patch.role_id = role.id;
    if (channel) patch.channel_id = channel.id;
    if (title !== null) patch.title = title.trim();
    if (description !== null) patch.description = description;
    if (button !== null) patch.button_label = button.trim();
    if (reset) {
      patch.title = VERIFY_DEFAULTS.title;
      patch.description = VERIFY_DEFAULTS.description;
      patch.button_label = VERIFY_DEFAULTS.button_label;
      patch.color = VERIFY_DEFAULTS.color;
    }
    if (color) {
      if (!/^#?[0-9a-f]{6}$/i.test(color)) {
        await respond(interaction, { content: 'Colour must be a hex code such as `#5865f2`.', ephemeral: true });
        return;
      }
      patch.color = color.startsWith('#') ? color.toLowerCase() : `#${color.toLowerCase()}`;
    }

    let settings = Object.keys(patch).length ? updateVerifySettings(interaction.guildId, patch) : current;
    const roleId = settings.role_id;
    if (!roleId) {
      await respond(interaction, { content: 'Pick the role members should receive with the `role` option first.', ephemeral: true });
      return;
    }

    const guild = interaction.guild;
    const targetRole = await guild.roles.fetch(roleId).catch(() => null);
    const me = guild.members.me;
    if (!targetRole || targetRole.id === guild.id || targetRole.managed || !me?.permissions.has(PermissionsBitField.Flags.ManageRoles) || me.roles.highest.comparePositionTo(targetRole) <= 0) {
      await respond(interaction, { content: 'I cannot assign that role. Give me Manage Roles and move my highest role above the verification role.', ephemeral: true });
      return;
    }

    const targetChannel = channel || (settings.channel_id ? await guild.channels.fetch(settings.channel_id).catch(() => null) : null) || interaction.channel;
    if (!targetChannel?.isTextBased() || !targetChannel.permissionsFor(me)?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks])) {
      await respond(interaction, { content: 'I need permission to view, send messages, and embed links in that channel.', ephemeral: true });
      return;
    }

    // Re-running the command edits the message that is already posted, which is
    // what makes the wording and button label editable without reposting.
    let edited = false;
    if (settings.message_id && settings.channel_id === targetChannel.id) {
      const existing = await targetChannel.messages.fetch(settings.message_id).catch(() => null);
      if (existing && existing.author.id === interaction.client.user.id) {
        await existing.edit(verifyPayload(interaction.guildId, settings));
        edited = true;
      }
    }
    if (!edited) {
      const sent = await targetChannel.send(verifyPayload(interaction.guildId, settings));
      settings = updateVerifySettings(interaction.guildId, { channel_id: targetChannel.id, message_id: sent.id });
    }

    await respond(interaction, {
      embeds: [embed({
        title: edited ? 'Verification message updated' : 'Verification message posted',
        description: `${summary(settings)}\n\nRun \`/verify\` again with a new \`title\`, \`description\`, \`button\` or \`color\` to edit the same message.`,
        color: verifyColor(settings.color),
        footer: edited ? 'The posted message was edited in place' : `Posted in ${targetChannel.name}`,
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
