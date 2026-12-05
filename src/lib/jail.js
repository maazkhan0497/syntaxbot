/**
 * Secret `jail @member [reason]` / `unjail @member` text commands.
 *
 * A jailed member loses every ordinary role and receives the Jail role. The
 * Jail role is denied View Channel on every channel except #jail, so the member
 * cannot see or talk anywhere else. `unjail` restores the roles that were saved
 * before jail. The setup is created on first use and reused afterwards.
 */
import { ChannelType, PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';
import { recordModerationAction } from './store.js';
import { enforceMessageCommandChannel } from './command-channel.js';

const log = logger.child('jail');
const JAIL_ROLE_NAME = 'Jail';
const JAIL_CHANNEL_NAME = 'jail';
const FLAGS = PermissionsBitField.Flags;

function findRole(guild, id, name) {
  const byId = id ? guild.roles.cache.get(id) : null;
  if (byId) return byId;
  return [...guild.roles.cache.values()].find((role) => role.name.toLowerCase() === name.toLowerCase()) || null;
}

function findChannel(guild, id, name) {
  const byId = id ? guild.channels.cache.get(id) : null;
  if (byId) return byId;
  return [...guild.channels.cache.values()].find(
    (channel) => channel.type === ChannelType.GuildText && channel.name.toLowerCase() === name.toLowerCase(),
  ) || null;
}

export function getJailSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO jail_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, Math.floor(Date.now() / 1000));
  return db.prepare('SELECT * FROM jail_settings WHERE guild_id=?').get(guildId);
}

function saveJailSettings(guildId, patch) {
  const entries = Object.entries(patch);
  if (!entries.length) return getJailSettings(guildId);
  getJailSettings(guildId);
  getDb().prepare(`UPDATE jail_settings SET ${entries.map(([key]) => `${key}=?`).join(', ')}, updated_at=? WHERE guild_id=?`)
    .run(...entries.map(([, value]) => value), Math.floor(Date.now() / 1000), guildId);
  return getJailSettings(guildId);
}

export function getJailRecord(guildId, userId) {
  const row = getDb().prepare('SELECT * FROM jail_records WHERE guild_id=? AND user_id=?').get(guildId, userId);
  if (!row) return null;
  try {
    return { ...row, role_ids: JSON.parse(row.role_ids || '[]') };
  } catch {
    return { ...row, role_ids: [] };
  }
}

/** Every jailed member in a guild, newest first. */
export function listJailed(guildId) {
  return getDb()
    .prepare('SELECT * FROM jail_records WHERE guild_id=? ORDER BY jailed_at DESC')
    .all(guildId);
}

function saveJailRecord(guildId, userId, roleIds, reason, moderatorId) {
  getDb().prepare(`
    INSERT INTO jail_records (guild_id, user_id, role_ids, reason, moderator_id, jailed_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      role_ids=excluded.role_ids, reason=excluded.reason,
      moderator_id=excluded.moderator_id, jailed_at=excluded.jailed_at
  `).run(guildId, userId, JSON.stringify(roleIds), reason, moderatorId, Math.floor(Date.now() / 1000));
}

function deleteJailRecord(guildId, userId) {
  getDb().prepare('DELETE FROM jail_records WHERE guild_id=? AND user_id=?').run(guildId, userId);
}

