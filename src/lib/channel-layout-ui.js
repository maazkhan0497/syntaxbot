/**
 * The restyle UI for `/setupchannels`: a design picker, a preview that says how
 * many channels get renamed versus created, a progress embed and Undo/Redo
 * buttons on the result. Buttons are handled by collectors on the reply, so no
 * global component routing is needed.
 */
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
} from 'discord.js';
import { embed } from '../commands/util.js';
import { config } from './config.js';
import { logger } from './logger.js';
import {
  layoutDesigns, layoutSummary, planLayout, revampLayout, undoLayout, redoLayout,
} from './channel-layout.js';

const log = logger.child('channel-layout-ui');
const TIMEOUT_MS = 10 * 60 * 1000;
const DESIGNS = layoutDesigns();

const ID = {
  pick: 'setupchannels:layout-pick',
  apply: 'setupchannels:layout-apply',
  cancel: 'setupchannels:layout-cancel',
  undo: 'setupchannels:layout-undo',
  redo: 'setupchannels:layout-redo',
};

function summaryLine(summary) {
  return `**${summary.categories} categories · ${summary.channels} channels**`;
}

export function layoutPanel() {
  const panel = embed({
    title: '🎨 Channel layout',
    description: [
      'Pick a design and the bot restyles **this** server: the channels you already have are renamed and moved into the layout instead of being duplicated, so every message stays where it is.',
      '',
      `Designs available: **${DESIGNS.length}**. Anything the design needs that you do not have yet is created, leftovers are left alone, and every change can be undone.`,
      '',
      '*Discord has no API for moving messages between channels, so a restyle renames and re-parents the existing channels rather than rebuilding them.*',
    ].join('\n'),
    color: config.colors.brand,
    footer: 'Nothing is deleted. Undo and redo stay available afterwards.',
  });
  const select = new StringSelectMenuBuilder()
    .setCustomId(ID.pick)
    .setPlaceholder('Choose a design')
    .addOptions(DESIGNS.map((design) => {
      const summary = layoutSummary(design.key);
      return new StringSelectMenuOptionBuilder()
        .setLabel(design.display.slice(0, 100))
        .setValue(design.key)
        .setDescription(`${summary.categories} categories · ${summary.channels} channels`.slice(0, 100));
    }));
  return { embeds: [panel], components: [new ActionRowBuilder().addComponents(select)] };
}

function previewView(summary, plan) {
  const stats = plan?.stats || { reusedChannels: 0, createdChannels: summary.channels, reusedCategories: 0, createdCategories: summary.categories };
  return {
    embeds: [embed({
      title: `🎨 ${summary.display}`,
      description: [
        summaryLine(summary),
        '',
        `Channels renamed/moved: **${stats.reusedChannels}** · created: **${stats.createdChannels}**`,
        `Categories reused: **${stats.reusedCategories}** · created: **${stats.createdCategories}**`,
        '',
        'Renamed channels keep their id, so their messages, pins and permissions stay put.',
      ].join('\n'),
      color: config.colors.brand,
      footer: 'Apply restyles the server now. Undo is offered afterwards.',
    })],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${ID.apply}:${summary.key}`).setLabel('Apply layout').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(ID.cancel).setLabel('Cancel').setStyle(ButtonStyle.Secondary),
    )],
  };
}

function progressView(summary) {
  return new EmbedBuilder()
    .setColor(config.colors.brand)
    .setTitle(`🎨 Applying ${summary.display}…`)
    .setDescription('Starting…')
    .setTimestamp();
}

function resultView(summary, stats) {
  return {
    embeds: [embed({
      title: `✅ ${summary.display} applied`,
      description: [
        `Renamed/moved: **${stats.reusedChannels}** channels · created: **${stats.createdChannels}**`,
        `Categories reused: **${stats.reusedCategories}** · created: **${stats.createdCategories}**`,
        '',
        'Messages stayed where they were: the channels themselves were kept.',
      ].join('\n'),
      color: config.colors.success,
      footer: 'Use the buttons below, or /setupchannels action:undo.',
    })],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(ID.undo).setLabel('Undo').setEmoji('↩️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(ID.redo).setLabel('Redo').setEmoji('↪️').setStyle(ButtonStyle.Secondary),
    )],
  };
}

export function rollbackView(action, result) {
  if (!result.ok) {
    return { embeds: [embed({ title: '↩️ Nothing to roll back', description: result.reason, color: config.colors.muted })], components: [] };
  }
  const summary = layoutSummary(result.designKey);
  const title = action === 'undo' ? '↩️ Layout undone' : '↪️ Layout redone';
  return {
    embeds: [embed({
      title,
      description: `**${summary.display}** — ${summaryLine(summary)}\n\n${
        action === 'undo' ? 'The server is back to the layout it had before the restyle.' : 'The restyle is applied again.'
      }`,
      color: config.colors.brand,
      footer: 'Run /setupchannels action:undo or action:redo any time.',
    })],
    components: [],
  };
}

async function applyDesign(interaction, component, designKey) {
  const summary = layoutSummary(designKey);
  const running = progressView(summary);
  await component.update({ embeds: [running], components: [] });
  const message = component.message;
  let painted = 0;
  const onProgress = ({ done, total, step }) => {
    const at = Date.now();
    if (at - painted < 1200 && done < total) return;
    painted = at;
    const filled = Math.round((done / total) * 10);
    running.setDescription([
      `\`${'█'.repeat(filled)}${'░'.repeat(10 - filled)}\` **${done}/${total}**`,
      '',
      `${step.kind === 'category' ? '📂' : '📝'} ${step.name}`,
    ].join('\n'));
    message.edit({ embeds: [running] }).catch(() => {});
  };

  try {
    const result = await revampLayout(interaction.guild, designKey, { userId: interaction.user.id, onProgress });
    await message.edit(resultView(summary, result.stats));
    await watchRollback(interaction, message);
  } catch (error) {
    log.error('layout apply failed', error);
    await message.edit({
      embeds: [embed({ title: '❌ Layout failed', description: error.message || 'Discord rejected the request.', color: config.colors.danger })],
      components: [],
    }).catch(() => {});
  }
}

