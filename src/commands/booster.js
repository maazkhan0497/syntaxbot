import {
  PermissionFlagsBits,
  SlashCommandSubcommandBuilder,
  SlashCommandSubcommandGroupBuilder,
} from 'discord.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  countBoosterRoles,
  deleteBoosterRole,
  getBoosterRole,
  getBoosterSettings,
  saveBoosterRole,
  updateBoosterSettings,
} from '../lib/store.js';
import { isBotOwner as isConfiguredBotOwner } from '../lib/owners.js';
import { canManageGuild, respond, safeExecute, slash } from './util.js';

const log = logger.child('booster');
const DEFAULT_COLOR = '#5865F2';

const enable = new SlashCommandSubcommandBuilder()
  .setName('enable')
  .setDescription('Enable personal roles for server boosters')
  .addStringOption((option) => option.setName('default_color').setDescription('Default hex color, for example #5865F2').setMaxLength(7));

const disable = new SlashCommandSubcommandBuilder()
  .setName('disable')
  .setDescription('Disable new booster role creation and editing');

const setupStatus = new SlashCommandSubcommandBuilder()
  .setName('status')
  .setDescription('Show the booster role setup status');

const setup = new SlashCommandSubcommandGroupBuilder()
  .setName('setup')
  .setDescription('Configure booster roles for this server')
  .addSubcommand(enable)
  .addSubcommand(disable)
  .addSubcommand(setupStatus);

const create = new SlashCommandSubcommandBuilder()
  .setName('create')
  .setDescription('Create your personal booster role')
  .addStringOption((option) => option.setName('name').setDescription('Role name (optional)').setMaxLength(60))
  .addStringOption((option) => option.setName('color').setDescription('Hex color, for example #FF8844').setMaxLength(7));

const rename = new SlashCommandSubcommandBuilder()
  .setName('rename')
  .setDescription('Rename your personal booster role')
  .addStringOption((option) => option.setName('name').setDescription('New role name').setRequired(true).setMaxLength(60));

const color = new SlashCommandSubcommandBuilder()
  .setName('color')
  .setDescription('Change your personal booster role color')
  .addStringOption((option) => option.setName('color').setDescription('Hex color, for example #FF8844').setRequired(true).setMaxLength(7));

const icon = new SlashCommandSubcommandBuilder()
  .setName('icon')
  .setDescription('Set the role icon with an emoji or image link (Level 2 boost servers)')
  .addStringOption((option) =>
    option.setName('icon').setDescription('Unicode emoji, image link, or "remove"').setRequired(true).setMaxLength(512),
  );

const remove = new SlashCommandSubcommandBuilder()
  .setName('delete')
  .setDescription('Delete your personal booster role');

const share = new SlashCommandSubcommandBuilder()
  .setName('share')
  .setDescription('Share or revoke access to your personal booster role')
  .addUserOption((option) => option.setName('member').setDescription('Member who should receive or lose the role').setRequired(true))
  .addStringOption((option) =>
    option
      .setName('action')
      .setDescription('Whether to share or remove the role')
      .setRequired(true)
      .addChoices({ name: 'Share', value: 'share' }, { name: 'Remove', value: 'remove' }),
  );

export const data = slash('booster', 'Set up and manage personal booster roles')
  .addSubcommandGroup(setup)
  .addSubcommand(create)
  .addSubcommand(rename)
  .addSubcommand(color)
  .addSubcommand(icon)
  .addSubcommand(share)
  .addSubcommand(remove);

function normalizeColor(input) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(input || '').trim());
  return match ? `#${match[1].toUpperCase()}` : null;
}

const MAX_ICON_BYTES = 256 * 1024;
const ICON_TYPES = /^image\/(png|jpe?g|gif|webp)$/;

/**
 * A role icon is either a unicode emoji or a data URI, so an image link is
 * downloaded here and inlined. Discord rejects anything over 256 KB.
 */
async function iconValue(input) {
  const value = String(input || '').trim();
  if (!/^https?:\/\//i.test(value)) {
    if (!value || value.length > 32) throw new Error('Use a single emoji or an image link.');
    return value;
  }
  const response = await fetch(value);
  if (!response.ok) throw new Error(`I could not download that image (HTTP ${response.status}).`);
  const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!ICON_TYPES.test(type)) throw new Error('The link must point to a PNG, JPEG, GIF or WebP image.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_ICON_BYTES) throw new Error('That image is larger than 256 KB. Use a smaller one.');
  return `data:${type};base64,${buffer.toString('base64')}`;
}

function safeRoleName(input) {
  const name = String(input || '')
    .trim()
    .replace(/@(everyone|here)/gi, '@\u200b$1');
  if (name.length < 2 || name.length > 100) return null;
  return name;
}

