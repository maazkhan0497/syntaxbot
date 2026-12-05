/**
 * /template — reusable giveaway setups.
 *
 * create / edit / view / default / duplicate / delete. `/giveaway create`
 * accepts `template:<name>` (or uses the server default) to fill duration,
 * winners, requirements, code and image.
 */
import { SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { canManageGiveaways, parseDuration } from '../lib/giveaway.js';
import {
  createTemplate, deleteTemplate, duplicateTemplate, findTemplate, listTemplates, setDefaultTemplate,
} from '../lib/giveaway-templates.js';

const MAX_WINNERS = 20;

function setupOptions(sub) {
  return sub
    .addStringOption((o) => o.setName('duration').setDescription('How long giveaways using this template run, e.g. 1h'))
    .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(MAX_WINNERS))
    .addRoleOption((o) => o.setName('role').setDescription('Only members with this role can enter'))
    .addIntegerOption((o) => o.setName('level').setDescription('Minimum server level to enter').setMinValue(0).setMaxValue(500))
    .addStringOption((o) => o.setName('code').setDescription('Private redeem/pass code, DM’d to winners').setMaxLength(200))
    .addStringOption((o) => o.setName('image').setDescription('Image or GIF URL for the embed').setMaxLength(2000));
}

const createSub = setupOptions(new SlashCommandSubcommandBuilder()
  .setName('create')
  .setDescription('Save a new giveaway template')
  .addStringOption((o) => o.setName('name').setDescription('Template name').setRequired(true).setMaxLength(50))
  .addStringOption((o) => o.setName('prize').setDescription('Default prize, if you want one').setMaxLength(180))
  .addBooleanOption((o) => o.setName('make_default').setDescription('Use this template when none is named')));

const editSub = setupOptions(new SlashCommandSubcommandBuilder()
  .setName('edit')
  .setDescription('Change an existing template')
  .addStringOption((o) => o.setName('name').setDescription('Template to edit').setRequired(true).setMaxLength(50))
  .addStringOption((o) => o.setName('new_name').setDescription('Rename it').setMaxLength(50))
  .addStringOption((o) => o.setName('prize').setDescription('New default prize').setMaxLength(180)));

const viewSub = new SlashCommandSubcommandBuilder()
  .setName('view')
  .setDescription('Show one template, or every template')
  .addStringOption((o) => o.setName('name').setDescription('Template to show (omit to list all)').setMaxLength(50));

const makeDefaultSub = new SlashCommandSubcommandBuilder()
  .setName('default')
  .setDescription('Use a template by default when none is named')
  .addStringOption((o) => o.setName('name').setDescription('Template to make the server default').setRequired(true).setMaxLength(50));

const duplicateSub = new SlashCommandSubcommandBuilder()
  .setName('duplicate')
  .setDescription('Copy a template under a new name')
  .addStringOption((o) => o.setName('name').setDescription('Template to copy').setRequired(true).setMaxLength(50))
  .addStringOption((o) => o.setName('new_name').setDescription('Name for the copy').setRequired(true).setMaxLength(50));

const deleteSub = new SlashCommandSubcommandBuilder()
  .setName('delete')
  .setDescription('Delete a template')
  .addStringOption((o) => o.setName('name').setDescription('Template to delete').setRequired(true).setMaxLength(50));

export const data = slash('template', 'Save and reuse giveaway setups')
  .addSubcommand(createSub)
  .addSubcommand(editSub)
  .addSubcommand(viewSub)
  .addSubcommand(makeDefaultSub)
  .addSubcommand(duplicateSub)
  .addSubcommand(deleteSub);

function templateLine(row) {
  const bits = [
    `${Math.round(row.duration_seconds / 60)}m`,
    `${row.winners} winner${row.winners === 1 ? '' : 's'}`,
  ];
  if (row.required_role_id) bits.push(`<@&${row.required_role_id}>`);
  if (row.required_level) bits.push(`level ${row.required_level}+`);
  if (row.prize_code) bits.push('code attached');
  if (row.image_url) bits.push('image');
  if (row.prize) bits.push(`prize: ${row.prize}`);
  return `**${row.name}**${row.is_default ? ' ⭐' : ''} — ${bits.join(' · ')}`;
}

function requireManager(interaction) {
  if (canManageGiveaways(interaction.member)) return true;
  return false;
}

async function create(interaction) {
  if (!requireManager(interaction)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to edit templates.', ephemeral: true });
    return;
  }
  const name = interaction.options.getString('name', true).trim();
  const durationText = interaction.options.getString('duration');
  const duration = durationText ? parseDuration(durationText) : 3600;
  if (durationText && !duration) {
    await respond(interaction, { content: 'Duration must be between 10 seconds and 60 days, e.g. `1h`.', ephemeral: true });
    return;
  }
  const role = interaction.options.getRole('role');
  const row = createTemplate({
    guildId: interaction.guildId,
    name,
    prize: interaction.options.getString('prize')?.trim() || null,
    winners: interaction.options.getInteger('winners') || 1,
    durationSeconds: duration,
    requiredRoleId: role?.id || null,
    requiredLevel: interaction.options.getInteger('level') || 0,
    prizeCode: interaction.options.getString('code') || null,
    imageUrl: interaction.options.getString('image') || null,
    createdBy: interaction.user.id,
  });
  if (interaction.options.getBoolean('make_default')) setDefaultTemplate(interaction.guildId, row.name);
  await respond(interaction, {
    embeds: [embed({
      title: 'Template saved',
      description: templateLine(row),
      footer: `Start one with /giveaway create template:${row.name}`,
    })],
    allowedMentions: { parse: [] },
  });
}

