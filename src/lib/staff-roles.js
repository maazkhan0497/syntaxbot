/**
 * The server staff ladder, in one place.
 *
 * `/setupstaffroles` uses this list to create (or update) every role, colour it,
 * give it the permissions its job needs and order the whole ladder under the
 * bot's highest role. Nothing here grants Administrator — the ladder is managed
 * by hand from Server Settings when a role truly needs it.
 */
import { PermissionsBitField } from 'discord.js';

const BASE = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions', 'UseExternalEmojis'];
const MOD_BASE = [...BASE, 'ManageMessages', 'ManageThreads', 'ViewAuditLog'];
const MANAGER = [...MOD_BASE, 'ManageNicknames', 'KickMembers', 'ModerateMembers'];

/** Exact message the setup must show when the bot cannot reach the roles. */
export const SETUP_FAILED_MESSAGE =
  "❌ Setup Failed! Move the bot's highest role above all the staff roles in Server Settings → Roles, then try again.";

/**
 * Highest first. `permissions` are discord.js permission flag names; `hoist`
 * lists the role separately from everyone else.
 */
export const STAFF_ROLE_SPECS = [
  {
    key: 'owner',
    name: '୧・👑 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗',
    color: 0xe26a01,
    keepAdminIfPresent: true,
    keepAdminIfPresent: true,
    permissions: [
      ...MANAGER, 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'ManageEvents',
      'ManageEmojisAndStickers', 'BanMembers', 'MentionEveryone', 'MuteMembers', 'DeafenMembers',
      'MoveMembers', 'CreatePublicThreads', 'CreatePrivateThreads', 'SendMessagesInThreads',
    ],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'co-owner',
    name: '୧・⚜️ 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗',
    color: 0xf5a6ff,
    permissions: [
      ...MANAGER, 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'ManageEvents',
      'BanMembers', 'MentionEveryone', 'MuteMembers', 'DeafenMembers', 'MoveMembers',
      'CreatePublicThreads', 'CreatePrivateThreads', 'SendMessagesInThreads',
    ],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'assistant-co-owner',
    name: '୧・⚜️ 𝐀𝐬𝐬𝐢𝐬𝐭𝐚𝐧𝐭 𝐂𝐎 𝐎𝐖𝐍𝐄𝐑 ˎˊ˗',
    color: 0xaa76b1,
    permissions: [
      ...MANAGER, 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'ManageEvents', 'BanMembers',
      'MentionEveryone', 'CreatePrivateThreads', 'SendMessagesInThreads',
    ],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'bots-only',
    name: 'Bots only',
    color: 0xa9c9ff,
    keepAdminIfPresent: true,
    permissions: [...BASE, 'Connect', 'Speak'],
    hoist: false,
    mentionable: false,
  },
  {
    key: 'community-manager',
    name: '🛠 𝐂𝐨𝐦𝐦𝐮𝐧𝐢𝐭𝐲 𝐌𝐚𝐧𝐚𝐠𝐞𝐫',
    color: 0x00ffc0,
    permissions: [...MANAGER, 'ManageEvents', 'MentionEveryone'],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'staff-manager',
    name: '🛠 𝐒𝐭𝐚𝐟𝐟 𝐌𝐚𝐧𝐚𝐠𝐞𝐫',
    color: 0xffffff,
    permissions: [...MANAGER, 'ManageRoles'],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'management',
    name: 'Management',
    color: 0x99aab5,
    permissions: [...MANAGER, 'ManageEvents', 'MentionEveryone'],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'admins',
    name: '🪽 𝐀𝐃𝐌𝐈𝐍𝐒',
    color: 0x5d9ae4,
    permissions: [
      ...MANAGER, 'ManageChannels', 'ManageWebhooks', 'ManageEmojisAndStickers', 'BanMembers',
      'MentionEveryone', 'MuteMembers', 'DeafenMembers', 'MoveMembers',
    ],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'senior-moderator',
    name: '° [⛊] 𝐒𝐞𝐧𝐢𝐨𝐫 𝐌𝐨𝐝𝐞𝐫𝐚𝐭𝐨𝐫 ´._=°',
    color: 0xff9000,
    permissions: [...MOD_BASE, 'ManageNicknames', 'KickMembers', 'ModerateMembers'],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'moderator',
    name: '° [⛉] 𝐌𝐎𝐃 ´._=°',
    color: 0xff9900,
    permissions: [...MOD_BASE, 'KickMembers', 'ModerateMembers'],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'trial-moderator',
    name: '° [⌛︎] 𝐓𝐫𝐢𝐚𝐥 𝐌𝐨𝐝𝐞𝐫𝐚𝐭𝐨𝐫 ´._=°',
    color: 0x64ff00,
    permissions: [...MOD_BASE],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'helpers',
    name: '୧・[⛨] 𝐇𝐄𝐋𝐏𝐄𝐑𝐒 ˎˊ˗',
    color: 0x18161c,
    permissions: [...BASE, 'ManageMessages'],
    hoist: true,
    mentionable: false,
  },
  {
    key: 'staff',
    name: '୧・[★] 𝐒𝐓𝐀𝐅𝐅 ˎˊ˗',
    color: 0x369876,
    permissions: [...BASE],
    hoist: true,
    mentionable: false,
  },
];

