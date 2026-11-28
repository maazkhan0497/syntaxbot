/**
 * `/botjoin` — bot owner only.
 *
 * Approves a server for the private bot and returns an OAuth2 link that adds
 * the bot to that exact server. Approving before the bot joins means the guild
 * is served as soon as it arrives, and the bot no longer leaves guilds it was
 * added to. `remove:true` takes a server back off the runtime allowlist.
 */
import { MessageFlags } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { addAllowedGuild, listExtraAllowedGuilds, removeAllowedGuild } from '../lib/guild-access.js';

const PERMISSIONS = 8; // Administrator, so welcome, roles, tickets and fun commands all work.

function inviteUrl(guildId = null) {
  const params = new URLSearchParams({
    client_id: config.clientId,
    permissions: String(PERMISSIONS),
    scope: 'bot applications.commands',
  });
  if (guildId) {
    params.set('guild_id', guildId);
    params.set('disable_guild_select', 'true');
  }
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export const data = slash('botjoin', 'Add the bot to any server and keep it there (bot owner only)')
  .addStringOption((o) => o.setName('server_id').setDescription('Server ID to approve and pre-select in the invite link').setMinLength(5).setMaxLength(32))
  .addBooleanOption((o) => o.setName('remove').setDescription('Remove this server from the approved list instead of adding it'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const serverId = interaction.options.getString('server_id')?.trim() || null;
    const remove = interaction.options.getBoolean('remove') || false;

    if (remove) {
      if (!serverId) {
        await respond(interaction, { content: 'Give the `server_id` you want to remove from the approved list.', ephemeral: true });
        return;
      }
      const removed = removeAllowedGuild(serverId);
      await respond(interaction, {
        content: removed
          ? `Removed \`${serverId}\` from the approved list. The bot stays in the server; it just ignores it.`
          : `\`${serverId}\` was not on the runtime approved list (it may come from ALLOWED_GUILD_IDS).`,
        ephemeral: true,
      });
      return;
    }

    if (serverId) {
      let result;
      try {
        result = addAllowedGuild(serverId);
      } catch (error) {
        await respond(interaction, { content: error.message, ephemeral: true });
        return;
      }
      // If the bot is already in that server, give it the commands right away.
      const guild = interaction.client.guilds.cache.get(serverId);
      if (guild) {
        const { commandPayload } = await import('./index.js');
        await guild.commands.set(commandPayload)
          .catch((error) => interaction.followUp({ content: `Approved, but commands could not be registered there: ${error.message}`, ephemeral: true }).catch(() => {}));
      }
      await respond(interaction, {
        embeds: [embed({
          title: result.added ? 'Server approved' : 'Server already approved',
          description: [
            `Server: \`${serverId}\``,
            '',
            `**Add the bot:** ${inviteUrl(serverId)}`,
            '',
            'The link is locked to that server. The bot will not leave it on its own, and commands work as soon as it joins.',
          ].join('\n'),
          color: config.colors.success,
          footer: `${listExtraAllowedGuilds().length} runtime-approved server(s)`,
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    await respond(interaction, {
      embeds: [embed({
        title: 'Add SyntaxBot to a server',
        description: [
          `Open the invite link and pick any server you manage: ${inviteUrl()}`,
          '',
          'To keep the bot working there, re-run `/botjoin server_id:<id>` first — that approves the server and gives you a link locked to it. The bot never leaves a server on its own.',
          '',
          `Runtime-approved servers: ${listExtraAllowedGuilds().length}`,
        ].join('\n'),
        color: config.colors.brand,
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
