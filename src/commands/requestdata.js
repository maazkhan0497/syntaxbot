import { AttachmentBuilder } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { countUserMessages, getGuildSettings, getUserMessages, corpusStats, getMessageCounts } from '../lib/store.js';
import { t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    none: 'I have no stored messages for {user}.',
    sent: 'Here is the data I store about {user} on this server. It stays ephemeral — only you can see it.',
    guildOnly: 'Data is stored per server, so this command only works inside a server.',
    otherUser: 'You can only download your own data. Server managers can export another member’s data.',
  },
  ru: {
    none: 'У меня нет сохранённых сообщений для {user}.',
    sent: 'Данные, которые я храню о {user} на этом сервере. Сообщение видно только вам.',
    guildOnly: 'Данные хранятся по серверам, команда работает только на сервере.',
    otherUser: 'Скачать можно только свои данные. Выгрузка данных другого участника — для управляющих сервером.',
  },
};

export const data = slash('requestdata', 'Download the data stored about you or another member').addUserOption((option) =>
  option.setName('user').setDescription('Member to inspect (defaults to you)'),
);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      if (!interaction.guildId) {
        await respond(interaction, { content: t('guildOnly'), ephemeral: true });
        return;
      }
      const target = interaction.options.getUser('user') || interaction.user;
      // Privacy: members may export their own data, managers may export anyone's.
      if (target.id !== interaction.user.id && !canManageGuild(interaction)) {
        await respond(interaction, { content: t('otherUser'), ephemeral: true });
        return;
      }
      const total = countUserMessages(interaction.guildId, target.id);
      if (!total) {
        await respond(interaction, { content: t('none', { user: `<@${target.id}>` }), ephemeral: true });
        return;
      }

      const rows = getUserMessages(interaction.guildId, target.id, 500);
      const settings = getGuildSettings(interaction.guildId);
      const stats = corpusStats(interaction.guildId);
      const payload = {
        generatedAt: new Date().toISOString(),
        guildId: interaction.guildId,
        userId: target.id,
        username: target.username,
        note: 'Messages are stored only for text generation. This export is capped at the 500 most recent messages.',
        storedMessages: total,
        messageCounts: getMessageCounts(interaction.guildId, target.id),
        serverTotals: stats,
        settings: {
          language: settings.language,
          readEnabled: Boolean(settings.read_enabled),
          mentionsEnabled: Boolean(settings.mentions_enabled),
          linksEnabled: Boolean(settings.links_enabled),
        },
        messages: rows.map((row) => ({
          channelId: row.channel_id,
          content: row.content,
          storedAt: new Date(row.created_at * 1000).toISOString(),
        })),
      };

      const file = new AttachmentBuilder(Buffer.from(JSON.stringify(payload, null, 2), 'utf8'), {
        name: `syntaxbot-data-${target.id}.json`,
      });
      await respond(interaction, {
        content: t('sent', { user: `<@${target.id}>` }),
        files: [file],
        ephemeral: true,
      });
    },
    lang,
  );
}