async function edit(interaction) {
  if (!requireManager(interaction)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to edit templates.', ephemeral: true });
    return;
  }
  const name = interaction.options.getString('name', true).trim();
  const existing = findTemplate(interaction.guildId, name);
  if (!existing) {
    await respond(interaction, { content: `No template named **${name}**.`, ephemeral: true });
    return;
  }
  const durationText = interaction.options.getString('duration');
  const duration = durationText ? parseDuration(durationText) : 0;
  if (durationText && !duration) {
    await respond(interaction, { content: 'Duration must be between 10 seconds and 60 days, e.g. `1h`.', ephemeral: true });
    return;
  }
  const role = interaction.options.getRole('role');
  const newName = interaction.options.getString('new_name')?.trim() || existing.name;
  if (newName !== existing.name && findTemplate(interaction.guildId, newName)) {
    await respond(interaction, { content: `A template named **${newName}** already exists.`, ephemeral: true });
    return;
  }
  if (newName !== existing.name) deleteTemplate(interaction.guildId, existing.name);
  const row = createTemplate({
    guildId: interaction.guildId,
    name: newName,
    prize: interaction.options.getString('prize')?.trim() || existing.prize,
    winners: interaction.options.getInteger('winners') || existing.winners,
    durationSeconds: duration || existing.duration_seconds,
    requiredRoleId: role ? role.id : existing.required_role_id,
    requiredLevel: interaction.options.getInteger('level') ?? existing.required_level,
    prizeCode: interaction.options.getString('code') || existing.prize_code,
    imageUrl: interaction.options.getString('image') || existing.image_url,
    createdBy: existing.created_by,
  });
  if (newName !== existing.name) deleteTemplate(interaction.guildId, existing.name);
  if (existing.is_default) setDefaultTemplate(interaction.guildId, row.name);
  await respond(interaction, {
    content: `✅ Template **${row.name}** updated — ${templateLine(row)}`,
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function view(interaction) {
  const name = interaction.options.getString('name')?.trim();
  if (name) {
    const row = findTemplate(interaction.guildId, name);
    if (!row) {
      await respond(interaction, { content: `No template named **${name}**.`, ephemeral: true });
      return;
    }
    await respond(interaction, {
      embeds: [embed({
        title: `Template — ${row.name}`,
        description: [
          templateLine(row),
          '',
          row.prize ? `**Prize:** ${row.prize}` : '**Prize:** not saved — set it when creating',
          `**Duration:** ${Math.round(row.duration_seconds / 60)} minutes`,
        ].join('\n'),
        footer: `Use /giveaway create template:${row.name}`,
      })],
      allowedMentions: { parse: [] },
    });
    return;
  }
  const rows = listTemplates(interaction.guildId);
  if (!rows.length) {
    await respond(interaction, { content: 'No giveaway templates saved yet. Create one with `/template create`.', ephemeral: true });
    return;
  }
  await respond(interaction, {
    embeds: [embed({
      title: `Giveaway templates (${rows.length})`,
      description: rows.map(templateLine).join('\n').slice(0, 4000),
      footer: '⭐ marks the server default',
    })],
    allowedMentions: { parse: [] },
  });
}

async function makeDefault(interaction) {
  if (!requireManager(interaction)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to edit templates.', ephemeral: true });
    return;
  }
  const name = interaction.options.getString('name', true).trim();
  const row = setDefaultTemplate(interaction.guildId, name);
  await respond(interaction, {
    content: row
      ? `⭐ **${row.name}** is now the default template for /giveaway create.`
      : `No template named **${name}**.`,
    ephemeral: true,
  });
}

async function duplicate(interaction) {
  if (!requireManager(interaction)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to edit templates.', ephemeral: true });
    return;
  }
  const name = interaction.options.getString('name', true).trim();
  const newName = interaction.options.getString('new_name', true).trim();
  const row = duplicateTemplate(interaction.guildId, name, newName, interaction.user.id);
  if (!row) {
    await respond(interaction, { content: `No template named **${name}**.`, ephemeral: true });
    return;
  }
  if (row.exists) {
    await respond(interaction, { content: `A template named **${newName}** already exists.`, ephemeral: true });
    return;
  }
  await respond(interaction, {
    content: `📄 Copied **${name}** to **${row.name}**.`,
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function remove(interaction) {
  if (!requireManager(interaction)) {
    await respond(interaction, { content: 'You need Manage Server or Manage Messages to delete templates.', ephemeral: true });
    return;
  }
  const name = interaction.options.getString('name', true).trim();
  await respond(interaction, {
    content: deleteTemplate(interaction.guildId, name)
      ? `🗑 Deleted the template **${name}**.`
      : `No template named **${name}**.`,
    ephemeral: true,
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create') return create(interaction);
    if (sub === 'edit') return edit(interaction);
    if (sub === 'view') return view(interaction);
    if (sub === 'default') return makeDefault(interaction);
    if (sub === 'duplicate') return duplicate(interaction);
    return remove(interaction);
  });
}
