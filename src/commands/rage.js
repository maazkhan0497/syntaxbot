import { AttachmentBuilder, ChannelType } from 'discord.js';
import { slash, langOf, safeExecute } from './util.js';
import { cooldownGate } from './guards.js';
import { renderRage, FACE_KINDS } from '../render/memes.js';
import { generateSentence } from '../lib/generator.js';
import { plainText } from '../lib/filters.js';

const messages = {
  en: { empty: 'I need some learned messages for panel captions. Try `/read` first.' },
  ru: { empty: 'Мне нужны выученные сообщения для подписей. Сначала `/read`.' },
};

export const data = slash('rage', 'Build a rage comic from generated panels')
  .addStringOption((option) =>
    option
      .setName('panels')
      .setDescription('Panels separated by " | ", optionally "text:face"')
      .setMaxLength(400),
  )
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to generate captions from')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addIntegerOption((option) => option.setName('count').setDescription('Panels to generate (2-4)').setMinValue(2).setMaxValue(4));

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'rage', lang))) return;
      await interaction.deferReply();

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const raw = interaction.options.getString('panels');
      const count = interaction.options.getInteger('count') || 4;
      const panels = [];

      if (raw) {
        for (const [index, chunk] of raw.split('|').slice(0, 4).entries()) {
          const trimmed = chunk.trim();
          if (!trimmed) continue;
          const [text, face] = trimmed.split(':').map((part) => part.trim());
          panels.push({
            text: plainText(text),
            face: FACE_KINDS.includes(face) ? face : FACE_KINDS[index % FACE_KINDS.length],
          });
        }
      } else {
        for (let i = 0; i < count; i += 1) {
          const generated = generateSentence({
            guildId: interaction.guildId,
            channelId: channel?.id,
            minWords: 2,
            maxWords: 8,
          });
          panels.push({
            text: plainText(generated.text || '…'),
            face: FACE_KINDS[i % FACE_KINDS.length],
          });
        }
      }

      if (!panels.length) {
        await interaction.editReply(messages[lang]?.empty || messages.en.empty);
        return;
      }

      const buffer = await renderRage({ panels });
      await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: 'rage.png' })] });
    },
    lang,
  );
}
