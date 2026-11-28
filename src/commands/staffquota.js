import { MessageFlags } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import {
  QUOTA_METRIC_LABELS, listStaffRanks, quotaPeriod, staffActivity,
} from '../lib/staff.js';

const MAX_LINES = 15;

function bar(ratio) {
  const filled = Math.max(0, Math.min(10, Math.round(ratio * 10)));
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
}

export const data = slash('staffquota', 'Show staff activity against their rank quotas')
  .addStringOption((o) => o.setName('period').setDescription('Which period to check')
    .addChoices({ name: 'This week', value: 'weekly' }, { name: 'This month', value: 'monthly' }))
  .addUserOption((o) => o.setName('user').setDescription('Only show this staff member'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guildId = interaction.guildId;
    const ranks = listStaffRanks(guildId);
    if (!ranks.length) {
      await respond(interaction, {
        content: 'No staff ranks are configured yet. Add them with `/staff rank set` (role, position, weekly and monthly targets), then quotas appear here.',
        ephemeral: true,
      });
      return;
    }

    const period = interaction.options.getString('period') || 'weekly';
    const { range } = quotaPeriod(guildId, period);
    const activity = staffActivity(guildId, range.startDay, range.endDay);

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
      const target = Number(period === 'weekly' ? rank.weekly_quota : rank.monthly_quota) || 0;
      const counts = activity.get(member.id) || { messages: 0, xp: 0 };
      const actual = metric === 'xp' ? counts.xp : counts.messages;
      rows.push({
        member,
        rank,
        metric,
        target,
        actual,
        ratio: target > 0 ? actual / target : null,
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

    const below = rows.filter((row) => row.target > 0 && row.actual < row.target).length;
    const lines = rows.slice(0, MAX_LINES).map((row) => {
      const label = row.rank.label || interaction.guild.roles.cache.get(row.rank.role_id)?.name || 'Staff';
      if (!row.target) {
        return `▫️ <@${row.member.id}> · **${label}** — no target set`;
      }
      const percent = Math.round((row.actual / row.target) * 100);
      return [
        `${row.actual >= row.target ? '✅' : '⚠️'} <@${row.member.id}> · **${label}**`,
        `\`${bar(row.actual / row.target)}\` ${row.actual}/${row.target} ${QUOTA_METRIC_LABELS[row.metric]} (${percent}%)`,
      ].join('\n');
    });
    if (rows.length > MAX_LINES) lines.push(`…and ${rows.length - MAX_LINES} more staff members.`);

    const reset = Math.floor(range.endTs / 1000);
    await respond(interaction, {
      embeds: [embed({
        title: `${period === 'weekly' ? 'Weekly' : 'Monthly'} staff quota`,
        description: lines.join('\n').slice(0, 4096),
        color: below ? config.colors.warn : config.colors.success,
        footer: `${range.startDay} → ${range.endDay} · resets <t:${reset}:R>${below ? ` · ${below} below quota` : ''}`,
      })],
      allowedMentions: { parse: [] },
    });
  });
}
