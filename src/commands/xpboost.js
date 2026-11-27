import { PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { getXPSettings, setXPBoost, XP_ICON_NAMES } from '../lib/xp.js';
import { xpIconAttachment, xpIconColor } from '../lib/xp-ui.js';

export const data = slash('xpboost', 'View or set a temporary server XP multiplier')
  .addNumberOption((o) => o.setName('multiplier').setDescription('Multiplier from 1.1× to 5×').setMinValue(1.1).setMaxValue(5))
  .addIntegerOption((o) => o.setName('minutes').setDescription('Boost duration').setMinValue(1).setMaxValue(10080));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const multiplier = interaction.options.getNumber('multiplier');
    const minutes = interaction.options.getInteger('minutes');
    if ((multiplier === null) !== (minutes === null)) {
      await respond(interaction, { content: 'Set both `multiplier` and `minutes`, or leave both blank to view the current boost.', ephemeral: true }); return;
    }
    if (multiplier !== null) {
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
        await respond(interaction, { content: 'You need Manage Server permission to start a server XP boost.', ephemeral: true }); return;
      }
      const settings = setXPBoost(interaction.guildId, multiplier, minutes);
      await respond(interaction, { content: `Started a **${multiplier}× XP boost** for ${minutes} minutes, until <t:${settings.boost_until}:R>.` });
      return;
    }
    const settings = getXPSettings(interaction.guildId);
    const icon = xpIconAttachment(settings.icon_type);
    const active = settings.boost_until > Math.floor(Date.now() / 1000);
    await respond(interaction, { embeds: [embed({ title: 'Server XP boost', description: active
      ? `**${settings.boost_multiplier}× XP** is active until <t:${settings.boost_until}:R>.`
      : 'No temporary XP boost is active. A server manager can start one with `/xpboost multiplier:2 minutes:60`.',
      color: xpIconColor(settings.icon_type),
      author: XP_ICON_NAMES[settings.icon_type],
      thumbnail: icon ? 'attachment://xp-icon.png' : null })], files: icon ? [icon] : [] });
  });
}
