import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { buildVouchLogLine, getVouch, getVouchSettings, markVouchRemoved } from '../lib/vouches.js';

export const data = slash('vouchremove', 'Remove a vouch by its ID (vouch IDs appear on every vouch card)')
  .addIntegerOption((o) => o.setName('id').setDescription('Vouch ID from the vouch card footer').setRequired(true).setMinValue(1))
  .addStringOption((o) => o.setName('reason').setDescription('Why the vouch is being removed').setMaxLength(300));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to remove vouches.', ephemeral: true });
      return;
    }
    const guild = interaction.guild;
    const vouchId = interaction.options.getInteger('id', true);
    const reason = interaction.options.getString('reason') || '';
    const vouch = getVouch(guild.id, vouchId);

    if (!vouch) {
      await respond(interaction, { content: `No vouch #${vouchId} exists in this server.`, ephemeral: true });
      return;
    }
    if (vouch.removed_at) {
      await respond(interaction, {
        content: `Vouch #${vouchId} was already removed <t:${Math.floor(vouch.removed_at / 1000)}:R> by <@${vouch.removed_by}>${vouch.remove_reason ? ` — ${vouch.remove_reason}` : ''}.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    markVouchRemoved(guild.id, vouchId, interaction.user.id, reason);

    if (vouch.channel_id && vouch.message_id) {
      const channel = await guild.channels.fetch(vouch.channel_id).catch(() => null);
      const message = channel?.isTextBased?.()
        ? await channel.messages.fetch(vouch.message_id).catch(() => null)
        : null;
      await message?.delete().catch(() => {});
    }

    const settings = getVouchSettings(guild.id);
    if (settings.log_channel_id) {
      const logChannel = await guild.channels.fetch(settings.log_channel_id).catch(() => null);
      if (logChannel?.isTextBased?.()) {
        await logChannel.send({
          content: buildVouchLogLine({
            action: 'removed',
            targetId: vouch.target_id,
            authorId: vouch.author_id,
            staffId: interaction.user.id,
            reason,
            vouchId,
          }),
          allowedMentions: { parse: [] },
        }).catch(() => {});
      }
    }

    await respond(interaction, {
      embeds: [embed({
        title: `Vouch #${vouchId} removed`,
        description: [
          `Member: <@${vouch.target_id}>`,
          `Vouched by: <@${vouch.author_id}>`,
          `Original reason: ${vouch.reason}`,
          reason ? `Removal reason: ${reason}` : null,
        ].filter(Boolean).join('\n'),
        color: config.colors.success,
        footer: 'Removed vouches stop counting but stay in the audit trail',
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