export async function runRollback(interaction, action) {
  await interaction.deferReply({ ephemeral: true });
  try {
    const result = action === 'undo' ? await undoLayout(interaction.guild) : await redoLayout(interaction.guild);
    await interaction.editReply(rollbackView(action, result));
  } catch (error) {
    log.error(`${action} failed`, error);
    await interaction.editReply({ content: `❌ ${action === 'undo' ? 'Undo' : 'Redo'} failed: ${error.message || 'Discord rejected the request.'}` }).catch(() => {});
  }
}

async function watchRollback(interaction, message) {
  try {
    const component = await message.awaitMessageComponent({
      time: TIMEOUT_MS,
      filter: (press) => press.user.id === interaction.user.id,
    });
    if (component.customId !== ID.undo && component.customId !== ID.redo) return;
    const action = component.customId === ID.undo ? 'undo' : 'redo';
    await component.deferUpdate();
    await message.edit({ embeds: [embed({ title: `⏳ Running ${action}…`, color: config.colors.brand })], components: [] }).catch(() => {});
    const result = action === 'undo' ? await undoLayout(interaction.guild) : await redoLayout(interaction.guild);
    const view = rollbackView(action, result);
    await message.edit({
      embeds: view.embeds,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(ID.undo).setLabel('Undo').setEmoji('↩️').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(ID.redo).setLabel('Redo').setEmoji('↪️').setStyle(ButtonStyle.Secondary),
      )],
    }).catch(() => {});
    await watchRollback(interaction, message);
  } catch {
    /* collector timed out: /setupchannels action:undo still works */
  }
}

async function watchPreview(interaction, message, designKey) {
  try {
    const component = await message.awaitMessageComponent({
      time: TIMEOUT_MS,
      filter: (press) => press.user.id === interaction.user.id,
    });
    if (component.customId === ID.cancel) {
      await component.update({ embeds: [embed({ title: '✖️ Layout cancelled', description: 'Nothing was changed.', color: config.colors.muted })], components: [] });
      return;
    }
    if (component.customId.startsWith(`${ID.apply}:`)) await applyDesign(interaction, component, designKey);
  } catch {
    /* the preview timed out: run the command again */
  }
}

/** Reply with the picker and follow the selection through to apply. */
export async function runLayoutPicker(interaction) {
  const message = await interaction.reply({ ...layoutPanel(), ephemeral: true, fetchReply: true });
  let picked;
  try {
    picked = await message.awaitMessageComponent({ time: TIMEOUT_MS, filter: (press) => press.user.id === interaction.user.id });
  } catch {
    return;
  }
  const designKey = picked.values?.[0];
  const summary = layoutSummary(designKey);
  if (!summary) {
    await picked.update({ embeds: [embed({ title: 'Unknown design', color: config.colors.danger })], components: [] }).catch(() => {});
    return;
  }
  const plan = planLayout(interaction.guild, designKey);
  await picked.update(previewView(summary, plan));
  await watchPreview(interaction, message, designKey);
}

/** Reply with one design's preview and follow it through to apply. */
export async function runLayoutPreview(interaction, designKey) {
  const summary = layoutSummary(designKey);
  if (!summary) return false;
  const plan = planLayout(interaction.guild, designKey);
  const message = await interaction.reply({ ...previewView(summary, plan), ephemeral: true, fetchReply: true });
  await watchPreview(interaction, message, designKey);
  return true;
}

export const __testing = { ID, DESIGNS, layoutPanel, previewView, resultView, rollbackView };
