/**
 * /staffquota — public for every member, including through `,staffquota`.
 *
 * The first half is the staff ladder, highest role to lowest, including ranks
 * nobody holds yet. The second half is the current quota progress, one page at
 * a time. Buttons page through members and the select menu filters to one rank.
 */
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
} from 'discord.js';
import { slash, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { quotaSnapshot } from '../lib/staff-quota.js';
import { logger } from '../lib/logger.js';

const log = logger.child('staffquota');
const PAGE_SIZE = 6;
const COLLECTOR_MS = 180_000;
const QUOTA_EMOJI_NAMES = ['blue_butterfly_holo', 'face_id_success', 'greengift', 'admissiontickets'];

function quotaEmoji(guild, name) {
  const cache = guild?.emojis?.cache;
  const found = typeof cache?.find === 'function' ? cache.find((emoji) => emoji.name === name) : null;
  return found ? `<${found.animated ? 'a' : ''}:${found.name}:${found.id}>` : `:${name}:`;
}

/** The four quota emojis used between sections of the quota message. */
function quotaDivider(guild) {
  return QUOTA_EMOJI_NAMES.map((name) => quotaEmoji(guild, name)).join(' ');
}

function duty(actual, target, unit) {
  return target > 0 ? `${actual}/${target} ${unit}` : `— ${unit}`;
}

function rankLabel(rank, guild) {
  return rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff';
}

function rankTargets(rank) {
  const weekly = Number(rank.weekly_quota) || 0;
  const monthly = Number(rank.monthly_quota) || 0;
  const tickets = Number(rank.monthly_ticket_quota) || 0;
  const invites = Number(rank.weekly_invite_quota) || 0;
  if (!weekly && !monthly && !tickets && !invites) return 'No active requirement';
  const unit = rank.quota_metric === 'xp' ? 'XP' : 'msg';
  return `${weekly} ${unit}/wk · ${monthly} ${unit}/mo · ${tickets} tickets/mo · ${invites} invites/wk`;
}

function memberLine(row, label = null) {
  const msgUnit = row.metric === 'xp' ? 'XP/wk' : 'msg/wk';
  const parts = [
    label ? `**${label}**` : null,
    `<@${row.member.id}>`,
    row.percent === null ? 'no targets' : `**${row.percent}%**`,
    duty(row.messagesWeek, row.targets.messagesWeek, msgUnit),
    duty(row.ticketsMonth, row.targets.ticketsMonth, 'tickets/mo'),
    duty(row.invitesWeek, row.targets.invitesWeek, 'invites/wk'),
    row.complete ? null : 'below',
  ].filter(Boolean);
  return parts.join(' · ');
}

function detailEmbed(guild, rows, snapshot) {
  if (rows.length !== 1) return null;
  const row = rows[0];
  const rank = guild.roles.cache.get(row.rank.role_id);
  const lines = [
    `<@${row.member.id}> · ${rank ? rank.toString() : row.label}`,
    quotaDivider(guild),
    '',
    `**Messages this week:** ${row.messagesWeek}${row.targets.messagesWeek ? ` / ${row.targets.messagesWeek}` : ' (no target)'}${row.metric === 'xp' ? ' XP' : ''}`,
    `**Messages this month:** ${row.messagesMonth}${row.targets.messagesMonth ? ` / ${row.targets.messagesMonth}` : ' (no target)'}`,
    `**Support tickets this month:** ${row.ticketsMonth}${row.targets.ticketsMonth ? ` / ${row.targets.ticketsMonth}` : ' (no target)'}`,
    `**Verified invites this week:** ${row.invitesWeek}${row.targets.invitesWeek ? ` / ${row.targets.invitesWeek}` : ' (no target)'}`,
    `**Verified invites this month:** ${row.invitesMonth}`,
    '',
    row.complete ? '**All configured duties are complete.**' : '**Below at least one configured duty.**',
  ].filter((line, index, all) => line !== '' || all[index - 1] !== '');
  return embed({
    title: 'Staff quota',
    description: lines.join('\n').slice(0, 4096),
    color: row.complete ? config.colors.success : config.colors.warn,
    footer: periodFooter(snapshot),
  });
}

function periodFooter(snapshot) {
  const reset = Math.floor(snapshot.weekly.range.endTs / 1000);
  return `Week ${snapshot.weekly.range.startDay} → ${snapshot.weekly.range.endDay} · month ${snapshot.monthly.range.startDay} → ${snapshot.monthly.range.endDay} · resets <t:${reset}:R> · Owner and Co-Owner are exempt`;
}

function selectedRows(snapshot, selected) {
  const rows = selected === 'all'
    ? snapshot.rows
    : snapshot.rows.filter((row) => row.rank.role_id === selected);
  const order = new Map(snapshot.ranks.map((rank, index) => [rank.role_id, index]));
  return [...rows].sort((a, b) => {
    const rankDiff = (order.get(a.rank.role_id) ?? 999) - (order.get(b.rank.role_id) ?? 999);
    if (rankDiff) return rankDiff;
    if (a.percent === null && b.percent === null) return a.member.displayName.localeCompare(b.member.displayName);
    if (a.percent === null) return 1;
    if (b.percent === null) return -1;
    return a.percent - b.percent || a.member.displayName.localeCompare(b.member.displayName);
  });
}

function pageInfo(snapshot, state) {
  const rows = selectedRows(snapshot, state.selected);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(Math.max(0, state.page), pages - 1);
  return {
    rows,
    pages,
    page,
    pageRows: rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
  };
}

function ladderLines(guild, snapshot, selected) {
  const counts = new Map();
  for (const row of snapshot.rows) {
    counts.set(row.rank.role_id, (counts.get(row.rank.role_id) || 0) + 1);
  }
  return snapshot.ranks.map((rank, index) => {
    const role = guild.roles.cache.get(rank.role_id);
    const count = counts.get(rank.role_id) || 0;
    const marker = selected === rank.role_id ? '▶ ' : '';
    return `${marker}**${index + 1}.** ${role ? role.toString() : rankLabel(rank, guild)} — ${count ? `${count} staff` : 'no members'}\n-# ${rankTargets(rank)}`;
  }).join('\n');
}

function buildEmbed(guild, snapshot, state) {
  const info = pageInfo(snapshot, state);
  const filtering = state.selected !== 'all';
  const selectedRank = filtering ? snapshot.ranks.find((rank) => rank.role_id === state.selected) : null;
  const filterLabel = selectedRank ? rankLabel(selectedRank, guild) : 'All staff';
  const progress = info.pageRows.length
    ? info.pageRows.map((row) => memberLine(row, rankLabel(row.rank, guild)))
    : [filtering ? 'No staff currently hold this rank.' : 'No eligible staff members hold a configured staff role right now.'];
  const lines = [
    `**Week** ${snapshot.weekly.range.startDay} → ${snapshot.weekly.range.endDay} · resets <t:${Math.floor(snapshot.weekly.range.endTs / 1000)}:R>`,
    `**Month** ${snapshot.monthly.range.startDay} → ${snapshot.monthly.range.endDay}`,
    snapshot.inviteTracking
      ? 'Invites are counted only when Discord attributes a join to exactly one invite.'
      : '⚠️ Invite tracking is currently unavailable, so invite counts may be incomplete.',
    '',
    '**Staff ladder** · highest → lowest',
    ladderLines(guild, snapshot, state.selected),
    quotaDivider(guild),
    `**${filterLabel} progress** · page ${info.page + 1}/${info.pages} · ${info.rows.length} staff`,
    ...progress,
  ];

  return embed({
    title: selectedRank ? `Staff quota · ${filterLabel}` : 'Staff quota',
    description: lines.join('\n').slice(0, 4096),
    color: !snapshot.rows.length
      ? config.colors.brand
      : snapshot.rows.every((row) => row.complete) ? config.colors.success : config.colors.warn,
    footer: `${periodFooter(snapshot)}${snapshot.rows.some((row) => !row.complete) ? ' · “below” marks a missed duty' : ''}`,
  });
}

function filterMenu(guild, snapshot, selected, disabled = false) {
  const options = [{
    label: 'All staff',
    value: 'all',
    description: `${snapshot.rows.length} staff member${snapshot.rows.length === 1 ? '' : 's'} in the ladder`,
    default: selected === 'all',
  }];
  for (const [index, rank] of snapshot.ranks.slice(0, 24).entries()) {
    const count = snapshot.rows.filter((row) => row.rank.role_id === rank.role_id).length;
    options.push({
      label: `${index + 1}. ${rankLabel(rank, guild)}`.slice(0, 100),
      value: rank.role_id,
      description: `${count} staff · ${rankTargets(rank)}`.slice(0, 100),
      default: selected === rank.role_id,
    });
  }
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('staffquota:filter')
      .setPlaceholder('Filter by staff rank')
      .setDisabled(disabled)
      .addOptions(options),
  );
}

