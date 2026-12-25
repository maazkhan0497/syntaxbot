import { SlashCommandSubcommandBuilder, ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute, embed } from './util.js';
import { cooldownGate } from './guards.js';
import { activeChannels, resetChannelTimer, runNow } from '../lib/autogen.js';
import {
  effectiveChannelConfig,
  getGuildSettings,
  isPremiumGuild,
  updateGuildSettings,
  upsertChannelSettings,
} from '../lib/store.js';
import { limitsFor } from '../lib/premium.js';
import { GENERATION_TYPES, TYPE_LABELS } from '../lib/generator.js';
import { canManageGuild } from './util.js';
import { c, t as translate } from '../lib/i18n.js';
import { config } from '../lib/config.js';
import { execute as randomInterval } from './randominterval.js';

const messages = {
  en: {
    needManage: 'You need the **Manage Server** permission to configure automatic generation.',
    enabled: 'Automatic generation is on for {channel}. I will post every **{every}** messages and on the channel timer.',
    disabled: 'Automatic generation is off for {channel}.',
    masterOff: 'Automatic generation is disabled for this server. Use `/autogen enable`.',
    notSendable: 'I cannot send messages in {channel}. Check my permissions there.',
    channelLimit: 'Your plan allows automatic generation in **{max}** channels. Disable one or upgrade with `/premium`.',
    everyTooSmall: 'The smallest interval is **{min}** messages. Try `/premium` for lower values.',
    invalidTypes: 'Unknown generation type(s): {types}. Available: {available}.',
    premiumType: '{types} requires Premium. Use `/premium`.',
    typesSaved: 'Generation types saved: **{types}**.',
    statusTitle: 'Automatic generation',
    master: 'Server switch',
    channels: 'Active channels',
    interval: 'Interval',
    every: 'Message trigger',
    types: 'Types',
    none: 'none',
    sent: 'Posted a test generation in {channel}.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**, чтобы настраивать автогенерацию.',
    enabled: 'Автогенерация включена для {channel}. Буду писать каждые **{every}** сообщений и по таймеру.',
    disabled: 'Автогенерация выключена для {channel}.',
    masterOff: 'Автогенерация на сервере выключена. Используйте `/autogen enable`.',
    notSendable: 'Я не могу писать в {channel}. Проверьте права.',
    channelLimit: 'Ваш план разрешает автогенерацию в **{max}** каналах. Отключите канал или оформите `/premium`.',
    everyTooSmall: 'Минимальный порог — **{min}** сообщений. Меньше — в `/premium`.',
    invalidTypes: 'Неизвестные типы: {types}. Доступно: {available}.',
    premiumType: 'Типы {types} требуют Premium. Смотрите `/premium`.',
    typesSaved: 'Типы генерации сохранены: **{types}**.',
    statusTitle: 'Автогенерация',
    master: 'Общий переключатель',
    channels: 'Активные каналы',
    interval: 'Интервал',
    every: 'Порог сообщений',
    types: 'Типы',
    none: 'нет',
    sent: 'Тестовая генерация отправлена в {channel}.',
  },
};

const enable = new SlashCommandSubcommandBuilder()
  .setName('enable')
  .setDescription('Enable automatic generation in a channel')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to post in (defaults to this one)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addIntegerOption((option) =>
    option.setName('every').setDescription('Post after this many learned messages').setMinValue(5).setMaxValue(5000),
  );

const disable = new SlashCommandSubcommandBuilder()
  .setName('disable')
  .setDescription('Disable automatic generation')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to disable (defaults to this one)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const types = new SlashCommandSubcommandBuilder()
  .setName('types')
  .setDescription('Choose which kinds of content are generated automatically')
  .addStringOption((option) =>
    option
      .setName('list')
      .setDescription('Comma separated, e.g. text,impact,demotivator')
      .setRequired(true)
      .setMaxLength(300),
  )
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Apply only to this channel')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const test = new SlashCommandSubcommandBuilder()
  .setName('test')
  .setDescription('Post one generated message right now')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to post in')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const randominterval = new SlashCommandSubcommandBuilder()
  .setName('randominterval')
  .setDescription('Randomize the time between automatic posts')
  .addBooleanOption((option) => option.setName('enabled').setDescription('Turn randomized intervals on or off').setRequired(true))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Apply to this channel only')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

