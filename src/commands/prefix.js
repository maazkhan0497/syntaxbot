import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { cooldownGate } from './guards.js';
import { getGuildSettings, updateGuildSettings } from '../lib/store.js';
import { t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change the prefix.',
    saved: 'Legacy commands now use `{prefix}`. Try `{prefix}gen` or `{prefix}bruh`. `.`, `P` and `p` always work too.',
    cleared: 'Legacy prefix commands are disabled. Slash commands still work.',
    invalid: 'The prefix must be 1-3 characters and cannot contain spaces or `/`.',
    current: 'Current prefix: `{prefix}`. Legacy commands: `{prefix}gen`, `{prefix}write`, `{prefix}bruh`, `{prefix}help`. `.`, `P` and `p` always work too.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    saved: 'Префикс для старых команд: `{prefix}`. Попробуйте `{prefix}gen` или `{prefix}bruh`. `.`, `P` и `p` тоже работают.',
    cleared: 'Старые команды с префиксом отключены. Слеш-команды работают.',
    invalid: 'Префикс должен быть 1–3 символа без пробелов и `/`.',
    current: 'Текущий префикс: `{prefix}`. Старые команды: `{prefix}gen`, `{prefix}write`, `{prefix}bruh`, `{prefix}help`. `.`, `P` и `p` тоже работают.',
  },
};

export const data = slash('prefix', 'Set or disable the legacy command prefix')
  .addStringOption((option) =>
    option
      .setName('prefix')
      .setDescription('1-3 characters, or "none" to disable legacy commands')
      .setRequired(true)
      .setMaxLength(3),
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
      if (!(await cooldownGate(interaction, 'prefix', lang))) return;

      const raw = interaction.options.getString('prefix', true).trim();
      if (/^(none|off|disable)$/i.test(raw)) {
        updateGuildSettings(interaction.guildId, { prefix: '' });
        await respond(interaction, { content: t('cleared'), ephemeral: true });
        return;
      }
      if (!raw || raw.length > 3 || /\s/.test(raw) || raw.includes('/')) {
        await respond(interaction, { content: t('invalid'), ephemeral: true });
        return;
      }

      updateGuildSettings(interaction.guildId, { prefix: raw });
      await respond(interaction, { content: t('saved', { prefix: raw }), ephemeral: true });
    },
    lang,
  );
}
