/**
 * Automatic anti-nuke and anti-raid protection.
 *
 * Runs in every guild by default. No command needed to turn it on.
 */
import { Events, PermissionsBitField, EmbedBuilder } from 'discord.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';

const log = logger.child('protection');
const FLAGS = PermissionsBitField.Flags;

const NUKE_WINDOW_MS = 15_000;
const NUKE_THRESHOLD = 5;
const CHANNEL_DELETE_THRESHOLD = 3;
const ROLE_DELETE_THRESHOLD = 3;
const BAN_THRESHOLD = 5;
const KICK_THRESHOLD = 5;
const RAID_WINDOW_MS = 30_000;
const RAID_JOIN_THRESHOLD = 10;
const RAID_LOCK_MS = 5 * 60 * 1000;
const NEW_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const nukeActions = new Map();
const raidJoins = new Map();
const raidMode = new Map();
const alerted = new Set();

function now() { return Date.now(); }

function isTrusted(guild, actor) {
  if (!actor) return true;
  if (actor.id === guild.client.user.id) return true;
  if (actor.id === guild.ownerId) return true;
  if (isBotOwner(actor.id)) return true;
  return false;
}

function getState(guildId) {
  if (!nukeActions.has(guildId)) nukeActions.set(guildId, new Map());
  return nukeActions.get(guildId);
}

function pruneActions(map, actorId) {
  const list = map.get(actorId);
  if (!list) return [];
  const cutoff = now() - NUKE_WINDOW_MS;
  const fresh = list.filter((a) => a.ts >= cutoff);
  map.set(actorId, fresh);
  return fresh;
}

async function getAuditExecutor(guild, type, targetId) {
  try {
    const logs = await guild.fetchAuditLogs({ type, limit: 6 });
    const entries = [...logs.entries.values()];
    let entry = entries.find((e) => String(e.target?.id) === String(targetId));
    if (!entry) entry = entries[0];
    if (!entry) return null;
    if (now() - entry.createdTimestamp > 15_000) return null;
    return entry.executor || null;
  } catch {
    return null;
  }
}

async function findLogChannel(guild) {
  const candidates = [...guild.channels.cache.values()].filter((c) =>
    c.isTextBased?.() && /log|staff|mod|audit/i.test(c.name || ''),
  );
  const preferred = candidates.find((c) => /staff|mod/i.test(c.name || ''));
  return preferred || candidates[0] || null;
}

async function alert(guild, title, description) {
  const key = `${guild.id}:${title}`;
  if (alerted.has(key)) return;
  alerted.add(key);
  setTimeout(() => alerted.delete(key), 60_000);
  try {
    const channel = await findLogChannel(guild);
    const embed = new EmbedBuilder()
      .setColor(0x8b2635)
      .setTitle(title)
      .setDescription(description)
      .setTimestamp();
    if (channel) {
      await channel.send({ embeds: [embed] }).catch(() => {});
    } else {
      const owner = await guild.fetchOwner().catch(() => null);
      if (owner) await owner.send({ embeds: [embed] }).catch(() => {});
    }
  } catch (error) {
    log.warn(`alert failed in ${guild.id}: ${error?.message || error}`);
  }
}

async function banActor(guild, actor, reason) {
  if (!actor) return false;
  if (isTrusted(guild, actor)) return false;
  const me = guild.members.me;
  if (!me?.permissions?.has?.(FLAGS.BanMembers)) {
    await alert(guild, 'Anti-nuke: missing permission', 'I need **Ban Members** to stop the attack. Grant it and I will act.');
    return false;
  }
  try {
    await guild.members.ban(actor.id, { reason });
    log.warn(`banned ${actor.tag || actor.id} in ${guild.id}: ${reason}`);
    return true;
  } catch (error) {
    log.warn(`could not ban ${actor.id} in ${guild.id}: ${error?.message || error}`);
    return false;
  }
}

