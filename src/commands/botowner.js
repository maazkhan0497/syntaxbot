import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import {
  addBotOwner, isBotOwner, isPrimaryOwner, listBotOwners, listOwnerOnlyCommands, removeBotOwner,
} from '../lib/owners.js';

export const data = slash('botowner', 'Bot owners only: list, add or remove bot owners')
  .addSubcommand((s) => s.setName('list').setDescription('List every bot owner'))
  .addSubcommand((s) => s.setName('add').setDescription('Give a member bot-owner access')
    .addUserOption((o) => o.setName('user').setDescription('Member to make a bot owner').setRequired(true)))
  .addSubcommand((s) => s.setName('remove').setDescription('Remove an added bot owner')
    .addUserOption((o) => o.setName('user').setDescription('Bot owner to remove').setRequired(true)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!isBotOwner(interaction.user.id)) {
      await respond(interaction, { content: 'Only bot owners can manage bot owners.', ephemeral: true });
      return;
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const owners = listBotOwners();
      await respond(interaction, {
        embeds: [embed({
          title: 'Bot owners',
          description: owners.map((owner) => `${isPrimaryOwner(owner.id) ? '🔒' : '👤'} <@${owner.id}> · \`${owner.id}\`${owner.source === 'env' ? ' · permanent (BOT_OWNER_IDS)' : ' · added'}`).join('\n'),
          color: config.colors.brand,
          footer: `${owners.length} owner${owners.length === 1 ? '' : 's'} · owner-only commands: ${listOwnerOnlyCommands().map((name) => `/${name}`).join(', ')}`,
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const user = interaction.options.getUser('user', true);
    if (sub === 'add') {
      const added = addBotOwner(user.id, interaction.user.id);
      await respond(interaction, {
        content: added
          ? `${user} is now a bot owner.`
          : `${user} is already a bot owner.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (isPrimaryOwner(user.id)) {
      await respond(interaction, {
        content: `${user} is a permanent owner from BOT_OWNER_IDS and cannot be removed here.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
    const removed = removeBotOwner(user.id);
    await respond(interaction, {
      content: removed ? `Removed bot-owner access from ${user}.` : `${user} was not an added bot owner.`,
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
