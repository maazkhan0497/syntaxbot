import { MessageFlags } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import {
  QUOTA_METRIC_LABELS, listStaffRanks, quotaPeriod, staffActivity, staffTicketActivity,
} from '../lib/staff.js';

const MAX_LINES = 15;

function bar(ratio) {
  const filled = Math.max(0, Math.min(10, Math.round(ratio * 10)));
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
}

function progress(actual, target, noun) {
  const percent = Math.round((actual / target) * 100);
  return [`\`${bar(actual / target)}\` ${actual}/${target} ${noun} (${percent}%)`, percent];
}

export const data = slash('staffquota', 'Show staff activity against their monthly message and ticket quotas')
  .addStringOption((o) => o.setName('period').setDescription('Which period to check')
    .addChoices({ name: 'This month (messages + tickets)', value: 'monthly' }, { name: 'This week (messages)', value: 'weekly' }))
  .addUserOption((o) => o.setName('user').setDescription('Only show this staff member'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guildId = interaction.guildId;
    const ranks = listStaffRanks(guildId);
    if (!ranks.length) {
      await respond(interaction, {
        content: 'No staff ranks are configured yet. Add them with `/staff rank set` (role, position, monthly messages and monthly tickets), then quotas appear here.',
        ephemeral: true,
      });
      return;
    }

    const period = interaction.options.getString('period') || 'monthly';
    const monthly = period === 'monthly';
    const { range } = quotaPeriod(guildId, period);
    const activity = staffActivity(guildId, range.startDay, range.endDay);
    const tickets = monthly ? staffTicketActivity(guildId, range.startDay, range.endDay) : new Map();

    const requested = interaction.options.getUser('user');
    let members;
    if (requested) {
      const member = await interaction.guild.members.fetch(requested.id).catch(() => null);
      if (!member) {
        await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
        return;
      }
      members = [member];
    } else {
      const fetched = await interaction.guild.members.fetch().catch(() => interaction.guild.members.cache);
      members = [...fetched.values()];
    }

    const rows = [];
    for (const member of members) {
      if (member.user.bot) continue;
      const rank = ranks.find((entry) => member.roles.cache.has(entry.role_id));
      if (!rank) continue;
      const metric = rank.quota_metric === 'xp' ? 'xp' : 'messages';
      const counts = activity.get(member.id) || { messages: 0, xp: 0 };
      const messageTarget = Number(monthly ? rank.monthly_quota : rank.weekly_quota) || 0;
      const messageActual = metric === 'xp' ? counts.xp : counts.messages;
      const ticketTarget = monthly ? Number(rank.monthly_ticket_quota) || 0 : 0;
      const ticketActual = monthly ? Number(tickets.get(member.id)) || 0 : 0;
      const ratios = [];
      if (messageTarget > 0) ratios.push(messageActual / messageTarget);
      if (ticketTarget > 0) ratios.push(ticketActual / ticketTarget);
      rows.push({
        member,
        rank,
        metric,
        messageTarget,
        messageActual,
        ticketTarget,
        ticketActual,
        ratio: ratios.length ? Math.min(...ratios) : null,
        below: (messageTarget > 0 && messageActual < messageTarget) || (ticketTarget > 0 && ticketActual < ticketTarget),
      });
    }

    if (!rows.length) {
      await respond(interaction, {
        content: requested
          ? 'That member does not hold a configured staff rank.'
          : 'Nobody holds a configured staff rank right now.',
        ephemeral: true,
      });
      return;
    }

    // Behind-quota members first, deepest gap first; untargeted ranks last.
    rows.sort((a, b) => {
      if (a.ratio === null && b.ratio === null) return a.member.displayName.localeCompare(b.member.displayName);
      if (a.ratio === null) return 1;
      if (b.ratio === null) return -1;
      return a.ratio - b.ratio || a.member.displayName.localeCompare(b.member.displayName);
    });

    const below = rows.filter((row) => row.below).length;
    const lines = rows.slice(0, MAX_LINES).map((row) => {
      const label = row.rank.label || interaction.guild.roles.cache.get(row.rank.role_id)?.name || 'Staff';
      const head = `${row.below ? '⚠️' : '✅'} <@${row.member.id}> · **${label}**`;
      const parts = [head];
      if (row.messageTarget) {
        parts.push(progress(row.messageActual, row.messageTarget, QUOTA_METRIC_LABELS[row.metric])[0]);
      } else if (monthly) {
        parts.push('▫️ no message target set');
      }
      if (row.ticketTarget) {
        parts.push(progress(row.ticketActual, row.ticketTarget, 'tickets')[0]);
      } else if (monthly) {
        parts.push('▫️ no ticket target set');
      }
      return parts.join('\n');
    });
    if (rows.length > MAX_LINES) lines.push(`…and ${rows.length - MAX_LINES} more staff members.`);

    const reset = Math.floor(range.endTs / 1000);
    await respond(interaction, {
      embeds: [embed({
        title: monthly ? 'Monthly staff quota' : 'Weekly staff quota',
        description: lines.join('\n').slice(0, 4096),
        color: below ? config.colors.warn : config.colors.success,
        footer: `${range.startDay} → ${range.endDay} · resets <t:${reset}:R>${below ? ` · ${below} below quota` : ''}${monthly ? ' · tickets logged with /ticket add' : ''}`,
      })],
      allowedMentions: { parse: [] },
    });
  });
}
