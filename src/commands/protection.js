import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  getProtectionSettings,
  updateProtectionSettings,
  isProtectionEnabled,
} from '../lib/protection.js';
import {
  BAD_WORDS,
  isWordFilterEnabled,
  updateWordFilterSettings,
} from '../lib/word-filter.js';

const log = logger.child('protection-command');

export const data = slash('protection', 'Anti-nuke, anti-raid and bad-word protection')
  .addSubcommand((s) => s.setName('status').setDescription('Show whether protection is on and the current thresholds'))
  .addSubcommand((s) => s.setName('enable').setDescription('Turn anti-nuke and anti-raid protection on'))
  .addSubcommand((s) => s.setName('disable').setDescription('Turn anti-nuke and anti-raid protection off'))
  .addSubcommand((s) => s.setName('words').setDescription('Bad-word protection: view status, or turn it on or off')
    .addStringOption((o) => o.setName('action').setDescription('What to do (default: show status)')
      .addChoices(
        { name: 'Show status', value: 'status' },
        { name: 'Turn word protection on', value: 'on' },
        { name: 'Turn word protection off', value: 'off' },
      )));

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
      const wordOn = isWordFilterEnabled(guild.id);
      const card = embed({
        title: '🛡️ Anti-nuke & anti-raid protection',
        description: enabled
          ? 'Protection is **ON**. Nuke attempts, raids and bot joins are watched in this server. The bot DMs the original bot owner to decide: let it happen, kick, ban or decline.'
          : 'Protection is **OFF**. Run `/protection enable` to turn it back on.',
        color: enabled ? config.colors.success : config.colors.muted,
        fields: [
          { name: 'Status', value: enabled ? '🟢 Enabled' : '🔴 Disabled', inline: true },
          { name: 'Word protection', value: wordOn ? '🟢 On' : '🔴 Off', inline: true },
          { name: 'Owner approval', value: enabled ? 'DM to the original bot owner' : 'Off', inline: true },
          { name: 'Triggers', value: THRESHOLDS.map((t) => `• ${t}`).join('\n') },
        ],
        footer: '/protection enable · /protection disable',
      });
      await respond(interaction, { embeds: [card], ephemeral: true });
      return;
    }

    if (sub === 'words') {
      const action = interaction.options.getString('action') || 'status';
      if (action === 'status') {
        const wordOn = isWordFilterEnabled(guild.id);
        await respond(interaction, {
          embeds: [embed({
            title: '🚫 Word protection',
            description: wordOn
              ? 'Word protection is **ON**. Messages with slurs or strong profanity are deleted, and the author gets a short warning in the channel.'
              : 'Word protection is **OFF**. Bad-word messages are not deleted in this server.',
            color: wordOn ? config.colors.success : config.colors.muted,
            fields: [
              { name: 'Status', value: wordOn ? '🟢 Enabled' : '🔴 Disabled', inline: true },
              { name: 'Words watched', value: String(BAD_WORDS.length), inline: true },
              { name: 'Who is exempt', value: 'Admins, managers and moderators with Manage Messages or Moderate Members.' },
            ],
            footer: '/protection words action:on · action:off',
          })],
          ephemeral: true,
        });
        return;
      }
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: 'You need Manage Server to change word protection.', ephemeral: true });
        return;
      }
      updateWordFilterSettings(guild.id, { enabled: action === 'on' ? 1 : 0 });
      await respond(interaction, {
        content: action === 'on'
          ? '🚫 Word protection is now **ON** for this server.'
          : '🚫 Word protection is now **OFF** for this server.',
        ephemeral: true,
      });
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
