import { ActionRowBuilder, AttachmentBuilder, StringSelectMenuBuilder } from 'discord.js';
import { slash, safeExecute } from './util.js';
import { getXPBalance, getXPLeaderboard, getXPRank, getXPSettings, xpProgress } from '../lib/xp.js';
import { xpAccentHex } from '../lib/xp-ui.js';
import { getLeaderboardSettings, leaderboardRange, leaderboardRows, xpLeaderboardPosition } from '../lib/leaderboards.js';
import { renderLeaderboardCard } from '../lib/xp-card.js';
import { logger } from '../lib/logger.js';

const log = logger.child('xpleaderboard');

const BOARDS = [
  { id: 'overall', label: 'Overall XP', description: 'Lifetime XP earned in this server' },
  { id: 'weekly', label: 'Weekly XP', description: 'XP earned this week' },
  { id: 'monthly', label: 'Monthly XP', description: 'XP earned this month' },
];
const BOARD_LABELS = Object.fromEntries(BOARDS.map((board) => [board.id, board.label]));

function boardMenu(active, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('xpleaderboard:board')
      .setPlaceholder('Overall XP')
      .setDisabled(disabled)
      .addOptions(BOARDS.map((board) => ({
        label: board.label,
        value: board.id,
        description: board.description,
        default: board.id === active,
      }))),
  );
}

/** Period bounds for a board, from the guild's leaderboard reset rules. */
function rangeFor(guildId, board) {
  const settings = getLeaderboardSettings(guildId);
  return leaderboardRange(board, {
    timeZone: settings.timezone || 'UTC',
    resetHour: settings.reset_hour,
    weekStart: settings.week_start,
    monthDay: settings.month_day,
  });
}

function entriesFor(interaction, board, range) {
  if (board === 'overall') {
    return getXPLeaderboard(interaction.guildId, 10)
      .map((row) => ({ userId: row.user_id, lifetimeXP: row.total_xp, earnedXP: null }));
  }
  return leaderboardRows(interaction.guildId, 'levels', range).map((row) => ({
    userId: row.user_id,
    // `total_xp` is the lifetime balance joined in from xp_users, so the level
    // stays the member's real level even though the row is ordered by `xp`.
    lifetimeXP: Number(row.total_xp) || 0,
    earnedXP: Number(row.xp) || 0,
  }));
}

/**
 * Where the member who ran the command sits on the board they are looking at:
 * lifetime XP on the overall board, period XP on weekly/monthly.
 */
function viewerFor(interaction, board, range) {
  const userId = interaction.user.id;
  if (board === 'overall') {
    const xp = getXPBalance(interaction.guildId, userId);
    return {
      rank: xp > 0 ? getXPRank(interaction.guildId, userId) : null,
      xp,
      earned: false,
      window: 'all time',
    };
  }
  const { rank, xp } = xpLeaderboardPosition(interaction.guildId, range.startDay, range.endDay, userId);
  return { rank, xp, earned: true, window: board === 'weekly' ? 'this week' : 'this month' };
}

async function buildPayload(interaction, board) {
  const settings = getXPSettings(interaction.guildId);
  const range = board === 'overall' ? null : rangeFor(interaction.guildId, board);
  const entries = entriesFor(interaction, board, range);
  const viewer = viewerFor(interaction, board, range);
  const users = await Promise.all(entries.map((entry) => interaction.client.users.fetch(entry.userId).catch(() => null)));
  const rows = entries.map((entry, index) => {
    const progress = xpProgress(entry.lifetimeXP);
    return {
      username: users[index]?.username || 'unknown',
      avatarURL: users[index]?.displayAvatarURL({ extension: 'png', size: 128 }) || null,
      level: progress.level,
      ratio: progress.ratio,
      earnedXP: entry.earnedXP,
    };
  });

  const image = await renderLeaderboardCard({
    guildName: interaction.guild.name,
    boardLabel: `${BOARD_LABELS[board]} · top ${rows.length || 10}`,
    rows,
    accent: xpAccentHex(settings.icon_type),
    viewer,
  });

  return {
    files: [new AttachmentBuilder(image, { name: 'leaderboard.png' })],
    components: [boardMenu(board)],
    allowedMentions: { parse: [] },
  };
}

export const data = slash('xpleaderboard', 'Show the top 10 XP earners in this server');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await interaction.deferReply();
    const message = await interaction.editReply(await buildPayload(interaction, 'overall'));

    const collector = message.createMessageComponentCollector({ time: 120_000 });
    collector.on('collect', async (component) => {
      if (component.user.id !== interaction.user.id) {
        await component.reply({ content: 'Run `/xpleaderboard` yourself to browse the boards.', ephemeral: true }).catch(() => {});
        return;
      }
      try {
        await component.update(await buildPayload(interaction, component.values[0]));
      } catch (error) {
        log.error('could not switch leaderboard board', error);
        await component.followUp({ content: 'That board could not be rendered. Try again in a moment.', ephemeral: true }).catch(() => {});
      }
    });
    collector.on('end', () => {
      interaction.editReply({ components: [boardMenu('overall', true)] }).catch(() => {});
    });
  });
}
