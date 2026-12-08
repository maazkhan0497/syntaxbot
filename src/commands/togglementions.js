import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { getGuildSettings, updateGuildSettings } from '../lib/store.js';
import { c, t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change this setting.',
    state: 'Generated content **{state}** mention people.',
    note: 'When disabled, @everyone, role and user mentions are stripped from everything I generate.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    state: 'Упоминания в сгенерированном тексте **{state}**.',
    note: 'Если выключено, упоминания @everyone, ролей и пользователей удаляются.',
  },
};

export const data = slash('togglementions', 'Allow or forbid mentions in generated content').addBooleanOption((option) =>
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
      const next = requested === null || requested === undefined ? !settings.mentions_enabled : requested;
      updateGuildSettings(interaction.guildId, { mentions_enabled: next ? 1 : 0 });
      await respond(interaction, {
        content: `${t('state', { state: next ? c(lang, 'enabled').toLowerCase() : c(lang, 'disabled').toLowerCase() })}\n_${t('note')}_`,
        ephemeral: true,
      });
    },
    lang,
  );
}
