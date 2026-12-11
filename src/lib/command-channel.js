/**
 * Channel access for commands.
 *
 * Members without a staff role may only run commands in the server's
 * bot-commands channel. Staff (everyone on the quota ladder, plus Owner and
 * Co-Owner) may run commands in any channel.
 */
import { ChannelType, PermissionsBitField } from 'discord.js';
import { getStaffSettings, listStaffRanks } from './staff.js';
import { isBotOwner } from './owners.js';
import { canonicalCommandName } from './command-names.js';

/** Commands that every member may use in any channel. */
const ANY_CHANNEL_COMMANDS = new Set(['help', 'serverinfo']);

function isAnyChannelCommand(name) {
  return ANY_CHANNEL_COMMANDS.has(canonicalCommandName(String(name || '').trim().toLowerCase()));
}

function normalizedName(name) {
  return String(name || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function isOwnerRoleName(name) {
  const normalized = normalizedName(name);
  return normalized === 'owner' || normalized === 'co owner'
    || normalized === 'server owner' || normalized === 'owner role';
}

function memberRoles(member) {
  return member?.roles?.cache ? [...member.roles.cache.values()] : [];
}

/** A role that carries moderation powers counts as staff even before it is on the ladder. */
const STAFF_PERMISSIONS = [
  PermissionsBitField.Flags.ManageMessages,
  PermissionsBitField.Flags.ModerateMembers,
  PermissionsBitField.Flags.KickMembers,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.ManageThreads,
  PermissionsBitField.Flags.Administrator,
];

/** Owner, Co-Owner and anyone holding a configured staff ladder role. */
export function isStaffMember(guild, member) {
  if (!guild || !member) return false;
  if (String(member.id) === String(guild.ownerId || '')) return true;
  if (isBotOwner(member.id)) return true;

  const roles = memberRoles(member);
  if (roles.some((role) => isOwnerRoleName(role.name))) return true;

  const settings = getStaffSettings(guild.id);
  if (settings.owner_role_id && roles.some((role) => role.id === settings.owner_role_id)) return true;
  if (settings.coowner_role_id && roles.some((role) => role.id === settings.coowner_role_id)) return true;

  const staffRoleIds = new Set(listStaffRanks(guild.id).map((rank) => rank.role_id));
  if (roles.some((role) => staffRoleIds.has(role.id))) return true;
  return roles.some((role) => STAFF_PERMISSIONS.some((flag) => role.permissions?.has?.(flag)));
}

/** The text channel named bot-commands, ignoring its emoji/decorations. */
export function findBotCommandsChannel(guild) {
  const channels = guild?.channels?.cache ? [...guild.channels.cache.values()] : [];
  const textChannels = channels.filter((channel) => channel.type === ChannelType.GuildText && channel.name);
  return textChannels.find((channel) => normalizedName(channel.name) === 'bot commands')
    || textChannels.find((channel) => normalizedName(channel.name).startsWith('bot commands'))
    || textChannels.find((channel) => normalizedName(channel.name).includes('bot commands'))
    || null;
}

/** Why this command should be rejected, or null when it may run here. */
export function commandChannelIssue(guild, member, channelId, commandName = null) {
  if (!guild) return null;
  if (commandName && isAnyChannelCommand(commandName)) return null;
  if (isStaffMember(guild, member)) return null;

  const channel = findBotCommandsChannel(guild);
  if (!channel) {
    return 'Commands for members without a staff role are limited to the bot-commands channel, but I could not find one. Ask staff to create #bot-commands.';
  }
  if (String(channelId) === String(channel.id)) return null;
  return `Commands for members without a staff role only work in ${channel}. Staff can use commands anywhere.`;
}

/** Gate a slash command. Returns false when a rejection was sent. */
export async function enforceCommandChannel(interaction) {
  const issue = commandChannelIssue(interaction.guild, interaction.member, interaction.channelId, interaction.commandName);
  if (!issue) return true;
  await interaction.reply({
    content: issue,
    ephemeral: true,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return false;
}

/** Gate a prefixed/text command. Returns false when a rejection was sent. */
export async function enforceMessageCommandChannel(message) {
  const firstWord = String(message?.content || '').replace(/^[^a-z0-9]+/i, '').split(/\s+/)[0];
  const issue = commandChannelIssue(message.guild, message.member, message.channelId, firstWord);
  if (!issue) return true;
  await message.reply({
    content: issue,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return false;
}
