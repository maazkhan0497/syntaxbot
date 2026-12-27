/**
 * /giveaway — the whole giveaway system as one slash command.
 *
 * create / edit / end / reroll / participants / delete / fix / pause / resume /
 * extra / code / claim. It drives the same tables and helpers as the legacy
 * gstart… bare-text triggers, so both entry points stay consistent.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import {
  buildGiveawayEmbed,
  giveawayEntryComponents,
  buildGiveawayListEmbeds,
  canManageGiveaways,
  chooseGiveawayWinners,
  countEntries,
  createGiveaway,
  deleteGiveaway,
  deliverPrizeCode,
  entryWeight,
  finishGiveaway,
  getGiveaway,
  listActiveGiveaways,
  listEntryRows,
  parseDuration,
  parseMessageId,
  pauseGiveaway,
  refreshGiveawayMessage,
  resumeGiveaway,
  setBonusEntries,
  setGiveawayImage,
  setPrewinner,
  setPrizeCode,
  updateGiveawaySetup,
} from '../lib/giveaway.js';
import { defaultTemplate, findTemplate } from '../lib/giveaway-templates.js';

const MAX_WINNERS = 20;
const nowSec = () => Math.floor(Date.now() / 1000);

const messageOption = (option) => option
  .setName('message_id')
  .setDescription('Giveaway message ID or jump link')
  .setRequired(true)
  .setMinLength(15)
  .setMaxLength(120);

function setupOptions(sub, { requirePrize = false } = {}) {
  let next = sub;
  if (requirePrize) {
    next = next.addStringOption((o) => o.setName('prize').setDescription('What the winner gets').setRequired(true).setMaxLength(180));
  }
  return next
    .addStringOption((o) => o.setName('duration').setDescription('How long it runs, e.g. 1h, 30m or 2d'))
    .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(MAX_WINNERS))
    .addRoleOption((o) => o.setName('role').setDescription('Only members with this role can enter'))
    .addIntegerOption((o) => o.setName('level').setDescription('Minimum server level to enter').setMinValue(0).setMaxValue(500))
    .addStringOption((o) => o.setName('code').setDescription('Private redeem/pass code, DM’d to winners').setMaxLength(200))
    .addStringOption((o) => o.setName('image').setDescription('Image or GIF URL for the embed').setMaxLength(2000))
    .addBooleanOption((o) => o.setName('extra_entries').setDescription('Allow the configured role bonuses (default true)'));
}

export const data = slash('giveaway', 'Create, edit, list, end, reroll and manage giveaways')
  .addSubcommand((s) => setupOptions(s.setName('create').setDescription('Start a giveaway')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to post it in').setRequired(true))
    .addStringOption((o) => o.setName('prize').setDescription('What the winner gets').setRequired(true).setMaxLength(180)), { requirePrize: false })
    .addStringOption((o) => o.setName('template').setDescription('Reuse a saved template')
      .setMaxLength(50))
    .addUserOption((o) => o.setName('prewinner').setDescription('Hidden winner to pick when it ends (optional)')))
  .addSubcommand((s) => setupOptions(s.setName('edit').setDescription('Change a giveaway that is already posted')
    .addStringOption(messageOption), { requirePrize: false })
    .addStringOption((o) => o.setName('prize').setDescription('New prize').setMaxLength(180)))
  .addSubcommand((s) => s.setName('list').setDescription('List every running giveaway in this server'))
  .addSubcommand((s) => s.setName('end').setDescription('End a giveaway now and draw its winners')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('reroll').setDescription('Draw new winners for a finished giveaway')
    .addStringOption(messageOption)
    .addIntegerOption((o) => o.setName('winners').setDescription('How many winners to draw').setMinValue(1).setMaxValue(MAX_WINNERS)))
  .addSubcommand((s) => s.setName('participants').setDescription('List everyone entered in a giveaway')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('delete').setDescription('Delete a giveaway and its entries')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('fix').setDescription('Repair the embed, reaction and countdown of a giveaway')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('pause').setDescription('Pause entries and stop the countdown')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('resume').setDescription('Resume entries and add the paused time back')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('extra').setDescription('Give a member bonus entries')
    .addStringOption(messageOption)
    .addUserOption((o) => o.setName('member').setDescription('Member to adjust').setRequired(true))
    .addIntegerOption((o) => o.setName('count').setDescription('Bonus entries (0 removes them)').setRequired(true).setMinValue(0).setMaxValue(20)))
  .addSubcommand((s) => s.setName('code').setDescription('Attach, replace or clear the winner’s redeem code')
    .addStringOption(messageOption)
    .addStringOption((o) => o.setName('code').setDescription('New code, or "remove" to clear it').setMaxLength(200)))
  .addSubcommand((s) => s.setName('claim').setDescription('Winners: get the redeem code again by DM')
    .addStringOption(messageOption))
  .addSubcommand((s) => s.setName('prepick').setDescription('Hide a winner to use when the giveaway ends')
    .addStringOption(messageOption)
    .addUserOption((o) => o.setName('member').setDescription('Member who will win'))
    .addBooleanOption((o) => o.setName('clear').setDescription('Remove the hidden winner')))
  .addSubcommand((s) => s.setName('winner').setDescription('Choose the winner now and end the giveaway')
    .addStringOption(messageOption)
    .addUserOption((o) => o.setName('member').setDescription('Member who wins').setRequired(true)));

async function findRow(interaction, id) {
  const row = getGiveaway(parseMessageId(id) || id);
  if (!row || row.guild_id !== interaction.guildId) {
    await respond(interaction, { content: 'I could not find that giveaway in this server.', ephemeral: true });
    return null;
  }
  return row;
}

function summarizeEdit(row) {
  const parts = [`**${row.prize}**`];
  parts.push(`${row.winners} winner${Number(row.winners) === 1 ? '' : 's'}`);
  if (row.status === 'active') parts.push(`ends <t:${row.ends_at}:R>`);
  else parts.push('ended');
  parts.push(row.required_level ? `level ${row.required_level}+` : 'no level requirement');
  parts.push(row.required_role_id ? `<@&${row.required_role_id}> required` : 'no role requirement');
  if (row.prize_code) parts.push('code attached');
  return parts.join(' · ');
}

async function create(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to start giveaways.', ephemeral: true });
    return;
  }
  const guild = interaction.guild;
  const channel = interaction.options.getChannel('channel');
  const prizeInput = interaction.options.getString('prize')?.trim();
  const templateName = interaction.options.getString('template')?.trim();
  const template = templateName ? findTemplate(guild.id, templateName) : defaultTemplate(guild.id);
  if (templateName && !template) {
    await respond(interaction, { content: `No template named **${templateName}**. Use \`/template view\` to list them.`, ephemeral: true });
    return;
  }

  const prize = prizeInput || template?.prize || null;
  const duration = parseDuration(interaction.options.getString('duration')) || Number(template?.duration_seconds) || 0;
  if (!prize || !duration) {
    await respond(interaction, { content: 'Provide a prize and a duration, e.g. `/giveaway create channel:#general prize:Nitro duration:1h`.', ephemeral: true });
    return;
  }
  if (!channel?.isTextBased?.()) {
    await respond(interaction, { content: 'Choose a text channel for the giveaway.', ephemeral: true });
    return;
  }

  const role = interaction.options.getRole('role');
  const prewinner = interaction.options.getUser('prewinner');
  if (prewinner) {
    const member = await guild.members.fetch(prewinner.id).catch(() => null);
    if (!member) {
      await respond(interaction, { content: 'I could not find that pre-picked winner in this server.', ephemeral: true });
      return;
    }
  }
  const result = await createGiveaway({
    guild,
    hostId: interaction.user.id,
    parsed: {
      channel,
      duration,
      winners: interaction.options.getInteger('winners') || Number(template?.winners) || 1,
      prize,
      requiredRoleId: role?.id || template?.required_role_id || null,
      requiredLevel: interaction.options.getInteger('level') || Number(template?.required_level) || 0,
      prizeCode: interaction.options.getString('code') || template?.prize_code || null,
      imageUrl: interaction.options.getString('image') || template?.image_url || null,
      extraEntriesEnabled: interaction.options.getBoolean('extra_entries') ?? true,
      prewinnerId: prewinner?.id || null,
    },
  });
  if (!result.ok) {
    const reasons = {
      permissions: `I need View Channel, Send Messages and Embed Links in ${channel}.`,
      limit: 'There are already 25 running giveaways in this server.',
      role: 'That required role does not exist in this server.',
      send: 'I could not post the giveaway in that channel.',
    };
    await respond(interaction, { content: reasons[result.reason] || 'I could not start that giveaway.', ephemeral: true });
    return;
  }
  await respond(interaction, {
    content: `🎉 Giveaway for **${result.prize}** started in ${channel}: ${result.url || `message ${result.messageId}`}${template ? `\nUsing template **${template.name}**.` : ''}`,
    allowedMentions: { parse: [] },
  });
}

async function edit(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to edit giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;

  const durationText = interaction.options.getString('duration');
  const duration = durationText ? parseDuration(durationText) : 0;
  if (durationText && !duration) {
    await respond(interaction, { content: 'Duration must be between 10 seconds and 60 days, e.g. `1h` or `2d`.', ephemeral: true });
    return;
  }
  const role = interaction.options.getRole('role');
  const rawLevel = interaction.options.getInteger('level');
  const code = interaction.options.getString('code');

  const updated = updateGiveawaySetup(row.message_id, {
    prize: interaction.options.getString('prize')?.trim() || row.prize,
    winners: interaction.options.getInteger('winners') || row.winners,
    required_role_id: role ? role.id : row.required_role_id,
    required_level: rawLevel === null ? row.required_level : rawLevel,
    prize_code: code === null ? row.prize_code : (/^remove$/i.test(code) ? null : code),
    image_url: interaction.options.getString('image') || row.image_url,
    extra_entries_enabled: interaction.options.getBoolean('extra_entries') === null
      ? row.extra_entries_enabled
      : (interaction.options.getBoolean('extra_entries') ? 1 : 0),
    ends_at: duration && row.status === 'active' ? nowSec() + duration : row.ends_at,
  });
  if (!updated) {
    await respond(interaction, { content: 'I could not update that giveaway.', ephemeral: true });
    return;
  }
  await refreshGiveawayMessage(interaction.client, updated);
  await respond(interaction, {
    embeds: [embed({ title: 'Giveaway updated', description: summarizeEdit(updated), footer: 'Requirements apply to new entries; existing entries stay.' })],
    allowedMentions: { parse: [] },
  });
}

async function list(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to view giveaways.', ephemeral: true });
    return;
  }
  const embeds = buildGiveawayListEmbeds(listActiveGiveaways(interaction.guildId));
  if (!embeds.length) {
    await respond(interaction, { content: 'There are no running giveaways in this server.', ephemeral: true });
    return;
  }
  await respond(interaction, { embeds, ephemeral: true, allowedMentions: { parse: [] } });
}

async function end(interaction, reroll = false) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to manage giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  if (!reroll && row.status !== 'active') {
    await respond(interaction, { content: 'That giveaway has already ended.', ephemeral: true });
    return;
  }
  if (reroll && row.status === 'active') {
    await respond(interaction, { content: 'End that giveaway first, then reroll it.', ephemeral: true });
    return;
  }
  await interaction.deferReply().catch(() => {});
  const result = await finishGiveaway(interaction.client, row.message_id, {
    reroll,
    winnerCount: interaction.options.getInteger('winners'),
  });
  if (!result.ok) {
    await respond(interaction, { content: 'I could not draw that giveaway.' });
    return;
  }
  const winners = result.winners.map((id) => `<@${id}>`).join(', ');
  await respond(interaction, {
    content: result.winners.length
      ? `${reroll ? '🔄 Rerolled' : '🎉 Ended'} — winner(s): ${winners}${result.codeDelivered ? ' (code DM’d)' : ''}.`
      : `${reroll ? '🔄 Rerolled' : '🎉 Ended'} — there were no valid entries.`,
    allowedMentions: { parse: [] },
  });
}

async function participants(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to view participants.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  const entries = listEntryRows(row.message_id);
  if (!entries.length) {
    await respond(interaction, { content: `Nobody has entered **${row.prize}** yet.`, ephemeral: true });
    return;
  }
  const lines = entries.slice(0, 40).map((entry, index) => {
    const bonus = Number(entry.bonus) || 0;
    return `${index + 1}. <@${entry.user_id}>${bonus ? ` · +${bonus} bonus` : ''}`;
  });
  if (entries.length > 40) lines.push(`…and ${entries.length - 40} more.`);
  await respond(interaction, {
    embeds: [embed({
      title: `🎉 Participants — ${row.prize}`,
      description: lines.join('\n'),
      footer: `${countEntries(row.message_id)} members · ${entryWeight(row.message_id)} total chances`,
    })],
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function remove(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to delete giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  await deleteGiveaway(interaction.client, row);
  await respond(interaction, { content: `🗑 Deleted the giveaway for **${row.prize}**.`, ephemeral: true });
}

async function fix(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to fix giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;

  const channel = await interaction.client.channels.fetch(row.channel_id).catch(() => null);
  const message = await channel?.messages?.fetch(row.message_id).catch(() => null);
  if (!message) {
    await respond(interaction, { content: 'That giveaway message no longer exists. Use `/giveaway delete` to clean up its entries.', ephemeral: true });
    return;
  }
  const repaired = [];
  await message.edit({ embeds: [buildGiveawayEmbed(row)], components: giveawayEntryComponents(row) }).then(() => repaired.push('embed refreshed')).catch(() => {});
  if (row.status === 'active') {
    const hadReaction = await message.reactions?.cache?.some?.((reaction) => reaction.emoji?.name === '🎉');
    if (!hadReaction) {
      await message.react('🎉').then(() => repaired.push('entry reaction restored')).catch(() => {});
    }
  }
  await respond(interaction, {
    content: repaired.length
      ? `🔧 Fixed **${row.prize}** — ${repaired.join(', ')}.`
      : `Everything on **${row.prize}** already looks correct.`,
    ephemeral: true,
  });
}

async function pause(interaction, paused) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to manage giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  const result = paused
    ? await pauseGiveaway(interaction.client, row)
    : await resumeGiveaway(interaction.client, row);
  if (!result.ok) {
    await respond(interaction, { content: result.reason === 'not-paused' ? 'That giveaway is not paused.' : 'That giveaway is not running.', ephemeral: true });
    return;
  }
  await respond(interaction, {
    content: paused ? `⏸ Entries paused for **${row.prize}**.` : `▶️ Entries resumed for **${row.prize}**.`,
  });
}

async function extra(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to adjust entries.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  if (row.status !== 'active') {
    await respond(interaction, { content: 'That giveaway has already ended.', ephemeral: true });
    return;
  }
  const user = interaction.options.getUser('member', true);
  const count = interaction.options.getInteger('count', true);
  const bonus = setBonusEntries(row.message_id, row.guild_id, user.id, count);
  await refreshGiveawayMessage(interaction.client, getGiveaway(row.message_id));
  await respond(interaction, {
    content: bonus
      ? `🎟 <@${user.id}> now has **${bonus}** bonus entr${bonus === 1 ? 'y' : 'ies'} (${bonus + 1} chances in total).`
      : `🎟 Cleared the bonus entries for <@${user.id}>.`,
    allowedMentions: { parse: [] },
  });
}

async function code(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to manage codes.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  const value = interaction.options.getString('code')?.trim();
  if (!value) {
    await respond(interaction, {
      content: row.prize_code
        ? 'A code is attached. Pass a new code to replace it, or `remove` to clear it.'
        : 'No code is attached yet. Pass `code:<value>` to set one.',
      ephemeral: true,
    });
    return;
  }
  if (/^remove$/i.test(value)) {
    setPrizeCode(row.message_id, null);
    await refreshGiveawayMessage(interaction.client, getGiveaway(row.message_id));
    await respond(interaction, { content: '🗑 Removed the redeem code from that giveaway.', ephemeral: true });
    return;
  }
  setPrizeCode(row.message_id, value.slice(0, 200));
  const updated = getGiveaway(row.message_id);
  await refreshGiveawayMessage(interaction.client, updated);
  const winners = String(updated.winner_ids || '').split(',').filter(Boolean);
  if (updated.status !== 'active' && winners.length) {
    const channel = await interaction.client.channels.fetch(updated.channel_id).catch(() => null);
    const delivered = await deliverPrizeCode(channel, updated, winners);
    await respond(interaction, { content: `🎁 Code saved and sent to **${delivered}** winner(s) by DM.`, ephemeral: true });
    return;
  }
  await respond(interaction, { content: '🎁 Code attached. It is hidden from the embed and DM’d to the winner.', ephemeral: true });
}

async function prepick(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to manage giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  if (row.status !== 'active') {
    await respond(interaction, { content: 'That giveaway has already ended.', ephemeral: true });
    return;
  }
  if (interaction.options.getBoolean('clear')) {
    setPrewinner(row.message_id, null);
    await respond(interaction, { content: `Cleared the hidden winner for **${row.prize}**.`, ephemeral: true });
    return;
  }
  const user = interaction.options.getUser('member');
  if (!user) {
    await respond(interaction, { content: 'Pick a member, or set `clear:true` to remove the hidden winner.', ephemeral: true });
    return;
  }
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'I could not find that member in this server.', ephemeral: true });
    return;
  }
  setPrewinner(row.message_id, member.id);
  await respond(interaction, {
    content: `🎯 Hidden winner for **${row.prize}** is <@${member.id}>. They win when the giveaway ends${Number(row.winners) > 1 ? '; the other winner slots are drawn normally' : ''}.`,
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function chooseWinner(interaction) {
  if (!canManageGiveaways(interaction.member)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to manage giveaways.', ephemeral: true });
    return;
  }
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  if (row.status === 'deleted') {
    await respond(interaction, { content: 'That giveaway was deleted.', ephemeral: true });
    return;
  }
  const user = interaction.options.getUser('member', true);
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'I could not find that member in this server.', ephemeral: true });
    return;
  }
  const wasActive = row.status === 'active';
  // Acknowledge first: ending the giveaway edits the card and sends a message,
  // which can take longer than Discord's 3 second interaction limit.
  await interaction.deferReply().catch(() => {});
  const result = await chooseGiveawayWinners(interaction.client, row.message_id, [member.id]);
  if (!result.ok) {
    await respond(interaction, { content: 'I could not set the winner for that giveaway.' });
    return;
  }
  await respond(interaction, {
    content: `🏆 ${wasActive ? 'Giveaway ended' : 'Winner changed'} — **${row.prize}** winner: <@${member.id}>${result.codeDelivered ? ' (code DM’d)' : ''}.`,
    allowedMentions: { parse: [] },
  });
}

async function claim(interaction) {
  const row = await findRow(interaction, interaction.options.getString('message_id', true));
  if (!row) return;
  const winners = String(row.winner_ids || '').split(',').filter(Boolean);
  if (!winners.includes(interaction.user.id)) {
    await respond(interaction, { content: 'Only a winner of that giveaway can claim its prize.', ephemeral: true });
    return;
  }
  if (!row.prize_code) {
    await respond(interaction, { content: 'That giveaway has no redeem code attached.', ephemeral: true });
    return;
  }
  const sent = await interaction.user.send({
    content: `🎁 Your prize for **${row.prize}** in **${interaction.guild.name}**:\n\nRedeem code: ||${row.prize_code}||`,
    allowedMentions: { parse: [] },
  }).catch(() => null);
  await respond(interaction, {
    content: sent ? '📬 Sent your redeem code by DM.' : 'I could not DM you. Open your DMs from this server and try again.',
    ephemeral: true,
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create') return create(interaction);
    if (sub === 'edit') return edit(interaction);
    if (sub === 'list') return list(interaction);
    if (sub === 'end') return end(interaction, false);
    if (sub === 'reroll') return end(interaction, true);
    if (sub === 'participants') return participants(interaction);
    if (sub === 'delete') return remove(interaction);
    if (sub === 'fix') return fix(interaction);
    if (sub === 'pause') return pause(interaction, true);
    if (sub === 'resume') return pause(interaction, false);
    if (sub === 'extra') return extra(interaction);
    if (sub === 'code') return code(interaction);
    if (sub === 'prepick') return prepick(interaction);
    if (sub === 'winner') return chooseWinner(interaction);
    return claim(interaction);
  });
}
