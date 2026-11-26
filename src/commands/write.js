import { ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute } from './util.js';
import { cooldownGate, isPremium } from './guards.js';
import { generateSentence } from '../lib/generator.js';
import { c } from '../lib/i18n.js';
import { sanitizeOutput } from '../lib/filters.js';
import { getGuildSettings } from '../lib/store.js';

const messages = {
  en: {
    empty: 'I need to learn some messages before I can write. Use `/read` to let me read this channel.',
  },
  ru: {
    empty: 'Сначала мне нужно выучить сообщения. Разрешите чтение через `/read`.',
  },
};

export const data = slash('write', 'Write a longer text in the style of this server')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel whose style to use')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addIntegerOption((option) =>
    option
      .setName('sentences')
      .setDescription('How many sentences (1-6)')
      .setMinValue(1)
      .setMaxValue(6),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'write', lang))) return;
      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const premium = isPremium(interaction);
      const settings = getGuildSettings(interaction.guildId);
      const requested = interaction.options.getInteger('sentences') || 3;
      const count = premium ? requested : Math.min(requested, 3);

      const parts = [];
      for (let i = 0; i < count; i += 1) {
        const result = generateSentence({
          guildId: interaction.guildId,
          channelId: channel.id,
          minWords: 6,
          maxWords: 24,
          premium,
        });
        if (result.text) parts.push(result.text);
      }

      if (!parts.length) {
        await respond(interaction, { content: messages[lang]?.empty || messages.en.empty, ephemeral: true });
        return;
      }

      const text = sanitizeOutput(parts.join(' '), {
        allowMentions: Boolean(settings.mentions_enabled),
        allowLinks: Boolean(settings.links_enabled),
      });
      await respond(interaction, { content: text });
    },
    lang,
  );
}
