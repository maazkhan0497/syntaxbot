/**
 * Automatic anti-nuke and anti-raid protection.
 *
 * Runs in every guild by default. No command needed to turn it on.
 *
 * When a nuke, a raid or a bot join is detected, the bot does not punish
 * anyone on its own. It sends a DM embed to the original bot owner with
 * buttons: Let it happen, Kick, Ban, Decline. Only that owner can answer.
 *
 * Let it happen = allow with no action. Decline = deny and undo what can be
 * undone: kick joined bot/raid targets and restore deleted channels/roles.
 */
import { Events, EmbedBuilder } from 'discord.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';
import {
  addPendingTargets, isRequestPending, requestOwnerDecision,
} from './security-approval.js';

const log = logger.child('protection');

const NUKE_WINDOW_MS = 15_000;
const NUKE_THRESHOLD = 5;
const CHANNEL_DELETE_THRESHOLD = 3;
const ROLE_DELETE_THRESHOLD = 3;
const BAN_THRESHOLD = 5;
const KICK_THRESHOLD = 5;
const RAID_WINDOW_MS = 30_000;
const RAID_JOIN_THRESHOLD = 10;

const nukeActions = new Map();
const raidJoins = new Map();
const raidTargets = new Map();
const alerted = new Set();

function now() { return Date.now(); }

function snapshotChannel(channel) {
  const overwrites = [...(channel.permissionOverwrites?.cache?.values?.() || [])].map((entry) => ({
    id: String(entry.id),
    type: typeof entry.type === 'number' ? entry.type : (entry.type === 'member' ? 1 : 0),
    allow: entry.allow?.bitfield ?? entry.allow,
    deny: entry.deny?.bitfield ?? entry.deny,
  }));
  return {
    name: channel.name,
    type: channel.type,
    parent: channel.parentId ?? null,
    topic: channel.topic ?? undefined,
    nsfw: channel.nsfw ?? undefined,
    bitrate: channel.bitrate ?? undefined,
    userLimit: channel.userLimit ?? undefined,
    permissionOverwrites: overwrites,
  };
}

function snapshotRole(role) {
  return {
    name: role.name,
    color: role.color,
    hoist: role.hoist,
    mentionable: role.mentionable,
    permissions: role.permissions,
    position: role.rawPosition ?? role.position,
    unicodeEmoji: role.unicodeEmoji ?? undefined,
  };
}

async function restoreSnapshots(guild, actions) {
  let total = 0;
  let restored = 0;
  for (const action of actions) {
    if (!action.snapshot) continue;
    try {
      if (action.type === 'channel_delete' && guild.channels?.create) {
        total += 1;
        await guild.channels.create(action.snapshot);
        restored += 1;
      } else if (action.type === 'role_delete' && guild.roles?.create) {
        total += 1;
        await guild.roles.create(action.snapshot);
        restored += 1;
      }
    } catch (error) {
      log.warn(`could not restore ${action.type} in ${guild.id}: ${error?.message || error}`);
    }
  }
  return { total, restored, failed: total - restored };
}

function dmAlertText(requestId) {
  return requestId
    ? 'A DM was sent to the original bot owner for a decision.'
    : 'Could not DM the original bot owner. No decision DM was sent.';
}

function isTrusted(guild, actor) {
  if (!actor) return true;
  if (actor.id === guild.client?.user?.id) return true;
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

async function alert(guild, title, description, dedupe = title) {
  const key = `${guild.id}:${dedupe}`;
  if (alerted.has(key)) return;
  alerted.add(key);
  setTimeout(() => alerted.delete(key), 60_000).unref?.();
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
      const owner = await guild.fetchOwner?.().catch(() => null);
      if (owner) await owner.send({ embeds: [embed] }).catch(() => {});
    }
  } catch (error) {
    log.warn(`alert failed in ${guild.id}: ${error?.message || error}`);
  }
}

async function kickTarget(guild, targetId, reason) {
  try {
    await guild.members.kick(targetId, { reason });
    log.warn(`kicked ${targetId} in ${guild.id}: ${reason}`);
    return true;
  } catch (error) {
    log.warn(`could not kick ${targetId} in ${guild.id}: ${error?.message || error}`);
    return false;
  }
}

async function banTarget(guild, targetId, reason) {
  try {
    await guild.members.ban(targetId, { reason });
    log.warn(`banned ${targetId} in ${guild.id}: ${reason}`);
    return true;
  } catch (error) {
    log.warn(`could not ban ${targetId} in ${guild.id}: ${error?.message || error}`);
    return false;
  }
}

