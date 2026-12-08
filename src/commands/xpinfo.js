/**
 * The XP info card.
 *
 * `/xpinfo` is no longer a top-level command — the global list is capped at
 * 100, so it lives on as `/xp info`. The card itself is unchanged.
 */
import { respond, embed } from './util.js';
import { getXPSettings, XP_ICON_NAMES } from '../lib/xp.js';
import { xpIconAttachment, xpIconColor } from '../lib/xp-ui.js';

export async function sendXPInfo(interaction) {
  const settings = getXPSettings(interaction.guildId);
  const icon = xpIconAttachment(settings.icon_type);
  const activeBoost = settings.boost_until > Math.floor(Date.now() / 1000);
  const description = [
    `XP earning is **${settings.enabled ? 'enabled' : 'paused'}**.`,
    `Eligible messages award **${settings.min_xp}–${settings.max_xp} XP** with a **${settings.cooldown_seconds}-second** cooldown.`,
    `Daily activity: **${settings.daily_goal} eligible messages** gives **${settings.daily_bonus} bonus XP** once per day.`,
    `Level formula: **100 × level² XP**.`,
    `Current icon: **${XP_ICON_NAMES[settings.icon_type]}**.`,
    settings.level_channel_id ? `Level-up messages are posted in <#${settings.level_channel_id}>.` : 'Level-up messages are off (`/xp config level_channel:` to pick a channel).',
    activeBoost ? `Active server boost: **${settings.boost_multiplier}×** until <t:${settings.boost_until}:R>.` : 'No temporary XP boost is active.',
  ].join('\n');
  await respond(interaction, { embeds: [embed({
    title: 'XP system info',
    description: `${description}${icon ? '' : '\nCustom icon images are not installed yet.'}`,
    color: xpIconColor(settings.icon_type),
    author: XP_ICON_NAMES[settings.icon_type],
    thumbnail: icon ? 'attachment://xp-icon.png' : null,
  })], files: icon ? [icon] : [] });
}
