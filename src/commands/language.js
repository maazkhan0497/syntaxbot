import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { cooldownGate } from './guards.js';
import { getGuildSettings, updateGuildSettings } from '../lib/store.js';
import { LANGUAGES, languageLabel, t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change the language.',
    saved: 'Bot language for this server is now **{language}**.',
    current: 'Current language: **{language}**.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    saved: 'Язык бота на сервере: **{language}**.',
    current: 'Текущий язык: **{language}**.',
  },
};

export const data = slash('language', 'Change the language of bot responses')
  .addStringOption((option) =>
    option
      .setName('language')
      .setDescription('Language to use')
      .setRequired(true)
      .addChoices(...LANGUAGES.map((language) => ({ name: language.label, value: language.code }))),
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
      if (!(await cooldownGate(interaction, 'language', lang))) return;
      const code = interaction.options.getString('language', true);
      updateGuildSettings(interaction.guildId, { language: code });
      const next = getGuildSettings(interaction.guildId).language;
      await respond(interaction, {
        content: t('saved', { language: languageLabel(next) }),
        ephemeral: true,
      });
    },
    lang,
  );
}