async function botMemberFor(guild) {
  return guild.members.me || guild.members.fetch(guild.client.user.id);
}

async function canBotManageRoles(guild) {
  const botMember = await botMemberFor(guild);
  return botMember.permissions.has(PermissionFlagsBits.ManageRoles) ? botMember : null;
}

async function isBotOwner(interaction) {
  // Use the same owner list everywhere: BOT_OWNER_IDS plus owners added with
  // /botowner or the dashboard, not only ADMIN_USER_IDS and the app owner.
  if (config.adminUserIds.includes(interaction.user.id)) return true;
  if (isConfiguredBotOwner(interaction.user.id)) return true;
  const app = interaction.client.application;
  let owner = app?.owner;
  if (!owner && app?.fetch) {
    try {
      owner = (await app.fetch()).owner;
    } catch (error) {
      log.warn('could not fetch application owner', error.message);
    }
  }
  return owner?.id === interaction.user.id || owner?.ownerId === interaction.user.id;
}

async function currentMember(interaction) {
  return interaction.guild.members.fetch(interaction.user.id);
}

async function roleRecord(interaction) {
  return getBoosterRole(interaction.guildId, interaction.user.id);
}

async function roleForRecord(guild, record) {
  if (!record) return null;
  const cached = guild.roles.cache.get(record.role_id);
  if (cached) return cached;
  try {
    return await guild.roles.fetch(record.role_id);
  } catch (error) {
    if (error.code === 10011 || error.status === 404) return null;
    throw error;
  }
}

async function canUseOwnRole(interaction, record, member, botOwner) {
  if (!record) {
    await respond(interaction, { content: 'You do not have a personal booster role yet. Use `/booster create`.', ephemeral: true });
    return false;
  }
  if (record.owner_override || member.premiumSince || botOwner) return true;
  await respond(interaction, {
    content: 'You need to be boosting this server to edit your role. You can still delete it with `/booster delete`.',
    ephemeral: true,
  });
  return false;
}

async function setupCommand(interaction, action) {
  const settings = getBoosterSettings(interaction.guildId);
  if (action === 'status') {
    const colorValue = settings.default_color || DEFAULT_COLOR;
    await respond(interaction, {
      content: `Booster roles are **${settings.enabled ? 'enabled' : 'disabled'}**. Default color: \`${colorValue}\`. Active personal roles: **${countBoosterRoles(interaction.guildId)}**.\n\nServer boosters can use \`/booster create\`, \`/booster rename\`, \`/booster color\`, and \`/booster delete\`. The bot owner can create and edit a role without boosting.`,
      ephemeral: true,
    });
    return;
  }
  if (!canManageGuild(interaction)) {
    await respond(interaction, { content: 'You need **Manage Server** to change booster-role setup.', ephemeral: true });
    return;
  }
  if (action === 'enable') {
    const botMember = await canBotManageRoles(interaction.guild);
    if (!botMember) {
      await respond(interaction, { content: 'I need the **Manage Roles** permission before booster roles can be enabled.', ephemeral: true });
      return;
    }
    const colorInput = interaction.options.getString('default_color');
    const defaultColor = colorInput ? normalizeColor(colorInput) : settings.default_color || DEFAULT_COLOR;
    if (!defaultColor) {
      await respond(interaction, { content: 'Use a six-digit hex color such as `#5865F2`.', ephemeral: true });
      return;
    }
    updateBoosterSettings(interaction.guildId, { enabled: 1, default_color: defaultColor });
    await respond(interaction, {
      content: `Booster roles are enabled. Boosters can create one personal role with \`/booster create\`; its default color is \`${defaultColor}\`. The bot owner can create one without boosting.`,
      ephemeral: true,
    });
    return;
  }
  updateBoosterSettings(interaction.guildId, { enabled: 0 });
  await respond(interaction, {
    content: 'Booster-role creation and editing are disabled. Existing personal roles remain; they will still be cleaned up when their booster stops boosting.',
    ephemeral: true,
  });
}

