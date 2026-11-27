import { slash, respond, safeExecute } from './util.js';
import { getXPBalance, getXPSettings } from '../lib/xp.js';
import { buildXPEmbed } from '../lib/xp-ui.js';

export const data = slash('rank', 'Show your or another member’s XP rank card').addUserOption((o) =>
  o.setName('user').setDescription('Member to view (defaults to you)'),
);

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const user = interaction.options.getUser('user') || interaction.user;
    const settings = getXPSettings(interaction.guildId);
    const payload = buildXPEmbed({ guild: interaction.guild, user, totalXP: getXPBalance(interaction.guildId, user.id), iconType: settings.icon_type, title: 'Rank' });
    await respond(interaction, payload);
  });
}
