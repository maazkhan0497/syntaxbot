/**
 * /staffquota — public for every member, including through `,staffquota`.
 *
 * Members are grouped by their highest staff rank. Each line shows the three
 * duties with their real targets and the window each target applies to:
 * messages weekly, support tickets monthly, verified invites weekly.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { quotaSnapshot } from '../lib/staff-quota.js';

const DESCRIPTION_LIMIT = 3900;

function duty(actual, target, unit) {
  return target > 0 ? `${actual}/${target} ${unit}` : `— ${unit}`;
}

function memberLine(row) {
  const msgUnit = row.metric === 'xp' ? 'XP/wk' : 'msg/wk';
  const parts = [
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

function buildEmbed(guild, snapshot, rows, { first = false, page = 1, pages = 1 } = {}) {
  const groups = [];
  for (const rank of snapshot.ranks) {
    const members = rows.filter((row) => row.rank.role_id === rank.role_id);
    if (!members.length) continue;
    const label = rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff';
    const targets = [
      `${Number(rank.weekly_quota) || 0} ${rank.quota_metric === 'xp' ? 'XP' : 'msg'}/wk`,
      `${Number(rank.monthly_ticket_quota) || 0} tickets/mo`,
      `${Number(rank.weekly_invite_quota) || 0} invites/wk`,
    ].join(' · ');
    groups.push({
      id: rank.role_id,
      header: `**${label}** — ${members.length} member${members.length === 1 ? '' : 's'}\nTargets: ${targets}`,
      lines: members.map(memberLine),
    });
  }

  const sections = [];
  if (first) {
    sections.push([
      `**Week** ${snapshot.weekly.range.startDay} → ${snapshot.weekly.range.endDay} · resets <t:${Math.floor(snapshot.weekly.range.endTs / 1000)}:R>`,
      `**Month** ${snapshot.monthly.range.startDay} → ${snapshot.monthly.range.endDay}`,
      snapshot.inviteTracking
        ? 'Invites are counted only when Discord attributes a join to exactly one invite.'
        : '⚠️ Invite tracking is currently unavailable, so invite counts may be incomplete.',
    ].join('\n'));
  }
  for (const group of groups) {
    sections.push([group.header, ...group.lines].join('\n'));
  }

  let description = '';
  for (const section of sections) {
    if (description.length + section.length + 2 > DESCRIPTION_LIMIT) break;
    description += `${description ? '\n\n' : ''}${section}`;
  }
  if (!description) description = 'No staff quota data to show.';

  const shown = rows.filter((row) => description.includes(`<@${row.member.id}>`)).length;
  const hidden = rows.length - shown;
  if (hidden > 0) description += `\n\n…and ${hidden} more member${hidden === 1 ? '' : 's'}. Use \`/staffquota user:@member\` for one person.`;

  return embed({
    title: pages > 1 ? `Staff quota (${page}/${pages})` : 'Staff quota',
    description: description.slice(0, 4096),
    color: rows.every((row) => row.complete) ? config.colors.success : config.colors.warn,
    footer: `${periodFooter(snapshot)}${snapshot.rows.some((row) => !row.complete) ? ' · “below” marks a missed duty' : ''}`,
  });
}

export const data = slash('staffquota', 'View every staff member’s message, ticket and weekly invite progress')
  .addUserOption((o) => o.setName('user').setDescription('Show only this staff member'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const snapshot = await quotaSnapshot(interaction.guild);

    if (!snapshot.rows.length) {
      await respond(interaction, {
        content: snapshot.ranks.length
          ? 'No eligible staff members hold a configured staff role right now.'
          : 'No staff roles were detected yet. Give staff their moderation roles, or add a rank with `/staff rank set`.',
      });
      return;
    }

    const requested = interaction.options.getUser('user');
    if (requested) {
      const rows = snapshot.rows.filter((row) => row.member.id === requested.id);
      if (!rows.length) {
        await respond(interaction, {
          content: `${requested} is not on the staff quota list. Owner, Co-Owner and non-staff members are exempt.`,
          allowedMentions: { parse: [] },
        });
        return;
      }
      await respond(interaction, {
        embeds: [detailEmbed(interaction.guild, rows, snapshot)],
        allowedMentions: { parse: [] },
      });
      return;
    }

    // One embed holds the whole team on normal servers; if it would overflow,
    // split into pages instead of dropping people.
    const embeds = [];
    const pageSize = Math.max(5, Math.ceil(snapshot.rows.length / 5));
    for (let index = 0; index < snapshot.rows.length; index += pageSize) {
      embeds.push({ rows: snapshot.rows.slice(index, index + pageSize) });
    }
    const pages = embeds.length;
    const payload = embeds.slice(0, 10).map((page, index) => buildEmbed(interaction.guild, snapshot, page.rows, {
      first: index === 0, page: index + 1, pages,
    }));
    await respond(interaction, { embeds: payload, allowedMentions: { parse: [] } });
  });
}
