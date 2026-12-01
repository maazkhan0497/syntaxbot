/**
 * New-member verification gate.
 *
 * The gate is ordinary Discord permissions, so it keeps working while the bot
 * is offline: @everyone loses View Channel on every public category and channel,
 * the `Verified` role is allowed, and `Unverified` (assigned on join) is denied.
 * Only the verification channel keeps an explicit @everyone allow, so a new
 * member sees that one channel and nothing else — channel links cannot bypass
 * it because the permission is evaluated by Discord on every request.
 *
 * Role ids are stored per guild, but every lookup also falls back to the role
 * name so the button keeps working when settings were written by another
 * process (or before the gate existed).
 */
import { ChannelType, PermissionsBitField } from 'discord.js';
import { getVerifySettings, recordVerifiedUser, updateVerifySettings, verifyPayload, verifyUrl } from './verify.js';
import { clearOnboarding } from './onboarding.js';

export const VERIFIED_ROLE_NAME = 'Verified';
export const UNVERIFIED_ROLE_NAME = 'Unverified';
export const VERIFICATION_CHANNEL_NAME = 'verification';
export const VERIFICATION_CATEGORY_NAME = 'VERIFICATION';

const { ViewChannel, SendMessages, ReadMessageHistory, AddReactions } = PermissionsBitField.Flags;

const GATE_CHANNEL_TYPES = new Set([
  ChannelType.GuildText,
  ChannelType.GuildVoice,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildStageVoice,
  ChannelType.GuildForum,
]);

const lower = (value) => String(value || '').trim().toLowerCase();

export function roleByName(guild, name) {
  const wanted = lower(name);
  return [...guild.roles.cache.values()].find((role) => lower(role.name) === wanted) || null;
}

/** The role members receive after verifying: stored id first, then by name. */
export function verifiedRoleFor(guild, settings = getVerifySettings(guild.id)) {
  const stored = settings.role_id ? guild.roles.cache.get(settings.role_id) : null;
  return stored || roleByName(guild, VERIFIED_ROLE_NAME);
}

/** The role that keeps a new member locked out until they verify. */
export function unverifiedRoleFor(guild, settings = getVerifySettings(guild.id)) {
  const stored = settings.unverified_role_id ? guild.roles.cache.get(settings.unverified_role_id) : null;
  return stored || roleByName(guild, UNVERIFIED_ROLE_NAME);
}

/** The gate is active once both roles exist in the server. */
export function gateStatus(guild, settings = getVerifySettings(guild.id)) {
  const verified = verifiedRoleFor(guild, settings);
  const unverified = unverifiedRoleFor(guild, settings);
  return {
    active: Boolean(verified && unverified),
    verified,
    unverified,
  };
}

export function isVerificationChannel(channel, settings = {}) {
  if (!channel) return false;
  if (settings.channel_id && channel.id === settings.channel_id) return true;
  return lower(channel.name).includes(VERIFICATION_CHANNEL_NAME);
}

/* --------------------------------------------------------------- planning */

/**
 * Whether @everyone can currently see a channel, accounting for the parent
 * category the way Discord does. discord.js' permissionsFor() ignores the
 * parent, so asking it alone would treat every child of a private category as
 * public and hand the Verified role access to staff channels.
 */
export function everyoneCanView(channel) {
  const everyone = channel.guild?.roles?.everyone;
  if (!everyone) return true;
  const own = channel.permissionOverwrites?.cache?.get(everyone.id);
  if (own?.allow?.has?.(ViewChannel)) return true;
  if (own?.deny?.has?.(ViewChannel)) return false;
  if (channel.parent) {
    const parentOwn = channel.parent.permissionOverwrites?.cache?.get(everyone.id);
    if (parentOwn?.allow?.has?.(ViewChannel)) return true;
    if (parentOwn?.deny?.has?.(ViewChannel)) return false;
  }
  try {
    return Boolean(channel.permissionsFor?.(everyone)?.has(ViewChannel));
  } catch {
    return true;
  }
}

/**
 * Whether a role can see a channel, looking only at the role's overwrites so
 * the Verified role's base View Channel permission cannot make staff channels
 * look public. Falls back to @everyone's effective visibility.
 */