/** Permission names for a spec, without ever adding Administrator. */
export function permissionNames(spec) {
  return [...new Set(spec.permissions)].filter((name) => name !== 'Administrator');
}

export function permissionsFor(spec) {
  return new PermissionsBitField(permissionNames(spec));
}

/**
 * Permissions to write onto a role. Administrator is never added by the setup;
 * if a senior rung already had it, keeping it avoids locking the owner — or a
 * bot — out of the server when the command runs.
 */
export function permissionsForRole(spec, existingRole = null) {
  const permissions = permissionsFor(spec);
  if (spec.keepAdminIfPresent && existingRole?.permissions?.has?.(PermissionsBitField.Flags.Administrator)) {
    permissions.add(PermissionsBitField.Flags.Administrator);
  }
  return permissions;
}

/** Suffix smaller than the bot's own role must be for the ladder to fit. */
export function ladderSpaceNeeded() {
  return STAFF_ROLE_SPECS.length + 1;
}

/** Names are compared without emoji, symbols, spaces or case. */
export function normalizeRoleName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .replace(/copy$/, '');
}

/** Existing role that already represents this rung of the ladder, if any. */
export function findExistingRole(spec, roles) {
  const wanted = normalizeRoleName(spec.name);
  const matches = roles.filter((role) => role && normalizeRoleName(role.name) === wanted);
  if (!matches.length) return null;
  return matches.sort((a, b) => (b.position || 0) - (a.position || 0))[0];
}

/**
 * Work out every change before touching Discord.
 *
 * Returns `{ ok, error, actions }`; when `ok` is false nothing has been made,
 * so the command can abort without a half-built ladder.
 */
export function planStaffRoles({ roles = [], botHighestPosition = 0 } = {}) {
  if (!Number.isFinite(botHighestPosition) || botHighestPosition < ladderSpaceNeeded()) {
    return { ok: false, error: SETUP_FAILED_MESSAGE, actions: [] };
  }

  const actions = STAFF_ROLE_SPECS.map((spec, index) => ({
    spec,
    index,
    position: botHighestPosition - 1 - index,
    role: findExistingRole(spec, roles),
  }));

  const unreachable = actions.filter((action) => action.role && (action.role.position || 0) >= botHighestPosition);
  if (unreachable.length) {
    return {
      ok: false,
      error: `${SETUP_FAILED_MESSAGE}\nRoles blocking the setup: ${unreachable.map((a) => `**${a.role.name}**`).join(', ')}`,
      actions: [],
    };
  }

  const managed = actions.filter((action) => action.role?.managed);
  if (managed.length) {
    return {
      ok: false,
      error: `❌ Setup Failed! These roles are managed by an integration and cannot be edited: ${managed.map((a) => `**${a.role.name}**`).join(', ')}.`,
      actions: [],
    };
  }

  return { ok: true, error: null, actions };
}

/** Friendly one-line preview used by the confirmation embed. */
export function planSummary(action) {
  const state = action.role ? 'update' : 'create';
  const perms = permissionNames(action.spec).length;
  return `${action.spec.name} — ${state}, ${perms} permissions, position ${action.position}`;
}

/**
 * Apply a plan: create/update roles first, then arrange the ladder from the
 * bottom up so no move has to jump over another rung.
 */
export async function applyStaffRolePlan(guild, plan, { onProgress = () => {}, reason = 'Staff role setup' } = {}) {
  const results = [];
  await guild.roles.fetch();
  for (const [index, action] of plan.actions.entries()) {
    let role = action.role;
    let status = 'updated';
    let error = null;
    const payload = {
      name: action.spec.name,
      color: action.spec.color,
      permissions: permissionsForRole(action.spec, role),
      hoist: action.spec.hoist,
      mentionable: action.spec.mentionable,
      reason,
    };
    try {
      if (role) {
        await role.edit(payload);
      } else {
        status = 'created';
        role = await guild.roles.create(payload);
      }
    } catch (cause) {
      status = 'failed';
      error = cause?.message || String(cause);
    }
    const result = { ...action, role, status, error };
    results.push(result);
    onProgress({ done: index + 1, total: plan.actions.length, result, results });
  }

  const placed = results.filter((result) => result.role && result.status !== 'failed');
  for (const result of [...placed].sort((a, b) => b.position - a.position)) {
    try {
      await result.role.setPosition(result.position, { reason });
    } catch (cause) {
      result.status = result.status === 'created' ? 'created' : 'updated';
      result.positionError = cause?.message || String(cause);
    }
  }

  return results;
}

export function setupEmbedFields(results) {
  const created = results.filter((result) => result.status === 'created').length;
  const updated = results.filter((result) => result.status === 'updated').length;
  const failed = results.filter((result) => result.status === 'failed').length;
  const icon = { created: '✅', updated: '♻️', failed: '⚠️' };
  return {
    created,
    updated,
    failed,
    list: results
      .map((result) => `${icon[result.status] || '•'} **${result.spec.name}**${result.error ? ` — ${result.error}` : ''}`)
      .join('\n'),
  };
}
