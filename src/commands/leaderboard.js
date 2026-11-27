import { ChannelType, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import {
  METRIC_LABELS,
  PERIOD_LABELS,
  buildLeaderboardEmbed,
  getLeaderboardSettings,
  isValidTimeZone,
  leaderboardRange,
  leaderboardRows,
  updateLeaderboardSettings,
} from '../lib/leaderboards.js';
import { getXPSettings } from '../lib/xp.js';

const isManager = (interaction) => interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild);

const periodOption = (option, required = true) => option
  .setName('period')
  .setDescription('Weekly or monthly board')
  .setRequired(required)
  .addChoices({ name: 'Weekly', value: 'weekly' }, { name: 'Monthly', value: 'monthly' });

const metricOption = (option, required = true) => option
  .setName('metric')
  .setDescription('Levels (XP earned) or messages sent')
  .setRequired(required)
  .addChoices({ name: 'Levels', value: 'levels' }, { name: 'Messages', value: 'messages' });

const visibilityOption = (option, defaultValue) => option
  .setName('public')
  .setDescription(`Post publicly in this channel (default ${defaultValue ? 'public' : 'private'})`);

export const data = slash('leaderboard', 'Weekly and monthly leaderboards for levels and chat activity')
  .addSubcommand((s) => s.setName('view').setDescription('Post the leaderboard for the current period')
    .addStringOption((o) => periodOption(o))
    .addStringOption((o) => metricOption(o))
    .addBooleanOption((o) => visibilityOption(o, true)))
  .addSubcommand((s) => s.setName('test').setDescription('Preview a leaderboard now, without waiting for the reset')
    .addStringOption((o) => periodOption(o))
    .addStringOption((o) => metricOption(o))
    .addBooleanOption((o) => visibilityOption(o, false)))
  .addSubcommand((s) => s.setName('config').setDescription('Set up automatic weekly and monthly leaderboard posts')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel for automatic leaderboards').addChannelTypes(ChannelType.GuildText))
    .addBooleanOption((o) => o.setName('enabled').setDescription('Turn automatic leaderboard posts on or off'))
    .addBooleanOption((o) => o.setName('weekly').setDescription('Post a board every week'))
    .addBooleanOption((o) => o.setName('monthly').setDescription('Post a board every month'))
    .addBooleanOption((o) => o.setName('levels').setDescription('Include the level (XP earned) board'))
    .addBooleanOption((o) => o.setName('messages').setDescription('Include the chat activity board'))
    .addIntegerOption((o) => o.setName('hour').setDescription('Reset hour in the chosen time zone').setMinValue(0).setMaxValue(23))
    .addStringOption((o) => o.setName('timezone').setDescription('IANA time zone, e.g. Asia/Kolkata (default UTC)').setMaxLength(64))
    .addIntegerOption((o) => o.setName('week_start').setDescription('Weekly reset day, 1 = Monday … 7 = Sunday').setMinValue(1).setMaxValue(7))
    .addIntegerOption((o) => o.setName('month_day').setDescription('Monthly reset day of the month').setMinValue(1).setMaxValue(28)));

