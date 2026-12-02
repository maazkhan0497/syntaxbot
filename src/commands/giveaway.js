import { MessageFlags } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { isGuildAllowed } from '../lib/guild-access.js';
import { canManageGiveaways } from '../lib/giveaway.js';
import { giveawayPanelPayload } from '../lib/giveaway-panel.js';

export const data = slash('giveaway', 'Open the giveaway studio card (start, end, list, delete)');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const guild = interaction.guild;
    if (!guild || !isGuildAllowed(guild.id)) {
      await respond(interaction, { content: 'This bot is private and only works inside its own server.', ephemeral: true });
      return;
    }
    if (!canManageGiveaways(interaction.member)) {
      await respond(interaction, { content: 'Giveaway staff only.', ephemeral: true });
      return;
    }
    await respond(interaction, giveawayPanelPayload());
  });
}
