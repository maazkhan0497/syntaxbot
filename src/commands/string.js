import { SlashCommandSubcommandBuilder, ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute } from './util.js';
import { cooldownGate, isPremium } from './guards.js';
import { generateSentence } from '../lib/generator.js';
import { sanitizeOutput, tokenize } from '../lib/filters.js';
import { getGuildSettings } from '../lib/store.js';

const messages = {
  en: {
    empty: 'I have nothing learned in this channel yet. Let me read it first with `/read`.',
    result: 'Continued from your phrase',
  },
  ru: {
    empty: 'В этом канале я ещё ничего не выучил. Разрешите чтение через `/read`.',
    result: 'Продолжение вашей фразы',
  },
};

const begin = new SlashCommandSubcommandBuilder()
  .setName('begin')
  .setDescription('Continue a sentence from a phrase you provide')
  .addStringOption((option) =>
    option.setName('text').setDescription('Starting phrase').setRequired(true).setMaxLength(200),
  )
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel whose style to use')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

export const data = slash('string', 'Continue text using the style of this server').addSubcommand(begin);

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (interaction.options.getSubcommand() !== 'begin') return;
      if (!(await cooldownGate(interaction, 'string', lang))) return;

      const phrase = interaction.options.getString('text', true).trim();
      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const words = tokenize(phrase);

      if (!words.length) {
        await respond(interaction, { content: messages[lang]?.empty || messages.en.empty, ephemeral: true });
        return;
      }

      const premium = isPremium(interaction);
      const result = generateSentence({
        guildId: interaction.guildId,
        channelId: channel.id,
        minWords: Math.max(5, words.length + 2),
        maxWords: premium ? 40 : 30,
        seed: words.slice(-2),
        premium,
      });

      if (!result.text) {
        await respond(interaction, { content: messages[lang]?.empty || messages.en.empty, ephemeral: true });
        return;
      }

      const settings = getGuildSettings(interaction.guildId);
      await respond(interaction, {
        content: sanitizeOutput(result.text, {
          allowMentions: Boolean(settings.mentions_enabled),
          allowLinks: Boolean(settings.links_enabled),
        }),
      });
    },
    lang,
  );
}
