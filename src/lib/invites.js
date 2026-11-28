const snapshots = new Map();

function inviteMap(invites) {
  return new Map([...invites.values()].map((invite) => [invite.code, {
    uses: invite.uses ?? 0,
    inviterId: invite.inviter?.id || null,
  }]));
}

export async function refreshInviteSnapshot(guild) {
  try {
    const invites = await guild.invites.fetch();
    snapshots.set(guild.id, inviteMap(invites));
    return true;
  } catch {
    snapshots.delete(guild.id);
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

/**
 * Return the inviter and their total invite uses only when exactly one tracked
 * invite's use count rose. Ambiguous joins return null so the welcome embed
 * leaves the inviter blank instead of guessing.
 */
export async function identifyInviteJoin(guild) {
  const previous = snapshots.get(guild.id);
  try {
    const fetched = await guild.invites.fetch();
    const current = inviteMap(fetched);
    snapshots.set(guild.id, current);
    if (!previous) return null;
    const changed = [...current.entries()].filter(([code, invite]) => invite.uses > (previous.get(code)?.uses ?? 0));
    if (changed.length !== 1) return null;
    const inviterId = changed[0][1].inviterId;
    if (!inviterId) return null;
    const invites = [...current.values()]
      .filter((invite) => invite.inviterId === inviterId)
      .reduce((total, invite) => total + invite.uses, 0);
    const user = await guild.client.users.fetch(inviterId).catch(() => null);
    return user ? { user, invites } : null;
  } catch {
    snapshots.delete(guild.id);
    return null;
  }
}

/** Return an inviter only when exactly one tracked invite's use count rose. */
export async function identifyInviter(guild) {
  const joined = await identifyInviteJoin(guild);
  return joined?.user || null;
}