export function roleCanView(channel, role) {
  if (!role) return false;
  const own = channel.permissionOverwrites?.cache?.get(role.id);
  if (own?.allow?.has?.(ViewChannel)) return true;
  if (own?.deny?.has?.(ViewChannel)) return false;
  if (channel.parent) {
    const parentOwn = channel.parent.permissionOverwrites?.cache?.get(role.id);
    if (parentOwn?.allow?.has?.(ViewChannel)) return true;
    if (parentOwn?.deny?.has?.(ViewChannel)) return false;
  }
  return everyoneCanView(channel);
}

/**
 * What to write on one channel. `mode` is:
 *  - verification: the one channel everybody may see, nobody may talk in
 *  - public: a channel members had before — @everyone loses it, Verified gains it
 *  - private: staff-only — only make sure Unverified cannot see it
 */
export function gateOverwrites({ mode }) {
  if (mode === 'verification') {
    return {
      everyone: { [ViewChannel]: true, [SendMessages]: false, [AddReactions]: false, [ReadMessageHistory]: true },
      unverified: { [ViewChannel]: true, [SendMessages]: false },
      verified: { [ViewChannel]: true, [SendMessages]: false },
    };
  }
  if (mode === 'public') {
    return {
      everyone: { [ViewChannel]: false },
      unverified: { [ViewChannel]: false },
      verified: { [ViewChannel]: true },
    };
  }
  return { unverified: { [ViewChannel]: false } };
}

function overwriteAlreadyMatches(channel, targetId, bits) {
  const existing = channel.permissionOverwrites?.cache?.get(targetId);
  if (!existing) return false;
  for (const [flag, wanted] of Object.entries(bits)) {
    const bit = BigInt(flag);
    const allowed = existing.allow?.has?.(bit) ?? false;
    const denied = existing.deny?.has?.(bit) ?? false;
    if (wanted === true && !allowed) return false;
    if (wanted === false && (allowed || !denied)) return false;
  }
  return true;
}

async function applyOverwrites(channel, role, bits, stats) {
  if (!role || !bits) return;
  if (overwriteAlreadyMatches(channel, targetId, bits)) {
    stats.skipped += 1;
    return;
  }
  await channel.permissionOverwrites.edit(role, bits);
  stats.writes = (stats.writes || 0) + 1;
}

/* ---------------------------------------------------------------- roles */

/**
 * Find or create the Verified and Unverified roles. Returns whether each was
 * created, and throws when the bot cannot manage them (hierarchy / permission),
 * so the caller reports a real reason instead of a generic failure.
 */
export async function ensureVerificationRoles(guild, { verifiedRole = null, unverifiedRole = null, reason = 'Verification setup' } = {}) {
  const me = guild.members.me;
  const canManage = Boolean(me?.permissions?.has?.(PermissionsBitField.Flags.ManageRoles));
  if (!canManage) {
    const error = new Error('I need the Manage Roles permission to create and assign the verification roles.');
    error.code = 'missing_manage_roles';
    throw error;
  }

  let verified = verifiedRole || roleByName(guild, VERIFIED_ROLE_NAME);
  let unverified = unverifiedRole || roleByName(guild, UNVERIFIED_ROLE_NAME);
  let createdVerified = false;
  let createdUnverified = false;

  if (!verified) {
    verified = await guild.roles.create({
      name: VERIFIED_ROLE_NAME,
      colors: { primaryColor: 0x57f287 },
      permissions: [],
      mentionable: false,
      hoist: false,
      reason,
    });
    createdVerified = true;
  }
  if (!unverified) {
    unverified = await guild.roles.create({
      name: UNVERIFIED_ROLE_NAME,
      colors: { primaryColor: 0x99aab5 },
      permissions: [],
      mentionable: false,
      hoist: false,
      reason,
    });
    createdUnverified = true;
  }

  // The bot must sit above both roles to hand them out.
  const assignErrors = [];
  for (const role of [verified, unverified]) {
    if (!role || role.managed || role.id === guild.id) {
      assignErrors.push(`${role?.name || 'role'} cannot be assigned by a bot`);
    } else if (me?.roles?.highest?.comparePositionTo?.(role) <= 0) {
      assignErrors.push(`my highest role must be above ${role.name}`);
    }
  }
  if (assignErrors.length) {
    const error = new Error(assignErrors.join('; '));
    error.code = 'role_hierarchy';
    throw error;
  }

  return { verified, unverified, createdVerified, createdUnverified };
}

/* -------------------------------------------------------------- channel */

