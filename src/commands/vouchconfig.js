import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { getVouchSettings, updateVouchSettings, vouchColor } from '../lib/vouches.js';

function summary(settings) {
  return [
    `Vouch channel: ${settings.vouch_channel_id ? `<#${settings.vouch_channel_id}>` : 'any channel'}`,
    `Log channel: ${settings.log_channel_id ? `<#${settings.log_channel_id}>` : 'not set'}`,
    `Cooldown: ${settings.cooldown_hours ? `${settings.cooldown_hours}h per member` : 'off'}`,
    `Minimum account age: ${settings.min_account_age_days ? `${settings.min_account_age_days} days` : 'off'}`,
    `Required role: ${settings.required_role_id ? `<@&${settings.required_role_id}>` : 'none'}`,
    `Self-vouches: ${settings.allow_self ? 'allowed' : 'blocked'}`,
    `Embed colour: ${settings.color}`,
  ].join('\n');
}

export const data = slash('vouchconfig', 'Configure the vouch channel, anti-abuse rules and vouch embed')
  .addChannelOption((o) => o.setName('vouch_channel').setDescription('Where vouches are accepted and posted'))
  .addChannelOption((o) => o.setName('log_channel').setDescription('Private channel for vouch logs'))
  .addIntegerOption((o) => o.setName('cooldown_hours').setDescription('Hours between a member’s vouches (0 disables)').setMinValue(0).setMaxValue(720))
  .addIntegerOption((o) => o.setName('min_account_age_days').setDescription('Minimum Discord account age to vouch (0 disables)').setMinValue(0).setMaxValue(365))
  .addRoleOption((o) => o.setName('required_role').setDescription('Role members must hold to vouch'))
  .addBooleanOption((o) => o.setName('clear_required_role').setDescription('Remove the required-role restriction'))
  .addBooleanOption((o) => o.setName('allow_self').setDescription('Allow members to vouch for themselves'))
  .addStringOption((o) => o.setName('color').setDescription('Embed colour as a hex code, e.g. #57f287').setMinLength(6).setMaxLength(7));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to configure vouches.', ephemeral: true });
      return;
    }

    const patch = {};
    const vouchChannel = interaction.options.getChannel('vouch_channel');
    const logChannel = interaction.options.getChannel('log_channel');
    const cooldown = interaction.options.getInteger('cooldown_hours');
    const minAge = interaction.options.getInteger('min_account_age_days');
    const requiredRole = interaction.options.getRole('required_role');
    const clearRole = interaction.options.getBoolean('clear_required_role');
    const allowSelf = interaction.options.getBoolean('allow_self');
    const color = interaction.options.getString('color');

    if (vouchChannel) patch.vouch_channel_id = vouchChannel.id;
    if (logChannel) patch.log_channel_id = logChannel.id;
    if (cooldown !== null) patch.cooldown_hours = cooldown;
    if (minAge !== null) patch.min_account_age_days = minAge;
    if (requiredRole) patch.required_role_id = requiredRole.id;
    if (clearRole) patch.required_role_id = null;
    if (allowSelf !== null) patch.allow_self = allowSelf ? 1 : 0;
    if (color) {
      if (!/^#?[0-9a-f]{6}$/i.test(color)) {
        await respond(interaction, { content: 'Colour must be a hex code such as `#57f287`.', ephemeral: true });
        return;
      }
      patch.color = color.startsWith('#') ? color.toLowerCase() : `#${color.toLowerCase()}`;
    }

    const saved = Object.keys(patch).length ? updateVouchSettings(interaction.guildId, patch) : getVouchSettings(interaction.guildId);
    await respond(interaction, {
      embeds: [embed({
        title: Object.keys(patch).length ? 'Vouch settings saved' : 'Vouch settings',
        description: summary(saved),
        color: vouchColor(saved.color),
        footer: saved.vouch_channel_id ? 'Members submit with /vouch user reason' : 'Set a vouch channel to accept vouches',
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
