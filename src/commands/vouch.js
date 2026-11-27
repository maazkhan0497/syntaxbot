import { slash, respond, safeExecute } from './util.js';
import { buildVouchConfirmation, getVouchSettings, submitVouch } from '../lib/vouches.js';

export const data = slash('vouch', 'Vouch for a member and build their reputation')
  .addUserOption((o) => o.setName('user').setDescription('Member you are vouching for').setRequired(true))
  .addStringOption((o) => o.setName('reason')
    .setDescription('Why you trust them (5–300 characters)')
    .setRequired(true)
    .setMinLength(5)
    .setMaxLength(300));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const guild = interaction.guild;
    const targetUser = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason', true);
    const settings = getVouchSettings(guild.id);

    const channel = settings.vouch_channel_id
      ? await guild.channels.fetch(settings.vouch_channel_id).catch(() => null)
      : interaction.channel;

    const result = await submitVouch({
      guild,
      author: interaction.user,
      member: interaction.member,
      target: targetUser,
      reason,
      settings,
      channel,
      sourceChannelId: interaction.channelId,
    });

    if (!result.ok) {
      await respond(interaction, { content: result.error, ephemeral: true });
      return;
    }

    await respond(interaction, {
      embeds: [buildVouchConfirmation({
        targetId: targetUser.id,
        count: result.count,
        channelId: result.channelId,
        reason: result.reason,
        vouchId: result.vouchId,
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
