import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { getGuildSettings, updateGuildSettings } from '../lib/store.js';
import { c, t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change this setting.',
    state: 'Generated content **{state}** links.',
    note: 'Links are never learned from messages; this only controls whether links appearing in generated output are kept or neutralised.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    state: 'Ссылки в сгенерированном тексте **{state}**.',
    note: 'Ссылки не изучаются из сообщений — настройка влияет только на вывод.',
  },
};

export const data = slash('togglelinks', 'Allow or neutralise links in generated content').addBooleanOption((option) =>
  option.setName('enabled').setDescription('Leave empty to flip the current value'),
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
      const settings = getGuildSettings(interaction.guildId);
      const requested = interaction.options.getBoolean('enabled');
      const next = requested === null || requested === undefined ? !settings.links_enabled : requested;
      updateGuildSettings(interaction.guildId, { links_enabled: next ? 1 : 0 });
      await respond(interaction, {
        content: `${t('state', { state: next ? c(lang, 'enabled').toLowerCase() : c(lang, 'disabled').toLowerCase() })}\n_${t('note')}_`,
        ephemeral: true,
      });
    },
    lang,
  );
}
