/**
 * Permission report for `/staff perms`.
 *
 * It tells a member what they are in this server (staff or member), which
 * Discord permissions they have, and what those permissions let them do with
 * the bot. The staff check is the same one the command-channel gate uses, so
 * the report always matches what the bot really allows.
 */
import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { config } from './config.js';
import { findBotCommandsChannel, isOwnerRoleName, isStaffMember } from './command-channel.js';
import { isBotOwner } from './owners.js';
import { listStaffRanks, getStaffSettings } from './staff.js';

const FLAGS = PermissionsBitField.Flags;

/** Bot actions unlocked by a Discord permission, in display order. */
export const PERMISSION_ACTIONS = [
  {
    flag: 'ManageGuild',
    label: 'Manage Server',
    actions: '`/config` (settings and language), `/welcome`, `/embed`, `/protection`, `/autogen`, `/event`, `/autoresponder`, `/autoreacter`, `/filters`, `/prefix`, `/xpboost` server boost, `/giveaway`, `/serverinfo`, `/leaderboard`, `/levelrewards`, `/verify`, `/booster`, `/boostmessage`, `/premium`, `/staff config`, `/staff quota check`, `/setupstaffroles`, `/setupchannels`, `/setuppermissions`',
  },
  {
    flag: 'ManageRoles',
    label: 'Manage Roles',
    actions: '`/promote`, `/demote`, `/jail` and booster role setup',
  },
  {
    flag: 'ManageChannels',
    label: 'Manage Channels',
    actions: '`/channel lock`, `/channel unlock` and `/channel syncperms`',
  },
  {
    flag: 'ManageMessages',
    label: 'Manage Messages',
    actions: '`/purge`, `/warn`, `/embed` and deleting messages in channels',
  },
  {
    flag: 'ModerateMembers',
    label: 'Moderate Members',
    actions: '`/timeout`, `/warn`, `/jail`, `/staff stats view` and `/staff quota check`',
  },
  { flag: 'KickMembers', label: 'Kick Members', actions: '`/kick`' },
  { flag: 'BanMembers', label: 'Ban Members', actions: '`/ban`' },
  { flag: 'ManageThreads', label: 'Manage Threads', actions: 'lock, archive and delete threads in channels you can manage' },
  { flag: 'ManageNicknames', label: 'Manage Nicknames', actions: 'change the nicknames of members below your top role' },
  { flag: 'ManageWebhooks', label: 'Manage Webhooks', actions: 'create and delete webhooks in channels you can manage' },
  { flag: 'MentionEveryone', label: 'Mention Everyone', actions: 'ping `@everyone` and `@here`' },
  { flag: 'MoveMembers', label: 'Move Members', actions: 'move members between voice channels' },
  { flag: 'CreateInstantInvite', label: 'Create Invite', actions: 'create invite links for this server' },
];

/** Roles that carry one of these permissions count as staff roles here. */
const STAFF_ROLE_FLAGS = [
  'ManageMessages', 'ModerateMembers', 'KickMembers', 'BanMembers',
  'ManageChannels', 'ManageThreads', 'ManageRoles', 'Administrator',
];

export const EVERYONE_ACTIONS = '`/daily`, `/work`, `/fish`, `/rank`, `/shop`, `/inventory`, `/ticket`, `/xpboost item:…` and the Titan RPG commands';

function flagValue(flag) {
  return FLAGS[flag] ?? flag;
}