async function recordNukeAction(guild, actor, type) {
  if (!guild || !actor) return;
  if (isTrusted(guild, actor)) return;
  const state = getState(guild.id);
  if (!state.has(actor.id)) state.set(actor.id, []);
  const list = pruneActions(state, actor.id);
  list.push({ type, ts: now() });
  state.set(actor.id, list);

  const channelDeletes = list.filter((a) => a.type === 'channel_delete').length;
  const roleDeletes = list.filter((a) => a.type === 'role_delete').length;
  const bans = list.filter((a) => a.type === 'ban').length;
  const kicks = list.filter((a) => a.type === 'kick').length;

  let trigger = null;
  if (list.length >= NUKE_THRESHOLD) trigger = 'mass destructive actions';
  if (channelDeletes >= CHANNEL_DELETE_THRESHOLD) trigger = 'mass channel deletion';
  if (roleDeletes >= ROLE_DELETE_THRESHOLD) trigger = 'mass role deletion';
  if (bans >= BAN_THRESHOLD) trigger = 'mass bans';
  if (kicks >= KICK_THRESHOLD) trigger = 'mass kicks';

  if (!trigger) return;

  const banned = await banActor(guild, actor, `Anti-nuke: ${trigger}`);
  await alert(
    guild,
    'Anti-nuke triggered',
    `**${actor.tag || actor.id}** was ${banned ? 'banned' : 'NOT banned (check permissions)'} for ${trigger}.\nActions in last 15s: ${list.length} (${channelDeletes} channel deletes, ${roleDeletes} role deletes, ${bans} bans, ${kicks} kicks).`,
  );
  state.delete(actor.id);
}

async function triggerRaidMode(guild) {
  if (raidMode.has(guild.id)) return;
  raidMode.set(guild.id, { until: now() + RAID_LOCK_MS, lockedChannels: [] });
  log.warn(`raid mode activated in ${guild.id}`);

  try {
    await guild.setVerificationLevel(4);
  } catch (error) {
    log.warn(`could not raise verification level in ${guild.id}: ${error?.message || error}`);
  }

  const locked = [];
  for (const channel of guild.channels.cache.values()) {
    if (!channel.isTextBased?.()) continue;
    if (channel.isThread?.()) continue;
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false }, { reason: 'Anti-raid lockdown' });
      locked.push(channel.id);
    } catch {
      /* ignore */
    }
  }
  raidMode.get(guild.id).lockedChannels = locked;

  await alert(
    guild,
    'Anti-raid triggered',
    `Raid detected: ${RAID_JOIN_THRESHOLD}+ joins in ${RAID_WINDOW_MS / 1000}s. Verification set to Highest and ${locked.length} channels locked for 5 minutes.`,
  );

  setTimeout(async () => {
    const state = raidMode.get(guild.id);
    if (!state) return;
    for (const id of state.lockedChannels) {
      const ch = guild.channels.cache.get(id);
      if (!ch?.permissionOverwrites?.edit) continue;
      try {
        await ch.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: null }, { reason: 'Anti-raid unlock' });
      } catch {
        /* ignore */
      }
    }
    raidMode.delete(guild.id);
    await alert(guild, 'Anti-raid ended', 'Channels unlocked and raid mode cleared.');
  }, RAID_LOCK_MS);
}

async function handleJoin(member) {
  const guild = member.guild;
  if (!raidJoins.has(guild.id)) raidJoins.set(guild.id, []);
  const list = raidJoins.get(guild.id);
  const cutoff = now() - RAID_WINDOW_MS;
  const fresh = list.filter((t) => t >= cutoff);
  fresh.push(now());
  raidJoins.set(guild.id, fresh);

  if (raidMode.has(guild.id)) {
    const accountAge = now() - (member.user.createdTimestamp || 0);
    if (accountAge < NEW_ACCOUNT_AGE_MS) {
      try {
        await guild.members.ban(member.id, { reason: 'Anti-raid: new account during raid' });
        await alert(guild, 'Anti-raid ban', `Banned ${member.user.tag} (new account) during raid mode.`);
      } catch {
        /* ignore */
      }
    }
    return;
  }

  if (fresh.length >= RAID_JOIN_THRESHOLD) {
    await triggerRaidMode(guild);
  }
}

