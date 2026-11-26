import { SlashCommandSubcommandBuilder, ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { cooldownGate } from './guards.js';
import { activeChannels, resetChannelTimer } from '../lib/autogen.js';
import { effectiveChannelConfig, isPremiumGuild, updateGuildSettings, upsertChannelSettings, getGuildSettings } from '../lib/store.js';
import { limitsFor } from '../lib/premium.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change the generation interval.',
    tooSmall: 'The minimum interval on your plan is **{min}** minutes. `/premium` unlocks shorter intervals.',
    saved: 'Automatic generation timer set to every **{min}**{range} minutes{scope}.',
    cleared: 'Timer disabled{scope}. Messages-based generation still works.',
    notActive: 'This channel is not opted into automatic generation. Enable it with `/autogen enable`.',
    status: 'Interval for {channel}: **{value}**.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    tooSmall: 'Минимальный интервал на вашем плане — **{min}** мин. Короче — в `/premium`.',
    saved: 'Интервал автогенерации: каждые **{min}**{range} мин{scope}.',
    cleared: 'Таймер отключён{scope}. Генерация по сообщениям продолжает работать.',
    notActive: 'Канал не включён в автогенерацию. Сначала `/autogen enable`.',
    status: 'Интервал для {channel}: **{value}**.',
  },
};

const set = new SlashCommandSubcommandBuilder()
  .setName('set')
  .setDescription('Set a timer interval for a channel')
  .addIntegerOption((option) =>
    option.setName('minutes').setDescription('Minutes between posts').setRequired(true).setMinValue(1).setMaxValue(1440),
  )
  .addIntegerOption((option) =>
    option.setName('max_minutes').setDescription('Upper bound for randomized intervals').setMinValue(1).setMaxValue(1440),
  )
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to configure (defaults to this one)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const clear = new SlashCommandSubcommandBuilder()
  .setName('clear')
  .setDescription('Remove the timer for a channel')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to configure')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const view = new SlashCommandSubcommandBuilder()
  .setName('view')
  .setDescription('Show the current interval')
  .addChannelOption((option) =>
    option.setName('channel').setDescription('Channel to inspect').addChannelTypes(ChannelType.GuildText),
  );

export const data = slash('interval', 'Configure automatic generation intervals').addSubcommand(set).addSubcommand(clear).addSubcommand(view);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => messages[lang]?.[key] || messages.en[key];
  await safeExecute(
    interaction,
    async () => {
      const sub = interaction.options.getSubcommand();
      if (sub === 'view') {
        const channel = interaction.options.getChannel('channel') || interaction.channel;
        const effective = effectiveChannelConfig(interaction.guildId, channel.id);
        const value = effective.intervalMin
          ? `${effective.intervalMin}${effective.randomize ? `–${effective.intervalMax}` : ''} min`
          : '—';
        await respond(interaction, { content: t('status', { channel: `<#${channel.id}>`, value }), ephemeral: true });
        return;
      }
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }
      if (!(await cooldownGate(interaction, 'interval', lang))) return;

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const premium = isPremiumGuild(interaction.guildId);
      const limits = limitsFor(premium);
      const scope = interaction.options.getChannel('channel') ? ` (${channel.name})` : '';

      if (sub === 'clear') {
        if (interaction.options.getChannel('channel')) {
          upsertChannelSettings(interaction.guildId, channel.id, { interval_min: 0, interval_max: 0, randomize_interval: 0 });
        } else {
          updateGuildSettings(interaction.guildId, { interval_min: 0, interval_max: 0, randomize_interval: 0 });
        }
        resetChannelTimer(interaction.guildId, channel.id);
        await respond(interaction, { content: t('cleared', { scope }), ephemeral: true });
        return;
      }

      const minutes = interaction.options.getInteger('minutes', true);
      const maxMinutes = interaction.options.getInteger('max_minutes') || 0;
      if (minutes < limits.minIntervalMinutes) {
        await respond(interaction, { content: t('tooSmall', { min: limits.minIntervalMinutes }), ephemeral: true });
        return;
      }
      if (maxMinutes && maxMinutes < minutes) {
        await respond(interaction, { content: '`max_minutes` must be greater than `minutes`.', ephemeral: true });
        return;
      }

      const patch = { interval_min: minutes, interval_max: maxMinutes || minutes };
      if (interaction.options.getChannel('channel')) {
        upsertChannelSettings(interaction.guildId, channel.id, patch);
      } else {
        updateGuildSettings(interaction.guildId, patch);
      }
      resetChannelTimer(interaction.guildId, channel.id);

      const isActive = activeChannels(interaction.guildId).some((row) => row.channel_id === channel.id);
      const note = isActive ? '' : `\n_${t('notActive')}_`;
      await respond(interaction, {
        content:
          t('saved', {
            min: minutes,
            range: maxMinutes && maxMinutes !== minutes ? `–${maxMinutes}` : '',
            scope,
          }) + note,
        ephemeral: true,
      });
    },
    lang,
  );
}
