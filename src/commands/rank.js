import { AttachmentBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { getXPBalance, getXPRank, getXPSettings, xpProgress } from '../lib/xp.js';
import { xpAccentHex } from '../lib/xp-ui.js';
import { renderRankCard } from '../lib/xp-card.js';

export const data = slash('rank', 'Show your or another member’s XP rank card').addUserOption((o) =>
  o.setName('user').setDescription('Member to view (defaults to you)'),
);

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const user = interaction.options.getUser('user') || interaction.user;
    const settings = getXPSettings(interaction.guildId);
    const totalXP = getXPBalance(interaction.guildId, user.id);
    const progress = xpProgress(totalXP);
    const totalMembers = interaction.guild?.memberCount ?? null;

    await interaction.deferReply();
    const card = await renderRankCard({
      username: user.username,
      avatarURL: user.displayAvatarURL({ extension: 'png', size: 256 }),
      level: progress.level,
      xp: progress.inLevel,
      xpNeeded: progress.span,
      totalXP,
      rank: getXPRank(interaction.guildId, user.id),
      totalMembers,
      accent: xpAccentHex(settings.icon_type),
    });

    await respond(interaction, {
      files: [new AttachmentBuilder(card, { name: 'rank.png' })],
      allowedMentions: { parse: [] },
    });
  });
}