/** Make sure the Jail role and #jail channel exist and are locked down. */
export async function ensureJailSetup(guild, { reason = 'Jail setup' } = {}) {
  const me = guild.members.me;
  if (!me?.permissions?.has?.(FLAGS.ManageRoles)) {
    throw new Error('I need the Manage Roles permission to set up jail.');
  }

  const settings = getJailSettings(guild.id);
  let role = findRole(guild, settings.role_id, JAIL_ROLE_NAME);
  const created = { role: false, channel: false };
  if (!role) {
    role = await guild.roles.create({
      name: JAIL_ROLE_NAME,
      colors: { primaryColor: 0x2b2d31 },
      permissions: [],
      hoist: false,
      mentionable: false,
      reason,
    });
    created.role = true;
  }
  if (role.managed || me.roles.highest.comparePositionTo(role) <= 0) {
    throw new Error('Move my highest role above the Jail role, then try again.');
  }

  let channel = findChannel(guild, settings.channel_id, JAIL_CHANNEL_NAME);
  if (!channel) {
    channel = await guild.channels.create({
      name: JAIL_CHANNEL_NAME,
      type: ChannelType.GuildText,
      topic: 'Only jailed members can see and talk here.',
      reason,
    });
    created.channel = true;
  }

  await channel.permissionOverwrites.edit(guild.roles.everyone, { [FLAGS.ViewChannel]: false });
  await channel.permissionOverwrites.edit(role, {
    [FLAGS.ViewChannel]: true,
    [FLAGS.SendMessages]: true,
    [FLAGS.ReadMessageHistory]: true,
    [FLAGS.AddReactions]: false,
  });
  await channel.permissionOverwrites.edit(me, {
    [FLAGS.ViewChannel]: true,
    [FLAGS.SendMessages]: true,
    [FLAGS.ReadMessageHistory]: true,
    [FLAGS.ManageChannels]: true,
  });

  // Staff with either moderation permission can see #jail without needing
  // Administrator. The cell itself stays hidden from @everyone.
  for (const staffRole of guild.roles.cache.values()) {
    if (staffRole.id === guild.id || staffRole.managed) continue;
    if (staffRole.permissions?.has?.(FLAGS.ModerateMembers) || staffRole.permissions?.has?.(FLAGS.ManageRoles)) {
      await channel.permissionOverwrites.edit(staffRole, {
        [FLAGS.ViewChannel]: true,
        [FLAGS.SendMessages]: true,
      }).catch(() => {});
    }
  }

  saveJailSettings(guild.id, { role_id: role.id, channel_id: channel.id });
  return { role, channel, created };
}

/**
 * Deny the Jail role View Channel everywhere except #jail, so removing their
 * normal roles really does leave a jailed member with only the cell.
 */
export async function syncJailLocks(guild, role, channel) {
  if (!role || !channel) return { edited: 0, failed: 0 };
  let edited = 0;
  let failed = 0;
  for (const target of guild.channels.cache.values()) {
    if (target.id === channel.id) continue;
    try {
      await target.permissionOverwrites.edit(role, { [FLAGS.ViewChannel]: false });
      edited += 1;
    } catch (error) {
      failed += 1;
      log.warn(`could not lock ${target.name} for jail: ${error.message}`);
    }
  }
  return { edited, failed };
}

export async function jailMember(guild, member, { moderatorId, reason = 'No reason provided' } = {}) {
  const setup = await ensureJailSetup(guild, { reason: `Jailed by ${moderatorId}` });
  await syncJailLocks(guild, setup.role, setup.channel);

  const me = guild.members.me;
  if (!me?.permissions?.has?.(FLAGS.ManageRoles)) throw new Error('I need Manage Roles to jail members.');
  const selfJail = member.id === moderatorId && (member.id === guild.ownerId || isBotOwner(member.id));
  if (member.id === guild.ownerId && !selfJail) throw new Error('I cannot jail the server owner.');
  if (isBotOwner(member.id) && !selfJail) throw new Error('I cannot jail a bot owner.');
  if (member.user?.bot) throw new Error('I cannot jail a bot.');
  if (!selfJail && member.roles.highest.comparePositionTo(me.roles.highest) >= 0) {
    throw new Error('That member has a role at or above mine, so I cannot manage their roles.');
  }
  if (member.roles.cache.has(setup.role.id)) {
    return { already: true, role: setup.role, channel: setup.channel };
  }

  const saved = [...member.roles.cache.values()]
    .filter((role) => role.id !== guild.id && role.id !== setup.role.id && !role.managed)
    .map((role) => role.id);
  saveJailRecord(guild.id, member.id, saved, reason, moderatorId);
  try {
    await member.roles.set([setup.role], `Jailed by ${moderatorId}: ${reason}`);
  } catch (error) {
    deleteJailRecord(guild.id, member.id);
    throw error;
  }
  recordModerationAction({ guildId: guild.id, userId: member.id, moderatorId, action: 'jailed' });
  return { already: false, role: setup.role, channel: setup.channel, removed: saved.length };
}

