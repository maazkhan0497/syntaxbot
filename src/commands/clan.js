import { slash, safeExecute, respondError } from './util.js';
import {
  clanCreate, clanInvite, clanJoin, clanLeave, clanInfo, clanUpgrade, clanVault, clanDonate, clanLeaderboard,
  partyCreate, partyInvite, partyJoin, partyLeave, partyInfo, partyMembers,
} from '../lib/rpg-expansion-world.js';

export const data = slash('clan', 'Clans, clan vaults and adventuring parties')
  .addSubcommand((sub) => sub
    .setName('create')
    .setDescription('Create a clan (5,000 Shards)')
    .addStringOption((option) => option.setName('name').setDescription('Clan name').setRequired(true).setMaxLength(40)))
  .addSubcommand((sub) => sub
    .setName('invite')
    .setDescription('Invite a member to your clan')
    .addUserOption((option) => option.setName('member').setDescription('Member to invite').setRequired(true)))
  .addSubcommand((sub) => sub
    .setName('join')
    .setDescription('Join a clan you were invited to')
    .addStringOption((option) => option.setName('name').setDescription('Clan name').setRequired(true)))
  .addSubcommand((sub) => sub.setName('leave').setDescription('Leave your clan'))
  .addSubcommand((sub) => sub
    .setName('info')
    .setDescription('Show your clan, or a named clan')
    .addStringOption((option) => option.setName('name').setDescription('Clan name (omit for your clan)')))
  .addSubcommand((sub) => sub.setName('upgrade').setDescription('Upgrade your clan from its vault'))
  .addSubcommand((sub) => sub.setName('vault').setDescription('Show your clan vault balance'))
  .addSubcommand((sub) => sub
    .setName('donate')
    .setDescription('Donate Shards to your clan vault')
    .addIntegerOption((option) => option.setName('amount').setDescription('Amount of Shards').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub.setName('leaderboard').setDescription('Top clans in this server'))
  .addSubcommandGroup((group) => group
    .setName('party')
    .setDescription('Adventuring parties')
    .addSubcommand((sub) => sub
      .setName('create')
      .setDescription('Create a party')
      .addStringOption((option) => option.setName('name').setDescription('Party name').setMaxLength(40)))
    .addSubcommand((sub) => sub
      .setName('invite')
      .setDescription('Invite a member to your party')
      .addUserOption((option) => option.setName('member').setDescription('Member to invite').setRequired(true)))
    .addSubcommand((sub) => sub
      .setName('join')
      .setDescription('Join a party by its ID')
      .addIntegerOption((option) => option.setName('party_id').setDescription('Party ID').setRequired(true).setMinValue(1)))
    .addSubcommand((sub) => sub.setName('leave').setDescription('Leave your party'))
    .addSubcommand((sub) => sub.setName('info').setDescription('Show your party'))
    .addSubcommand((sub) => sub.setName('members').setDescription('List your party members')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    if (group === 'party') {
      const handlers = {
        create: partyCreate,
        invite: partyInvite,
        join: partyJoin,
        leave: partyLeave,
        info: partyInfo,
        members: partyMembers,
      };
      const handler = handlers[sub];
      if (!handler) {
        await respondError(interaction, 'Unknown party subcommand.');
        return;
      }
      await handler(interaction);
      return;
    }
    const handlers = {
      create: clanCreate,
      invite: clanInvite,
      join: clanJoin,
      leave: clanLeave,
      info: clanInfo,
      upgrade: clanUpgrade,
      vault: clanVault,
      donate: clanDonate,
      leaderboard: clanLeaderboard,
    };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown clan subcommand.');
      return;
    }
    await handler(interaction);
  });
}
