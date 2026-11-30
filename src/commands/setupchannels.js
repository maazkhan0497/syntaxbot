import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH, countsFor, applyServerStructure, getCategorySpecs,
} from '../lib/server-structure.js';
import { TEMPLATE_LABELS } from '../lib/staff-roles.js';

const log = logger.child('setupchannels');
const PREFIX = 'setupchannels:';

export const data = slash('setupchannels', 'Recreate the full server category and channel structure')
  .addStringOption((o) => o
    .setName('template')
    .setDescription('Server template to set up')
    .setRequired(false)
    .addChoices(
      { name: '⚔️ AOTR Type 1', value: TEMPLATE_AOTR },
      { name: '🌊 Member Rush 1', value: TEMPLATE_MEMBER_RUSH },
    ));

function templateLabel(template) { return TEMPLATE_LABELS[template] || template; }

function previewEmbed(template = TEMPLATE_AOTR) {
  const { categories, channels } = countsFor(template);
  return embed({
    title: '📂 Server structure setup',
    description: `Template: **${templateLabel(template)}**\n\nThis creates (or reuses) **${categories} categories** and **${channels} channels** matching that template's layout. Existing categories/channels with the same name are reused, never duplicated or deleted.`,
    fields: [
      { name: 'Categories', value: `${categories}`, inline: true },
      { name: 'Channels', value: `${channels}`, inline: true },
    ],
    color: config.colors.brand,
    footer: 'Nothing is deleted. Confirm to proceed.',
  });
}

function confirmRow(userId, template = TEMPLATE_AOTR) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}confirm:${userId}:${template}`).setLabel('Confirm setup').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}cancel:${userId}:${template}`).setLabel('Cancel').setEmoji('✖️').setStyle(ButtonStyle.Secondary),
  );
}

function successEmbed(results, template = TEMPLATE_AOTR) {
  return new EmbedBuilder()
    .setColor(results.failed ? config.colors.warn : config.colors.success)
    .setTitle('✅ SERVER SETUP COMPLETED!')
    .setDescription([
      `📂 Template: **${templateLabel(template)}**`,
      '📂 Categories: ' + (results.categoriesCreated + results.categoriesUpdated),
      '📝 Channels: ' + (results.channelsCreated + results.channelsUpdated),
      '',
      '━━━━━━━━━━━━━━━━━━━━',
      '',
      '✨ Your server structure is ready!',
    ].join('\n'))
    .addFields(
      { name: 'Result', value: `✅ ${results.categoriesCreated} categories created · ♻️ ${results.categoriesUpdated} updated · ✅ ${results.channelsCreated} channels created · ♻️ ${results.channelsUpdated} updated${results.failed ? ` · ⚠️ ${results.failed} failed` : ''}` },
    )
    .setTimestamp();
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server or Administrator to set up channels.', ephemeral: true });
      return;
    }
    if (!interaction.guild) return;
    const templateOption = interaction.options?.getString?.('template');
    const template = templateOption === TEMPLATE_MEMBER_RUSH ? TEMPLATE_MEMBER_RUSH : TEMPLATE_AOTR;

    const me = interaction.guild.members.me || (await interaction.guild.members.fetchMe().catch(() => null));
    if (!me?.permissions?.has?.(PermissionsBitField.Flags.ManageChannels)) {
      await respond(interaction, {
        embeds: [embed({
          title: '❌ Setup Failed!',
          description: 'I need the **Manage Channels** permission. Grant it in Server Settings → Roles, then run this again.',
          color: config.colors.danger,
        })],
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

export async function handleSetupChannelsComponent(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX)) return false;
  const [action, userId, templatePart] = interaction.customId.slice(PREFIX.length).split(':');
  const template = templatePart === TEMPLATE_MEMBER_RUSH ? TEMPLATE_MEMBER_RUSH : TEMPLATE_AOTR;
  if (userId !== interaction.user.id) {
    await interaction.reply({ content: 'Run `/setupchannels` yourself.', ephemeral: true }).catch(() => {});
    return true;
  }
  if (action === 'cancel') {
    await interaction.update({
      embeds: [embed({ title: '✖️ Channel setup cancelled', description: 'Nothing was changed.', color: config.colors.muted })],
      components: [],
    }).catch(() => {});
    return true;
  }
  if (action !== 'confirm') return false;

  try { await interaction.deferUpdate(); } catch (e) { log.warn('defer failed', e); return true; }

  try {
    const me = interaction.guild.members.me || (await interaction.guild.members.fetchMe().catch(() => null));
    if (!me?.permissions?.has?.(PermissionsBitField.Flags.ManageChannels)) {
      await interaction.editReply({ embeds: [embed({ title: '❌ Setup Failed!', description: 'I need Manage Channels.', color: config.colors.danger })], components: [] });
      return true;
    }

    const progress = new EmbedBuilder()
      .setColor(config.colors.brand)
      .setTitle('📂 Setting up channels…')
      .setDescription(`Template: **${templateLabel(template)}**\nStarting…`)
      .setTimestamp();
    const results = await applyServerStructure(interaction.guild, {
      template,
      onProgress: ({ done, total, result }) => {
        const bar = '`' + '█'.repeat(Math.round((done / total) * 10)) + '░'.repeat(10 - Math.round((done / total) * 10)) + '`';
        progress.setDescription([
          `Template: **${templateLabel(template)}**`,
          `${bar} **${done}/${total}**`,
          '',
          `${result.status === 'created' ? '✅' : result.status === 'failed' ? '⚠️' : '♻️'} **${result.name}**`,
        ].join('\n'));
        interaction.editReply({ embeds: [progress] }).catch(() => {});
      },
    });

    await interaction.editReply({ embeds: [successEmbed(results, template)], components: [] });
  } catch (error) {
    log.error('channel setup failed', error);
    await interaction.editReply({ content: `❌ Setup Failed! ${error.message || 'Discord rejected the request.'}`, embeds: [], components: [] }).catch(() => {});
  }
  return true;
}

export const __testing = { previewEmbed, confirmRow, successEmbed, PREFIX, templateLabel, getCategorySpecs };