export async function unjailMember(guild, member, { moderatorId } = {}) {
  const record = getJailRecord(guild.id, member.id);
  if (!record) return { notJailed: true };

  const me = guild.members.me;
  if (!me?.permissions?.has?.(FLAGS.ManageRoles)) throw new Error('I need Manage Roles to unjail members.');
  if (member.roles.highest.comparePositionTo(me.roles.highest) >= 0 && member.id !== guild.ownerId && !isBotOwner(member.id)) {
    throw new Error('That member has a role at or above mine, so I cannot manage their roles.');
  }

  const restored = [];
  const missing = [];
  for (const roleId of record.role_ids) {
    const role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId).catch(() => null);
    if (!role || role.id === guild.id || role.managed) {
      missing.push(roleId);
      continue;
    }
    if (me.roles.highest.comparePositionTo(role) <= 0) {
      missing.push(roleId);
      continue;
    }
    restored.push(role);
  }

  // Keep any roles added while jailed, but never keep the Jail role itself.
  const jailRole = findRole(guild, getJailSettings(guild.id).role_id, JAIL_ROLE_NAME);
  const current = [...member.roles.cache.values()].filter(
    (role) => role.id !== guild.id && role.id !== jailRole?.id && !role.managed,
  );
  const next = [...new Map([...restored, ...current.values()].map((role) => [role.id, role])).values()];
  await member.roles.set(next, `Unjailed by ${moderatorId}`);
  deleteJailRecord(guild.id, member.id);
  return { restored: restored.length, missing: missing.length, member };
}

function canJail(member) {
  return Boolean(member?.permissions?.has?.(FLAGS.ModerateMembers) || member?.permissions?.has?.(FLAGS.ManageRoles));
}

function reply(message, content) {
  return message.reply({ content, allowedMentions: { parse: [] } }).catch(() => {});
}

/** Handles the bare `jail` / `unjail` triggers. Returns true when it owns the message. */
export async function handleJailMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const match = /^(jail|unjail)(?:\s+([\s\S]*))?$/i.exec(message.content.trim());
  if (!match) return false;

  const command = match[1].toLowerCase();
  const rest = String(match[2] || '').trim();
  const mention = /^<@!?(\d+)>/.exec(rest);
  // Ordinary chat must not be hijacked: without a member mention this only
  // answers a staff member typing the bare command for the usage line.
  if (!mention && rest) return false;
  if (!mention && !canJail(message.member)) return false;

  if (!(await enforceMessageCommandChannel(message))) return true;
  if (!canJail(message.member)) {
    await reply(message, 'You need Moderate Members or Manage Roles to use that.');
    return true;
  }

  if (!mention) {
    await reply(message, `Usage: \`${command} @member${command === 'jail' ? ' [reason]' : ''}\``);
    return true;
  }

  const member = await message.guild.members.fetch(mention[1]).catch(() => null);
  if (!member) {
    await reply(message, 'I could not find that member in this server.');
    return true;
  }
  if (member.id === message.author.id && message.author.id !== message.guild.ownerId && !isBotOwner(message.author.id)) {
    await reply(message, 'You cannot use that on yourself.');
    return true;
  }

  try {
    if (command === 'jail') {
      const reason = rest.slice(mention[0].length).trim().slice(0, 300) || 'No reason provided';
      const result = await jailMember(message.guild, member, { moderatorId: message.author.id, reason });
      await reply(message, result.already
        ? `<@${member.id}> is already jailed.`
        : `<@${member.id}> has been jailed. Removed **${result.removed}** role(s); they can only see <#${result.channel.id}>.`);
    } else {
      const result = await unjailMember(message.guild, member, { moderatorId: message.author.id });
      await reply(message, result.notJailed
        ? `<@${member.id}> is not jailed.`
        : `<@${member.id}> has been unjailed. Restored **${result.restored}** role(s)${result.missing ? `; **${result.missing}** deleted or unassignable role(s) were skipped` : ''}.`);
    }
  } catch (error) {
    log.error(`${command} failed for ${member.id}`, error);
    await reply(message, `Could not ${command}: ${error.message || 'Discord rejected the change.'}`);
  }
  return true;
}
