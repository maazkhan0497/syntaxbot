import { getDb } from './db.js';

const snapshots = new Map();
const vanitySnapshots = new Map();

function setTrackingHealth(guildId, healthy) {
  try {
    getDb().prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run(`invite_tracking:${guildId}`, healthy ? '1' : '0');
  } catch {
    /* tracking health is advisory; never fail a join over it */
  }
}

/** False when invite snapshots are currently unavailable (no Manage Server). */
export function inviteTrackingHealthy(guildId) {
  try {
    return getDb().prepare('SELECT value FROM meta WHERE key=?').get(`invite_tracking:${guildId}`)?.value === '1';
  } catch {
    return false;
  }
}

function inviteMap(invites) {
  return new Map([...invites.values()].map((invite) => [invite.code, {
    uses: invite.uses ?? 0,
    inviterId: invite.inviter?.id || null,
  }]));
}

/** The guild's vanity code and use count, when Discord exposes them. */
async function fetchVanity(guild) {
  if (!guild?.vanityURLCode) return null;
  try {
    const data = await guild.fetchVanityData();
    return {
      code: data?.code || guild.vanityURLCode,
      uses: Number.isFinite(data?.uses) ? data.uses : null,
    };
  } catch {
    // Without Manage Guild the use count is unavailable; the invite snapshot
    // may still contain the vanity invite itself.
    return { code: guild.vanityURLCode, uses: null };
  }
}

export async function refreshInviteSnapshot(guild) {
  try {
    const [invites, vanity] = await Promise.all([
      guild.invites.fetch(),
      fetchVanity(guild),
    ]);
    snapshots.set(guild.id, inviteMap(invites));
    if (vanity) vanitySnapshots.set(guild.id, vanity);
    else vanitySnapshots.delete(guild.id);
    setTrackingHealth(guild.id, true);
    return true;
  } catch {
    snapshots.delete(guild.id);
    vanitySnapshots.delete(guild.id);
    setTrackingHealth(guild.id, false);
    return false;
  }
}

export function noteInviteCreated(invite) {
  const current = snapshots.get(invite.guild?.id);
  if (!current || !invite.guild) return;
  current.set(invite.code, { uses: invite.uses ?? 0, inviterId: invite.inviter?.id || null });
}

export function noteInviteDeleted(invite) {
  snapshots.get(invite.guild?.id)?.delete(invite.code);
}

function vanityResult(code, invites = null) {
  if (!code) return null;
  return {
    user: null,
    inviterId: null,
    code: null,
    invites,
    vanityUrl: `https://discord.gg/${code}`,
    vanityCode: code,
    source: 'vanity',
    verified: false,
  };
}

/**
 * Return who brought a new member in.
 *
 * An ordinary invite is only used when exactly one tracked invite's use count
 * rose. A vanity join is returned when the guild's vanity use count rose, or
 * when the vanity invite itself is the single changed invite. If Discord gives
 * no usable invite delta but the guild has a vanity URL, the vanity URL is the
 * fallback instead of a blank inviter field.
 */
export async function identifyInviteJoin(guild) {
  const previous = snapshots.get(guild.id);
  const previousVanity = vanitySnapshots.get(guild.id);
  try {
    const [fetched, vanity] = await Promise.all([
      guild.invites.fetch(),
      fetchVanity(guild),
    ]);
    const current = inviteMap(fetched);
    snapshots.set(guild.id, current);
    if (vanity) vanitySnapshots.set(guild.id, vanity);
    else vanitySnapshots.delete(guild.id);
    setTrackingHealth(guild.id, true);

    const vanityUsed = Boolean(
      vanity &&
      vanity.uses !== null &&
      previousVanity &&
      previousVanity.code === vanity.code &&
      previousVanity.uses !== null &&
      vanity.uses > previousVanity.uses,
    );

    if (previous) {
      const changed = [...current.entries()].filter(([code, invite]) => invite.uses > (previous.get(code)?.uses ?? 0));
      if (changed.length === 1) {
        const [code, invite] = changed[0];
        if (vanity?.code && code === vanity.code) return vanityResult(code);
        const inviterId = invite.inviterId;
        if (inviterId) {
          const invites = [...current.values()]
            .filter((entry) => entry.inviterId === inviterId)
            .reduce((total, entry) => total + entry.uses, 0);
          const user = await guild.client.users.fetch(inviterId).catch(() => null);
          if (user) {
            return {
              user, inviterId, code, invites, vanityUrl: null, source: 'invite', verified: true,
            };
          }
        }
        if (vanityUsed) return vanityResult(vanity?.code);
      }
    }

    // The vanity use counter rose even if no regular invite did.
    if (vanityUsed) return vanityResult(vanity?.code);

    // Last resort: a guild with a vanity URL should still show it rather than
    // an empty "Invited by" field when invite tracking is unavailable.
    if (guild.vanityURLCode) return vanityResult(guild.vanityURLCode);
    return null;
  } catch {
    snapshots.delete(guild.id);
    vanitySnapshots.delete(guild.id);
    setTrackingHealth(guild.id, false);
    return guild.vanityURLCode ? vanityResult(guild.vanityURLCode) : null;
  }
}

/** Return an inviter only when exactly one tracked invite's use count rose. */
export async function identifyInviter(guild) {
  const joined = await identifyInviteJoin(guild);
  return joined?.user || null;
}

/** Test helper: forget every snapshot. */
export function resetInviteSnapshots() {
  snapshots.clear();
  vanitySnapshots.clear();
}