export async function ensureVerificationChannel(guild, { settings = {}, reason = 'Verification setup' } = {}) {
  const cached = (id) => (id ? guild.channels.cache.get(id) : null);
  let channel = settings.channel_id ? cached(settings.channel_id) : null;
  if (!channel) {
    channel = [...guild.channels.cache.values()].find(
      (candidate) => GATE_CHANNEL_TYPES.has(candidate.type) && isVerificationChannel(candidate, {}),
    ) || null;
  }
  if (channel) return { channel, created: false };

  let category = [...guild.channels.cache.values()].find(
    (candidate) => candidate.type === ChannelType.GuildCategory && lower(candidate.name).includes('verification'),
  );
  if (!category) {
    category = await guild.channels.create({
      name: VERIFICATION_CATEGORY_NAME,
      type: ChannelType.GuildCategory,
      reason,
    });
  }
  channel = await guild.channels.create({
    name: VERIFICATION_CHANNEL_NAME,
    type: ChannelType.GuildText,
    parent: category.id,
    topic: 'Click Verify to unlock the rest of the server.',
    reason,
  });
  return { channel, created: true, category };
}

/* --------------------------------------------------------------- members */

/** Give an existing member the Verified role; used to keep current members as-is. */
export async function grantVerified(member, role, reason = 'Verification gate: existing member') {
  if (!member || member.user?.bot) return false;
  if (member.roles.cache.has(role.id)) return false;
  await member.roles.add(role, reason);
  return true;
}

/**
 * Backfill the Verified role to everyone already in the server, so switching
 * the gate on changes nothing for them. Reports progress per member.
 */
export async function backfillExistingMembers(guild, role, { onProgress, skipUserIds = [] } = {}) {
  const skip = new Set(skipUserIds);
  let members;
  try {
    members = await guild.members.fetch();
  } catch {
    members = guild.members.cache;
  }
  const list = [...members.values()].filter((member) => !member.user?.bot && !skip.has(member.id));
  const stats = { total: list.length, added: 0, already: 0, failed: 0 };
  let done = 0;
  for (const member of list) {
    try {
      const changed = await grantVerified(member, role);
      if (changed) stats.added += 1;
      else stats.already += 1;
    } catch {
      stats.failed += 1;
    }
    done += 1;
    if (done % 10 === 0 || done === list.length) onProgress?.({ done, total: list.length, stats });
  }
  return stats;
}

/* ------------------------------------------------------------------ join */

/**
 * Runs for every new member. The permission gate already hides everything, so
 * failing here only means the member is missing the Unverified badge — they
 * still cannot see the server and can still verify.
 */
export async function assignUnverifiedOnJoin(member) {
  if (!member || member.user?.bot) return { skipped: 'bot' };
  const guild = member.guild;
  const settings = getVerifySettings(guild.id);
  const unverified = unverifiedRoleFor(guild, settings);
  if (!unverified) return { skipped: 'gate-not-configured' };

  if (member.roles.cache.has(unverified.id)) return { skipped: 'already-unverified' };

  const verified = verifiedRoleFor(guild, settings);
  if (verified && member.roles.cache.has(verified.id)) {
    // Rejoined with a role that survived (e.g. added manually): keep them in.
    await member.roles.remove(unverified).catch(() => {});
    return { skipped: 'already-verified' };
  }

  await member.roles.add(unverified, 'New member — verification required');
  return { assigned: unverified.id };
}

/* ---------------------------------------------------------------- button */

/**
 * Grant the Verified role through the OAuth web flow. The caller has already
 * authenticated the Discord account; this only moves roles and records the
 * roster entry, so a later restore can hand the role back.
 */
export async function verifyMember(guild, userId, { method = 'oauth', reason = 'Member completed Discord OAuth verification' } = {}) {
  const settings = getVerifySettings(guild.id);
  const verified = verifiedRoleFor(guild, settings);
  if (!verified) throw new Error('Verification is not configured on this server yet.');

  const me = guild.members.me;
  if (!me?.permissions?.has?.(PermissionsBitField.Flags.ManageRoles) || me.roles.highest.comparePositionTo(verified) <= 0) {
    throw new Error('The bot cannot assign the verification role right now.');
  }

  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) throw new Error('You are not a member of this server.');

  const unverified = unverifiedRoleFor(guild, settings);
  let already = member.roles.cache.has(verified.id);
  if (!already) {
    // Add first, remove second, so a failed removal never locks the member out.
    await member.roles.add(verified, reason);
    already = false;
  }
  if (unverified && member.roles.cache.has(unverified.id)) {
    await member.roles.remove(unverified, 'Member verified — lift the gate').catch(() => {});
  }
  recordVerifiedUser(guild.id, userId, method);
  await clearOnboarding(guild.id, userId).catch(() => {});
  return { member, role: verified, already };
}

