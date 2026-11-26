import { ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute } from './util.js';
import { cooldownGate, isPremium } from './guards.js';
import { generateDialog } from '../lib/generator.js';
import { getGuildSettings } from '../lib/store.js';
import { sanitizeOutput } from '../lib/filters.js';

const messages = {
  en: { empty: 'I could not build a conversation yet. Let me learn more messages first.' },
  ru: { empty: 'Не получилось собрать диалог. Дайте мне выучить больше сообщений.' },
};

export const data = slash('dialog', 'Generate a fictional conversation from real message patterns')
  .addUserOption((option) => option.setName('user1').setDescription('First participant'))
  .addUserOption((option) => option.setName('user2').setDescription('Second participant'))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel whose style to use')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addIntegerOption((option) =>
    option.setName('lines').setDescription('Number of lines (2-16)').setMinValue(2).setMaxValue(16),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'dialog', lang))) return;
      const premium = isPremium(interaction);
      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const requested = interaction.options.getInteger('lines') || 6;
      const lines = premium ? requested : Math.min(requested, 6);

      const participants = [];
      for (const key of ['user1', 'user2']) {
        const user = interaction.options.getUser(key);
        if (!user) continue;
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        participants.push({
          id: user.id,
          displayName: member?.displayName || user.displayName || user.username,
        });
      }

      const text = generateDialog({
        guild: interaction.guild,
        guildId: interaction.guildId,
        channelId: channel.id,
        participants,
        lines,
        lang,
      });

      if (!text) {
        await respond(interaction, { content: messages[lang]?.empty || messages.en.empty, ephemeral: true });
        return;
      }

      const settings = getGuildSettings(interaction.guildId);
      await respond(interaction, {
        content: sanitizeOutput(text, {
          allowMentions: Boolean(settings.mentions_enabled),
          allowLinks: Boolean(settings.links_enabled),
          maxLength: 1900,
        }),
      });
    },
    lang,
  );
}
