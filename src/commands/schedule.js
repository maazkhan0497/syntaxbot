/**
 * /schedule — giveaways that start on their own later.
 *
 * create / edit / delete. The scheduler in lib/giveaway-schedules.js turns a
 * due schedule into a normal giveaway, so requirements and prize codes work
 * exactly as they do for /giveaway create.
 */
import { SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { canManageGiveaways, parseDuration } from '../lib/giveaway.js';
import {
  createSchedule, deleteSchedule, getSchedule, updateSchedule,
} from '../lib/giveaway-schedules.js';

const nowSec = () => Math.floor(Date.now() / 1000);
const MAX_WINNERS = 20;

/** Accepts "30m", a unix timestamp, or an ISO date. */
export function parseWhen(text) {
  const value = String(text || '').trim();
  if (/^\d{10}$/.test(value)) return Number(value);
  if (/^\d{13}$/.test(value)) return Math.floor(Number(value) / 1000);
  const iso = Date.parse(value);
  if (Number.isFinite(iso) && /[-:T]/.test(value)) return Math.floor(iso / 1000);
  const relative = parseDuration(value);
  return relative ? nowSec() + relative : 0;
}

function setupOptions(sub) {
  return sub
    .addStringOption((o) => o.setName('duration').setDescription('How long it runs once it starts, e.g. 1h'))
    .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(MAX_WINNERS))
    .addRoleOption((o) => o.setName('role').setDescription('Only members with this role can enter'))
    .addIntegerOption((o) => o.setName('level').setDescription('Minimum server level to enter').setMinValue(0).setMaxValue(500))
    .addStringOption((o) => o.setName('code').setDescription('Private redeem/pass code, DM’d to winners').setMaxLength(200))
    .addStringOption((o) => o.setName('image').setDescription('Image or GIF URL for the embed').setMaxLength(2000));
}

const createSub = setupOptions(new SlashCommandSubcommandBuilder()
  .setName('create')
  .setDescription('Schedule a giveaway')
  .addChannelOption((o) => o.setName('channel').setDescription('Channel to post it in').setRequired(true))
  .addStringOption((o) => o.setName('prize').setDescription('What the winner gets').setRequired(true).setMaxLength(180))
  .addStringOption((o) => o.setName('starts_in').setDescription('When to start: 30m, 2h, a unix time or an ISO date').setRequired(true).setMaxLength(40)));

const editSub = setupOptions(new SlashCommandSubcommandBuilder()
  .setName('edit')
  .setDescription('Change a pending schedule')
  .addIntegerOption((o) => o.setName('schedule_id').setDescription('Schedule ID from /list schedules').setRequired(true).setMinValue(1))
  .addChannelOption((o) => o.setName('channel').setDescription('New channel'))
  .addStringOption((o) => o.setName('prize').setDescription('New prize').setMaxLength(180))
  .addStringOption((o) => o.setName('starts_in').setDescription('New start: 30m, a unix time or an ISO date').setMaxLength(40)));

const deleteSub = new SlashCommandSubcommandBuilder()
  .setName('delete')
  .setDescription('Cancel a pending schedule')
  .addIntegerOption((o) => o.setName('schedule_id').setDescription('Schedule ID from /list schedules').setRequired(true).setMinValue(1));

export const data = slash('schedule', 'Schedule giveaways to start on their own later')
  .addSubcommand(createSub)
  .addSubcommand(editSub)
  .addSubcommand(deleteSub);

function scheduleLine(row) {
  return `#${row.id} · **${row.prize}** · starts <t:${row.starts_at}:R> · runs ${Math.round(row.duration_seconds / 60)}m · ${row.winners} winner${row.winners === 1 ? '' : 's'}`;
}

async function create(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to schedule giveaways.', ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel('channel');
  const startsAt = parseWhen(interaction.options.getString('starts_in', true));
  const duration = parseDuration(interaction.options.getString('duration')) || 3600;
  if (!channel?.isTextBased?.()) {
    await respond(interaction, { content: 'Choose a text channel for the giveaway.', ephemeral: true });
    return;
  }
  if (!startsAt || startsAt <= nowSec()) {
    await respond(interaction, { content: 'Give a start time in the future: `30m`, `2h`, a unix timestamp or an ISO date.', ephemeral: true });
    return;
  }
  const role = interaction.options.getRole('role');
  const row = createSchedule({
    guildId: interaction.guildId,
    channelId: channel.id,
    hostId: interaction.user.id,
    prize: interaction.options.getString('prize', true).trim().slice(0, 180),
    winners: interaction.options.getInteger('winners') || 1,
    durationSeconds: duration,
    startsAt,
    requiredRoleId: role?.id || null,
    requiredLevel: interaction.options.getInteger('level') || 0,
    prizeCode: interaction.options.getString('code') || null,
    imageUrl: interaction.options.getString('image') || null,
  });
  await respond(interaction, {
    embeds: [embed({
      title: 'Giveaway scheduled',
      description: `${scheduleLine(row)}\n\nStarts <t:${row.starts_at}:f> (<t:${row.starts_at}:R>) in ${channel}.`,
      footer: 'Manage it with /schedule edit, /schedule delete or /list schedules',
    })],
    allowedMentions: { parse: [] },
  });
}

async function edit(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to edit schedules.', ephemeral: true });
    return;
  }
  const id = interaction.options.getInteger('schedule_id', true);
  const row = getSchedule(interaction.guildId, id);
  if (!row || row.status !== 'pending') {
    await respond(interaction, { content: 'I could not find a pending schedule with that ID.', ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel('channel');
  const startsText = interaction.options.getString('starts_in');
  const startsAt = startsText ? parseWhen(startsText) : row.starts_at;
  if (!startsAt || startsAt <= nowSec()) {
    await respond(interaction, { content: 'Give a start time in the future, e.g. `30m` or an ISO date.', ephemeral: true });
    return;
  }
  const role = interaction.options.getRole('role');
  const durationText = interaction.options.getString('duration');
  const duration = durationText ? parseDuration(durationText) : 0;
  if (durationText && !duration) {
    await respond(interaction, { content: 'Duration must be between 10 seconds and 60 days, e.g. `1h`.', ephemeral: true });
    return;
  }
  const updated = updateSchedule(interaction.guildId, id, {
    channel_id: channel?.id || row.channel_id,
    prize: interaction.options.getString('prize')?.trim() || row.prize,
    winners: interaction.options.getInteger('winners') || row.winners,
    duration_seconds: duration || row.duration_seconds,
    starts_at: startsAt,
    required_role_id: role ? role.id : row.required_role_id,
    required_level: interaction.options.getInteger('level') ?? row.required_level,
    prize_code: interaction.options.getString('code') || row.prize_code,
    image_url: interaction.options.getString('image') || row.image_url,
  });
  await respond(interaction, {
    content: updated
      ? `✅ Schedule #${updated.id} updated — ${scheduleLine(updated)}`
      : 'I could not update that schedule.',
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function remove(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to delete schedules.', ephemeral: true });
    return;
  }
  const id = interaction.options.getInteger('schedule_id', true);
  await respond(interaction, {
    content: deleteSchedule(interaction.guildId, id)
      ? `🗑 Schedule #${id} cancelled.`
      : 'I could not find a pending schedule with that ID.',
    ephemeral: true,
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create') return create(interaction);
    if (sub === 'edit') return edit(interaction);
    return remove(interaction);
  });
}
