import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType } from 'discord.js';
import { slash, respond, safeExecute, canManageGuild, embed } from './util.js';
import { config } from '../lib/config.js';
import { getStaffSettings } from '../lib/staff.js';
import {
  HONEYPOT_ACTIONS,
  HONEYPOT_ACTION_LABELS,
  HONEYPOT_IMAGE,
  ensureHoneypotChannel,
  getHoneypotSettings,
  honeypotImage,
  honeypotStats,
  updateHoneypotSettings,
} from '../lib/honeypot.js';

export const data = slash('honeypot', 'Arm a trap channel that punishes anyone who posts in it')
  .addSubcommand((s) =>
    s
      .setName('setup')
      .setDescription('Create or arm the trap channel and choose the punishment')
      .addChannelOption((o) =>
        o
          .setName('channel')
          .setDescription('Existing channel to turn into the trap (default: create one)')
          .addChannelTypes(ChannelType.GuildText),
      )
      .addStringOption((o) =>
        o
          .setName('action')
          .setDescription('What happens to anyone who posts there (default: timeout)')
          .addChoices(...HONEYPOT_ACTIONS.map((value) => ({ name: HONEYPOT_ACTION_LABELS[value], value }))),
      )
      .addIntegerOption((o) =>
        o.setName('duration').setDescription('Timeout length in minutes (default 60)').setMinValue(1).setMaxValue(40320),
      )
      .addChannelOption((o) =>
        o
          .setName('log_channel')
          .setDescription('Where catches are posted (default: the staff log channel)')
          .addChannelTypes(ChannelType.GuildText),
      ),
  )
  .addSubcommand((s) => s.setName('status').setDescription('Show the trap channel, the punishment and recent catches'))
  .addSubcommand((s) => s.setName('off').setDescription('Disarm the trap but keep every setting'));

function punishmentLabel(settings) {
  const label = HONEYPOT_ACTION_LABELS[settings.action] || settings.action;
  return settings.action === 'timeout' ? `${label} · ${settings.duration_minutes} min` : label;
}

function headerImage(embedBuilder) {
  const image = honeypotImage();
  if (!image) return { embed: embedBuilder, files: [] };
  return { embed: embedBuilder.setImage(`attachment://${HONEYPOT_IMAGE}`), files: [image] };
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to set up a honeypot.', ephemeral: true });
      return;
    }

    const guildId = interaction.guildId;
    const sub = interaction.options.getSubcommand();
    const existing = getHoneypotSettings(guildId);

    if (sub === 'off') {
      const saved = updateHoneypotSettings(guildId, { enabled: 0 });
      await respond(interaction, {
        content: saved.channel_id
          ? `🍯 Honeypot disarmed. <#${saved.channel_id}> is still there, but nobody is caught in it now.`
          : 'No honeypot was armed.',
        ephemeral: true,
      });
      return;
    }

    if (sub === 'status') {
      if (!existing.channel_id) {
        await respond(interaction, { content: 'No honeypot yet. Run `/honeypot setup` to create one.', ephemeral: true });
        return;
      }
      const stats = honeypotStats(guildId);
      const lines = stats.recent.length
        ? stats.recent.map((event) => `<t:${event.created_at}:R> · <@${event.user_id}> · ${HONEYPOT_ACTION_LABELS[event.action] || event.action} · ${event.outcome}`)
        : ['Nobody has been caught yet.'];
      const card = embed({
        title: '🍯 Honeypot status',
        description: [
          `**${existing.enabled ? '🟢 Armed' : '🔴 Disarmed'}**`,
          `Trap channel: <#${existing.channel_id}>`,
          `Punishment: **${punishmentLabel(existing)}**`,
          `Log channel: ${existing.log_channel_id ? `<#${existing.log_channel_id}>` : 'not set — catches are only counted'}`,
          '',
          `Catches: **${stats.count}** in the last ${stats.days} days · **${stats.total}** all time`,
          '',
          '**Recent catches**',
          ...lines,
        ].join('\n'),
        color: existing.enabled ? config.colors.success : config.colors.muted,
        footer: 'Staff, the server owner and bot owners are never caught',
      });
      await respond(interaction, { embeds: [card], ephemeral: true, allowedMentions: { parse: [] } });
      return;
    }

    // setup
    const optionChannel = interaction.options.getChannel('channel');
    const action = interaction.options.getString('action');
    const duration = interaction.options.getInteger('duration');
    const logChannel = interaction.options.getChannel('log_channel');

    const { channel, created } = await ensureHoneypotChannel(interaction.guild, {
      channelId: optionChannel?.id || null,
      reason: `Honeypot set up by ${interaction.user.tag || interaction.user.username || interaction.user.id}`,
    });

    const patch = { channel_id: channel.id, enabled: 1 };
    if (action) patch.action = action;
    if (duration !== null) patch.duration_minutes = duration;
    if (logChannel) patch.log_channel_id = logChannel.id;
    else if (!existing.log_channel_id) {
      const staffLog = getStaffSettings(guildId)?.log_channel_id;
      if (staffLog) patch.log_channel_id = staffLog;
    }
    const saved = updateHoneypotSettings(guildId, patch);
    saved.guild_id = guildId;

    const stats = honeypotStats(guildId);

    // Post a warning message in the trap channel, like the Honeypot bot does.
    const warnImage = honeypotImage();
    const warnEmbed = embed({
      title: '🍯 Honeypot',
      description: [
        '## DO NOT SEND MESSAGES IN THIS CHANNEL',
        '',
        'This channel is used to catch spam bots. Any messages sent here will result in **' + (HONEYPOT_ACTION_LABELS[saved.action] || saved.action) + '**.',
        '',
        "Don't send messages in this channel.",
        `Kicks: ${stats.total}`,
      ].join('\n'),
      color: config.colors.danger,
      footer: 'Staff, the server owner and bot owners are never caught',
      image: warnImage ? `attachment://${HONEYPOT_IMAGE}` : null,
    });
    const trapRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('honeypot:trap')
        .setLabel('🍯 Show honeypot')
        .setStyle(ButtonStyle.Primary),
    );
    if (channel?.send) {
      await channel
        .send({ embeds: [warnEmbed], components: [trapRow], files: warnImage ? [warnImage] : [], allowedMentions: { parse: [] } })
        .catch(() => {});
    }

    const { embed: card, files } = headerImage(
      embed({
        title: '🍯 Honeypot armed',
        description: [
          `${created ? 'Created' : 'Armed'} <#${saved.channel_id}> as the trap channel.`,
          'It stays visible to @everyone and looks like ordinary chat, so bots, self-bots and compromised accounts walk straight into it.',
          "Don't send messages in this channel.",
          'Anyone who posts there has the message deleted and the punishment applied; staff, the server owner and bot owners are never caught.',
        ].join('\n\n'),
        color: config.colors.success,
        fields: [
          { name: 'Punishment', value: punishmentLabel(saved), inline: true },
          { name: 'Log channel', value: saved.log_channel_id ? `<#${saved.log_channel_id}>` : 'not set', inline: true },
          { name: 'Kicks', value: String(stats.total), inline: true },
        ],
        footer: '/honeypot status for catches · /honeypot off to disarm',
      }),
    );
    await respond(interaction, { embeds: [card], files, ephemeral: true, allowedMentions: { parse: [] } });
  });
}