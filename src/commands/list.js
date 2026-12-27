/**
 * /list — running giveaways, pending schedules and saved templates.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { buildGiveawayListEmbeds, listActiveGiveaways } from '../lib/giveaway.js';
import { listSchedules } from '../lib/giveaway-schedules.js';
import { listTemplates } from '../lib/giveaway-templates.js';

export const data = slash('list', 'List giveaways, schedules and templates')
  .addSubcommand((s) => s.setName('giveaways').setDescription('Running giveaways in this server'))
  .addSubcommand((s) => s.setName('schedules').setDescription('Giveaways waiting to start'))
  .addSubcommand((s) => s.setName('templates').setDescription('Saved giveaway templates'));

async function giveaways(interaction) {
  const rows = listActiveGiveaways(interaction.guildId);
  const embeds = buildGiveawayListEmbeds(rows);
  if (!embeds.length) {
    await respond(interaction, { content: 'There are no running giveaways in this server.', ephemeral: true });
    return;
  }
  await respond(interaction, { embeds, allowedMentions: { parse: [] } });
}

async function schedules(interaction) {
  const rows = listSchedules(interaction.guildId);
  if (!rows.length) {
    await respond(interaction, { content: 'Nothing is scheduled. Start one with `/schedule create`.', ephemeral: true });
    return;
  }
  const lines = rows.slice(0, 30).map((row) => {
    const when = `<t:${row.starts_at}:f> (<t:${row.starts_at}:R>)`;
    return `#${row.id} · **${row.prize}** · ${when} · runs ${Math.round(row.duration_seconds / 60)}m · <#${row.channel_id}>`;
  });
  await respond(interaction, {
    embeds: [embed({
      title: `Scheduled giveaways (${rows.length})`,
      description: lines.join('\n').slice(0, 4000),
      footer: 'Edit or cancel with /schedule edit and /schedule delete',
    })],
    allowedMentions: { parse: [] },
  });
}

async function templates(interaction) {
  const rows = listTemplates(interaction.guildId);
  if (!rows.length) {
    await respond(interaction, { content: 'No templates saved yet. Create one with `/template create`.', ephemeral: true });
    return;
  }
  const lines = rows.map((row) => `**${row.name}**${row.is_default ? ' ⭐' : ''} — ${Math.round(row.duration_seconds / 60)}m · ${row.winners} winner${row.winners === 1 ? '' : 's'}`);
  await respond(interaction, {
    embeds: [embed({
      title: `Giveaway templates (${rows.length})`,
      description: lines.join('\n').slice(0, 4000),
      footer: '⭐ marks the default · /template view name:<name> for details',
    })],
    allowedMentions: { parse: [] },
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'giveaways') return giveaways(interaction);
    if (sub === 'schedules') return schedules(interaction);
    return templates(interaction);
  });
}
