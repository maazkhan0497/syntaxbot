/**
 * Staff quotas, verified invites and strikes.
 *
 * Staff roles are detected from the permissions that actually make a role
 * staff (moderation / channel management), plus any role an administrator put
 * on the ladder explicitly. Every eligible member is included, Owner and
 * Co-Owner are always exempt, and each duty is measured over its own period:
 * messages and invites weekly, messages and support tickets monthly.
 */
import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { getDb } from './db.js';
import {
  getStaffSettings, listStaffRanks, quotaPeriod, removeStaffRank, setStaffRank, staffActivity, staffTicketActivity,
} from './staff.js';
import { inviteTrackingHealthy } from './invites.js';
import { logger } from './logger.js';

const log = logger.child('staff-quota');

/** Exact Owner/Co-Owner role names, ignoring emoji and punctuation. */
function isOwnerRoleName(name) {
  const normalized = String(name || '').normalize('NFKC').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  return normalized === 'owner' || normalized === 'co owner'
    || normalized === 'server owner' || normalized === 'owner role';
}

/** Roles that carry staff powers and should therefore be on the ladder. */
const STAFF_PERMISSIONS = [
  PermissionsBitField.Flags.ManageMessages,
  PermissionsBitField.Flags.ModerateMembers,
  PermissionsBitField.Flags.KickMembers,
  PermissionsBitField.Flags.BanMembers,
  PermissionsBitField.Flags.ManageChannels,
  PermissionsBitField.Flags.ManageThreads,
  PermissionsBitField.Flags.Administrator,
];

function exemptRole(role, settings) {
  if (!role) return true;
  if (role.id === settings?.owner_role_id || role.id === settings?.coowner_role_id) return true;
  return isOwnerRoleName(role.name);
}

/** Owner, Co-Owner and bots never receive quotas or strikes. */
export function isStaffExempt(guild, member, settings = null) {
  if (!member || member.user?.bot) return true;
  if (member.id === guild.ownerId) return true;
  const config = settings || getStaffSettings(guild.id);
  if (config.owner_role_id && member.roles.cache.has(config.owner_role_id)) return true;
  if (config.coowner_role_id && member.roles.cache.has(config.coowner_role_id)) return true;
  const roles = member.roles.cache?.values ? [...member.roles.cache.values()] : [];
  return roles.some((role) => isOwnerRoleName(role.name));
}

/** Sensible starting targets by rank name; every value stays editable. */
export function defaultQuotas(roleName) {
  const name = String(roleName || '').toLowerCase();
  let factor = 1;
  if (/(trial|trainee|intern|helper)/.test(name)) factor = 0.5;
  else if (/(head|lead|manager|admin|supervisor)/.test(name)) factor = 1.5;
  const weekly = Math.max(10, Math.round((100 * factor) / 10) * 10);
  return {
    weekly,
    monthly: weekly * 4,
    monthlyTickets: Math.max(1, Math.round(10 * factor)),
    weeklyInvites: 2,
  };
}

