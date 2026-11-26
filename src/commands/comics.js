import { AttachmentBuilder, ChannelType } from 'discord.js';
import { slash, langOf, safeExecute } from './util.js';
import { cooldownGate, isPremium } from './guards.js';
import { renderComic } from '../render/memes.js';
import { generateSentence, generateDialog } from '../lib/generator.js';
import { avatarUrl, loadImageOrNull } from '../lib/media.js';
import { plainText, truncate } from '../lib/filters.js';

const messages = {
  en: {
    empty: 'I cannot see any messages to turn into a comic. Check my channel permissions or let me read more.',
  },
  ru: { empty: 'Я не вижу сообщений для комикса. Проверьте права или дайте мне выучить больше.' },
};

export const data = slash('comics', 'Turn recent conversation into a comic strip')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel to read the conversation from')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addIntegerOption((option) => option.setName('panels').setDescription('Panels (2-4)').setMinValue(2).setMaxValue(4))
  .addBooleanOption((option) =>
    option.setName('invented').setDescription('Invent lines instead of using real messages'),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'comics', lang))) return;
      await interaction.deferReply();

      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const premium = isPremium(interaction);
      const requested = interaction.options.getInteger('panels') || 3;
      const count = premium ? requested : Math.min(requested, 3);
      const invented = interaction.options.getBoolean('invented') ?? false;
      const panels = [];

      if (!invented && channel?.messages) {
        try {
          const fetched = await channel.messages.fetch({ limit: 40 });
          const recent = [...fetched.values()]
            .filter((m) => m.content && !m.author.bot && m.content.length > 2)
            .slice(0, count)
            .reverse();
          for (const message of recent) {
            const member = message.member || (await interaction.guild.members.fetch(message.author.id).catch(() => null));
            panels.push({
              text: truncate(plainText(message.content), 180),
              author: member?.displayName || message.author.username,
              avatar: await loadImageOrNull(avatarUrl(message.author, 256)),
            });
          }
        } catch {
          // fall through to invented panels
        }
      }

      if (panels.length < 2) {
        panels.length = 0;
        const lines = invented
          ? generateDialog({
              guild: interaction.guild,
              guildId: interaction.guildId,
              channelId: channel?.id,
              lines: count,
              lang,
            }).split('\n')
          : null;
        for (let i = 0; i < count; i += 1) {
          const member = [...interaction.guild.members.cache.values()].filter((m) => !m.user.bot)[i % Math.max(1, interaction.guild.members.cache.size)];
          const text = lines?.[i]?.replace(/^\*\*.*?\*\*:\s*/, '') ||
            generateSentence({ guildId: interaction.guildId, channelId: channel?.id, minWords: 4, maxWords: 16 }).text;
          panels.push({
            text: plainText(text || '…'),
            author: member?.displayName || interaction.user.username,
            avatar: member ? await loadImageOrNull(avatarUrl(member.user, 256)) : null,
          });
        }
      }

      if (!panels.length) {
        await interaction.editReply(messages[lang]?.empty || messages.en.empty);
        return;
      }

      const buffer = await renderComic({ panels });
      await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: 'comic.png' })] });
    },
    lang,
  );
}
