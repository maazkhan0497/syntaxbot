import { slash, respond, safeExecute, embed } from './util.js';
import { getXPSettings, getXPLeaderboard, levelForXP, XP_ICON_NAMES } from '../lib/xp.js';
import { xpIconAttachment, xpIconColor } from '../lib/xp-ui.js';

export const data = slash('xpleaderboard', 'Show the top 10 XP earners in this server');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const settings = getXPSettings(interaction.guildId);
    const rows = getXPLeaderboard(interaction.guildId, 10);
    const description = rows.length
      ? rows.map((row, index) => `**${index + 1}.** <@${row.user_id}> — ${row.total_xp.toLocaleString()} XP · Level ${levelForXP(row.total_xp)}`).join('\n')
      : 'Nobody has earned XP yet. Send eligible messages to get started!';
    const icon = xpIconAttachment(settings.icon_type);
    await respond(interaction, { embeds: [embed({
      title: 'XP leaderboard',
      description,
      color: xpIconColor(settings.icon_type),
      author: XP_ICON_NAMES[settings.icon_type],
      thumbnail: icon ? 'attachment://xp-icon.png' : null,
      footer: `${rows.length} members shown`,
    })], files: icon ? [icon] : [], allowedMentions: { parse: [] } });
  });
}
