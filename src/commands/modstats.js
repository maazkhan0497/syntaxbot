import { PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { getModerationStats, recordModerationAction } from '../lib/store.js';

const ACTIONS = ['warned','kicked','banned','unbanned','timed_out','jailed'];
const LABELS = { warned: 'Warned', kicked: 'Kicked', banned: 'Banned', unbanned: 'Unbanned', timed_out: 'Timed out', jailed: 'Jailed' };

export const data = slash('modstats', 'View or record moderation statistics')
  .addSubcommand((s) => s.setName('view').setDescription('Show 7-day, 14-day and all-time moderation totals'))
  .addSubcommand((s) => s.setName('record').setDescription('Record a moderation action for the statistics')
    .addStringOption((o) => o.setName('action').setDescription('Action to record').setRequired(true)
      .addChoices(...ACTIONS.map((value) => ({ name: LABELS[value], value }))))
    .addUserOption((o) => o.setName('user').setDescription('Member the action concerns').setRequired(true)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'record') {
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers) && !interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
        await respond(interaction, { content: 'You need Moderate Members or Manage Server permission to record actions.', ephemeral: true }); return;
      }
      const action = interaction.options.getString('action');
      const user = interaction.options.getUser('user');
      recordModerationAction({ guildId: interaction.guildId, userId: user.id, moderatorId: interaction.user.id, action });
      await respond(interaction, { content: `Recorded **${LABELS[action]}** for ${user}.`, ephemeral: true });
      return;
    }
    const stats = getModerationStats(interaction.guildId);
    const fields = Object.entries(stats).map(([key, v]) => ({ name: LABELS[key], value: `7 days: **${v.days7}** · 14 days: **${v.days14}** · All time: **${v.all}**` }));
    await respond(interaction, { embeds: [embed({ title: 'Moderation statistics', description: 'Actions recorded with `/staff stats record` since tracking began.', fields })], ephemeral: true });
  });
}
