import { slash, respond, langOf, safeExecute } from './util.js';
import { cooldownGate } from './guards.js';
import { renderBruh } from '../render/memes.js';
import { avatarUrl, isImageAttachment, attachmentUrl, loadImageOrNull, pickStoredImage, randomMemberAvatar } from '../lib/media.js';
import { plainText } from '../lib/filters.js';
import { generateSentence } from '../lib/generator.js';
import { AttachmentBuilder } from 'discord.js';

export const data = slash('bruh', 'Turn an avatar or picture into a "bruh" reaction image')
  .addUserOption((option) => option.setName('user').setDescription('Whose avatar to use'))
  .addAttachmentOption((option) => option.setName('image').setDescription('Image to use instead'))
  .addStringOption((option) => option.setName('text').setDescription('Caption').setMaxLength(120))
  .addChannelOption((option) => option.setName('channel').setDescription('Channel to pull a picture from'));

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'bruh', lang))) return;
      await interaction.deferReply();

      const user = interaction.options.getUser('user');
      const attachment = interaction.options.getAttachment('image');
      const sourceChannel = interaction.options.getChannel('channel') || interaction.channel;

      let image = null;
      let author = '';
      if (user) {
        image = await loadImageOrNull(avatarUrl(user, 512));
        author = user.displayName || user.username;
      }
      if (!image && attachment && isImageAttachment(attachment)) {
        image = await loadImageOrNull(attachmentUrl(attachment));
      }
      if (!image) {
        const stored = await pickStoredImage(interaction.guildId, sourceChannel?.id);
        image = stored?.image || null;
      }
      if (!image) {
        const random = randomMemberAvatar(interaction.guild);
        if (random) {
          image = await loadImageOrNull(random.url);
          author = random.member?.displayName || '';
        }
      }

      let caption = interaction.options.getString('text');
      if (!caption) {
        const generated = generateSentence({ guildId: interaction.guildId, channelId: sourceChannel?.id, minWords: 1, maxWords: 6 });
        caption = generated.text || 'bruh';
      }

      const buffer = await renderBruh({ image, caption: plainText(caption), author });
      await interaction.editReply({
        content: plainText(caption).slice(0, 200),
        files: [new AttachmentBuilder(buffer, { name: 'bruh.png' })],
      });
    },
    lang,
  );
}
