/**
 * /owner — bot-owner utilities in one command: owner list/add/remove/role,
 * invite approvals, command renames, redeploying, data wipes, data exports and
 * The worst.
 *
 * The owners subcommand keeps the names `list`/`add`/`remove`/`role` because
 * botowner.js reads getSubcommand(); the rest delegate on their own options.
 * Folding seven commands into one keeps the global list at 100. `/botowner` is
 * registered again as its own command for the documented `/botowner add` flow;
 * both entry points share botowner.js.
 */
import { MessageFlags } from 'discord.js';
import { slash, safeExecute, respond, embed } from './util.js';
import { isBotOwner, primaryOwnerIds } from '../lib/owners.js';
import { grantRoleToEveryone, roleAssignProblem } from '../lib/owner-role.js';
import { config } from '../lib/config.js';
import { execute as botowner } from './botowner.js';
import { execute as botjoin } from './botjoin.js';
import { execute as renamecommand } from './renamecommand.js';
import { execute as deploy } from './deploycommand.js';
import { execute as wipe } from './wipe.js';
import { execute as requestdata } from './requestdata.js';
import { execute as theWorst } from './the-worst.js';

export const data = slash('owner', 'Bot-owner tools: owners, invites, renames, deploy, wipes and resets')
  .addSubcommand((s) => s.setName('list').setDescription('List every bot owner'))
  .addSubcommand((s) => s.setName('add').setDescription('Give a member bot-owner access')
    .addUserOption((o) => o.setName('user').setDescription('Member to make a bot owner').setRequired(true)))
  .addSubcommand((s) => s.setName('remove').setDescription('Remove an added bot owner')
    .addUserOption((o) => o.setName('user').setDescription('Bot owner to remove').setRequired(true)))
  .addSubcommand((s) => s.setName('role').setDescription('Give the original bot owner my role in every server'))
  .addSubcommand((s) => s.setName('server').setDescription('Add the bot to any server and keep it there')
    .addStringOption((o) => o.setName('server_id').setDescription('Server ID to approve and pre-select').setMinLength(5).setMaxLength(32))
    .addBooleanOption((o) => o.setName('remove').setDescription('Remove this server from the approved list instead')))
  .addSubcommand((s) => s.setName('rename').setDescription('Rename any slash command')
    .addStringOption((o) => o.setName('command').setDescription('Command to rename, e.g. values').setMinLength(1).setMaxLength(32))
    .addStringOption((o) => o.setName('new_name').setDescription('New name: lowercase letters, numbers, - or _').setMinLength(1).setMaxLength(32))
    .addBooleanOption((o) => o.setName('reset').setDescription('Restore the command’s original name')))
  .addSubcommand((s) => s.setName('giverole').setDescription('Original bot owner only: give one role to every member here')
    .addRoleOption((o) => o.setName('role').setDescription('Role to give every member').setRequired(true)))
  .addSubcommand((s) => s.setName('deploy').setDescription('Re-register the slash commands'))
  .addSubcommand((s) => s.setName('wipe').setDescription('Delete message data I have stored')
    .addStringOption((o) => o.setName('scope').setDescription('What to delete').setRequired(true)
      .addChoices(
        { name: 'everything on this server', value: 'guild' },
        { name: 'one channel', value: 'channel' },
        { name: 'one member', value: 'user' },
        { name: 'collected images only', value: 'images' },
      ))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to wipe'))
    .addUserOption((o) => o.setName('user').setDescription('Member whose messages to wipe')))
  .addSubcommand((s) => s.setName('data').setDescription('Download the data stored about a member')
    .addUserOption((o) => o.setName('user').setDescription('Member to inspect (defaults to you)')))
  .addSubcommand((s) => s.setName('nuke').setDescription('The worst — password-protected server reset')
    .addStringOption((o) => o.setName('password').setDescription('Password required to arm The worst')
      .setRequired(true).setMinLength(1).setMaxLength(128)));

const handlers = {
  server: botjoin,
  rename: renamecommand,
  deploy,
  wipe,
  nuke: theWorst,
};

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    // Members can still export their own stored data (the dashboard and the
    // privacy docs point at it); requestdata.js limits them to themselves.
    if (sub === 'data') {
      await requestdata(interaction);
      return;
    }
    // Everything else here is bot-owner only. Command-level gating looks at the
    // top-level name, so it has to be checked here for /owner subcommands.
    if (!isBotOwner(interaction.user.id)) {
      await respond(interaction, { content: 'Only a bot owner can use `/owner`.', ephemeral: true });
      return;
    }
    if (sub === 'giverole') {
      const originalOwnerId = primaryOwnerIds()[0];
      if (!originalOwnerId || interaction.user.id !== originalOwnerId) {
        await respond(interaction, { content: 'Only the original bot owner can use this.', ephemeral: true });
        return;
      }
      const role = interaction.options.getRole('role', true);
      const guild = interaction.guild;
      const me = guild.members.me || await guild.members.fetch(interaction.client.user.id).catch(() => null);
      const problem = roleAssignProblem(me, guild, role);
      if (problem) {
        await respond(interaction, { content: problem, ephemeral: true });
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      let lastEdit = 0;
      const result = await grantRoleToEveryone(guild, role, {
        onProgress: (counts) => {
          if (Date.now() - lastEdit < 5000) return;
          lastEdit = Date.now();
          interaction.editReply({ content: `Giving <@&${role.id}>… **${counts.given}** member${counts.given === 1 ? '' : 's'} done.`, allowedMentions: { parse: [] } }).catch(() => {});
        },
      });
      await respond(interaction, {
        embeds: [embed({
          title: 'Role given to everyone',
          description: [
            `Role: <@&${role.id}>`,
            `Members here: **${result.total}** · bots skipped: **${result.bots}**`,
            `Given now: **${result.given}** · already had it: **${result.already}** · failed: **${result.failed}**`,
          ].join('\n'),
          color: result.failed ? config.colors.warn : config.colors.success,
          footer: 'Failed members usually have a higher role than mine, or left during the run.',
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
    if (sub === 'list' || sub === 'add' || sub === 'remove' || sub === 'role') {
      await botowner(interaction);
      return;
    }
    const handler = handlers[sub];
    if (handler) await handler(interaction);
    else await respond(interaction, { content: 'Unknown owner subcommand.', ephemeral: true });
  });
}
