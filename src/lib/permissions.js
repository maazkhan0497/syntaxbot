import { PermissionFlagsBits } from 'discord.js';
import { c } from './i18n.js';

export function memberCanManageGuild(interaction) {
  if (!interaction.inGuild()) return false;
  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
  return Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));
}

/** Reply with a permission error when the user is not a server manager. */
export async function requireManager(interaction, lang = 'en') {
  if (memberCanManageGuild(interaction)) return true;
  await interaction.reply({ content: c(lang, 'noPermission'), ephemeral: true });
  return false;
}

export function channelReadable(channel) {
  const me = channel?.guild?.members?.me;
  if (!channel || !me) return false;
  const perms = channel.permissionsFor(me);
  if (!perms) return false;
  return perms.has(PermissionFlagsBits.ViewChannel) && perms.has(PermissionFlagsBits.ReadMessageHistory);
}

export function channelSendable(channel) {
  const me = channel?.guild?.members?.me;
  if (!channel || !me) return false;
  const perms = channel.permissionsFor(me);
  if (!perms) return false;
  return perms.has(PermissionFlagsBits.ViewChannel) && perms.has(PermissionFlagsBits.SendMessages);
}

export function channelAttachFiles(channel) {
  const me = channel?.guild?.members?.me;
  return Boolean(me && channel?.permissionsFor(me)?.has(PermissionFlagsBits.AttachFiles));
}

export function isTextChannel(channel) {
  if (!channel || typeof channel.isTextBased !== 'function') return false;
  return channel.isTextBased() && typeof channel.send === 'function';
}
