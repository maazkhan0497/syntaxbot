import { SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { cooldownGate } from './guards.js';
import { addFilter, isPremiumGuild, listFilters } from '../lib/store.js';
import { t as translate } from '../lib/i18n.js';
import { limitsFor } from '../lib/premium.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to manage filters.',
    added: 'Filter added: `{word}`. Messages containing it are ignored when learning.',
    exists: '`{word}` is already filtered.',
    unavailable: 'That filter command is no longer available. Use `/filters add`.',
    limit: 'Your plan allows **{max}** filters. Upgrade with `/premium` for more.',
    invalid: 'Filters must be single words up to 40 characters.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    added: 'Фильтр добавлен: `{word}`. Сообщения с ним не изучаются.',
    exists: '`{word}` уже в фильтрах.',
    unavailable: 'Эта команда фильтров больше недоступна. Используйте `/filters add`.',
    limit: 'Ваш план разрешает **{max}** фильтров.',
    invalid: 'Фильтр — одно слово до 40 символов.',
  },
};

const add = new SlashCommandSubcommandBuilder()
  .setName('add')
  .setDescription('Ignore messages containing a word')
  .addStringOption((option) => option.setName('word').setDescription('Word to filter').setRequired(true).setMaxLength(40));

export const data = slash('filters', 'Words that are never learned from messages')
  .addSubcommand(add);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      const sub = interaction.options.getSubcommand();
      const premium = isPremiumGuild(interaction.guildId);
      const limits = limitsFor(premium);

      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }
      if (!(await cooldownGate(interaction, 'filters', lang))) return;

      if (sub !== 'add') {
        await respond(interaction, { content: t('unavailable'), ephemeral: true });
        return;
      }

      const word = interaction.options.getString('word', true).trim().toLowerCase();
      if (!/^[\p{L}\p{N}_'-]{1,40}$/u.test(word)) {
        await respond(interaction, { content: t('invalid'), ephemeral: true });
        return;
      }
      const filters = listFilters(interaction.guildId);
      if (filters.includes(word)) {
        await respond(interaction, { content: t('exists', { word }), ephemeral: true });
        return;
      }
      if (filters.length >= limits.maxFilters) {
        await respond(interaction, { content: t('limit', { max: limits.maxFilters }), ephemeral: true });
        return;
      }
      addFilter(interaction.guildId, word, interaction.user.id);
      await respond(interaction, { content: t('added', { word }), ephemeral: true });
    },
    lang,
  );
}