/* ------------------------------------------------------------------ *\
 * Per-guild settings
 * ------------------------------------------------------------------ */

function nowSec() { return Math.floor(Date.now() / 1000); }

export function getProtectionSettings(guildId) {
  const db = getDb();
  db.prepare('INSERT INTO protection_settings (guild_id, updated_at) VALUES (?, ?) ON CONFLICT(guild_id) DO NOTHING')
    .run(guildId, nowSec());
  return db.prepare('SELECT * FROM protection_settings WHERE guild_id = ?').get(guildId) || { guild_id: guildId, enabled: 1, updated_at: 0 };
}

export function updateProtectionSettings(guildId, patch) {
  getProtectionSettings(guildId);
  const entries = Object.entries(patch).filter(([key]) => key === 'enabled');
  if (entries.length) {
    getDb()
      .prepare(`UPDATE protection_settings SET ${entries.map(([key]) => `${key} = ?`).join(', ')}, updated_at = ? WHERE guild_id = ?`)
      .run(...entries.map(([, value]) => value), nowSec(), guildId);
  }
  return getProtectionSettings(guildId);
}

export function isProtectionEnabled(guildId) {
  try {
    const row = getDb().prepare('SELECT enabled FROM protection_settings WHERE guild_id = ?').get(guildId);
    if (!row) return true; // default on for every server
    return Number(row.enabled) !== 0;
  } catch {
    return true;
  }
}

export function setupProtection(client) {
  client.on(Events.ChannelDelete, async (channel) => {
    try {
      const guild = channel.guild;
      if (!guild) return;
      if (!isProtectionEnabled(guild.id)) return;
      const executor = await getAuditExecutor(guild, 12, channel.id);
      if (!executor || isTrusted(guild, executor)) return;
      await recordNukeAction(guild, executor, 'channel_delete');
    } catch (error) {
      log.warn(`channel delete handling failed: ${error?.message || error}`);
    }
  });

  client.on(Events.RoleDelete, async (role) => {
    try {
      const guild = role.guild;
      if (!guild) return;
      if (!isProtectionEnabled(guild.id)) return;
      const executor = await getAuditExecutor(guild, 32, role.id);
      if (!executor || isTrusted(guild, executor)) return;
      await recordNukeAction(guild, executor, 'role_delete');
    } catch (error) {
      log.warn(`role delete handling failed: ${error?.message || error}`);
    }
  });

  client.on(Events.GuildBanAdd, async (ban) => {
    try {
      const guild = ban.guild;
      if (!guild) return;
      if (!isProtectionEnabled(guild.id)) return;
      const executor = await getAuditExecutor(guild, 22, ban.user.id);
      if (!executor || isTrusted(guild, executor)) return;
      await recordNukeAction(guild, executor, 'ban');
    } catch (error) {
      log.warn(`ban handling failed: ${error?.message || error}`);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    try {
      const guild = member.guild;
      if (!guild) return;
      if (!isProtectionEnabled(guild.id)) return;
      const executor = await getAuditExecutor(guild, 20, member.id);
      if (!executor || isTrusted(guild, executor)) return;
      await recordNukeAction(guild, executor, 'kick');
    } catch (error) {
      log.warn(`member remove handling failed: ${error?.message || error}`);
    }
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      if (!isProtectionEnabled(member.guild.id)) return;
      await handleJoin(member);
    } catch (error) {
      log.warn(`join handling failed: ${error?.message || error}`);
    }
  });

  client.on(Events.WebhookDelete, async (webhook) => {
    try {
      const guild = webhook.guild;
      if (!guild) return;
      if (!isProtectionEnabled(guild.id)) return;
      const executor = await getAuditExecutor(guild, 52, webhook.id);
      if (!executor || isTrusted(guild, executor)) return;
      await recordNukeAction(guild, executor, 'webhook_delete');
    } catch (error) {
      log.warn(`webhook delete handling failed: ${error?.message || error}`);
    }
  });

  log.info('protection enabled for all guilds');
}
