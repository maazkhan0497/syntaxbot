import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH, countsFor, applyServerStructure, getCategorySpecs,
  designTemplates, isDesignAvailable,
} from '../lib/server-structure.js';
import { TEMPLATE_LABELS } from '../lib/staff-roles.js';
import { runLayoutPicker, runLayoutPreview, runRollback } from '../lib/channel-layout-ui.js';

const log = logger.child('setupchannels');
const PREFIX = 'setupchannels:';

const DESIGN_TEMPLATES = designTemplates();

export const data = slash('setupchannels', 'Create, restyle, undo or redo the server channel layout')
  .addStringOption((o) => o
    .setName('template')
    .setDescription('Create or update the categories/channels of a template')
    .setRequired(false)
    .addChoices(
      { name: '⚔️ AOTR Type 1', value: TEMPLATE_AOTR },
      { name: '🌊 Member Rush 1', value: TEMPLATE_MEMBER_RUSH },
      ...DESIGN_TEMPLATES.map(({ label, template }) => ({ name: label.slice(0, 100), value: template })),
    ))
  .addStringOption((o) => o
    .setName('design')
    .setDescription('Restyle the channels you already have into a saved design')
    .setRequired(false)
    .addChoices(...DESIGN_TEMPLATES.map(({ label, key }) => ({ name: label.slice(0, 100), value: key }))))
  .addStringOption((o) => o
    .setName('action')
    .setDescription('Show every design, or roll the last restyle back')
    .setRequired(false)
    .addChoices(
      { name: '🎨 Design picker', value: 'designs' },
      { name: '↩️ Undo the last restyle', value: 'undo' },
      { name: '↪️ Redo the undone restyle', value: 'redo' },
    ));

function templateLabel(template) {
  const design = DESIGN_TEMPLATES.find((choice) => choice.template === template);
  return design ? design.label : TEMPLATE_LABELS[template] || template;
}

/** Any of the 12 templates; falls back to AOTR when the value is unknown. */
function resolveTemplate(value) {
  if (value === TEMPLATE_MEMBER_RUSH) return TEMPLATE_MEMBER_RUSH;
  if (designTemplates().some((choice) => choice.template === value) || isDesignAvailable(value)) return value;
  return TEMPLATE_AOTR;
}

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
  // Template ids can contain ':' (design:<key>), so encode them into the id.
  const encoded = encodeURIComponent(template);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}confirm:${userId}:${encoded}`).setLabel('Confirm setup').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}cancel:${userId}:${encoded}`).setLabel('Cancel').setEmoji('✖️').setStyle(ButtonStyle.Secondary),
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

    const action = interaction.options?.getString?.('action');
    const design = interaction.options?.getString?.('design');
    if (action === 'undo' || action === 'redo') {
      await runRollback(interaction, action);
      return;
    }
    if (design) {
      const opened = await runLayoutPreview(interaction, design);
      if (!opened) await respond(interaction, { content: 'Unknown design.', ephemeral: true });
      return;
    }
    if (action === 'designs') {
      await runLayoutPicker(interaction);
      return;
    }

    const templateOption = interaction.options?.getString?.('template');
    const template = resolveTemplate(templateOption);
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
  const template = resolveTemplate(decodeURIComponent(templatePart || ''));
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
