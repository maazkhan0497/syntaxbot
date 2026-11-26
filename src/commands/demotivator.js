import { AttachmentBuilder, ChannelType } from 'discord.js';
import { slash, langOf, safeExecute } from './util.js';
import { cooldownGate } from './guards.js';
import { renderDemotivator } from '../render/memes.js';
import { resolveMemeImage } from '../lib/media.js';
import { generateSentence } from '../lib/generator.js';
import { plainText } from '../lib/filters.js';

export const data = slash('demotivator', 'Create a demotivational poster')
  .addAttachmentOption((option) => option.setName('image').setDescription('Photo for the poster'))
  .addStringOption((option) => option.setName('title').setDescription('Poster title').setMaxLength(80))
  .addStringOption((option) => option.setName('subtitle').setDescription('Caption under the title').setMaxLength(160))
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
      if (!(await cooldownGate(interaction, 'demotivator', lang))) return;
      await interaction.deferReply();

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const resolved = await resolveMemeImage({ interaction, guildId: interaction.guildId, channel });

      const title =
        interaction.options.getString('title') ||
        generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 3, maxWords: 8 }).text ||
        'SOCIETY';
      const subtitle =
        interaction.options.getString('subtitle') ||
        generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 5, maxWords: 18 }).text ||
        '';

      const buffer = await renderDemotivator({
        image: resolved.image,
        title: plainText(title).toUpperCase(),
        subtitle: plainText(subtitle),
        seed: interaction.guildId,
      });

      await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: 'demotivator.png' })] });
    },
    lang,
  );
}
