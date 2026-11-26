import { ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute } from './util.js';
import { cooldownGate, isPremium } from './guards.js';
import { generateSentence } from '../lib/generator.js';
import { tokenize } from '../lib/filters.js';

const messages = {
  en: {
    empty:
      'I have nothing to remix yet. Let me read this channel first — check `/read`, then try again.',
    result: 'from {channel}',
  },
  ru: {
    empty: 'Мне пока не из чего собирать фразы. Проверьте `/read` и попробуйте снова.',
    result: 'из {channel}',
  },
};

export const data = slash('generate', 'Generate a sentence from messages I have learned')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel whose style to use')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addStringOption((option) =>
    option.setName('seed').setDescription('Optional words to start from').setMaxLength(120),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'generate', lang))) return;
      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const seed = interaction.options.getString('seed');
      const premium = isPremium(interaction);

      const result = generateSentence({
        guildId: interaction.guildId,
        channelId: channel.id,
        minWords: 5,
        maxWords: premium ? 34 : 26,
        seed: seed ? tokenize(seed).slice(-2) : null,
        premium,
      });

      if (!result.text) {
        await respond(interaction, { content: messages[lang]?.empty || messages.en.empty, ephemeral: true });
        return;
      }
      await respond(interaction, { content: result.text });
    },
    lang,
  );
}

export { messages as generateMessages };