function chunkLines(lines, limit = 1024) {
  const chunks = [];
  let current = '';
  for (const line of lines) {
    const next = current ? `${current}\n${line}` : line;
    if (next.length > limit) {
      if (current) chunks.push(current);
      current = line.slice(0, limit);
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Build the report for one member. `memberPermissions` is the guild-level
 * permission set of the member (discord.js `interaction.memberPermissions`).
 */
export function buildPermissionReport({ guild, member, memberPermissions, ranks = null }) {
  const perms = memberPermissions || member?.permissions;
  const admin = Boolean(perms?.has?.(FLAGS.Administrator));
  const isServerOwner = Boolean(guild?.ownerId && member?.id && String(member.id) === String(guild.ownerId));
  const isBotOwnerMember = Boolean(member?.id && isBotOwner(member.id));
  const memberName = member?.displayName || member?.user?.displayName || member?.user?.username || 'member';

  const roles = member?.roles?.cache ? [...member.roles.cache.values()].filter((role) => role.id !== guild?.id) : [];
  const ladder = ranks || (guild?.id ? listStaffRanks(guild.id) : []);
  const settings = guild?.id && typeof getStaffSettings === 'function' ? (() => {
    try { return getStaffSettings(guild.id); } catch { return {}; }
  })() : {};

  const ladderRank = ladder.find((rank) => member?.roles?.cache?.has?.(rank.role_id)) || null;

  const staffRoles = roles.filter((role) => ladder.some((rank) => rank.role_id === role.id)
    || role.id === settings.owner_role_id || role.id === settings.coowner_role_id
    || isOwnerRoleName(role.name)
    || (typeof role.permissions?.has === 'function' && STAFF_ROLE_FLAGS.some((flag) => role.permissions.has(flagValue(flag)))))
    .sort((a, b) => (b.position ?? 0) - (a.position ?? 0));

  const staff = Boolean(guild && member && isStaffMember(guild, member)) || admin || isServerOwner || isBotOwnerMember;
  const topRole = member?.roles?.highest || roles[0] || null;
  const channel = guild ? findBotCommandsChannel(guild) : null;

  const rankTitle = isServerOwner ? 'Server Owner'
    : isBotOwnerMember ? 'Bot Owner'
      : ladderRank?.label || staffRoles[0]?.name || null;

  const granted = PERMISSION_ACTIONS.filter((entry) => admin || perms?.has?.(flagValue(entry.flag)));

  return {
    memberName,
    staff,
    admin,
    owner: isServerOwner || isBotOwnerMember,
    rank: rankTitle,
    staffRoles: staffRoles.map((role) => role.name),
    topRole: topRole?.name || null,
    granted: granted.map((entry) => ({ flag: entry.flag, label: entry.label })),
    actions: admin
      ? ['**Administrator** — every permission and every bot command below.']
      : granted.map((entry) => `**${entry.label}** — ${entry.actions}`),
    commandChannelId: channel?.id || null,
    footer: staff
      ? 'Staff actions follow role hierarchy: you cannot act on a member with the same or a higher role.'
      : (channel ? `Use bot commands in <#${channel.id}> · /help shows every command` : 'Member commands go in #bot-commands · /help shows every command'),
  };
}

/** Turn a report from `buildPermissionReport` into an embed. */
export function permissionReportEmbed(report) {
  const description = [
    `**Access:** ${report.staff ? 'Staff' : 'Member'}`,
    report.rank ? `**Rank:** ${report.rank}` : null,
    report.staffRoles.length ? `**Staff roles:** ${report.staffRoles.join(', ')}` : null,
    report.topRole ? `**Top role:** ${report.topRole}` : null,
    '',
    report.staff
      ? 'You are staff. Bot commands work in every channel you can see.'
      : (report.commandChannelId ? `You are a member. Use bot commands in <#${report.commandChannelId}> only.` : 'You are a member. Bot commands go in the #bot-commands channel.'),
  ].filter((line) => line !== null).join('\n');

  const permissionText = report.admin
    ? 'Administrator (all permissions)'
    : (report.granted.length ? report.granted.map((entry) => entry.label).join(', ') : 'No staff permissions. You have standard member access.');

  const actionLines = [...report.actions.map((line) => `• ${line}`), `• **Everyone** — ${EVERYONE_ACTIONS}`];
  const chunks = chunkLines(actionLines);
  const fields = [
    { name: 'Discord permissions', value: permissionText.slice(0, 1024) },
    ...chunks.map((value, index) => ({
      name: index === 0 ? 'What you can do' : 'What you can do (more)',
      value,
    })),
  ];

  const embed = new EmbedBuilder()
    .setColor(report.staff ? config.colors.brand : config.colors.muted)
    .setAuthor({ name: `Permissions · ${report.memberName}`.slice(0, 256) })
    .setTitle('Your permissions')
    .setDescription(description.slice(0, 4096))
    .addFields(fields)
    .setFooter({ text: report.footer.slice(0, 2048) });
  return embed;
}
