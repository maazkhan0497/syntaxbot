import { SlashCommandSubcommandBuilder, ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild, embed } from './util.js';
import { cooldownGate } from './guards.js';
import { activeChannels } from '../lib/autogen.js';
import {
  effectiveChannelConfig,
  getGuildSettings,
  listChannelSettings,
  updateGuildSettings,
  upsertChannelSettings,
} from '../lib/store.js';
import { channelReadable, channelSendable } from '../lib/permissions.js';
import { backfillChannel } from '../lib/learning.js';
import { config } from '../lib/config.js';
import { c, t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change what I may read.',
    enabled: 'I will learn from {channel}.',
    disabled: 'I will stop learning from {channel} and will not use it for generation.',
    allOff: 'Learning is disabled for the whole server. Use `/read enabled:true` without a channel to turn it back on.',
    allOn: 'Learning is enabled for the whole server.',
    statusTitle: 'Message reading',
    master: 'Server-wide learning',
    channels: 'Channels opted out',
    backfill: 'Read **{count}** earlier messages from {channel}.',
    cannotRead: 'I cannot read {channel}. I need **View Channel** and **Read Message History**.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    enabled: 'Я буду учиться в {channel}.',
    disabled: 'Я перестану учиться в {channel} и не буду использовать его текст.',
    allOff: 'Чтение выключено для всего сервера. Включите обратно: `/read enabled:true`.',
    allOn: 'Чтение включено для всего сервера.',
    statusTitle: 'Чтение сообщений',
    master: 'Чтение на сервере',
    channels: 'Отключённые каналы',
    backfill: 'Прочитано **{count}** старых сообщений из {channel}.',
    cannotRead: 'Я не могу читать {channel}. Нужны права **Просмотр канала** и **История сообщений**.',
  },
};

const status = new SlashCommandSubcommandBuilder().setName('status').setDescription('Show what I am allowed to read');

const set = new SlashCommandSubcommandBuilder()
  .setName('set')
  .setDescription('Allow or forbid reading a channel (or the whole server)')
  .addBooleanOption((option) => option.setName('enabled').setDescription('Read messages?').setRequired(true))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to change (omit to change the whole server)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addBooleanOption((option) =>
    option.setName('backfill').setDescription('Also learn up to 200 earlier messages from that channel'),
  );

export const data = slash('read', 'Control which channels the bot learns from').addSubcommand(status).addSubcommand(set);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      const sub = interaction.options.getSubcommand();
      if (sub === 'status') {
        const settings = getGuildSettings(interaction.guildId);
        const overrides = listChannelSettings(interaction.guildId).filter((row) => row.read_enabled === 0);
        await respond(interaction, {
          embeds: [
            embed({
              title: t('statusTitle'),
              color: config.colors.brand,
              fields: [
                { name: t('master'), value: settings.read_enabled ? c(lang, 'on') : c(lang, 'off'), inline: true },
                {
                  name: t('channels'),
                  value: overrides.length ? overrides.map((row) => `<#${row.channel_id}>`).join(', ') : '—',
                },
              ],
            }),
          ],
          ephemeral: true,
        });
        return;
      }

      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }
      if (!(await cooldownGate(interaction, 'read', lang))) return;

      const enabled = interaction.options.getBoolean('enabled', true);
      const channel = interaction.options.getChannel('channel');
      const doBackfill = interaction.options.getBoolean('backfill') ?? false;

      if (!channel) {
        updateGuildSettings(interaction.guildId, { read_enabled: enabled ? 1 : 0 });
        await respond(interaction, { content: enabled ? t('allOn') : t('allOff'), ephemeral: true });
        return;
      }

      if (enabled && !channelReadable(channel)) {
        await respond(interaction, { content: t('cannotRead', { channel: `<#${channel.id}>` }), ephemeral: true });
        return;
      }

      upsertChannelSettings(interaction.guildId, channel.id, { read_enabled: enabled ? 1 : 0 });
      let extra = '';
      if (enabled && doBackfill) {
        await interaction.deferReply({ ephemeral: true });
        const learned = await backfillChannel(channel, 200);
        extra = `\n${t('backfill', { count: learned, channel: `<#${channel.id}>` })}`;
        await interaction.editReply({ content: t('enabled', { channel: `<#${channel.id}>` }) + extra });
        return;
      }

      await respond(interaction, {
        content: (enabled ? t('enabled', { channel: `<#${channel.id}>` }) : t('disabled', { channel: `<#${channel.id}>` })) + extra,
        ephemeral: true,
      });
    },
    lang,
  );
}
