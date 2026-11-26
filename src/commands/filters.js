import { SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild, embed } from './util.js';
import { cooldownGate } from './guards.js';
import { addFilter, getGuildSettings, isPremiumGuild, listFilters, removeFilter } from '../lib/store.js';
import { limitsFor } from '../lib/premium.js';
import { config } from '../lib/config.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to manage filters.',
    added: 'Filter added: `{word}`. Messages containing it are ignored when learning.',
    exists: '`{word}` is already filtered.',
    removed: 'Filter removed: `{word}`.',
    notFound: '`{word}` is not in the filter list.',
    cleared: 'Removed **{count}** filters.',
    empty: 'No custom filters yet. Add one with `/filters add`.',
    limit: 'Your plan allows **{max}** filters. Remove one or upgrade with `/premium`.',
    title: 'Word filters',
    count: 'Filters used',
    invalid: 'Filters must be single words up to 40 characters.',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    added: 'Фильтр добавлен: `{word}`. Сообщения с ним не изучаются.',
    exists: '`{word}` уже в фильтрах.',
    removed: 'Фильтр удалён: `{word}`.',
    notFound: '`{word}` нет в списке.',
    cleared: 'Удалено фильтров: **{count}**.',
    empty: 'Фильтров пока нет. Добавьте через `/filters add`.',
    limit: 'Ваш план разрешает **{max}** фильтров.',
    title: 'Фильтры слов',
    count: 'Использовано фильтров',
    invalid: 'Фильтр — одно слово до 40 символов.',
  },
};

const add = new SlashCommandSubcommandBuilder()
  .setName('add')
  .setDescription('Ignore messages containing a word')
  .addStringOption((option) => option.setName('word').setDescription('Word to filter').setRequired(true).setMaxLength(40));

const remove = new SlashCommandSubcommandBuilder()
  .setName('remove')
  .setDescription('Remove a word filter')
  .addStringOption((option) => option.setName('word').setDescription('Word to allow again').setRequired(true).setMaxLength(40));

const clear = new SlashCommandSubcommandBuilder().setName('clear').setDescription('Remove every custom filter');
const list = new SlashCommandSubcommandBuilder().setName('list').setDescription('Show all custom filters');

export const data = slash('filters', 'Words that are never learned from messages')
  .addSubcommand(add)
  .addSubcommand(remove)
  .addSubcommand(clear)
  .addSubcommand(list);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => messages[lang]?.[key] || messages.en[key];
  await safeExecute(
    interaction,
    async () => {
      const sub = interaction.options.getSubcommand();
      const premium = isPremiumGuild(interaction.guildId);
      const limits = limitsFor(premium);

      if (sub === 'list') {
        const filters = listFilters(interaction.guildId);
        await respond(interaction, {
          embeds: [
            embed({
              title: t('title'),
              description: filters.length ? filters.map((word) => `\`${word}\``).join(', ') : t('empty'),
              color: config.colors.brand,
              fields: [{ name: t('count'), value: `${filters.length} / ${limits.maxFilters}`, inline: true }],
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
      if (!(await cooldownGate(interaction, 'filters', lang))) return;

      if (sub === 'clear') {
        const filters = listFilters(interaction.guildId);
        for (const word of filters) removeFilter(interaction.guildId, word);
        await respond(interaction, { content: t('cleared', { count: filters.length }), ephemeral: true });
        return;
      }

      if (sub === 'add') {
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
        return;
      }

      const word = interaction.options.getString('word', true).trim().toLowerCase();
      const removed = removeFilter(interaction.guildId, word);
      await respond(interaction, {
        content: removed ? t('removed', { word }) : t('notFound', { word }),
        ephemeral: true,
      });
    },
    lang,
  );
}
