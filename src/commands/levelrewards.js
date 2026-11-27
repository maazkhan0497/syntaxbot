import { slash, respond, safeExecute, embed } from './util.js';
import { getXPSettings, listLevelRewards, XP_ICON_NAMES } from '../lib/xp.js';
import { xpIconAttachment, xpIconColor } from '../lib/xp-ui.js';

export const data = slash('levelrewards', 'Show role rewards for reaching levels');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const settings = getXPSettings(interaction.guildId);
    const icon = xpIconAttachment(settings.icon_type);
    const rewards = listLevelRewards(interaction.guildId);
    const description = rewards.length
      ? rewards.map(({ level, role_id: roleId }) => `**Level ${level}** — <@&${roleId}>`).join('\n')
      : 'No role rewards are configured yet. A server manager can add one with `/xp reward set`.';
    await respond(interaction, { embeds: [embed({
      title: 'Level rewards',
      description,
      color: xpIconColor(settings.icon_type),
      author: XP_ICON_NAMES[settings.icon_type],
      thumbnail: icon ? 'attachment://xp-icon.png' : null,
    })], files: icon ? [icon] : [], allowedMentions: { parse: [] } });
  });
}
