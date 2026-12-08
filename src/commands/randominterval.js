import { ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { cooldownGate } from './guards.js';
import { effectiveChannelConfig, updateGuildSettings, upsertChannelSettings } from '../lib/store.js';
import { resetChannelTimer } from '../lib/autogen.js';
import { c, t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change this setting.',
    saved: 'Randomized intervals are now **{state}**{scope}.',
    needRange: 'Set a minimum and maximum timer in the dashboard first, so I have a range to randomize between.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    saved: 'Случайные интервалы теперь **{state}**{scope}.',
    needRange: 'Сначала задайте минимум и максимум таймера в панели управления.',
  },
};

export const data = slash('randominterval', 'Randomize the time between automatic posts')
  .addBooleanOption((option) => option.setName('enabled').setDescription('Turn randomized intervals on or off').setRequired(true))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Apply to this channel only')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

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
      if (!(await cooldownGate(interaction, 'randominterval', lang))) return;

      const enabled = interaction.options.getBoolean('enabled', true) ? 1 : 0;
      const channel = interaction.options.getChannel('channel');
      const effective = effectiveChannelConfig(interaction.guildId, channel?.id || interaction.channelId);

      if (enabled && (!effective.intervalMin || effective.intervalMax <= effective.intervalMin)) {
        await respond(interaction, { content: t('needRange'), ephemeral: true });
        return;
      }

      if (channel) {
        upsertChannelSettings(interaction.guildId, channel.id, { randomize_interval: enabled });
        resetChannelTimer(interaction.guildId, channel.id);
      } else {
        updateGuildSettings(interaction.guildId, { randomize_interval: enabled });
      }

      await respond(interaction, {
        content: t('saved', {
          state: enabled ? c(lang, 'on') : c(lang, 'off'),
          scope: channel ? ` for <#${channel.id}>` : '',
        }),
        ephemeral: true,
      });
    },
    lang,
  );
}
