import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  getProtectionSettings,
  updateProtectionSettings,
  isProtectionEnabled,
} from '../lib/protection.js';

const log = logger.child('protection-command');

export const data = slash('protection', 'Anti-nuke and anti-raid protection for this server')
  .addSubcommand((s) => s.setName('status').setDescription('Show whether protection is on and the current thresholds'))
  .addSubcommand((s) => s.setName('enable').setDescription('Turn anti-nuke and anti-raid protection on'))
  .addSubcommand((s) => s.setName('disable').setDescription('Turn anti-nuke and anti-raid protection off'));

const THRESHOLDS = [
  '5 destructive actions in 15 seconds',
  '3 channel deletions in 15 seconds',
  '3 role deletions in 15 seconds',
  '5 bans in 15 seconds',
  '5 kicks in 15 seconds',
  '10 joins in 30 seconds (raid)',
];

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const guild = interaction.guild;
    if (!guild) {
      await respond(interaction, { content: 'This only works in a server.', ephemeral: true });
      return;
    }

    const sub = interaction.options.getSubcommand();

    if (sub === 'status') {
      const settings = getProtectionSettings(guild.id);
      const enabled = isProtectionEnabled(guild.id);
      const card = embed({
        title: '🛡️ Anti-nuke & anti-raid protection',
        description: enabled
          ? 'Protection is **ON**. Destructive actions and raids are watched in this server.'
          : 'Protection is **OFF**. Run `/protection enable` to turn it back on.',
        color: enabled ? config.colors.success : config.colors.muted,
        fields: [
          { name: 'Status', value: enabled ? '🟢 Enabled' : '🔴 Disabled', inline: true },
          { name: 'Raid mode', value: enabled ? 'Armed' : 'Off', inline: true },
          { name: 'Triggers', value: THRESHOLDS.map((t) => `• ${t}`).join('\n') },
        ],
        footer: '/protection enable · /protection disable',
      });
      await respond(interaction, { embeds: [card], ephemeral: true });
      return;
    }

    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to change protection.', ephemeral: true });
      return;
    }

    if (sub === 'enable') {
      updateProtectionSettings(guild.id, { enabled: 1 });
      await respond(interaction, { content: '🛡️ Anti-nuke and anti-raid protection is now **ON** for this server.', ephemeral: true });
      return;
    }

    if (sub === 'disable') {
      updateProtectionSettings(guild.id, { enabled: 0 });
      await respond(interaction, { content: '🛡️ Anti-nuke and anti-raid protection is now **OFF** for this server.', ephemeral: true });
      return;
    }
  });
}
