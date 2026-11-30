/**
 * /vouch — the vouch hub. Adding a vouch used to be its own command, with
 * separate top-level commands for reputation, removal and configuration. The
 * bot is limited to 100 slash commands, so those four are now subcommands and
 * keep their existing handlers, permissions and responses.
 */
import { respondError, safeExecute, slash } from './util.js';
import { execute as addVouch } from './vouch-add.js';
import { execute as listVouches } from './vouches.js';
import { execute as removeVouch } from './vouchremove.js';
import { execute as configureVouches } from './vouchconfig.js';

export const data = slash('vouch', 'Vouch for a member or manage vouch reputation')
  .addSubcommand((sub) => sub
    .setName('add')
    .setDescription('Vouch for a member and build their reputation')
    .addUserOption((option) => option.setName('user').setDescription('Member you are vouching for').setRequired(true))
    .addStringOption((option) => option.setName('reason')
      .setDescription('Why you trust them (5–300 characters)')
      .setRequired(true)
      .setMinLength(5)
      .setMaxLength(300)))
  .addSubcommand((sub) => sub
    .setName('list')
    .setDescription('Show a member’s vouch reputation or the server vouch leaderboard')
    .addUserOption((option) => option.setName('user').setDescription('Member to look up (defaults to you)'))
    .addBooleanOption((option) => option.setName('top').setDescription('Show the server vouch leaderboard instead')))
  .addSubcommand((sub) => sub
    .setName('remove')
    .setDescription('Remove a vouch by its ID (vouch IDs appear on every vouch card)')
    .addIntegerOption((option) => option.setName('id').setDescription('Vouch ID from the vouch card footer').setRequired(true).setMinValue(1))
    .addStringOption((option) => option.setName('reason').setDescription('Why the vouch is being removed').setMaxLength(300)))
  .addSubcommand((sub) => sub
    .setName('config')
    .setDescription('Configure the vouch channel, anti-abuse rules and vouch embed')
    .addChannelOption((option) => option.setName('vouch_channel').setDescription('Where vouches are accepted and posted'))
    .addChannelOption((option) => option.setName('log_channel').setDescription('Private channel for vouch logs'))
    .addIntegerOption((option) => option.setName('cooldown_hours').setDescription('Hours between a member’s vouches (0 disables)').setMinValue(0).setMaxValue(720))
    .addIntegerOption((option) => option.setName('min_account_age_days').setDescription('Minimum Discord account age to vouch (0 disables)').setMinValue(0).setMaxValue(365))
    .addRoleOption((option) => option.setName('required_role').setDescription('Role members must hold to vouch'))
    .addBooleanOption((option) => option.setName('clear_required_role').setDescription('Remove the required-role restriction'))
    .addStringOption((option) => option.setName('color').setDescription('Embed colour as a hex code, e.g. #57f287').setMinLength(6).setMaxLength(7)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'add') return addVouch(interaction);
    if (sub === 'list') return listVouches(interaction);
    if (sub === 'remove') return removeVouch(interaction);
    if (sub === 'config') return configureVouches(interaction);
    await respondError(interaction, 'Choose one of the vouch subcommands.');
  });
}
