import { AttachmentBuilder, ChannelType } from 'discord.js';
import { slash, langOf, safeExecute } from './util.js';
import { cooldownGate } from './guards.js';
import { renderImpact } from '../render/memes.js';
import { attachmentUrl, isImageAttachment, loadImageOrNull } from '../lib/media.js';
import { resolveMemeImage } from '../lib/media.js';
import { generateSentence } from '../lib/generator.js';
import { plainText } from '../lib/filters.js';

export const data = slash('impact', 'Create a classic impact-font meme')
  .addAttachmentOption((option) => option.setName('image').setDescription('Background image'))
  .addStringOption((option) => option.setName('top').setDescription('Top text').setMaxLength(120))
  .addStringOption((option) => option.setName('bottom').setDescription('Bottom text').setMaxLength(120))
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to take a picture and caption from')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'impact', lang))) return;
      await interaction.deferReply();

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const attachment = interaction.options.getAttachment('image');
      let image = null;
      if (attachment && isImageAttachment(attachment)) image = await loadImageOrNull(attachmentUrl(attachment));
      if (!image) {
        const resolved = await resolveMemeImage({ interaction, guildId: interaction.guildId, channel });
        image = resolved.image;
      }

      let top = interaction.options.getString('top');
      let bottom = interaction.options.getString('bottom');
      if (!top) top = generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 2, maxWords: 7 }).text;
      if (!bottom) bottom = generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 2, maxWords: 9 }).text;

      const buffer = await renderImpact({
        image,
        top: plainText(top || 'when the bot'),
        bottom: plainText(bottom || 'works first try'),
        seed: interaction.guildId,
      });

      await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: 'impact.png' })] });
    },
    lang,
  );
}
