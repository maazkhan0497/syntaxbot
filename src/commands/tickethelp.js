/**
 * `/tickethelp` — the complete ticket-system reference.
 *
 * Lists every ticket command, button, in-ticket text trigger, setting and
 * quota hook, so staff do not have to guess what the ticket system can do.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';

export const data = slash('tickethelp', 'Every support-ticket command, button and setting in one place');

const FIELDS = [
  {
    name: '🎟️ Open a ticket',
    value: [
      '`/ticket support` — post the support panel (Manage Server).',
      '`support` · `ticketsupport` · `openticket` — typed as a message, posts the same panel.',
      '🎫 **Open ticket** button — creates a private channel in the configured category for the opener, the bot and the support role.',
      'Intake questions — when configured, the button opens a modal first (up to 5).',
      '`max_per_user` limits how many tickets one member can keep open at once.',
    ].join('\n'),
  },
  {
    name: '🛠️ Inside a ticket — buttons',
    value: [
      '🙋 **Claim** — claim the ticket; permissions follow the configured claim mode.',
      '🔒 **Close ticket** — close and delete the channel.',
      '📝 **Close with reason** — opens a modal, then closes with that reason.',
      'The opener can always close their own ticket; staff actions need Manage Server, Manage Channels or Administrator.',
    ].join('\n'),
  },
  {
    name: '⌨️ Inside a ticket — staff text commands',
    value: [
      '`claim` / `unclaim` — claim or release the ticket.',
      '`add @member` / `remove @member` — give or take channel access.',
      '`rename new-name` — rename the ticket channel.',
      '`move #category` — move the ticket to another category.',
      '`autoclose exclude` — keep this ticket out of inactivity auto-close.',
      '`transcript` — post a transcript to the log channel now.',
      '`close [reason]` — close the ticket with an optional reason.',
    ].join('\n'),
  },
  {
    name: '🔒 Closing, transcripts and ratings',
    value: [
      'Closing marks the ticket closed, saves who closed it and the reason, and deletes the channel after 5 seconds.',
      'Transcripts — a text file of the conversation is posted to the log channel when transcripts are on.',
      'Ratings — the opener gets a 1–5 star DM when ratings are on.',
      'Auto-close — tickets inactive for `autoclose_hours` are closed by a scheduler that runs every 10 minutes.',
      'A member who leaves the server has their open tickets closed automatically.',
    ].join('\n'),
  },
  {
    name: '🧾 Staff ticket logging',
    value: [
      '`/ticket add user count` — log handled tickets for a staff member (Manage Server).',
      '`/ticket remove user count` — correct a staff member’s total (Manage Server).',
      '`/ticket view [user]` — monthly tickets handled against the rank quota.',
      '`/ticket close` — close the ticket in the current channel.',
    ].join('\n'),
  },
  {
    name: '🎛️ Ticket Studio panel',
    value: [
      'Type `tickets` or `ticketpanel` as a message (Manage Server) to post the studio card.',
      '➕ **Add**, ➖ **Remove** and 👁️ **View** buttons open modals and answer privately — the same logging as `/ticket add`, `/ticket remove` and `/ticket view`.',
    ].join('\n'),
  },
  {
    name: '⚙️ Configuration — `/config tickets`',
    value: [
      '`log_channel` — ticket logs and transcripts.',
      '`category` — where new ticket channels are created.',
      '`support_role` — pinged in new tickets and given access.',
      '`max_per_user` (1–10) · `naming` (`{user}` template).',
      '`questions` — comma-separated intake questions (max 5).',
      '`claim_mode` — `view-reply`, `view-only` or `claimer-only-view`.',
      '`autoclose_hours` (0 = off) · `rating` · `transcripts`.',
      '`/config view` shows the current ticket settings.',
    ].join('\n'),
  },
  {
    name: '📊 Quotas',
    value: [
      '`/staff rank set monthly_tickets:<n>` — monthly ticket target for a staff rank.',
      '`/staffquota` — public message, ticket and invite quota progress.',
      'Monthly ticket counts reset with the monthly quota period and are logged with `/ticket add`.',
    ].join('\n'),
  },
];

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, {
      embeds: [
        embed({
          title: '🎫 Ticket system — full reference',
          description: 'Everything the ticket system can do: opening, handling, closing, logging, quotas and configuration.',
          color: config.colors.brand,
          fields: FIELDS,
          footer: 'Staff actions need Manage Server · use /ticket for the commands and /tickethelp for this card',
        }),
      ],
      allowedMentions: { parse: [] },
    });
  });
}
