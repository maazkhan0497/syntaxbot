import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  applyServerPermissions, STAFF_RANKS,
} from '../lib/server-permissions.js';

const log = logger.child('setuppermissions');
const PREFIX = 'setuppermissions:';

export const data = slash('setuppermissions', 'Configure category and channel permissions for members and staff');

function previewEmbed() {
  return embed({
    title: '🔐 Permission setup',
    description: 'Applies permission overwrites to every category and channel: public areas stay visible to members, Staff Central becomes staff-only, and staff channels are restricted by rank.',
    fields: [
      { name: 'Staff ranks', value: `${STAFF_RANKS.length}`, inline: true },
    ],
    color: config.colors.brand,
    footer: 'Confirm to apply. Nothing is deleted.',
  });
}

function confirmRow(userId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}confirm:${userId}`).setLabel('Confirm').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}cancel:${userId}`).setLabel('Cancel').setEmoji('✖️').setStyle(ButtonStyle.Secondary),
  );
}

function successEmbed(results) {
  return new EmbedBuilder()
    .setColor(results.failed ? config.colors.warn : config.colors.success)
    .setTitle('✅ Permissions Configured!')
    .setDescription([
      '🔐 Permissions: Configured',
      '🛡️ Staff Visibility: Configured',
      '👥 Member Visibility: Configured',
    ].join('\n'))
    .addFields(
      { name: 'Result', value: `✅ ${results.categoriesConfigured} categories · ✅ ${results.channelsConfigured} channels${results.failed ? ` · ⚠️ ${results.failed} failed` : ''}` },
    )
    .setTimestamp();
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server or Administrator.', ephemeral: true });
      return;
    }
    if (!interaction.guild) return;
    const me = interaction.guild.members.me || (await interaction.guild.members.fetchMe().catch(() => null));
    if (!me?.permissions?.has?.(PermissionsBitField.Flags.ManageChannels)) {
      await respond(interaction, {
        embeds: [embed({ title: '❌ Setup Failed!', description: 'I need Manage Channels.', color: config.colors.danger })],
        ephemeral: true,
      });
      return;
    }
    await respond(interaction, {
      embeds: [previewEmbed()],
      components: [confirmRow(interaction.user.id)],
      ephemeral: true,
    });
  });
}

export async function handleSetupPermissionsComponent(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX)) return false;
  const [action, userId] = interaction.customId.slice(PREFIX.length).split(':');
  if (userId !== interaction.user.id) {
    await interaction.reply({ content: 'Run `/setuppermissions` yourself.', ephemeral: true }).catch(() => {});
    return true;
  }
  if (action === 'cancel') {
    await interaction.update({ embeds: [embed({ title: '✖️ Cancelled', description: 'Nothing changed.', color: config.colors.muted })], components: [] }).catch(() => {});
    return true;
  }
  if (action !== 'confirm') return false;

  try { await interaction.deferUpdate(); } catch (e) { log.warn('defer failed', e); return true; }

  try {
    const progress = new EmbedBuilder().setColor(config.colors.brand).setTitle('🔐 Configuring permissions…').setDescription('Starting…').setTimestamp();
    const results = await applyServerPermissions(interaction.guild, {
      onProgress: ({ done, total, result }) => {
        const bar = '`' + '█'.repeat(Math.round((done / total) * 10)) + '░'.repeat(10 - Math.round((done / total) * 10)) + '`';
        progress.setDescription([`${bar} **${done}/${total}**`, '', `${result.status === 'failed' ? '⚠️' : '✅'} **${result.name}**`].join('\n'));
        interaction.editReply({ embeds: [progress] }).catch(() => {});
      },
    });
    await interaction.editReply({ embeds: [successEmbed(results)], components: [] });
  } catch (error) {
    log.error('permission setup failed', error);
    await interaction.editReply({ content: `❌ Setup Failed! ${error.message || 'Discord rejected the request.'}`, embeds: [], components: [] }).catch(() => {});
  }
  return true;
}

export const __testing = { previewEmbed, confirmRow, successEmbed, PREFIX };
