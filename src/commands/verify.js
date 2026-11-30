import { ChannelType, EmbedBuilder, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import {
  VERIFY_DEFAULTS, getVerifySettings, updateVerifySettings, verifyPayload, verifyColor,
} from '../lib/verify.js';
import { applyVerificationGate, verifiedRoleFor } from '../lib/verification.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';

const log = logger.child('verify');

const STAGE_LABELS = {
  roles: 'Creating the Verified and Unverified roles',
  channel: 'Preparing the verification channel',
  categories: 'Locking categories',
  channels: 'Locking channels',
  message: 'Posting the verification message',
  members: 'Giving current members the Verified role',
  done: 'Finishing up',
};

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
  .addBooleanOption((o) => o.setName('setup').setDescription('Set up the whole gate: roles, every channel lock and current members'))
  .addRoleOption((o) => o.setName('unverified_role').setDescription('Existing role to use for new, unverified members (created if omitted)'))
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
    const setup = interaction.options.getBoolean('setup');
    const unverifiedOption = interaction.options.getRole('unverified_role');

    if (setup) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const progress = new EmbedBuilder()
        .setColor(verifyColor(current.color))
        .setTitle('🔐 Setting up verification…')
        .setDescription('Starting…')
        .setTimestamp();
      let lastUpdate = 0;
      const onProgress = ({ stage, report, done, total, name }) => {
        const label = STAGE_LABELS[stage] || stage;
        const bar = total
          ? '`' + '█'.repeat(Math.round((done / total) * 10)) + '░'.repeat(10 - Math.round((done / total) * 10)) + '` '
          : '';
        progress.setDescription([
          label,
          total ? `${bar}**${done}/${total}**${name ? ` · ${name}` : ''}` : '',
          '',
          `Channels configured: **${report.channels.edited}**`,
          `Members given Verified: **${report.members.added}**`,
        ].filter(Boolean).join('\n'));
        const now = Date.now();
        if (now - lastUpdate < 1200 && stage !== 'message' && stage !== 'done') return;
        lastUpdate = now;
        interaction.editReply({ embeds: [progress] }).catch(() => {});
      };

      try {
        const report = await applyVerificationGate(interaction.guild, {
          verifiedRole: role || null,
          unverifiedRole: unverifiedOption || null,
          channel: channel || null,
          onProgress,
        });
        const failed = report.categories.failed + report.channels.failed;
        const fields = [
          { name: 'Roles', value: `<@&${report.roles.verified}> (Verified${report.roles.createdVerified ? ', created' : ''})\n<@&${report.roles.unverified}> (Unverified${report.roles.createdUnverified ? ', created' : ''})`, inline: true },
          { name: 'Channel', value: `<#${report.channel.id}>`, inline: true },
          { name: 'Channels locked', value: `${report.channels.edited}/${report.channels.total} channels and ${report.categories.edited}/${report.categories.total} categories${report.channels.restricted ? `\n${report.channels.restricted} kept public by Discord, hidden with Unverified` : ''}${failed ? `\n⚠️ ${failed} failed` : ''}`, inline: true },
          { name: 'Current members', value: `${report.members.added} given Verified · ${report.members.already} already had it${report.members.failed ? `\n⚠️ ${report.members.failed} failed` : ''}`, inline: true },
          { name: 'Verification message', value: `${report.channel.messageAction === 'edited' ? 'Edited the existing message' : 'Posted'} in <#${report.channel.id}>`, inline: true },
        ];
        if (report.warnings.length) {
          fields.push({ name: 'Warnings', value: report.warnings.slice(0, 5).join('\n').slice(0, 1000) });
        }
        await interaction.editReply({
          embeds: [embed({
            title: '✅ Verification gate is live',
            description: 'New members now see only the verification channel until they click **✅ Verify**.',
            fields,
            color: config.colors.success || config.colors.brand,
            footer: 'Re-run /verify setup to check or repair the gate',
          })],
        }).catch(() => {});
      } catch (error) {
        log.error('verification gate setup failed', error);
        await interaction.editReply({
          embeds: [embed({ title: '❌ Setup failed', description: String(error.message || 'Discord rejected the request.').slice(0, 2000), color: config.colors.danger || config.colors.muted })],
        }).catch(() => {});
      }
      return;
    }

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
    const guild = interaction.guild;
    const roleId = settings.role_id || verifiedRoleFor(guild, settings)?.id;
    if (!roleId) {
      await respond(interaction, { content: 'Pick the role members should receive with the `role` option first, or run `/verify setup:true`.', ephemeral: true });
      return;
    }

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
