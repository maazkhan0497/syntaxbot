/**
 * Discord side of the collectible role cards.
 *
 * The catalogue decides what a card is called and which colour it gets; this
 * module keeps the matching Discord role alive in a guild and hands it out, so
 * buying a card in `/shop roles` gives the member the role immediately instead
 * of leaving them with an invisible item.
 *
 * Role creation is idempotent: the role id is stored in `rpg_card_roles`, and a
 * role that was deleted by hand is recreated the next time it is needed.
 */
import { PermissionsBitField } from 'discord.js';
import { ROLE_ITEMS } from './rpg-catalog.js';
import {
  equipCollectible, getCardRole, listCollectibles, saveCardRole, setCollectibleRoleId,
} from './rpg-db.js';
import { registerGuildIds } from './rpg-shared.js';
import { logger } from './logger.js';

const MANAGE_ROLES_MISSING = 'I need the **Manage Roles** permission to create and assign collectible roles.';
const ROLE_TOO_HIGH = 'My bot role must be above that collectible role to assign it.';

function botMember(guild) {
  return guild?.members?.me || null;
}

/** True when the bot may hand this role to a member. */
export function canAssignCardRole(guild, role) {
  const me = botMember(guild);
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) return false;
  if (!role || role.managed || role.id === guild.id) return false;
  return Boolean(me.roles?.highest && me.roles.highest.comparePositionTo(role) > 0);
}

/** The live Discord role for a card, or null when it does not exist yet. */
export async function findCardRole(guild, item) {
  const linked = getCardRole(guild.id, item.key);
  if (!linked) return null;
  const role = guild.roles.cache.get(linked.role_id)
    || await guild.roles.fetch(linked.role_id).catch(() => null);
  if (!role || role.managed || role.id === guild.id) return null;
  return role;
}

/** Creates the card's Discord role on first use and remembers its id. */
export async function ensureCardRole(guild, item) {
  const existing = await findCardRole(guild, item);
  if (existing) return existing;
  const me = botMember(guild);
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) throw new Error(MANAGE_ROLES_MISSING);
  const role = await guild.roles.create({
    name: item.name,
    // `color` is deprecated in discord.js v14 and logs a warning on every call.
    colors: { primaryColor: item.roleColor },
    permissions: [],
    mentionable: false,
    reason: `Titan Shards collectible role: ${item.name}`,
  });
  saveCardRole(guild.id, item.key, role.id);
  return role;
}

/**
 * Gives a member the Discord role for a card they own, replacing whatever
 * collectible role they were wearing, and marks the card equipped.
 */
export async function grantCardRole(guild, member, item) {
  const role = await ensureCardRole(guild, item);
  if (!canAssignCardRole(guild, role)) throw new Error(ROLE_TOO_HIGH);

  const previous = listCollectibles(guild.id, member.id)
    .filter((row) => row.equipped && row.item_key !== item.key);
  for (const row of previous) {
    if (!row.role_id) continue;
    const oldRole = guild.roles.cache.get(row.role_id)
      || await guild.roles.fetch(row.role_id).catch(() => null);
    if (oldRole && canAssignCardRole(guild, oldRole)) {
      await member.roles.remove(oldRole, 'Switched collectible role').catch(() => {});
    }
  }

  await member.roles.add(role, `Collectible role: ${item.name}`);
  equipCollectible(guild.id, member.id, item.key, role.id);
  setCollectibleRoleId(guild.id, member.id, item.key, role.id);
  return role;
}

/**
 * Creates every collectible role the shop advertises that is still missing.
 * Safe to run repeatedly: roles recorded in `rpg_card_roles` are reused.
 */
export async function syncCardRoles(guild, { create = true } = {}) {
  const result = { ok: true, created: [], existing: [], failed: [] };
  const me = botMember(guild);
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
    return { ...result, ok: false, reason: MANAGE_ROLES_MISSING };
  }
  for (const item of ROLE_ITEMS) {
    try {
      if (await findCardRole(guild, item)) {
        result.existing.push(item.name);
        continue;
      }
      if (!create) continue;
      await ensureCardRole(guild, item);
      result.created.push(item.name);
      // A dozen creations in one burst is heavy, so give the rate limiter air.
      await new Promise((resolve) => setTimeout(resolve, 250));
    } catch (error) {
      result.failed.push(`${item.name} (${error.message})`);
    }
  }
  if (result.failed.length) result.ok = false;
  return result;
}

/**
 * Startup helper: keeps the shop roles present in every served guild, so
 * `/shop roles` never advertises a role the server does not have and every
 * server has the same collectible roles.
 */
export async function syncGuildCardRoles(guild) {
  // Every served guild shares one RPG profile, so teach the scope module which
  // guild ids are members' homes.
  registerGuildIds(guild.client?.guilds?.cache?.keys?.() || [guild.id]);
  const me = botMember(guild);
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) return null;
  try {
    const result = await syncCardRoles(guild);
    if (result.created.length) {
      logger.info(`created ${result.created.length} shop role(s) in ${guild.name} (${guild.id})`);
    }
    if (result.failed.length) {
      logger.warn(`could not create some shop roles in ${guild.name}: ${result.failed.join('; ')}`);
    }
    return result;
  } catch (error) {
    logger.warn(`shop role sync failed in ${guild.name}`, error.message);
    return null;
  }
}
