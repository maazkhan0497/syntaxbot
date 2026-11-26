/**
 * Legacy prefix commands. Slash commands are the primary interface; these exist
 * for servers that still type instead of using the slash menu.
 *
 * Supported: gen/generate, write, bruh, impact, jacque, rate?, help, info.
 */
import { AttachmentBuilder } from 'discord.js';
import { getGuildSettings, effectiveChannelConfig, corpusStats } from '../lib/store.js';
import { generateSentence } from '../lib/generator.js';
import { sanitizeOutput, plainText } from '../lib/filters.js';
import { renderBruh, renderImpact } from '../render/memes.js';
import { avatarUrl, loadImageOrNull, pickStoredImage, randomMemberAvatar } from '../lib/media.js';
import { checkCooldown } from '../lib/cooldown.js';
import { cooldownFor } from '../lib/premium.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';

const log = logger.child('legacy');

function helpText(prefix) {
  return [
    `**SyntaxBot** — prefix \`${prefix}\``,
    `\`${prefix}gen\` — sentence from learned messages`,
    `\`${prefix}write\` — a short paragraph`,
    `\`${prefix}bruh [@user]\` — bruh reaction image`,
    `\`${prefix}impact <top> | <bottom>\` — impact meme`,
    `\`${prefix}jacque\` — quote card`,
    `\`${prefix}info\` — server statistics`,
    '',
    'All features are also available as slash commands — see `/help`.',
  ].join('\n');
}

export async function handleLegacyCommand(message, prefix) {
  if (!message.guild || message.author.bot) return false;
  const content = message.content.slice(prefix.length).trim();
  if (!content) return false;

  const [rawCommand, ...rest] = content.split(/\s+/);
  const command = rawCommand.toLowerCase();
  const args = rest.join(' ');
  const supported = ['gen', 'generate', 'write', 'bruh', 'impact', 'jacque', 'help', 'info'];
  if (!supported.includes(command)) return false;

  const guildId = message.guild.id;
  const settings = getGuildSettings(guildId);
  const premium = (await import('../lib/store.js')).isPremiumGuild(guildId);

  if (command === 'help') {
    await message.reply(helpText(prefix));
    return true;
  }

  if (command === 'info') {
    const stats = corpusStats(guildId);
    await message.reply(
      `Learned **${stats.messages}** messages from **${stats.channels}** channels (${stats.transitions} transitions, ${stats.images} images).\nDashboard: ${config.publicUrl}`,
    );
    return true;
  }

  const cooldown = checkCooldown({
    userId: message.author.id,
    guildId,
    command,
    seconds: cooldownFor(premium),
  });
  if (!cooldown.ok) {
    await message.reply(`Slow down — try again in ${cooldown.remaining}s.`);
    return true;
  }

  try {
    if (command === 'gen' || command === 'generate') {
      const result = generateSentence({ guildId, channelId: message.channel.id, minWords: 5, maxWords: 26, premium });
      await message.reply(
        result.text
          ? sanitizeOutput(result.text, {
              allowMentions: Boolean(settings.mentions_enabled),
              allowLinks: Boolean(settings.links_enabled),
            })
          : 'I have nothing learned here yet. Ask an admin to run `/read set enabled:true backfill:true`.',
      );
      return true;
    }

    if (command === 'write') {
      const parts = [];
      for (let i = 0; i < 3; i += 1) {
        const result = generateSentence({ guildId, channelId: message.channel.id, minWords: 6, maxWords: 22, premium });
        if (result.text) parts.push(result.text);
      }
      await message.reply(
        parts.length
          ? sanitizeOutput(parts.join(' '), {
              allowMentions: Boolean(settings.mentions_enabled),
              allowLinks: Boolean(settings.links_enabled),
            })
          : 'Nothing learned yet — try `/read` first.',
      );
      return true;
    }

    if (command === 'bruh') {
      const mentioned = message.mentions.users.first();
      let image = null;
      let author = '';
      if (mentioned) {
        image = await loadImageOrNull(avatarUrl(mentioned, 512));
        author = mentioned.displayName || mentioned.username;
      }
      if (!image) {
        const stored = await pickStoredImage(guildId, message.channel.id);
        image = stored?.image || null;
      }
      if (!image) {
        const random = randomMemberAvatar(message.guild);
        if (random) {
          image = await loadImageOrNull(random.url);
          author = random.member?.displayName || '';
        }
      }
      const caption = args || generateSentence({ guildId, channelId: message.channel.id, minWords: 1, maxWords: 5 }).text || 'bruh';
      const buffer = await renderBruh({ image, caption: plainText(caption), author });
      await message.reply({ content: plainText(caption).slice(0, 200), files: [new AttachmentBuilder(buffer, { name: 'bruh.png' })] });
      return true;
    }

    if (command === 'impact') {
      const [top, bottom] = args.split('|').map((part) => part.trim());
      const stored = await pickStoredImage(guildId, message.channel.id);
      const buffer = await renderImpact({
        image: stored?.image || null,
        top: plainText(top || generateSentence({ guildId, channelId: message.channel.id, minWords: 2, maxWords: 6 }).text || 'when'),
        bottom: plainText(bottom || generateSentence({ guildId, channelId: message.channel.id, minWords: 2, maxWords: 8 }).text || 'it works'),
        seed: guildId,
      });
      await message.reply({ files: [new AttachmentBuilder(buffer, { name: 'impact.png' })] });
      return true;
    }

    if (command === 'jacque') {
      const { renderQuote } = await import('../render/memes.js');
      const quote = generateSentence({ guildId, channelId: message.channel.id, minWords: 4, maxWords: 18 }).text;
      if (!quote) {
        await message.reply('Nothing to quote yet — let me read some messages first.');
        return true;
      }
      const buffer = await renderQuote({ quote: plainText(quote), author: message.member?.displayName || message.author.username });
      await message.reply({ files: [new AttachmentBuilder(buffer, { name: 'quote.png' })] });
      return true;
    }
  } catch (error) {
    log.error(`legacy ${command} failed`, error);
    await message.reply('Something went wrong with that command.').catch(() => {});
    return true;
  }

  return false;
}