/** Normalise stylised Discord role names (bold letters, emoji, punctuation). */
function normalizedRoleName(name) {
  return String(name || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function isBotOnlyRole(name) {
  const normalized = normalizedRoleName(name);
  return normalized === 'bot' || normalized === 'bots' || normalized === 'bots only' || normalized === 'bot only';
}

/**
 * The Titan Ghouls staff ladder. The bot otherwise discovers staff roles from
 * permissions, which misses ranks such as Sergeant Major or Question helper
 * that carry no moderation powers. Seeded once so later administrator edits
 * are never overwritten. Owner and Co-Owner are deliberately absent.
 */
const STAFF_LADDER_SEEDS = {
  '1516423038516858971': {
    version: 1,
    roles: [
      { id: '1576463537071591666', name: 'assistant co owner', weekly: 150, tickets: 10, invites: 3 },
      { id: '1576460326877003909', name: 'community manager', weekly: 150, tickets: 10, invites: 3 },
      { id: '1576460130361544784', name: 'staff manager', weekly: 150, tickets: 10, invites: 2 },
      { id: '1559604669788196986', name: 'management', weekly: 150, tickets: 10, invites: 2 },
      { id: '1516452217803112578', name: 'admins', weekly: 120, tickets: 8, invites: 2 },
      { id: '1576462500147363870', name: 'senior moderator', weekly: 120, tickets: 8, invites: 2 },
      { id: '1544394143852142752', name: 'mod', weekly: 100, tickets: 6, invites: 1 },
      { id: '1576462905056956546', name: 'trial moderator', weekly: 60, tickets: 3, invites: 1 },
      { id: '1516451911098826813', name: 'helpers', weekly: 60, tickets: 3, invites: 1 },
      { id: '1516451608915869936', name: 'staff', weekly: 80, tickets: 5, invites: 1 },
      { id: '1576453876146511973', name: 'sergeant major of the army', weekly: 80, tickets: 5, invites: 1 },
      { id: '1575774019091701770', name: 'question helper', weekly: 50, tickets: 3, invites: 1 },
      { id: '1543349295426572480', name: 'partnership manager', weekly: 80, tickets: 5, invites: 3 },
      { id: '1548676456023072908', name: 'retired staff', weekly: 0, tickets: 0, invites: 0 },
    ],
  },
};

/** Add the server's known staff ladder once, preserving later edits. */
function seedStaffLadder(guild) {
  const seed = STAFF_LADDER_SEEDS[String(guild.id)];
  if (!seed) return;
  const marker = `staff_ladder_seed:${guild.id}:${seed.version}`;
  let seededIds = [];
  try {
    const saved = JSON.parse(metaGet(marker) || '[]');
    seededIds = Array.isArray(saved) ? saved : [];
  } catch {
    seededIds = [];
  }
  const done = new Set(seededIds);
  const settings = getStaffSettings(guild.id);
  const roles = [...guild.roles.cache.values()];
  const added = [];
  for (const entry of seed.roles) {
    const role = guild.roles.cache.get(entry.id)
      || roles.find((candidate) => normalizedRoleName(candidate.name) === entry.name);
    if (!role || role.managed || exemptRole(role, settings) || done.has(role.id)) continue;
    setStaffRank(guild.id, {
      roleId: role.id,
      label: role.name,
      position: role.position,
      weeklyQuota: entry.weekly,
      monthlyQuota: entry.weekly * 4,
      monthlyTicketQuota: entry.tickets,
      weeklyInviteQuota: entry.invites,
      metric: 'messages',
    });
    done.add(role.id);
    added.push(role.name);
  }
  if (added.length) {
    metaSet(marker, JSON.stringify([...done]));
    log.info(`seeded ${added.length} staff quota role(s) in ${guild.name}: ${added.join(', ')}`);
  }
}

/**
 * Make sure every staff role has a ladder row. Existing rows are never
 * overwritten, so administrator targets survive restarts.
 */
export function ensureQuotaRanks(guild) {
  seedStaffLadder(guild);
  const settings = getStaffSettings(guild.id);
  const existing = new Map(listStaffRanks(guild.id).map((rank) => [rank.role_id, rank]));
  // Clean up Owner/Co-Owner rows created by older detection runs.
  for (const roleId of existing.keys()) {
    const role = guild.roles.cache.get(roleId);
    if (role && exemptRole(role, settings)) {
      removeStaffRank(guild.id, roleId);
      existing.delete(roleId);
    }
  }
  const created = [];
  for (const role of guild.roles.cache.values()) {
    if (role.id === guild.id || role.managed || exemptRole(role, settings) || isBotOnlyRole(role.name)) continue;
    if (existing.has(role.id)) continue;
    if (!role.permissions?.has || !STAFF_PERMISSIONS.some((flag) => role.permissions.has(flag))) continue;
    const defaults = defaultQuotas(role.name);
    setStaffRank(guild.id, {
      roleId: role.id,
      label: role.name,
      position: role.position,
      weeklyQuota: defaults.weekly,
      monthlyQuota: defaults.monthly,
      monthlyTicketQuota: defaults.monthlyTickets,
      weeklyInviteQuota: defaults.weeklyInvites,
      metric: 'messages',
    });
    created.push(role.name);
  }
  if (created.length) log.info(`added ${created.length} detected staff role(s) in ${guild.name}: ${created.join(', ')}`);
  return listStaffRanks(guild.id);
}

/** Highest configured rank each eligible member holds. */
export async function eligibleStaffMembers(guild, ranks = null) {
  const settings = getStaffSettings(guild.id);
  const ladder = (ranks || ensureQuotaRanks(guild))
    .filter((rank) => guild.roles.cache.has(rank.role_id) && !exemptRole(guild.roles.cache.get(rank.role_id), settings))
    .sort((a, b) => b.position - a.position);
  const fetched = await guild.members.fetch().catch(() => guild.members.cache);
  // discord.js returns a Collection; lightweight test doubles may return a
  // single member, an array or a plain object.
  const members = fetched?.roles?.cache
    ? [fetched]
    : fetched?.values && typeof fetched.values === 'function' && !Array.isArray(fetched)
      ? [...fetched.values()]
      : Array.isArray(fetched) ? fetched : Object.values(fetched || {});
  const rows = [];
  for (const member of members) {
    if (!member?.id || !member.roles?.cache) continue;
    if (isStaffExempt(guild, member, settings)) continue;
    const rank = ladder.find((entry) => member.roles.cache.has(entry.role_id));
    if (!rank) continue;
    rows.push({ member, rank });
  }
  return rows;
}

export function recordStaffInvite({ guildId, inviterId, inviteeId, code = null, now = Date.now() }) {
  if (!guildId || !inviterId || !inviteeId || inviterId === inviteeId) return false;
  const day = new Date(now).toISOString().slice(0, 10);
  const result = getDb().prepare(`INSERT OR IGNORE INTO staff_invites
    (guild_id, inviter_id, invitee_id, invite_code, day, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(guildId, inviterId, inviteeId, code, day, Math.floor(now / 1000));
  return result.changes > 0;
}

/** Verified invite joins per member in a day range. */
export function staffInviteCounts(guildId, startDay, endDay) {
  const rows = getDb().prepare(`SELECT inviter_id, COUNT(*) AS total FROM staff_invites
    WHERE guild_id=? AND day>=? AND day<=? GROUP BY inviter_id`).all(guildId, startDay, endDay);
  return new Map(rows.map((row) => [row.inviter_id, Number(row.total) || 0]));
}

/** The current quota picture: every member, both windows, all three duties. */
export async function quotaSnapshot(guild) {
  const ranks = ensureQuotaRanks(guild);
  const weekly = quotaPeriod(guild.id, 'weekly');
  const monthly = quotaPeriod(guild.id, 'monthly');
  const people = await eligibleStaffMembers(guild, ranks);

  const weekActivity = staffActivity(guild.id, weekly.range.startDay, weekly.range.endDay);
  const monthActivity = staffActivity(guild.id, monthly.range.startDay, monthly.range.endDay);
  const monthTickets = staffTicketActivity(guild.id, monthly.range.startDay, monthly.range.endDay);
  const weekInvites = staffInviteCounts(guild.id, weekly.range.startDay, weekly.range.endDay);
  const monthInvites = staffInviteCounts(guild.id, monthly.range.startDay, monthly.range.endDay);

  const rows = people.map(({ member, rank }) => {
    const metric = rank.quota_metric === 'xp' ? 'xp' : 'messages';
    const week = weekActivity.get(member.id) || { messages: 0, xp: 0 };
    const month = monthActivity.get(member.id) || { messages: 0, xp: 0 };
    const row = {
      member,
      rank,
      label: rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff',
      metric,
      messagesWeek: metric === 'xp' ? week.xp : week.messages,
      messagesMonth: metric === 'xp' ? month.xp : month.messages,
      ticketsMonth: Number(monthTickets.get(member.id)) || 0,
      invitesWeek: Number(weekInvites.get(member.id)) || 0,
      invitesMonth: Number(monthInvites.get(member.id)) || 0,
      targets: {
        messagesWeek: Number(rank.weekly_quota) || 0,
        messagesMonth: Number(rank.monthly_quota) || 0,
        ticketsMonth: Number(rank.monthly_ticket_quota) || 0,
        invitesWeek: Number(rank.weekly_invite_quota) || 0,
      },
      ratios: {},
      complete: true,
    };
    const addRatio = (key, actual, target) => {
      if (target <= 0) return;
      const ratio = actual / target;
      row.ratios[key] = ratio;
      if (actual < target) row.complete = false;
    };
    addRatio('messagesWeek', row.messagesWeek, row.targets.messagesWeek);
    addRatio('messagesMonth', row.messagesMonth, row.targets.messagesMonth);
    addRatio('ticketsMonth', row.ticketsMonth, row.targets.ticketsMonth);
    addRatio('invitesWeek', row.invitesWeek, row.targets.invitesWeek);
    const values = Object.values(row.ratios);
    row.percent = values.length ? Math.round((values.reduce((sum, value) => sum + Math.min(value, 1), 0) / values.length) * 100) : null;
    return row;
  });

  rows.sort((a, b) => {
    if (a.percent === null && b.percent === null) return a.member.displayName.localeCompare(b.member.displayName);
    if (a.percent === null) return 1;
    if (b.percent === null) return -1;
    return a.percent - b.percent || a.member.displayName.localeCompare(b.member.displayName);
  });

  return { rows, weekly, monthly, ranks, inviteTracking: inviteTrackingHealthy(guild.id) };
}

/* --------------------------------------------------------------- Strikes */

function metaGet(key) {
  return getDb().prepare('SELECT value FROM meta WHERE key=?').get(key)?.value ?? null;
}

function metaSet(key, value) {
  getDb().prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, value);
}

export function recentStrikes(guildId, limit = 10) {
  return getDb().prepare('SELECT * FROM staff_strikes WHERE guild_id=? ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(guildId, limit);
}

function strikeEmbed({ guild, member, row, kind, range, reason, strikeNumber, actual, required, now }) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('Staff quota strike')
    .setDescription(`${member} received a strike for the ${kind} quota period.`)
    .addFields(
      { name: 'Staff member', value: `${member} (${member.id})` },
      { name: 'Staff role', value: row.label },
      { name: 'Quota period', value: `${range.startDay} → ${range.endDay} (${kind})` },
      { name: 'Required quota', value: `${required.messages} messages · ${required.tickets} tickets · ${required.invites} invites` },
      { name: 'Completed messages', value: String(actual.messages), inline: true },
      { name: 'Completed tickets', value: String(actual.tickets), inline: true },
      { name: 'Invites brought in', value: String(actual.invites), inline: true },
      { name: 'Reason', value: reason.slice(0, 1024) },
      { name: 'Strike number', value: `#${strikeNumber}`, inline: true },
      { name: 'Date issued', value: `<t:${Math.floor(now / 1000)}:F>`, inline: true },
    )
    .setFooter({ text: `${guild.name} · Owner and Co-Owner are exempt` })
    .setTimestamp(now);
}

async function postStrike(guild, settings, embed) {
  // Prefer the configured log/announcement channel, then fall back to the
  // server's system channel so a strike is still shown as an embed.
  const channelId = settings.log_channel_id || settings.announcement_channel_id || guild.systemChannelId;
  let channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
  if (!channel) {
    // Last resort: any ordinary channel the bot can post in. This keeps the
    // strike visible instead of only writing it to the database.
    channel = guild.channels.cache?.find?.((candidate) => {
      if (!candidate?.isTextBased?.() || candidate.isThread?.() || candidate.isVoiceBased?.()) return false;
      const permissions = candidate.permissionsFor?.(guild.members?.me);
      return permissions ? permissions.has(PermissionsBitField.Flags.SendMessages) : true;
    }) || null;
  }
  if (!channel) {
    log.warn(`strike recorded in ${guild.name} but no writable strike/log channel is available`);
    return false;
  }
  if (!channel.isTextBased?.()) {
    log.warn(`strike channel in ${guild.name} is not writable`);
    return false;
  }
  return channel.send({ embeds: [embed], allowedMentions: { parse: [] } })
    .then(() => true)
    .catch((error) => {
      log.error(`could not post a strike in ${guild.name}`, error);
      return false;
    });
}

/**
 * Evaluate one completed period and (unless dryRun) record + announce a strike
 * for every member who missed at least one configured duty. The UNIQUE key on
 * staff_strikes makes a repeated run a no-op.
 */
export async function evaluateQuotaPeriod(guild, {
  kind = 'weekly', range = null, dryRun = false, issuedBy = null, refresh = false,
} = {}) {
  const settings = getStaffSettings(guild.id);
  if (!settings.strikes_enabled && !refresh) {
    return { disabled: true, checked: 0, failures: [], issued: [], unverifiedInvites: false };
  }
  const period = range || quotaPeriod(guild.id, kind, quotaPeriod(guild.id, kind).range.startTs - 1000).range;
  const weekly = quotaPeriod(guild.id, 'weekly', period.startTs);
  const monthly = quotaPeriod(guild.id, 'monthly', period.startTs);
  const ranks = ensureQuotaRanks(guild);
  const people = await eligibleStaffMembers(guild, ranks);

  const weekActivity = staffActivity(guild.id, weekly.range.startDay, weekly.range.endDay);
  const monthActivity = staffActivity(guild.id, monthly.range.startDay, monthly.range.endDay);
  const tickets = staffTicketActivity(guild.id, monthly.range.startDay, monthly.range.endDay);
  const invites = staffInviteCounts(guild.id, weekly.range.startDay, weekly.range.endDay);
  const trackingHealthy = inviteTrackingHealthy(guild.id);

  const failures = [];
  for (const { member, rank } of people) {
    const metric = rank.quota_metric === 'xp' ? 'xp' : 'messages';
    const week = weekActivity.get(member.id) || { messages: 0, xp: 0 };
    const month = monthActivity.get(member.id) || { messages: 0, xp: 0 };
    const row = {
      member,
      rank,
      label: rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff',
    };
    const required = { messages: 0, tickets: 0, invites: 0 };
    const actual = { messages: 0, tickets: 0, invites: 0 };
    const missed = [];

    if (kind === 'weekly') {
      required.messages = Number(rank.weekly_quota) || 0;
      actual.messages = metric === 'xp' ? week.xp : week.messages;
      required.invites = Number(rank.weekly_invite_quota) || 0;
      actual.invites = Number(invites.get(member.id)) || 0;
      actual.tickets = Number(tickets.get(member.id)) || 0; // context only
    } else {
      required.messages = Number(rank.monthly_quota) || 0;
      actual.messages = metric === 'xp' ? month.xp : month.messages;
      required.tickets = Number(rank.monthly_ticket_quota) || 0;
      actual.tickets = Number(tickets.get(member.id)) || 0;
      actual.invites = Number(invites.get(member.id)) || 0;
    }

    if (required.messages > 0 && actual.messages < required.messages) {
      missed.push(`${kind === 'weekly' ? 'weekly' : 'monthly'} message quota (${actual.messages}/${required.messages})`);
    }
    if (required.tickets > 0 && actual.tickets < required.tickets) {
      missed.push(`monthly ticket quota (${actual.tickets}/${required.tickets})`);
    }
    if (required.invites > 0) {
      if (!trackingHealthy) {
        // Unverified invite data must never cause a strike.
        log.warn(`skipping the invite strike check in ${guild.name}: invite snapshots are unavailable`);
      } else if (actual.invites < required.invites) {
        missed.push(`weekly invite quota (${actual.invites}/${required.invites})`);
      }
    }
    if (!missed.length) continue;

    failures.push({
      ...row, required, actual, reason: `Below ${missed.join(' and ')}.`,
    });
  }

  const issued = [];
  for (const failure of failures) {
    if (dryRun) continue;
    const now = Date.now();
    const insert = getDb().prepare(`INSERT OR IGNORE INTO staff_strikes
      (guild_id, user_id, role_id, period_kind, period_key, period_start, period_end,
       required_messages, actual_messages, required_tickets, actual_tickets,
       required_invites, actual_invites, reason, strike_number, issued_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        guild.id, failure.member.id, failure.rank.role_id, kind, period.key, period.startDay, period.endDay,
        failure.required.messages, failure.actual.messages, failure.required.tickets, failure.actual.tickets,
        failure.required.invites, failure.actual.invites, failure.reason, 1,
        issuedBy?.id || issuedBy || 'scheduler', Math.floor(now / 1000),
      );
    if (!insert.changes) continue; // already struck for this period
    const strikeNumber = getDb().prepare('SELECT COUNT(*) AS count FROM staff_strikes WHERE guild_id=? AND user_id=?')
      .get(guild.id, failure.member.id).count;
    getDb().prepare('UPDATE staff_strikes SET strike_number=? WHERE id=?').run(strikeNumber, insert.lastInsertRowid);
    const stamped = { ...failure, strikeNumber, createdAt: Math.floor(now / 1000) };
    issued.push(stamped);
    await postStrike(guild, settings, strikeEmbed({
      guild,
      member: failure.member,
      row: failure,
      kind,
      range: period,
      reason: failure.reason,
      strikeNumber,
      actual: failure.actual,
      required: failure.required,
      now,
    }));
  }

  return {
    disabled: false,
    checked: people.length,
    failures,
    issued,
    unverifiedInvites: !trackingHealthy && people.some(({ rank }) => (Number(rank.weekly_invite_quota) || 0) > 0),
    period,
  };
}

/**
 * After each rollover, evaluate the period that just ended. The first time the
 * bot sees a guild it only records a baseline: nobody is struck for a period
 * that ended before the quota system was running. Administrators can evaluate
 * a period explicitly with `/staff quota check`.
 */
export async function sweepGuildStrikes(guild) {
  const settings = getStaffSettings(guild.id);
  if (!settings.strikes_enabled) return [];
  const issued = [];
  for (const kind of ['weekly', 'monthly']) {
    const current = quotaPeriod(guild.id, kind);
    const initKey = `strike_sweep_init:${guild.id}:${kind}`;
    const lastKey = `strike_sweep:${guild.id}:${kind}`;
    if (!metaGet(initKey)) {
      // First sight of this period: remember it as the baseline as well, so a
      // freshly installed bot never issues retroactive strikes for last week.
      metaSet(initKey, current.range.key);
      metaSet(lastKey, current.range.key);
      continue;
    }
    if (metaGet(lastKey) === current.range.key) continue;
    const previous = quotaPeriod(guild.id, kind, current.range.startTs - 1000);
    const result = await evaluateQuotaPeriod(guild, { kind, range: previous.range });
    issued.push(...result.issued);
    metaSet(lastKey, current.range.key);
  }
  return issued;
}

export function startStaffStrikeScheduler(client) {
  const run = () => {
    for (const guild of client.guilds.cache.values()) {
      sweepGuildStrikes(guild).catch((error) => log.error(`strike sweep failed in ${guild.name}`, error));
    }
  };
  const startup = setTimeout(run, 60_000);
  const timer = setInterval(run, 15 * 60 * 1000);
  startup.unref?.();
  timer.unref?.();
  return () => {
    clearTimeout(startup);
    clearInterval(timer);
  };
}

/* ------------------------------------------------------------- Invite joins */

/** Record a join only when exactly one invite changed (verified attribution). */
export function recordVerifiedInvite(joined, member) {
  if (!joined?.verified || !joined.inviterId) return false;
  if (joined.inviterId === member.id) return false; // self-invite
  if (member.user?.bot) return false; // bot accounts must not farm invite quota
  return recordStaffInvite({
    guildId: member.guild.id,
    inviterId: joined.inviterId,
    inviteeId: member.id,
    code: joined.code,
  });
}