async function applyDecisionToTargets(guild, action, targets, reason) {
  let done = 0;
  for (const target of targets) {
    const ok = action === 'ban'
      ? await banTarget(guild, target.id, reason)
      : await kickTarget(guild, target.id, reason);
    if (ok) done += 1;
  }
  const verb = action === 'ban' ? 'Banned' : 'Kicked';
  const failed = targets.length - done;
  return `${verb} **${done}** of **${targets.length}** target${targets.length === 1 ? '' : 's'}${failed ? ` · **${failed}** failed (check my permissions and role position)` : ''}.`;
}

/** Record one destructive action; ask the original owner when it looks like a nuke. */
export async function recordNukeAction(guild, actor, type, context = {}) {
  if (!guild || !actor) return;
  if (isTrusted(guild, actor)) return;
  const state = getState(guild.id);
  if (!state.has(actor.id)) state.set(actor.id, []);
  const list = pruneActions(state, actor.id);
  list.push({ type, ts: now(), snapshot: context.snapshot || null });
  state.set(actor.id, list);

  const channelDeletes = list.filter((a) => a.type === 'channel_delete').length;
  const roleDeletes = list.filter((a) => a.type === 'role_delete').length;
  const bans = list.filter((a) => a.type === 'ban').length;
  const kicks = list.filter((a) => a.type === 'kick').length;
  const webhookDeletes = list.filter((a) => a.type === 'webhook_delete').length;

  let trigger = null;
  if (list.length >= NUKE_THRESHOLD) trigger = 'mass destructive actions';
  if (channelDeletes >= CHANNEL_DELETE_THRESHOLD) trigger = 'mass channel deletion';
  if (roleDeletes >= ROLE_DELETE_THRESHOLD) trigger = 'mass role deletion';
  if (bans >= BAN_THRESHOLD) trigger = 'mass bans';
  if (kicks >= KICK_THRESHOLD) trigger = 'mass kicks';

  if (!trigger) return;
  if (isRequestPending(guild.id, 'nuke', actor.id)) return;
  state.delete(actor.id);

  const tag = actor.tag || actor.username || actor.id;
  const detail = [
    `${channelDeletes} channel deletes · ${roleDeletes} role deletes · ${webhookDeletes} webhook deletes`,
    `${bans} bans · ${kicks} kicks · ${list.length} actions in ${NUKE_WINDOW_MS / 1000}s`,
  ].join('\n');
  const actions = [...list];

  const requestId = await requestOwnerDecision(guild.client, {
    guild,
    kind: 'nuke',
    key: actor.id,
    title: 'Anti-nuke detected',
    description: `**${tag}** did **${trigger}** in this server.\n\nWhat should I do?`,
    fields: [
      { name: 'Activity', value: detail },
      ...(context.channelName ? [{ name: 'Channel', value: `#${context.channelName}` }] : []),
      ...(context.roleName ? [{ name: 'Role', value: `@${context.roleName}` }] : []),
    ],
    targets: [{ id: actor.id, tag }],
    onDecision: async (action) => {
      let summary = 'Allowed — no action taken.';
      if (action === 'kick') {
        const ok = await kickTarget(guild, actor.id, `Anti-nuke: ${trigger}`);
        summary = ok ? `Kicked **${tag}**.` : `Could not kick **${tag}** (check my permissions and role position).`;
      } else if (action === 'ban') {
        const ok = await banTarget(guild, actor.id, `Anti-nuke: ${trigger}`);
        summary = ok ? `Banned **${tag}**.` : `Could not ban **${tag}** (check my permissions and role position).`;
      } else if (action === 'decline') {
        const { total, restored, failed } = await restoreSnapshots(guild, actions);
        summary = total
          ? `Declined — restored **${restored}** of **${total}** deleted channel/role${total === 1 ? '' : 's'}${failed ? ` · **${failed}** failed` : ''}.`
          : 'Declined — nothing could be restored (no deleted channel or role to undo).';
      } else if (action === 'timeout') {
        summary = 'No answer in time — no action taken.';
      }
      await alert(guild, 'Anti-nuke decision', `**${tag}** — ${summary}`, `nuke-decision:${actor.id}:${now()}`);
      return summary;
    },
  });

  await alert(
    guild,
    'Anti-nuke detected',
    `**${tag}** did **${trigger}**.\n${detail}\n${dmAlertText(requestId)}`,
    `nuke:${actor.id}`,
  );
}

