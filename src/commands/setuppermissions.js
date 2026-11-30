import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH,
} from '../lib/server-structure.js';
import { TEMPLATE_LABELS } from '../lib/staff-roles.js';
import {
  applyServerPermissions, getStaffRanks, getStaffOnlyCategories,
} from '../lib/server-permissions.js';

const log = logger.child('setuppermissions');
const PREFIX = 'setuppermissions:';

export const data = slash('setuppermissions', 'Configure category and channel permissions for members and staff')
  .addStringOption((o) => o
    .setName('template')
    .setDescription('Server template to configure')
    .setRequired(false)
    .addChoices(
      { name: '⚔️ AOTR Type 1', value: TEMPLATE_AOTR },
      { name: '🌊 Member Rush 1', value: TEMPLATE_MEMBER_RUSH },
    ));

function templateLabel(template) { return TEMPLATE_LABELS[template] || template; }

function previewEmbed(template = TEMPLATE_AOTR) {
  const ranks = getStaffRanks(template);
  const privateCats = [...getStaffOnlyCategories(template)];
  return embed({
    title: '🔐 Permission setup',
    description: `Template: **${templateLabel(template)}**\n\nApplies permission overwrites to every category and channel: public areas stay visible to members, private staff categories become staff-only, and staff channels are restricted by rank.`,
    fields: [
      { name: 'Staff ranks', value: `${ranks.length}`, inline: true },
      { name: 'Staff-only categories', value: `${privateCats.length}`, inline: true },
      { name: 'Private categories', value: privateCats.join('\n').slice(0, 1024) || '—' },
    ],
    color: config.colors.brand,
    footer: 'Confirm to apply. Nothing is deleted.',
  });
}

function confirmRow(userId, template = TEMPLATE_AOTR) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}confirm:${userId}:${template}`).setLabel('Confirm').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}cancel:${userId}:${template}`).setLabel('Cancel').setEmoji('✖️').setStyle(ButtonStyle.Secondary),
  );
}

function successEmbed(results, template = TEMPLATE_AOTR) {
  return new EmbedBuilder()
    .setColor(results.failed ? config.colors.warn : config.colors.success)
    .setTitle('✅ Permissions Configured!')
    .setDescription([
      `📂 Template: **${templateLabel(template)}**`,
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
    const templateOption = interaction.options?.getString?.('template');
    const template = templateOption === TEMPLATE_MEMBER_RUSH ? TEMPLATE_MEMBER_RUSH : TEMPLATE_AOTR;

    const me = interaction.guild.members.me || (await interaction.guild.members.fetchMe().catch(() => null));
    if (!me?.permissions?.has?.(PermissionsBitField.Flags.ManageChannels)) {
      await respond(interaction, {
        embeds: [embed({ title: '❌ Setup Failed!', description: 'I need Manage Channels.', color: config.colors.danger })],
        ephemeral: true,
      });
      return;
    }
    await respond(interaction, {
      embeds: [previewEmbed(template)],
      components: [confirmRow(interaction.user.id, template)],
      ephemeral: true,
    });
  });
}

export async function handleSetupPermissionsComponent(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX)) return false;
  const [action, userId, templatePart] = interaction.customId.slice(PREFIX.length).split(':');
  const template = templatePart === TEMPLATE_MEMBER_RUSH ? TEMPLATE_MEMBER_RUSH : TEMPLATE_AOTR;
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
    const progress = new EmbedBuilder()
      .setColor(config.colors.brand)
      .setTitle('🔐 Configuring permissions…')
      .setDescription(`Template: **${templateLabel(template)}**\nStarting…`)
      .setTimestamp();
    const results = await applyServerPermissions(interaction.guild, {
      template,
      onProgress: ({ done, total, result }) => {
        const bar = '`' + '█'.repeat(Math.round((done / total) * 10)) + '░'.repeat(10 - Math.round((done / total) * 10)) + '`';
        progress.setDescription([
          `Template: **${templateLabel(template)}**`,
          `${bar} **${done}/${total}**`,
          '',
          `${result.status === 'failed' ? '⚠️' : '✅'} **${result.name}**`,
        ].join('\n'));
        interaction.editReply({ embeds: [progress] }).catch(() => {});
      },
    });
    await interaction.editReply({ embeds: [successEmbed(results, template)], components: [] });
  } catch (error) {
    log.error('permission setup failed', error);
    await interaction.editReply({ content: `❌ Setup Failed! ${error.message || 'Discord rejected the request.'}`, embeds: [], components: [] }).catch(() => {});
  }
  return true;
}

export const __testing = { previewEmbed, confirmRow, successEmbed, PREFIX, templateLabel };
