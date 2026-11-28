/**
 * Legacy prefix commands. Slash commands are the primary interface; these exist
 * for servers that still type instead of using the slash menu.
 *
 * Supported: gen/generate, write, bruh, impact, jacque, help, info, promote,
 * vouch, aotr. Any guild prefix works, plus `.`, `P` and `p`, so `.promote`,
 * `Ppromote` and `!promote` all reach the staff promotion flow.
 */
import { AttachmentBuilder, PermissionsBitField } from 'discord.js';
import { getGuildSettings, effectiveChannelConfig, corpusStats } from '../lib/store.js';
import { generateSentence } from '../lib/generator.js';
import { sanitizeOutput, plainText } from '../lib/filters.js';
import { renderBruh, renderImpact } from '../render/memes.js';
import { avatarUrl, loadImageOrNull, pickStoredImage, randomMemberAvatar } from '../lib/media.js';
import { checkCooldown } from '../lib/cooldown.js';
import { cooldownFor } from '../lib/premium.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import { getStaffSettings, listStaffRanks, previousRanksFor, promoteMember, roleAssignError } from '../lib/staff.js';
import { isBotOwner } from '../lib/owners.js';
import { getVouchSettings, submitVouch } from '../lib/vouches.js';
import { helpPayload } from '../lib/aotr-help.js';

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
    `\`${prefix}promote @member @rank | reason\` — promote staff`,
    `\`${prefix}vouch @member | reason\` — vouch for a member`,
    `\`${prefix}aotr\` — Attack on Titan: Revolution help desk`,
    '',
    '`.`, `P` and `p` always work as prefixes too.',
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
  const supported = ['gen', 'generate', 'write', 'bruh', 'impact', 'jacque', 'help', 'info', 'promote', 'vouch', 'aotr'];
  if (!supported.includes(command)) return false;

  const guildId = message.guild.id;
  const settings = getGuildSettings(guildId);
  const premium = (await import('../lib/store.js')).isPremiumGuild(guildId);

  if (command === 'help') {
    await message.reply(helpText(prefix));
    return true;
  }

  if (command === 'aotr') {
    await message.reply(helpPayload());
    return true;
  }

  if (command === 'info') {
    const stats = corpusStats(guildId);
    await message.reply(
      `Learned **${stats.messages}** messages from **${stats.channels}** channels (${stats.transitions} transitions, ${stats.images} images).\nDashboard: ${config.publicUrl}`,
    );
    return true;
  }

  if (command === 'promote') {
    if (!message.member?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
      await message.reply('You need the Manage Roles permission to promote staff.');
      return true;
    }
    const afterCommand = content.split(/\s+/).slice(1).join(' ');
    const roleIds = [...afterCommand.matchAll(/<@&(\d+)>/g)].map((match) => match[1]);
    const target = message.mentions.members.first();
    if (!target || !roleIds.length) {
      await message.reply(`Usage: \`${prefix}promote @member @rank | reason\``);
      return true;
    }
    const rankRole = message.guild.roles.cache.get(roleIds[0])
      || await message.guild.roles.fetch(roleIds[0]).catch(() => null);
    const previousRole = roleIds[1]
      ? message.guild.roles.cache.get(roleIds[1]) || await message.guild.roles.fetch(roleIds[1]).catch(() => null)
      : null;
    const cannotAssign = roleAssignError(message.guild, rankRole);
    if (cannotAssign) {
      await message.reply(cannotAssign);
      return true;
    }
    const staffSettings = getStaffSettings(guildId);
    const ranks = listStaffRanks(guildId);
    const previousRanks = previousRole ? [previousRole] : previousRanksFor({ ranks, member: target, newRank: rankRole });
    const reason = afterCommand.replace(/<@[!&]?\d+>/g, ' ').replace(/\s*\|\s*/g, ' ').trim();
    try {
      const result = await promoteMember({
        guild: message.guild,
        member: target,
        rankRole,
        previousRanks,
        reason,
        promotedBy: message.member,
        announce: Boolean(staffSettings.announce_default),
        ping: Boolean(staffSettings.ping_default),
        removePrevious: true,
        settings: staffSettings,
      });
      const notes = [result.announced ? 'Announcement posted.' : 'Announcement not posted.'];
      if (result.warning) notes.push(`⚠️ ${result.warning}`);
      for (const error of result.errors) notes.push(`⚠️ ${error}`);
      await message.reply({ content: `Promoted ${target} to **${rankRole.name}**.\n${notes.join('\n')}`, allowedMentions: { parse: [] } });
    } catch (error) {
      log.error('legacy promote failed', error);
      await message.reply(`Promotion failed: ${error.message}`).catch(() => {});
    }
    return true;
  }

  if (command === 'vouch') {
    const target = message.mentions.users.first();
    if (!target) {
      await message.reply(`Usage: \`${prefix}vouch @member | reason\``);
      return true;
    }
    const vouchSettings = getVouchSettings(guildId);
    const channel = vouchSettings.vouch_channel_id
      ? await message.guild.channels.fetch(vouchSettings.vouch_channel_id).catch(() => null)
      : message.channel;
    const reason = content.split(/\s+/).slice(1).join(' ').replace(/<@[!&]?\d+>/g, ' ').replace(/\s*\|\s*/g, ' ').trim();
    try {
      const result = await submitVouch({
        guild: message.guild,
        author: message.author,
        member: message.member,
        target,
        reason,
        settings: vouchSettings,
        channel,
        sourceChannelId: message.channel.id,
      });
      await message.reply(result.ok
        ? `✅ Vouch submitted for ${target} — they now have **${result.count}** vouches.`
        : result.error);
    } catch (error) {
      log.error('legacy vouch failed', error);
      await message.reply('That vouch could not be submitted.').catch(() => {});
    }
    return true;
  }

  if (!isBotOwner(message.author.id)) {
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