async function handleJoin(member) {
  const guild = member.guild;
  const client = guild.client;
  const tag = member.user?.tag || member.user?.username || member.id;

  // Any bot that joins gets its own owner request.
  if (member.user?.bot) {
    if (member.id === client?.user?.id) return;
    const requestId = await requestOwnerDecision(client, {
      guild,
      kind: 'bot_join',
      key: member.id,
      title: 'Bot joined',
      description: `**${tag}** joined this server.\n\nShould I let it stay?`,
      fields: [
        {
          name: 'Account created',
          value: member.user?.createdTimestamp
            ? `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`
            : 'Unknown',
        },
      ],
      targets: [{ id: member.id, tag }],
      onDecision: async (action) => {
        let summary = 'Allowed — the bot can stay.';
        if (action === 'kick') {
          const ok = await kickTarget(guild, member.id, 'Bot join kicked by the bot owner');
          summary = ok ? `Kicked **${tag}**.` : `Could not kick **${tag}** (check my permissions and role position).`;
        } else if (action === 'ban') {
          const ok = await banTarget(guild, member.id, 'Bot join banned by the bot owner');
          summary = ok ? `Banned **${tag}**.` : `Could not ban **${tag}** (check my permissions and role position).`;
        } else if (action === 'decline') {
          const ok = await kickTarget(guild, member.id, 'Bot join declined by the bot owner');
          summary = ok
            ? `Declined — kicked **${tag}** and removed the bot from the server.`
            : `Declined — could not kick **${tag}** (check my permissions and role position).`;
        } else if (action === 'timeout') {
          summary = 'No answer in time — no action taken.';
        }
        await alert(guild, 'Bot join decision', `**${tag}** — ${summary}`, `bot-join-decision:${member.id}:${now()}`);
        return summary;
      },
    });
    await alert(
      guild,
      'Bot joined',
      `**${tag}** joined the server.\n${dmAlertText(requestId)}`,
      `bot-join:${member.id}`,
    );
    return;
  }

  if (!raidJoins.has(guild.id)) raidJoins.set(guild.id, []);
  const list = raidJoins.get(guild.id);
  const cutoff = now() - RAID_WINDOW_MS;
  const fresh = list.filter((entry) => entry.ts >= cutoff);
  const joinEntry = { id: member.id, tag, ts: now() };
  fresh.push(joinEntry);
  raidJoins.set(guild.id, fresh);

  // A raid request is still waiting: keep collecting the new joiners.
  if (isRequestPending(guild.id, 'raid')) {
    if (!raidTargets.has(guild.id)) raidTargets.set(guild.id, []);
    raidTargets.get(guild.id).push({ id: member.id, tag });
    addPendingTargets(guild.id, 'raid', '', [{ id: member.id, tag }]);
    return;
  }

  if (fresh.length >= RAID_JOIN_THRESHOLD) {
    raidTargets.set(guild.id, fresh.map((entry) => ({ id: entry.id, tag: entry.tag })));
    const joinedList = fresh
      .slice(-15)
      .map((entry) => `• ${entry.tag} (\`${entry.id}\`)`)
      .join('\n');
    const requestId = await requestOwnerDecision(client, {
      guild,
      kind: 'raid',
      key: '',
      title: 'Raid detected',
      description: `**${fresh.length}** members joined in the last ${RAID_WINDOW_MS / 1000} seconds.\n\nWhat should I do with them?`,
      fields: [{ name: `Recent joins (${fresh.length})`, value: joinedList || '—' }],
      targets: fresh.map((entry) => ({ id: entry.id, tag: entry.tag })),
      onDecision: async (action) => {
        const targets = raidTargets.get(guild.id) || [];
        raidTargets.delete(guild.id);
        raidJoins.delete(guild.id);
        let summary = 'Allowed — no action taken.';
        if (action === 'kick' || action === 'ban') {
          summary = await applyDecisionToTargets(guild, action, targets, `Anti-raid: ${action} by the bot owner`);
        } else if (action === 'decline') {
          const kickResult = await applyDecisionToTargets(guild, 'kick', targets, 'Anti-raid: declined by the bot owner');
          summary = `Declined — ${kickResult}`;
        } else if (action === 'timeout') {
          summary = 'No answer in time — no action taken.';
        }
        await alert(guild, 'Anti-raid decision', summary, `raid-decision:${now()}`);
        return summary;
      },
    });
    await alert(
      guild,
      'Anti-raid detected',
      `**${fresh.length}** members joined in ${RAID_WINDOW_MS / 1000}s.\n${dmAlertText(requestId)}`,
      'raid',
    );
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
      await recordNukeAction(guild, executor, 'channel_delete', {
        channelName: channel.name,
        snapshot: snapshotChannel(channel),
      });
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
      await recordNukeAction(guild, executor, 'role_delete', {
        roleName: role.name,
        snapshot: snapshotRole(role),
      });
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

export const __testing = {
  handleJoin, recordNukeAction, isTrusted, getAuditExecutor, alert,
  nukeActions, raidJoins, raidTargets,
  NUKE_THRESHOLD, CHANNEL_DELETE_THRESHOLD, ROLE_DELETE_THRESHOLD, BAN_THRESHOLD, KICK_THRESHOLD,
  RAID_WINDOW_MS, RAID_JOIN_THRESHOLD,
};
