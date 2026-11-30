/**
 * Shared bot invite links.
 *
 * `ManageRoles` is part of the standard invite so the OAuth2 consent screen
 * asks for it before the bot is added, instead of the bot silently joining
 * without the permission it needs for role commands.
 */
import { PermissionsBitField } from 'discord.js';
import { config } from './config.js';

export const INVITE_PERMISSIONS = PermissionsBitField.resolve([
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.EmbedLinks,
  PermissionsBitField.Flags.AttachFiles,
  PermissionsBitField.Flags.ReadMessageHistory,
  PermissionsBitField.Flags.AddReactions,
  PermissionsBitField.Flags.ManageMessages,
  PermissionsBitField.Flags.ManageRoles,
  PermissionsBitField.Flags.UseApplicationCommands,
  PermissionsBitField.Flags.SendMessagesInThreads,
]);

export function botInviteUrl({ guildId = null, administrator = false } = {}) {
  const permissions = administrator
    ? PermissionsBitField.Flags.Administrator | PermissionsBitField.Flags.ManageRoles
    : INVITE_PERMISSIONS;
  const params = new URLSearchParams({
    client_id: config.clientId,
    permissions: String(permissions),
    scope: 'bot applications.commands',
  });
  if (guildId) {
    params.set('guild_id', String(guildId));
    params.set('disable_guild_select', 'true');
  }
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

/**
 * Ask a newly joined guild for Manage Roles when the invite did not grant it.
 * Prefer the system channel; fall back to the guild owner's DMs.
 */
export async function askForManageRolesPermission(guild) {
  const me = guild.members?.me
    || await guild.members?.fetch?.(guild.client?.user?.id)?.catch?.(() => null);
  if (!me || me.permissions?.has(PermissionsBitField.Flags.ManageRoles)) return false;

  const content = [
    `Thanks for adding **${guild.client?.user?.username || 'me'}**!`,
    '',
    'I need the **Manage Roles** permission before I can give roles to members.',
    `Grant it here: ${botInviteUrl({ guildId: guild.id })}`,
  ].join('\n');
  const payload = { content, allowedMentions: { parse: [] } };
  const channel = guild.systemChannel;
  if (
    channel?.isTextBased?.()
    && channel.permissionsFor?.(me)?.has([
      PermissionsBitField.Flags.ViewChannel,
      PermissionsBitField.Flags.SendMessages,
      PermissionsBitField.Flags.EmbedLinks,
    ])
  ) {
    try {
      await channel.send(payload);
      return true;
    } catch {
      // Fall through to the owner's DMs.
    }
  }

  const owner = await guild.fetchOwner?.().catch(() => null);
  if (owner?.send) {
    await owner.send(payload).catch(() => {});
    return true;
  }
  return false;
}
