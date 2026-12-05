import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { listStaffRanks, logStaffTickets, quotaPeriod, staffTicketTotal } from '../lib/staff.js';
import { closeTicket, getTicketByChannel, supportPanelPayload } from '../lib/support-tickets.js';

const MONTHLY = 'monthly';

function rankLabelFor(guild, member, ranks) {
  const rank = ranks.find((entry) => member?.roles?.cache?.has(entry.role_id));
  return rank ? (rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff') : null;
}

export const data = slash('ticket', 'Log support tickets staff handled and check monthly ticket counts')
  .addSubcommand((s) => s.setName('add').setDescription('Add handled tickets to a staff member’s monthly total')
    .addUserOption((o) => o.setName('user').setDescription('Staff member who handled the tickets').setRequired(true))
    .addIntegerOption((o) => o.setName('count').setDescription('How many tickets to add (default 1)').setMinValue(1).setMaxValue(500)))
  .addSubcommand((s) => s.setName('remove').setDescription('Correct a staff member’s monthly ticket total')
    .addUserOption((o) => o.setName('user').setDescription('Staff member to correct').setRequired(true))
    .addIntegerOption((o) => o.setName('count').setDescription('How many tickets to remove (default 1)').setMinValue(1).setMaxValue(500)))
  .addSubcommand((s) => s.setName('view').setDescription('Show monthly tickets handled and the ticket quota')
    .addUserOption((o) => o.setName('user').setDescription('Staff member to check (defaults to you)')))
  .addSubcommand((s) => s.setName('support').setDescription('Post the support panel so members can open a ticket'))
  .addSubcommand((s) => s.setName('close').setDescription('Close the support ticket in this channel'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const guildId = interaction.guildId;
    const guild = interaction.guild;
    const ranks = listStaffRanks(guildId);
    const sub = interaction.options.getSubcommand();

    if (sub === 'support') {
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: 'You need Manage Server to post the support panel.', ephemeral: true });
        return;
      }
      await respond(interaction, supportPanelPayload());
      return;
    }

    if (sub === 'close') {
      const ticket = getTicketByChannel(interaction.channelId);
      if (!ticket || ticket.status !== 'open') {
        await respond(interaction, { content: 'This channel is not an open support ticket.', ephemeral: true });
        return;
      }
      await respond(interaction, { content: '🔒 Closing this ticket…', ephemeral: true });
      await closeTicket({ channel: interaction.channel, closer: interaction.user, client: interaction.client });
      return;
    }

    if (sub === 'add' || sub === 'remove') {
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: 'You need Manage Server to log staff tickets.', ephemeral: true });
        return;
      }
      const user = interaction.options.getUser('user', true);
      const amount = interaction.options.getInteger('count') || 1;
      const member = await guild.members.fetch(user.id).catch(() => null);
      if (!member || member.user.bot) {
        await respond(interaction, { content: 'Choose a human member of this server.', ephemeral: true });
        return;
      }
      const delta = sub === 'add' ? amount : -amount;
      const today = logStaffTickets({ guildId, userId: user.id, amount: delta, updatedBy: interaction.user.id });
      const { range } = quotaPeriod(guildId, MONTHLY);
      const total = staffTicketTotal(guildId, user.id, range.startDay, range.endDay);
      const rank = ranks.find((entry) => member.roles.cache.has(entry.role_id));
      const target = Number(rank?.monthly_ticket_quota) || 0;
      await respond(interaction, {
        embeds: [embed({
          title: sub === 'add' ? 'Tickets logged' : 'Tickets corrected',
          description: [
            `${member} · **${rankLabelFor(guild, member, ranks) || 'no staff rank'}**`,
            `Today: **${today}** · this month: **${total}**${target ? ` / ${target} tickets` : ''}`,
          ].join('\n'),
          color: config.colors.success,
          footer: 'Monthly ticket counts reset with the monthly leaderboard period',
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Viewing a ticket count is public, just like /staffquota.
    const user = interaction.options.getUser('user') || interaction.user;
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) {
      await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
      return;
    }
    const { range } = quotaPeriod(guildId, MONTHLY);
    const total = staffTicketTotal(guildId, user.id, range.startDay, range.endDay);
    const rank = ranks.find((entry) => member.roles.cache.has(entry.role_id));
    const target = Number(rank?.monthly_ticket_quota) || 0;
    const percent = target ? Math.round((total / target) * 100) : null;
    await respond(interaction, {
      embeds: [embed({
        title: 'Monthly tickets',
        description: [
          `${member} · **${rankLabelFor(guild, member, ranks) || 'no staff rank'}**`,
          `Handled this month: **${total}**${target ? ` / ${target} (${percent}%)` : ''}`,
        ].join('\n'),
        color: target && total < target ? config.colors.warn : config.colors.success,
        footer: `${range.startDay} → ${range.endDay} · logged with /ticket add`,
      })],
      allowedMentions: { parse: [] },
    });
  });
}