export const data = slash('autogen', 'Set up automatic message generation')
  .addSubcommand(enable)
  .addSubcommand(disable)
  .addSubcommand(types)
  .addSubcommand(test)
  .addSubcommand(randominterval)
  .addSubcommand(new SlashCommandSubcommandBuilder().setName('status').setDescription('Show current automatic generation settings'));

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }
      if (!(await cooldownGate(interaction, 'autogen', lang))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'randominterval') {
        await randomInterval(interaction);
        return;
      }
      const premium = isPremiumGuild(interaction.guildId);
      const limits = limitsFor(premium);

      if (sub === 'status') {
        const settings = getGuildSettings(interaction.guildId);
        const channels = activeChannels(interaction.guildId);
        const channelList = channels.length
          ? channels
              .slice(0, 15)
              .map((row) => {
                const eff = effectiveChannelConfig(interaction.guildId, row.channel_id);
                const timer = eff.intervalMin ? `${eff.intervalMin}${eff.randomize ? `–${eff.intervalMax}` : ''}m` : '—';
                return `<#${row.channel_id}> · every ${eff.autogenEvery} msgs · timer ${timer}`;
              })
              .join('\n')
          : t('none');
        await respond(interaction, {
          embeds: [
            embed({
              title: t('statusTitle'),
              color: config.colors.brand,
              fields: [
                { name: t('master'), value: settings.autogen_enabled ? c(lang, 'on') : c(lang, 'off'), inline: true },
                { name: t('interval'), value: settings.interval_min ? `${settings.interval_min}–${settings.interval_max || settings.interval_min}m` : t('none'), inline: true },
                { name: t('types'), value: settings.autogen_types.join(', ') || 'text', inline: true },
                { name: t('channels'), value: channelList },
              ],
            }),
          ],
          ephemeral: true,
        });
        return;
      }

      const channel = interaction.options.getChannel('channel') || interaction.channel;

      if (sub === 'test') {
        await interaction.deferReply({ ephemeral: true });
        const sent = await runNow(interaction.guildId, channel.id);
        await interaction.editReply({ content: sent ? t('sent', { channel: `<#${channel.id}>` }) : t('masterOff') });
        return;
      }

      if (sub === 'types') {
        const raw = interaction.options.getString('list', true);
        const requested = raw
          .split(/[, ]+/)
          .map((entry) => entry.trim().toLowerCase())
          .filter(Boolean);
        const unknown = requested.filter((entry) => !GENERATION_TYPES.includes(entry));
        if (unknown.length) {
          await respond(interaction, {
            content: t('invalidTypes', { types: unknown.join(', '), available: GENERATION_TYPES.join(', ') }),
            ephemeral: true,
          });
          return;
        }
        const locked = requested.filter((entry) => !limits.autogenTypes.includes(entry));
        if (locked.length) {
          await respond(interaction, { content: t('premiumType', { types: locked.join(', ') }), ephemeral: true });
          return;
        }
        if (interaction.options.getChannel('channel')) {
          upsertChannelSettings(interaction.guildId, channel.id, { types: JSON.stringify(requested) });
        } else {
          updateGuildSettings(interaction.guildId, { autogen_types: JSON.stringify(requested) });
        }
        await respond(interaction, {
          content: t('typesSaved', { types: requested.map((r) => TYPE_LABELS[r] || r).join(', ') }),
          ephemeral: true,
        });
        return;
      }

      if (sub === 'disable') {
        upsertChannelSettings(interaction.guildId, channel.id, { autogen_enabled: 0 });
        if (!activeChannels(interaction.guildId).length) {
          updateGuildSettings(interaction.guildId, { autogen_enabled: 0 });
        }
        await respond(interaction, { content: t('disabled', { channel: `<#${channel.id}>` }), ephemeral: true });
        return;
      }

      // enable
      const me = interaction.guild.members.me;
      if (!channel.permissionsFor(me)?.has(['ViewChannel', 'SendMessages'])) {
        await respond(interaction, { content: t('notSendable', { channel: `<#${channel.id}>` }), ephemeral: true });
        return;
      }
      const already = activeChannels(interaction.guildId).some((row) => row.channel_id === channel.id);
      if (!already && activeChannels(interaction.guildId).length >= limits.maxAutogenChannels) {
        await respond(interaction, { content: t('channelLimit', { max: limits.maxAutogenChannels }), ephemeral: true });
        return;
      }
      const every = interaction.options.getInteger('every');
      if (every !== undefined && every < limits.minAutogenEvery) {
        await respond(interaction, { content: t('everyTooSmall', { min: limits.minAutogenEvery }), ephemeral: true });
        return;
      }

      updateGuildSettings(interaction.guildId, { autogen_enabled: 1 });
      const patch = { autogen_enabled: 1 };
      if (every !== undefined) patch.autogen_every = every;
      upsertChannelSettings(interaction.guildId, channel.id, patch);
      resetChannelTimer(interaction.guildId, channel.id);
      const effective = effectiveChannelConfig(interaction.guildId, channel.id);
      await respond(interaction, {
        content: t('enabled', { channel: `<#${channel.id}>`, every: effective.autogenEvery }),
        ephemeral: true,
      });
    },
    lang,
  );
}

export { messages as autogenMessages };