export async function createRole(interaction) {
  const settings = getBoosterSettings(interaction.guildId);
  if (!settings.enabled) {
    await respond(interaction, { content: 'Booster roles are not enabled here. Ask a server admin to run `/booster setup enable`.', ephemeral: true });
    return;
  }
  const member = await currentMember(interaction);
  const botOwner = await isBotOwner(interaction);
  if (!member.premiumSince && !botOwner) {
    await respond(interaction, { content: 'You need to be boosting this server to create a role. The bot owner can use this without boosting.', ephemeral: true });
    return;
  }
  const botMember = await canBotManageRoles(interaction.guild);
  if (!botMember) {
    await respond(interaction, { content: 'I need the **Manage Roles** permission to create booster roles.', ephemeral: true });
    return;
  }

  const existingRecord = await roleRecord(interaction);
  if (existingRecord) {
    const existingRole = await roleForRecord(interaction.guild, existingRecord);
    if (existingRole) {
      if (!member.roles.cache.has(existingRole.id)) await member.roles.add(existingRole, 'Restore the member’s personal booster role');
      await respond(interaction, { content: `You already have ${existingRole}. Use \`/booster rename\` or \`/booster color\` to customize it.`, ephemeral: true });
      return;
    }
    deleteBoosterRole(interaction.guildId, interaction.user.id);
  }

  const inputName = interaction.options.getString('name');
  const name = safeRoleName(inputName || `${member.displayName}'s Booster Role`);
  const colorInput = interaction.options.getString('color');
  const roleColor = colorInput ? normalizeColor(colorInput) : settings.default_color || DEFAULT_COLOR;
  if (!name) {
    await respond(interaction, { content: 'Role names must contain 2–100 characters.', ephemeral: true });
    return;
  }
  if (!roleColor) {
    await respond(interaction, { content: 'Use a six-digit hex color such as `#FF8844`.', ephemeral: true });
    return;
  }

  const role = await interaction.guild.roles.create({
    name,
    colors: { primaryColor: roleColor },
    permissions: [],
    hoist: false,
    mentionable: false,
    reason: `Personal booster role for ${interaction.user.tag}`,
  });
  try {
    const targetPosition = Math.max(1, botMember.roles.highest.position - 1);
    if (role.position !== targetPosition) await role.setPosition(targetPosition, { reason: 'Place the personal role below the bot role' });
    if (!role.editable) throw new Error('Move my highest role above the new role so I can manage it.');
    await member.roles.add(role, 'Assign the member’s personal booster role');
    saveBoosterRole({
      guildId: interaction.guildId,
      userId: interaction.user.id,
      roleId: role.id,
      ownerOverride: !member.premiumSince,
    });
  } catch (error) {
    await role.delete('Clean up an incomplete personal booster role').catch(() => {});
    const detail = /Move my highest role/.test(error.message)
      ? 'Move my highest role above the new role, then run `/booster create` again.'
      : 'I could not assign the role. Check my role hierarchy and Manage Roles permission.';
    await respond(interaction, { content: detail, ephemeral: true });
    return;
  }

  await respond(interaction, { content: `Created and assigned ${role} with color \`${roleColor}\`.`, ephemeral: true });
}

export async function editRole(interaction, kind) {
  const settings = getBoosterSettings(interaction.guildId);
  if (!settings.enabled) {
    await respond(interaction, { content: 'Booster-role editing is disabled here. Ask a server admin to run `/booster setup enable`.', ephemeral: true });
    return;
  }
  const member = await currentMember(interaction);
  const record = await roleRecord(interaction);
  const botOwner = await isBotOwner(interaction);
  if (!(await canUseOwnRole(interaction, record, member, botOwner))) return;
  const role = await roleForRecord(interaction.guild, record);
  if (!role) {
    deleteBoosterRole(interaction.guildId, interaction.user.id);
    await respond(interaction, { content: 'Your role no longer exists. Create a new one with `/booster create`.', ephemeral: true });
    return;
  }
  const botMember = await canBotManageRoles(interaction.guild);
  if (!botMember || !role.editable) {
    await respond(interaction, { content: 'I cannot manage that role. Check that I have **Manage Roles** and that my highest role is above it.', ephemeral: true });
    return;
  }

  if (kind === 'name') {
    const name = safeRoleName(interaction.options.getString('name'));
    if (!name) {
      await respond(interaction, { content: 'Role names must contain 2–100 characters.', ephemeral: true });
      return;
    }
    await role.setName(name, `Renamed by ${interaction.user.tag}`);
    await respond(interaction, { content: `Your role is now named **${name}**.`, ephemeral: true });
    return;
  }

  if (kind === 'icon') {
    if (!interaction.guild.features.includes('ROLE_ICONS')) {
      await respond(interaction, {
        content: 'Role icons unlock when the server reaches **Level 2** boosts (7 boosts). This server does not have them yet.',
        ephemeral: true,
      });
      return;
    }
    const input = interaction.options.getString('icon', true).trim();
    if (/^(remove|none|clear|reset)$/i.test(input)) {
      await role.setIcon(null, `Role icon removed by ${interaction.user.tag}`);
      await respond(interaction, { content: 'Your role icon has been removed.', ephemeral: true });
      return;
    }
    try {
      await role.setIcon(await iconValue(input), `Role icon set by ${interaction.user.tag}`);
    } catch (error) {
      await respond(interaction, { content: error.message || 'I could not set that role icon.', ephemeral: true });
      return;
    }
    await respond(interaction, { content: 'Your role icon has been updated.', ephemeral: true });
    return;
  }

  const roleColor = normalizeColor(interaction.options.getString('color'));
  if (!roleColor) {
    await respond(interaction, { content: 'Use a six-digit hex color such as `#FF8844`.', ephemeral: true });
    return;
  }
  await role.setColors({ primaryColor: roleColor }, `Color changed by ${interaction.user.tag}`);
  await respond(interaction, { content: `Your role color is now \`${roleColor}\`.`, ephemeral: true });
}