/**
 * Handles the persistent `verify:<guildId>` button. Returns true when the
 * interaction was ours, so the main interaction router can stop.
 *
 * The role always comes from the guild's own settings/roles — a member cannot
 * ask for a different role — and the message must be one of the bot's own.
 */
export async function handleVerificationButton(interaction) {
  if (!interaction.isButton?.() || !String(interaction.customId || '').startsWith('verify:')) return false;

  const [, guildId, legacyRoleId] = interaction.customId.split(':');
  const reply = (payload) => interaction.reply({ allowedMentions: { parse: [] }, ...payload }).catch(() => {});
  const log = interaction.client?.log || null;

  if (!interaction.inGuild() || interaction.guildId !== guildId) {
    await reply({ content: 'This verification button is invalid for this server.', ephemeral: true });
    return true;
  }
  if (interaction.message?.author?.id !== interaction.client.user.id) {
    await reply({ content: 'This verification button is invalid for this server.', ephemeral: true });
    return true;
  }

  const guild = interaction.guild;
  const settings = getVerifySettings(guild.id);
  let verified = verifiedRoleFor(guild, settings);
  if (!verified && legacyRoleId) {
    verified = guild.roles.cache.get(legacyRoleId) || await guild.roles.fetch(legacyRoleId).catch(() => null);
  }
  if (!verified) {
    await reply({ content: 'Verification is not configured on this server yet. Please contact a server moderator.', ephemeral: true });
    return true;
  }

  // New messages use a link button. This branch keeps older posted messages
  // working by sending the member through the same OAuth check.
  await reply({
    content: `Verify with Discord here: ${verifyUrl(guild.id)}`,
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
  log?.info?.(`verification button asked ${interaction.user.id} to use OAuth in ${guild.id}`);
  return true;
}

/* ----------------------------------------------------------------- setup */

/**
 * Full gate setup: roles, verification channel + message, every category and
 * channel, and (optionally) the existing members. Idempotent — running it again
 * reuses the roles and channel and only writes the overwrites that differ.
 */
export async function applyVerificationGate(guild, {
  verifiedRole = null,
  unverifiedRole = null,
  channel: requestedChannel = null,
  reason = 'Verification gate setup',
  onProgress = null,
  backfill = true,
  postMessage = true,
} = {}) {
  const report = {
    roles: { verified: null, unverified: null, createdVerified: false, createdUnverified: false },
    channel: { id: null, name: null, created: false, messageId: null, messageAction: null },
    categories: { total: 0, public: 0, edited: 0, writes: 0, skipped: 0, failed: 0, restricted: 0 },
    channels: { total: 0, public: 0, private: 0, edited: 0, writes: 0, skipped: 0, failed: 0, restricted: 0 },
    members: { total: 0, added: 0, already: 0, failed: 0 },
    warnings: [],
  };

  const progress = (stage, extra = {}) => onProgress?.({ stage, report, ...extra });

  progress('roles');
  const roles = await ensureVerificationRoles(guild, { verifiedRole, unverifiedRole, reason });
  report.roles = {
    verified: roles.verified.id,
    unverified: roles.unverified.id,
    createdVerified: roles.createdVerified,
    createdUnverified: roles.createdUnverified,
  };

  progress('channel');
  let channelResult;
  if (requestedChannel) {
    channelResult = { channel: requestedChannel, created: false };
  } else {
    channelResult = await ensureVerificationChannel(guild, { settings: getVerifySettings(guild.id), reason });
  }
  const channel = channelResult.channel;
  report.channel = { id: channel.id, name: channel.name, created: channelResult.created, messageId: null, messageAction: null };

  // Snapshot which channels were public before any overwrite changes, so
  // children of a category we are about to lock are still classified correctly.
  const allChannels = [...guild.channels.cache.values()];
  const categories = allChannels.filter((candidate) => candidate.type === ChannelType.GuildCategory);
  const gateChannels = allChannels.filter((candidate) => GATE_CHANNEL_TYPES.has(candidate.type));
  // A channel counts as public when either @everyone or Verified can see it. On
  // a re-run our own @everyone deny hides a channel from @everyone, so Verified
  // visibility is what keeps a public channel from being mistaken for staff.
  const publicMap = new Map();
  for (const category of categories) publicMap.set(category.id, everyoneCanView(category) || roleCanView(category, roles.verified));
  for (const target of gateChannels) {
    const everyone = guild.roles.everyone;
    const own = target.permissionOverwrites?.cache?.get(everyone?.id);
    if (own?.allow?.has?.(ViewChannel)) publicMap.set(target.id, true);
    else if (own?.deny?.has?.(ViewChannel)) publicMap.set(target.id, roleCanView(target, roles.verified));
    else if (target.parentId && publicMap.has(target.parentId)) publicMap.set(target.id, publicMap.get(target.parentId));
    else publicMap.set(target.id, everyoneCanView(target) || roleCanView(target, roles.verified));
  }

  const writeChannel = async (target, mode, stats) => {
    const spec = gateOverwrites({ mode });
    try {
      if (spec.everyone) {
        try {
          await applyOverwrites(target, guild.roles.everyone, spec.everyone, stats);
        } catch (error) {
          // Discord keeps a few channels readable by @everyone (the rules
          // channel and server-onboarding channels). The Unverified deny below
          // still hides them from new members, because a role deny beats the
          // @everyone allow.
          if (error.code === 350003) {
            stats.restricted = (stats.restricted || 0) + 1;
            report.warnings.push(`${target.name}: Discord will not let this channel deny View Channel to @everyone, so it is hidden through its category and the Unverified role instead.`);
          } else {
            throw error;
          }
        }
      }
      await applyOverwrites(target, roles.unverified, spec.unverified, stats);
      await applyOverwrites(target, roles.verified, spec.verified, stats);
      return true;
    } catch (error) {
      stats.failed += 1;
      report.warnings.push(`${target.name}: ${error.message}`);
      return false;
    }
  };

  report.categories.total = categories.length;
  for (const category of categories) {
    const isPublic = publicMap.get(category.id) !== false;
    if (isPublic) report.categories.public += 1;
    const ok = await writeChannel(category, isPublic ? 'public' : 'private', report.categories);
    if (ok) report.categories.edited += 1;
    progress('categories', { done: report.categories.edited, total: categories.length, name: category.name });
  }

  report.channels.total = gateChannels.length;
  for (const target of gateChannels) {
    const isVerification = target.id === channel.id;
    const isPublic = isVerification || publicMap.get(target.id) !== false;
    if (isPublic) report.channels.public += 1;
    else report.channels.private += 1;
    const ok = await writeChannel(target, isVerification ? 'verification' : isPublic ? 'public' : 'private', report.channels);
    if (ok) report.channels.edited += 1;
    progress('channels', { done: report.channels.edited, total: gateChannels.length, name: target.name });
  }

  // Persist the ids so the join handler and button use these exact roles.
  const settings = updateVerifySettings(guild.id, {
    role_id: roles.verified.id,
    unverified_role_id: roles.unverified.id,
    channel_id: channel.id,
  });

  if (postMessage && typeof channel.send === 'function') {
    progress('message');
    try {
      let message = null;
      if (settings.message_id) message = await channel.messages.fetch(settings.message_id).catch(() => null);
      if (!message) {
        message = await channel.messages.fetch({ limit: 10 })
          .then((found) => found.find((candidate) => candidate.author?.id === guild.members.me?.id && candidate.components?.length))
          .catch(() => null) || null;
      }
      if (message) {
        await message.edit(verifyPayload(guild.id, settings));
        report.channel.messageAction = 'edited';
      } else {
        message = await channel.send(verifyPayload(guild.id, settings));
        report.channel.messageAction = 'posted';
      }
      report.channel.messageId = message.id;
      updateVerifySettings(guild.id, { channel_id: channel.id, message_id: message.id });
    } catch (error) {
      report.warnings.push(`verification message: ${error.message}`);
    }
  }

  if (backfill) {
    progress('members');
    report.members = await backfillExistingMembers(guild, roles.verified, {
      onProgress: ({ done, total, stats: memberStats }) => progress('members', { done, total, memberStats }),
    });
  }

  progress('done');
  return report;
}

export const __testing = { gateOverwrites, everyoneCanView, overwriteAlreadyMatches };
