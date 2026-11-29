/**
 * `/br` — the short booster-role command set (same shape as bleed's
 * `>?br rename`, `>?br color`, `>?br icon`). It reuses the sharing logic in
 * `/booster`, which stays as the admin-facing command.
 */
import { SlashCommandSubcommandBuilder } from 'discord.js';
import { getBoosterRole, getBoosterSettings } from '../lib/store.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { createRole, deleteRole, editRole } from './booster.js';

const create = new SlashCommandSubcommandBuilder()
  .setName('create')
  .setDescription('Create your personal booster role')
  .addStringOption((o) => o.setName('name').setDescription('Role name (optional)').setMaxLength(60))
  .addStringOption((o) => o.setName('color').setDescription('Hex color, for example #FF8844').setMaxLength(7));

const rename = new SlashCommandSubcommandBuilder()
  .setName('rename')
  .setDescription('Rename your personal booster role')
  .addStringOption((o) => o.setName('name').setDescription('New role name').setRequired(true).setMaxLength(60));

const color = new SlashCommandSubcommandBuilder()
  .setName('color')
  .setDescription('Change your personal booster role color')
  .addStringOption((o) => o.setName('color').setDescription('Hex color, for example #FF8844').setRequired(true).setMaxLength(7));

const icon = new SlashCommandSubcommandBuilder()
  .setName('icon')
  .setDescription('Set the role icon with an emoji or image link (Level 2 boost servers)')
  .addStringOption((o) =>
    o.setName('icon').setDescription('Unicode emoji, image link, or "remove"').setRequired(true).setMaxLength(512),
  );

const remove = new SlashCommandSubcommandBuilder()
  .setName('delete')
  .setDescription('Delete your personal booster role');

const help = new SlashCommandSubcommandBuilder()
  .setName('help')
  .setDescription('Show the custom role tutorial');

export const data = slash('br', 'Customise your personal booster role')
  .addSubcommand(rename)
  .addSubcommand(color)
  .addSubcommand(icon)
  .addSubcommand(create)
  .addSubcommand(remove)
  .addSubcommand(help);

function tutorialEmbed(interaction) {
  const hasRole = Boolean(getBoosterRole(interaction.guildId, interaction.user.id));
  const settings = getBoosterSettings(interaction.guildId);
  return embed({
    title: '🛠️ Custom Role Tutorial',
    description: [
      'To customize your role, use the following commands:',
      '',
      '> `/br rename (name)`',
      '> `/br color (hex code)`',
      '> `/br icon (emoji/image link)`',
      '',
      '📌 Create your thread and start customizing your role!',
    ].join('\n'),
    footer: [
      hasRole ? 'You already have a personal role' : 'Create it first with /br create',
      settings.enabled ? 'Booster roles enabled' : 'Booster roles are currently disabled here',
    ].join(' · '),
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const subcommand = interaction.options.getSubcommand();
    if (subcommand === 'help') {
      await respond(interaction, { embeds: [tutorialEmbed(interaction)], ephemeral: true, allowedMentions: { parse: [] } });
      return;
    }
    if (subcommand === 'create') return createRole(interaction);
    if (subcommand === 'rename' || subcommand === 'color' || subcommand === 'icon') return editRole(interaction, subcommand);
    if (subcommand === 'delete') return deleteRole(interaction);
    await respond(interaction, { content: 'Unknown subcommand. Try `/br help`.', ephemeral: true });
  });
}