export async function deleteRole(interaction) {
  const record = await roleRecord(interaction);
  if (!record) {
    await respond(interaction, { content: 'You do not have a personal booster role.', ephemeral: true });
    return;
  }
  const role = await roleForRecord(interaction.guild, record);
  if (role) {
    const botMember = await canBotManageRoles(interaction.guild);
    if (!botMember || !role.editable) {
      await respond(interaction, { content: 'I cannot delete that role. Check that I have **Manage Roles** and that my highest role is above it.', ephemeral: true });
      return;
    }
    await role.delete(`Personal booster role removed by ${interaction.user.tag}`);
  }
  deleteBoosterRole(interaction.guildId, record.user_id);
  await respond(interaction, { content: 'Your personal booster role has been deleted.', ephemeral: true });
}

async function shareRole(interaction) {
  const settings = getBoosterSettings(interaction.guildId);
  const action = interaction.options.getString('action');
  if (!settings.enabled && action === 'share') {
    await respond(interaction, { content: 'Booster-role sharing is disabled here. Ask a server admin to run `/booster setup enable`.', ephemeral: true });
    return;
  }
  const member = await currentMember(interaction);
  const record = await roleRecord(interaction);
  const botOwner = await isBotOwner(interaction);
  if (!(await canUseOwnRole(interaction, record, member, botOwner))) return;
  const role = await roleForRecord(interaction.guild, record);
  if (!role) {
    deleteBoosterRole(interaction.guildId, interaction.user.id);
    await respond(interaction, { content: 'Your role no longer exists. Create a new one with `/booster create`.', ephemeral: true });
    return;
  }
  const botMember = await canBotManageRoles(interaction.guild);
  if (!botMember || !role.editable) {
    await respond(interaction, { content: 'I cannot manage that role. Check that I have **Manage Roles** and that my highest role is above it.', ephemeral: true });
    return;
  }
  if (role.permissions.bitfield !== 0n) {
    await respond(interaction, { content: 'This role has server permissions, so I cannot share it. Ask an admin to remove those permissions first.', ephemeral: true });
    return;
  }

  const targetUser = interaction.options.getUser('member', true);
  if (targetUser.id === interaction.user.id) {
    await respond(interaction, { content: 'You already have your own role; choose another member to share it with.', ephemeral: true });
    return;
  }
  const target = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
  if (!target) {
    await respond(interaction, { content: 'That user is not a member of this server.', ephemeral: true });
    return;
  }
  if (target.user.bot) {
    await respond(interaction, { content: 'Booster roles can only be shared with people, not bots.', ephemeral: true });
    return;
  }

  if (action === 'share') {
    if (target.roles.cache.has(role.id)) {
      await respond(interaction, { content: `${target} already has your role.`, ephemeral: true });
      return;
    }
    await target.roles.add(role, `Shared personal booster role by ${interaction.user.tag}`);
    await respond(interaction, { content: `Shared ${role} with ${target}. Use \`/booster share\` with action \`remove\` to revoke it.`, ephemeral: true });
    return;
  }

  if (!target.roles.cache.has(role.id)) {
    await respond(interaction, { content: `${target} does not have your role.`, ephemeral: true });
    return;
  }
  await target.roles.remove(role, `Personal booster role unshared by ${interaction.user.tag}`);
  await respond(interaction, { content: `Removed ${role} from ${target}.`, ephemeral: true });
}

export async function cleanupBoosterRole(member, reason, { preserveOwnerOverride = false } = {}) {
  const record = getBoosterRole(member.guild.id, member.id);
  if (!record || (preserveOwnerOverride && record.owner_override)) return false;
  const role = await roleForRecord(member.guild, record);
  if (role) await role.delete(reason);
  deleteBoosterRole(member.guild.id, member.id);
  return true;
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup(false);
    if (group === 'setup') {
      await setupCommand(interaction, interaction.options.getSubcommand());
      return;
    }
    const subcommand = interaction.options.getSubcommand();
    if (subcommand === 'create') return createRole(interaction);
    if (subcommand === 'rename' || subcommand === 'color' || subcommand === 'icon') return editRole(interaction, subcommand);
    if (subcommand === 'share') return shareRole(interaction);
    if (subcommand === 'delete') return deleteRole(interaction);
  });
}
