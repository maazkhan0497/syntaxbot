import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  StringSelectMenuBuilder,
} from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild, embed } from './util.js';
import { getGuildSettings, isPremiumGuild, updateGuildSettings, upsertChannelSettings } from '../lib/store.js';
import { t as translate } from '../lib/i18n.js';
import { backfillChannel } from '../lib/learning.js';
import { resetChannelTimer } from '../lib/autogen.js';
import { GENERATION_TYPES, TYPE_LABELS } from '../lib/generator.js';
import { limitsFor } from '../lib/premium.js';
import { config } from '../lib/config.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to run the setup wizard.',
    title: 'Setup wizard',
    step1: '**Step 1 of 3 — which channels should I learn from?**\nPick up to five channels. I will read their recent history and keep learning new messages.',
    step2: '**Step 2 of 3 — automatic generation?**\nShould I also post generated content on my own?',
    yes: 'Yes, generate automatically',
    no: 'No, only when asked',
    step3: '**Step 3 of 3 — what should I post?**\nChoose the kinds of content. Premium unlocks more.',
    done: 'Setup complete',
    summary: [
      'Learning in: {channels}',
      'Automatic generation: {autogen}',
      'Types: {types}',
      'Messages read during setup: **{learned}**',
    ].join('\n'),
    hint: 'Fine-tune everything with `/config` and `/filters`. The dashboard lives at {url}.',
    timeout: 'The wizard timed out. Run `/wizard` again when you are ready.',
    skipped: 'Setup cancelled, nothing changed.',
    noChannels: 'You did not pick any channel.',
    backfillNote: 'Reading history…',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    title: 'Мастер настройки',
    step1: '**Шаг 1 из 3 — из каких каналов мне учиться?**\nВыберите до пяти каналов. Я прочитаю историю и продолжу учиться.',
    step2: '**Шаг 2 из 3 — автогенерация?**\nПубликовать сгенерированное самостоятельно?',
    yes: 'Да, генерировать автоматически',
    no: 'Нет, только по команде',
    step3: '**Шаг 3 из 3 — что публиковать?**\nВыберите типы контента. Premium открывает больше.',
    done: 'Настройка завершена',
    summary: [
      'Учусь в: {channels}',
      'Автогенерация: {autogen}',
      'Типы: {types}',
      'Прочитано сообщений: **{learned}**',
    ].join('\n'),
    hint: 'Дальше: `/config`, `/filters`. Панель управления: {url}.',
    timeout: 'Мастер не дождался ответа. Запустите `/wizard` снова.',
    skipped: 'Настройка отменена, ничего не изменено.',
    noChannels: 'Вы не выбрали канал.',
    backfillNote: 'Читаю историю…',
  },
};

export const data = slash('wizard', 'Guided setup: channels, automation and content types');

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

      const premium = isPremiumGuild(interaction.guildId);
      const limits = limitsFor(premium);
      const allowedTypes = limits.autogenTypes;

      const channelMenu = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('wizard_channels')
          .setPlaceholder('Pick channels to learn from')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1)
          .setMaxValues(5),
      );

      await interaction.reply({
        embeds: [embed({ title: t('title'), description: t('step1'), color: config.colors.brand })],
        components: [channelMenu],
        ephemeral: true,
      });
      const reply = await interaction.fetchReply();

      let channelIds;
      try {
        const selected = await reply.awaitMessageComponent({
          filter: (component) => component.user.id === interaction.user.id,
          time: 300_000,
        });
        channelIds = selected.values;
        await selected.deferUpdate();
      } catch {
        await interaction.editReply({ content: t('timeout'), embeds: [], components: [] });
        return;
      }

      if (!channelIds?.length) {
        await interaction.editReply({ content: t('noChannels'), embeds: [], components: [] });
        return;
      }

      const autogenRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('wizard_yes').setLabel(t('yes')).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('wizard_no').setLabel(t('no')).setStyle(ButtonStyle.Secondary),
      );
      await interaction.editReply({
        embeds: [embed({ title: t('title'), description: t('step2'), color: config.colors.brand })],
        components: [autogenRow],
      });

      let wantsAutogen = false;
      try {
        const choice = await reply.awaitMessageComponent({
          filter: (component) => component.user.id === interaction.user.id,
          time: 300_000,
        });
        wantsAutogen = choice.customId === 'wizard_yes';
        await choice.deferUpdate();
      } catch {
        await interaction.editReply({ content: t('timeout'), embeds: [], components: [] });
        return;
      }

      let chosenTypes = ['text'];
      if (wantsAutogen) {
        const typeMenu = new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId('wizard_types')
            .setPlaceholder('Content types')
            .setMinValues(1)
            .setMaxValues(Math.min(5, allowedTypes.length))
            .addOptions(
              allowedTypes.map((type) => ({
                label: TYPE_LABELS[type] || type,
                value: type,
                description: GENERATION_TYPES.includes(type) ? undefined : 'premium',
              })),
            ),
        );
        await interaction.editReply({
          embeds: [embed({ title: t('title'), description: t('step3'), color: config.colors.brand })],
          components: [typeMenu],
        });
        try {
          const picked = await reply.awaitMessageComponent({
            filter: (component) => component.user.id === interaction.user.id,
            time: 300_000,
          });
          chosenTypes = picked.values;
          await picked.deferUpdate();
        } catch {
          await interaction.editReply({ content: t('timeout'), embeds: [], components: [] });
          return;
        }
      }

      // Apply everything.
      for (const channelId of channelIds) {
        upsertChannelSettings(interaction.guildId, channelId, { read_enabled: 1 });
      }
      const patch = { read_enabled: 1 };
      if (wantsAutogen) {
        const every = Math.max(limits.minAutogenEvery, 60);
        Object.assign(patch, {
          autogen_enabled: 1,
          autogen_every: every,
          autogen_types: JSON.stringify(chosenTypes),
          interval_min: Math.max(limits.minIntervalMinutes, 60),
          interval_max: Math.max(limits.minIntervalMinutes, 120),
        });
        upsertChannelSettings(interaction.guildId, channelIds[0], { autogen_enabled: 1, types: JSON.stringify(chosenTypes) });
        resetChannelTimer(interaction.guildId, channelIds[0]);
      }
      updateGuildSettings(interaction.guildId, patch);

      await interaction.editReply({
        embeds: [embed({ title: t('title'), description: t('backfillNote'), color: config.colors.muted })],
        components: [],
      });

      let learned = 0;
      for (const channelId of channelIds) {
        const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
        if (!channel) continue;
        learned += await backfillChannel(channel, 200);
      }

      const settings = getGuildSettings(interaction.guildId);
      await interaction.editReply({
        embeds: [
          embed({
            title: t('done'),
            color: config.colors.success,
            description: t('summary', {
              channels: channelIds.map((id) => `<#${id}>`).join(', '),
              autogen: wantsAutogen ? `on · every ${settings.autogen_every} messages` : 'off',
              types: chosenTypes.map((type) => TYPE_LABELS[type] || type).join(', '),
              learned,
            }),
            fields: [{ name: 'Next', value: t('hint', { url: config.publicUrl }) }],
          }),
        ],
        components: [],
      });
    },
    lang,
  );
}