function paginationRow(snapshot, state, disabled = false) {
  const info = pageInfo(snapshot, state);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('staffquota:prev')
      .setLabel('◀ Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled || info.page <= 0),
    new ButtonBuilder()
      .setCustomId('staffquota:page')
      .setLabel(`Page ${info.page + 1}/${info.pages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId('staffquota:next')
      .setLabel('Next ▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled || info.page >= info.pages - 1),
  );
}

function buildPayload(guild, snapshot, state, disabled = false) {
  return {
    embeds: [buildEmbed(guild, snapshot, state)],
    components: [
      filterMenu(guild, snapshot, state.selected, disabled),
      paginationRow(snapshot, state, disabled),
    ],
    allowedMentions: { parse: [] },
  };
}

export const data = slash('staffquota', 'View every staff member’s message, ticket and weekly invite progress')
  .addUserOption((o) => o.setName('user').setDescription('Show only this staff member'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await interaction.deferReply();
    let snapshot = await quotaSnapshot(interaction.guild);

    if (!snapshot.ranks.length) {
      await interaction.editReply({
        content: 'No staff roles were detected yet. Give staff their moderation roles, or add a rank with `/staff rank set`.',
      });
      return;
    }

    const requested = interaction.options.getUser('user');
    if (requested) {
      const rows = snapshot.rows.filter((row) => row.member.id === requested.id);
      if (!rows.length) {
        await interaction.editReply({
          content: `${requested} is not on the staff quota list. Owner, Co-Owner and non-staff members are exempt.`,
          allowedMentions: { parse: [] },
        });
        return;
      }
      await interaction.editReply({
        embeds: [detailEmbed(interaction.guild, rows, snapshot)],
        allowedMentions: { parse: [] },
      });
      return;
    }

    const state = { selected: 'all', page: 0 };
    const message = await interaction.editReply(buildPayload(interaction.guild, snapshot, state));
    const collector = message.createMessageComponentCollector({ time: COLLECTOR_MS });

    collector.on('collect', async (component) => {
      if (component.user.id !== interaction.user.id) {
        await component.reply({
          content: 'Run `/staffquota` yourself to browse the staff ladder.',
          ephemeral: true,
        }).catch(() => {});
        return;
      }
      try {
        if (component.isStringSelectMenu()) {
          state.selected = component.values[0];
          state.page = 0;
          if (state.selected !== 'all' && !snapshot.ranks.some((rank) => rank.role_id === state.selected)) {
            state.selected = 'all';
          }
        } else if (component.customId === 'staffquota:prev') {
          state.page = Math.max(0, state.page - 1);
        } else if (component.customId === 'staffquota:next') {
          state.page += 1;
        } else {
          return;
        }
        await component.update(buildPayload(interaction.guild, snapshot, state));
      } catch (error) {
        log.error('could not update the staff quota view', error);
        await component.followUp({
          content: 'That quota view could not be updated. Try `/staffquota` again.',
          ephemeral: true,
        }).catch(() => {});
      }
    });

    collector.on('end', () => {
      interaction.editReply({
        components: [
          filterMenu(interaction.guild, snapshot, state.selected, true),
          paginationRow(snapshot, state, true),
        ],
      }).catch(() => {});
    });
  });
}
