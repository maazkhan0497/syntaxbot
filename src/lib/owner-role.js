/**
 * Helpers for giving a bot owner the bot's role in every guild.
 *
 * Discord does not allow a bot to assign a role at or above its own highest
 * role, and managed integration roles cannot be assigned to people at all.
 * The role handed out is therefore the highest non-managed role the bot has
 * that sits below its highest role.
 */
import { PermissionsBitField } from 'discord.js';

const REASON = 'Bot owner role grant';
const BULK_REASON = 'Bot owner gave this role to every member';
const WORKERS = 5;

/** The highest role this bot is allowed to assign in a guild. */
export function assignableBotRole(me, guildId) {
  const highest = me?.roles?.highest;
  if (!highest || !me.roles.cache) return null;
  return [...me.roles.cache.values()]
    .filter((role) => role.id !== guildId && !role.managed && role.position < highest.position)
    .sort((left, right) => right.position - left.position)[0] || null;
}

/**
 * Check that the bot may give `role` to members in this guild. Returns an error
 * line, or null when the role can be assigned.
 */
export function roleAssignProblem(me, guild, role) {
  if (!role) return 'Pick a role.';
  if (role.id === guild.id) return 'I cannot give the @everyone role.';
  if (role.managed) return 'That role belongs to an integration and cannot be given by hand.';
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) return 'I need **Manage Roles** in this server.';
  const highest = me.roles?.highest;
  if (highest && role.position >= highest.position) {
    return `That role is above my highest role, so I cannot give it. Move <@&${role.id}> below my role first.`;
  }
  return null;
}

/**
 * Give `role` to every human member of `guild` who does not have it yet.
 * Five members are handled at a time so a big server does not hit the rate
 * limit. `onProgress` is called with the running counts after each success.
 */
export async function grantRoleToEveryone(guild, role, { onProgress } = {}) {
  const me = guild.members.me || await guild.members.fetch(guild.client.user.id).catch(() => null);
  const problem = roleAssignProblem(me, guild, role);
  if (problem) throw new Error(problem);

  const members = await guild.members.fetch();
  const queue = [...members.values()].filter((member) => !member.user.bot && !member.roles.cache.has(role.id));
  const result = { total: members.size, given: 0, already: members.size - queue.length, bots: 0, failed: 0 };
  for (const member of members.values()) if (member.user.bot) result.bots += 1;

  let next = 0;
  async function worker() {
    while (next < queue.length) {
      const member = queue[next];
      next += 1;
      try {
        await member.roles.add(role, BULK_REASON);
        result.given += 1;
        onProgress?.(result);
      } catch {
        result.failed += 1;
      }
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, worker));
  return result;
}

/**
 * Grant the bot's assignable role to `ownerId` in every guild the bot is in.
 * One failed guild never stops the rest; the returned lines explain each one.
 */
export async function grantBotRoleEverywhere(client, ownerId) {
  const guilds = [...client.guilds.cache.values()];
  const result = {
    checked: guilds.length,
    granted: 0,
    already: 0,
    skipped: 0,
    failed: 0,
    lines: [],
  };

  for (const guild of guilds) {
    const label = guild.name || guild.id;
    try {
      const me = guild.members.me || await guild.members.fetch(client.user.id).catch(() => null);
      if (!me) {
        result.skipped += 1;
        result.lines.push(`⏭ **${label}** — I am not a member there.`);
        continue;
      }
      if (!me.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
        result.skipped += 1;
        result.lines.push(`⏭ **${label}** — I need **Manage Roles** there.`);
        continue;
      }

      const owner = await guild.members.fetch(ownerId).catch(() => null);
      if (!owner) {
        result.skipped += 1;
        result.lines.push(`⏭ **${label}** — you are not a member there.`);
        continue;
      }

      const role = assignableBotRole(me, guild.id);
      if (!role) {
        result.skipped += 1;
        result.lines.push(`⏭ **${label}** — I have no assignable role below my highest role.`);
        continue;
      }

      if (owner.roles.cache.has(role.id)) {
        result.already += 1;
        result.lines.push(`• **${label}** — you already have <@&${role.id}>.`);
        continue;
      }

      await owner.roles.add(role, REASON);
      result.granted += 1;
      result.lines.push(`✅ **${label}** — gave you <@&${role.id}>.`);
    } catch (error) {
      result.failed += 1;
      result.lines.push(`❌ **${label}** — ${error.message || 'could not assign the role'}`);
    }
  }

  return result;
}
