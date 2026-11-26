import { AttachmentBuilder, ChannelType } from 'discord.js';
import { slash, langOf, safeExecute } from './util.js';
import { cooldownGate } from './guards.js';
import { renderQuote } from '../render/memes.js';
import { resolveMemeImage } from '../lib/media.js';
import { generateSentence } from '../lib/generator.js';
import { plainText } from '../lib/filters.js';

export const data = slash('jacque', 'Turn a phrase into a framed quote card')
  .addStringOption((option) => option.setName('text').setDescription('The quote').setMaxLength(280))
  .addStringOption((option) => option.setName('author').setDescription('Attribution').setMaxLength(80))
  .addAttachmentOption((option) => option.setName('image').setDescription('Background image'))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to generate the quote from')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'jacque', lang))) return;
      await interaction.deferReply();

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const quote =
        interaction.options.getString('text') ||
        generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 4, maxWords: 20 }).text;

      if (!quote) {
        await interaction.editReply('I have nothing to quote yet. Let me read this channel first.');
        return;
      }

      const resolved = await resolveMemeImage({ interaction, guildId: interaction.guildId, channel });
      const author =
        interaction.options.getString('author') ||
        interaction.member?.displayName ||
        interaction.user.username;

      const buffer = await renderQuote({
        image: resolved.image,
        quote: plainText(quote),
        author,
      });

      await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: 'quote.png' })] });
    },
    lang,
  );
}
