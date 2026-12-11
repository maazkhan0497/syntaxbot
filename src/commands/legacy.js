/**
 * Text-command entrypoint.
 *
 * Every slash command is reachable with the guild prefix (`,`, `.` and `?`
 * always work)
 * through the universal adapter in `lib/command-prefix.js`. `bruh` is the one
 * text-only command without a slash equivalent, so it keeps its own handler.
 */
import { AttachmentBuilder } from 'discord.js';
import { generateSentence } from '../lib/generator.js';
import { plainText } from '../lib/filters.js';
import { renderBruh } from '../render/memes.js';
import { avatarUrl, loadImageOrNull, pickStoredImage, randomMemberAvatar } from '../lib/media.js';
import { logger } from '../lib/logger.js';
import { handlePrefixedCommand, tokenize } from '../lib/command-prefix.js';
import { enforceMessageCommandChannel } from '../lib/command-channel.js';
import { handleCarryMessage } from '../lib/carry.js';

const log = logger.child('legacy');

export async function handleLegacyCommand(message, prefix) {
  if (!message.guild || message.author.bot) return false;
  // Carry host commands (.kick, .start, .close) run first, so a host can
  // remove a player without touching the moderation /kick command.
  if (await handleCarryMessage(message, prefix)) return true;
  if (await handlePrefixedCommand(message, prefix)) return true;

  const content = message.content.slice(prefix.length).trim();
  const [word, ...rest] = tokenize(content);
  if (String(word || '').toLowerCase() !== 'bruh') return false;
  if (!(await enforceMessageCommandChannel(message))) return true;

  const guildId = message.guild.id;
  try {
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
    const caption = rest.join(' ') || generateSentence({ guildId, channelId: message.channel.id, minWords: 1, maxWords: 5 }).text || 'bruh';
    const buffer = await renderBruh({ image, caption: plainText(caption), author });
    await message.reply({ content: plainText(caption).slice(0, 200), files: [new AttachmentBuilder(buffer, { name: 'bruh.png' })] });
  } catch (error) {
    log.error('legacy bruh failed', error);
    await message.reply('Something went wrong with that command.').catch(() => {});
  }
  return true;
}
