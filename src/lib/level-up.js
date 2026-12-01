import { EmbedBuilder } from 'discord.js';
import { config } from './config.js';
import { getXPSettings } from './xp.js';
import { grantLevelRewards as defaultGrantLevelRewards } from './level-roles.js';

const silentLogger = { warn() {}, error() {} };

/**
 * Grant crossed level roles and post exactly one announcement for a level-up.
 * The configured level channel wins; otherwise a channel whose name contains
 * "level" is used, then the channel where the member levelled up. A failure
 * to send is logged, never swallowed silently.
 */
export async function announceLevelUp({
  guild,
  member,
  user,
  previousLevel,
  level,
  totalXP,
  fallbackChannel = null,
  now = Date.now(),
  settings = null,
  grantLevelRewards = defaultGrantLevelRewards,
  logger = silentLogger,
}) {
  const author = user || member?.user;
  if (!guild || !author) return { granted: [], errors: [], sent: false, channelId: null };

  const xpSettings = settings || getXPSettings(guild.id);
  const { granted, errors } = await grantLevelRewards({
    guild,
    member,
    fromLevel: previousLevel,
    toLevel: level,
  }).catch((error) => ({ granted: [], errors: [error.message] }));
  if (errors.length) logger.warn(`level reward failures in ${guild.name}: ${errors.join(' · ')}`);

  let channel = xpSettings.level_channel_id
    ? await guild.channels.fetch(xpSettings.level_channel_id).catch(() => null)
    : null;
  if (!channel?.isTextBased?.()) {
    // Fall back to a channel whose name suggests it is the level channel,
    // so level-up messages still reach a dedicated channel without manual config.
    channel = guild?.channels?.cache?.find?.((c) =>
      c?.isTextBased?.() && /level/i.test(String(c.name || '')),
    ) || null;
  }
  if (!channel?.isTextBased?.()) channel = fallbackChannel;
  if (!channel?.isTextBased?.()) {
    logger.warn(`no text channel available for the level-up announcement in ${guild.name}`);
    return { granted, errors, sent: false, channelId: null };
  }

  const gained = level - previousLevel;
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setAuthor({
      name: member?.displayName || author.displayName || author.username,
      iconURL: author.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
    })
    .setTitle(gained > 1 ? `🎉 ${gained} levels in one go!` : '🎉 Level up!')
    .setDescription(`<@${author.id}> reached **level ${level}**!`
      + (gained > 1 ? `\nThey climbed all the way from level ${previousLevel}.` : '')
      + (granted.length ? `\n\n**New role${granted.length === 1 ? '' : 's'}:** ${granted.map((role) => role.toString()).join(', ')}` : ''))
    .setFooter({ text: `${guild.name} · ${Number(totalXP || 0).toLocaleString('en-US')} XP total` })
    .setTimestamp(now);

  try {
    await channel.send({
      content: `<@${author.id}>`,
      embeds: [embed],
      allowedMentions: { users: [author.id] },
    });
    return { granted, errors, sent: true, channelId: channel.id || null };
  } catch (error) {
    logger.error(`could not post the level-up announcement in ${guild.name} — check View Channel, Send Messages and Embed Links in the level channel`, error);
    return { granted, errors, sent: false, channelId: channel.id || null };
  }
}