function configSummary(settings) {
  const zone = settings.timezone || 'UTC';
  const time = `${String(settings.reset_hour).padStart(2, '0')}:00 ${zone}`;
  const boards = [
    settings.weekly ? `weekly (${[settings.levels ? 'levels' : null, settings.messages ? 'messages' : null].filter(Boolean).join(', ') || 'no metrics'})` : null,
    settings.monthly ? `monthly (${[settings.levels ? 'levels' : null, settings.messages ? 'messages' : null].filter(Boolean).join(', ') || 'no metrics'})` : null,
  ].filter(Boolean);
  if (!settings.enabled || !settings.channel_id) {
    return `Automatic leaderboards are **off**. Set a channel with \`/leaderboard config channel:#channel enabled:true\`.`;
  }
  const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const nextWeekly = leaderboardRange('weekly', {
    timeZone: zone, resetHour: settings.reset_hour, weekStart: settings.week_start, monthDay: settings.month_day,
  });
  const nextMonthly = leaderboardRange('monthly', {
    timeZone: zone, resetHour: settings.reset_hour, weekStart: settings.week_start, monthDay: settings.month_day,
  });
  return [
    `Automatic leaderboards: **on** in <#${settings.channel_id}>.`,
    `Boards: ${boards.join(' · ') || 'none'}.`,
    `Weekly resets every **${weekdays[settings.week_start - 1]}** at **${time}** · next <t:${Math.floor(nextWeekly.endTs / 1000)}:f>.`,
    `Monthly resets on day **${settings.month_day}** at **${time}** · next <t:${Math.floor(nextMonthly.endTs / 1000)}:f>.`,
  ].join('\n');
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();

    if (sub === 'config') {
      if (!isManager(interaction)) {
        await respond(interaction, { content: 'You need Manage Server permission to configure leaderboards.', ephemeral: true }); return;
      }
      const patch = {};
      const channel = interaction.options.getChannel('channel');
      const enabled = interaction.options.getBoolean('enabled');
      const weekly = interaction.options.getBoolean('weekly');
      const monthly = interaction.options.getBoolean('monthly');
      const levels = interaction.options.getBoolean('levels');
      const messages = interaction.options.getBoolean('messages');
      const hour = interaction.options.getInteger('hour');
      const timezone = interaction.options.getString('timezone');
      const weekStart = interaction.options.getInteger('week_start');
      const monthDay = interaction.options.getInteger('month_day');

      if (channel) {
        const permissions = channel.permissionsFor(interaction.guild.members.me);
        if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks])) {
          await respond(interaction, { content: 'I need View Channel, Send Messages and Embed Links in that channel.', ephemeral: true }); return;
        }
        patch.channel_id = channel.id;
      }
      if (enabled !== null) patch.enabled = enabled ? 1 : 0;
      if (weekly !== null) patch.weekly = weekly ? 1 : 0;
      if (monthly !== null) patch.monthly = monthly ? 1 : 0;
      if (levels !== null) patch.levels = levels ? 1 : 0;
      if (messages !== null) patch.messages = messages ? 1 : 0;
      if (hour !== null) patch.reset_hour = hour;
      if (weekStart !== null) patch.week_start = weekStart;
      if (monthDay !== null) patch.month_day = monthDay;
      if (timezone !== null) {
        if (!isValidTimeZone(timezone)) {
          await respond(interaction, { content: `\`${timezone}\` is not a valid IANA time zone. Try something like \`Asia/Kolkata\` or \`Europe/London\`.`, ephemeral: true }); return;
        }
        patch.timezone = timezone;
      }
      if (patch.enabled === 1 && !channel && !getLeaderboardSettings(interaction.guildId).channel_id) {
        await respond(interaction, { content: 'Choose a channel first: `/leaderboard config channel:#channel enabled:true`.', ephemeral: true }); return;
      }
      const saved = Object.keys(patch).length ? updateLeaderboardSettings(interaction.guildId, patch) : getLeaderboardSettings(interaction.guildId);
      await respond(interaction, { content: configSummary(saved), ephemeral: true, allowedMentions: { parse: [] } });
      return;
    }

    if (sub === 'test' && !isManager(interaction)) {
      await respond(interaction, { content: 'You need Manage Server permission to run leaderboard previews.', ephemeral: true }); return;
    }

    const period = interaction.options.getString('period', true);
    const metric = interaction.options.getString('metric', true);
    const isPublic = sub === 'test'
      ? Boolean(interaction.options.getBoolean('public'))
      : interaction.options.getBoolean('public') ?? true;

    const settings = getLeaderboardSettings(interaction.guildId);
    const range = leaderboardRange(period, {
      timeZone: settings.timezone || 'UTC',
      resetHour: settings.reset_hour,
      weekStart: settings.week_start,
      monthDay: settings.month_day,
    });
    const rows = leaderboardRows(interaction.guildId, metric, range);
    const embed = buildLeaderboardEmbed({
      guildName: interaction.guild.name,
      guildIconURL: interaction.guild.iconURL?.({ size: 128 }) || null,
      metric,
      period,
      rows,
      range,
      iconType: getXPSettings(interaction.guildId).icon_type,
    });
    const prefix = sub === 'test' ? `Preview · ${METRIC_LABELS[metric]} ${PERIOD_LABELS[period]} board` : null;
    await respond(interaction, {
      ...(prefix ? { content: prefix } : {}),
      embeds: [embed],
      ephemeral: !isPublic,
      allowedMentions: { parse: [] },
    });
  });
}
