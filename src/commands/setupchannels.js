import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField, ChannelType,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  CATEGORY_SPECS, CATEGORY_COUNT, CHANNEL_COUNT, applyServerStructure,
} from '../lib/server-structure.js';

const log = logger.child('setupchannels');
const PREFIX = 'setupchannels:';

export const data = slash('setupchannels', 'Recreate the full server category and channel structure');

function previewEmbed() {
  return embed({
    title: '📂 Server structure setup',
    description: `This creates (or reuses) **${CATEGORY_COUNT} categories** and **${CHANNEL_COUNT} channels** matching the reference server layout. Existing categories/channels with the same name are reused, never duplicated or deleted.`,
    fields: [
      { name: 'Categories', value: `${CATEGORY_COUNT}`, inline: true },
      { name: 'Channels', value: `${CHANNEL_COUNT}`, inline: true },
    ],
    color: config.colors.brand,
    footer: 'Nothing is deleted. Confirm to proceed.',
  });
}

function confirmRow(userId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}confirm:${userId}`).setLabel('Confirm setup').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX}cancel:${userId}`).setLabel('Cancel').setEmoji('✖️').setStyle(ButtonStyle.Secondary),
  );
}

function successEmbed(results) {
  return new EmbedBuilder()
    .setColor(results.failed ? config.colors.warn : config.colors.success)
    .setTitle('✅ SERVER SETUP COMPLETED!')
    .setDescription([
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
    await respond(interaction, {
      embeds: [previewEmbed()],
      components: [confirmRow(interaction.user.id)],
      ephemeral: true,
    });
  });
}

export async function handleSetupChannelsComponent(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX)) return false;
  const [action, userId] = interaction.customId.slice(PREFIX.length).split(':');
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

    const progress = new EmbedBuilder().setColor(config.colors.brand).setTitle('📂 Setting up channels…').setDescription('Starting…').setTimestamp();
    const results = await applyServerStructure(interaction.guild, {
      onProgress: ({ done, total, result }) => {
        const bar = '`' + '█'.repeat(Math.round((done / total) * 10)) + '░'.repeat(10 - Math.round((done / total) * 10)) + '`';
        progress.setDescription([`${bar} **${done}/${total}**`, '', `${result.status === 'created' ? '✅' : result.status === 'failed' ? '⚠️' : '♻️'} **${result.name}**`].join('\n'));
        interaction.editReply({ embeds: [progress] }).catch(() => {});
      },
    });

    await interaction.editReply({ embeds: [successEmbed(results)], components: [] });
  } catch (error) {
    log.error('channel setup failed', error);
    await interaction.editReply({ content: `❌ Setup Failed! ${error.message || 'Discord rejected the request.'}`, embeds: [], components: [] }).catch(() => {});
  }
  return true;
}

export const __testing = { previewEmbed, confirmRow, successEmbed, PREFIX };
