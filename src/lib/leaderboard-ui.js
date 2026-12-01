import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import {
  METRIC_LABELS,
  PERIOD_LABELS,
  buildLeaderboardEmbed,
  getLeaderboardSettings,
  leaderboardRange,
  leaderboardRows,
} from './leaderboards.js';
import { getXPSettings } from './xp.js';

const PREFIX = 'lbui';
const PAGE_SIZE = 10;
const TTL_MS = 15 * 60 * 1000;

function id(parts) { return [PREFIX, ...parts].join(':'); }
function parse(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== PREFIX) return null;
  const userId = parts[2];
  const issuedAt = Number(parts[3]);
  if (!userId || !Number.isFinite(issuedAt)) return null;
  return { action: parts[1], userId, issuedAt, parts };
}
function expired(issuedAt, now = Date.now()) { return !Number.isFinite(issuedAt) || now - issuedAt > TTL_MS; }

function clampPage(total, page) { return Math.max(0, Math.min(page, Math.max(0, Math.ceil(total / PAGE_SIZE) - 1))); }

function stateFromParts(parts) {
  const period = parts[4] === 'monthly' ? 'monthly' : 'weekly';
  const metric = parts[5] === 'levels' ? 'levels' : 'messages';
  const page = Number(parts[6] || 0);
  return { period, metric, page };
}

function build(guild, period, metric, page) {
  const settings = getLeaderboardSettings(guild.id);
  const range = leaderboardRange(period, {
    timeZone: settings.timezone || 'UTC',
    resetHour: settings.reset_hour,
    weekStart: settings.week_start,
    monthDay: settings.month_day,
  });
  const rows = leaderboardRows(guild.id, metric, range, 50);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = clampPage(rows.length, page);
  const slice = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const xpSettings = getXPSettings(guild.id);
  const embed = buildLeaderboardEmbed({
    guildName: guild.name,
    guildIconURL: guild.iconURL?.({ size: 128 }) || null,
    metric,
    period,
    rows: slice,
    range,
    iconType: xpSettings.icon_type,
  });
  embed.setFooter({ text: `${guild.name} · page ${safePage + 1}/${pages} · ${PERIOD_LABELS[period]} ${METRIC_LABELS[metric]}`.slice(0, 2048) });
  return { embed, safePage, pages, period, metric };
}

function components(userId, issuedAt, period, metric, page, pages) {
  const otherPeriod = period === 'weekly' ? 'monthly' : 'weekly';
  const otherMetric = metric === 'levels' ? 'messages' : 'levels';
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(id(['prev', userId, issuedAt, period, metric, page])).setLabel('◀ Prev').setStyle(ButtonStyle.Secondary).setDisabled(page <= 0),
      new ButtonBuilder().setCustomId(id(['next', userId, issuedAt, period, metric, page])).setLabel('Next ▶').setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1),
      new ButtonBuilder().setCustomId(id(['period', userId, issuedAt, period, metric, page])).setLabel(`📅 ${PERIOD_LABELS[otherPeriod]}`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(id(['metric', userId, issuedAt, period, metric, page])).setLabel(`📊 ${METRIC_LABELS[otherMetric]}`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(id(['refresh', userId, issuedAt, period, metric, page])).setLabel('🔄').setStyle(ButtonStyle.Secondary),
    ),
  ];
}

export function leaderboardPayload(interaction, period = 'weekly', metric = 'messages', page = 0) {
  const guild = interaction.guild;
  const { embed, safePage, pages } = build(guild, period, metric, page);
  const userId = interaction.user.id;
  const issuedAt = Date.now();
  return { embeds: [embed], components: components(userId, issuedAt, period, metric, safePage, pages), allowedMentions: { parse: [] } };
}

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) await interaction.followUp({ content, flags: 64 });
    else await interaction.reply({ content, flags: 64 });
  } catch { /* closed */ }
}
async function update(interaction, payload) {
  try {
    if (interaction.deferred && !interaction.replied) { await interaction.editReply(payload); return; }
    await interaction.update(payload);
  } catch (error) {
    if ([10062, 40060, 10008].includes(error?.code)) {
      await replyEphemeral(interaction, 'That menu expired. Run the command again.');
      return;
    }
    throw error;
  }
}

export async function handleLeaderboardComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  const parsed = parse(interaction.customId);
  if (!parsed) return false;
  if (parsed.userId !== interaction.user?.id) {
    await replyEphemeral(interaction, `This menu belongs to <@${parsed.userId}>. Run the command yourself.`);
    return true;
  }
  if (expired(parsed.issuedAt)) {
    await replyEphemeral(interaction, 'This menu expired. Run the command again.');
    return true;
  }
  const guild = interaction.guild;
  if (!guild) { await replyEphemeral(interaction, 'This only works in a server.'); return true; }
  const { action, userId, issuedAt, parts } = parsed;
  const { period: curPeriod, metric: curMetric, page: curPage } = stateFromParts(parts);

  let period = curPeriod, metric = curMetric, page = curPage;
  if (action === 'prev') page = curPage - 1;
  else if (action === 'next') page = curPage + 1;
  else if (action === 'period') period = curPeriod === 'weekly' ? 'monthly' : 'weekly';
  else if (action === 'metric') metric = curMetric === 'levels' ? 'messages' : 'levels';
  // refresh keeps same

  const { embed, safePage, pages } = build(guild, period, metric, page);
  await update(interaction, { embeds: [embed], components: components(userId, issuedAt, period, metric, safePage, pages), allowedMentions: { parse: [] } });
  return true;
}
