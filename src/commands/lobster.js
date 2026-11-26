import { AttachmentBuilder, ChannelType } from 'discord.js';
import { slash, langOf, safeExecute } from './util.js';
import { cooldownGate } from './guards.js';
import { renderLobster } from '../render/memes.js';
import { resolveMemeImage } from '../lib/media.js';
import { generateSentence } from '../lib/generator.js';
import { plainText } from '../lib/filters.js';

export const data = slash('lobster', 'Put decorative gold-framed text on an image')
  .addStringOption((option) => option.setName('text').setDescription('Text to decorate').setMaxLength(120))
  .addAttachmentOption((option) => option.setName('image').setDescription('Background image'))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to generate text from')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'lobster', lang))) return;
      await interaction.deferReply();

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const text =
        interaction.options.getString('text') ||
        generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 2, maxWords: 6 }).text ||
        'bon appétit';

      const resolved = await resolveMemeImage({ interaction, guildId: interaction.guildId, channel });
      const buffer = await renderLobster({ image: resolved.image, text: plainText(text) });

      await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: 'lobster.png' })] });
    },
    lang,
  );
}
