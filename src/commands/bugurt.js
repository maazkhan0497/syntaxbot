import { ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute } from './util.js';
import { cooldownGate, isPremium } from './guards.js';
import { generateSentence } from '../lib/generator.js';
import { sanitizeOutput } from '../lib/filters.js';
import { getGuildSettings } from '../lib/store.js';

const messages = {
  en: { empty: 'Not enough learned text here yet — run `/read` first.' },
  ru: { empty: 'Мало выученного текста — сначала `/read`.' },
};

const INTENSIFIERS = ['ЖЕСТЬ', 'КОШМАР', 'АБСУРД', 'НЕВЕРОЯТНО', 'БРЕД', 'ШОК'];
const ENGLISH_INTENSIFIERS = ['WHAT', 'INSANE', 'UNREAL', 'ABSOLUTELY', 'NO WAY'];

export const data = slash('bugurt', 'Generate an absurd, over-the-top rant')
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Channel whose style to use')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addIntegerOption((option) =>
    option.setName('heat').setDescription('How unhinged (1-10)').setMinValue(1).setMaxValue(10),
  );

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      if (!(await cooldownGate(interaction, 'bugurt', lang))) return;
      const channel = interaction.options.getChannel('channel') || interaction.channel;
      const heat = Math.min(10, interaction.options.getInteger('heat') || 5);
      const premium = isPremium(interaction);
      const settings = getGuildSettings(interaction.guildId);

      const parts = [];
      const lines = Math.max(2, Math.min(premium ? 5 : 3, Math.round(heat / 2)));
      for (let i = 0; i < lines; i += 1) {
        const result = generateSentence({
          guildId: interaction.guildId,
          channelId: channel.id,
          minWords: 5,
          maxWords: 20 + heat,
          premium,
        });
        if (result.text) parts.push(result.text);
      }
      if (!parts.length) {
        await respond(interaction, { content: messages[lang]?.empty || messages.en.empty, ephemeral: true });
        return;
      }

      const pool = lang === 'ru' ? INTENSIFIERS : ENGLISH_INTENSIFIERS;
      const shout = pool[Math.floor(Math.random() * pool.length)];
      let text = parts.join(' ');
      if (heat >= 7) text = text.toUpperCase();
      text = `${text} ${shout}${'!'.repeat(Math.max(1, Math.round(heat / 2)))}`;

      await respond(interaction, {
        content: sanitizeOutput(text, {
          allowMentions: Boolean(settings.mentions_enabled),
          allowLinks: Boolean(settings.links_enabled),
        }),
      });
    },
    lang,
  );
}
