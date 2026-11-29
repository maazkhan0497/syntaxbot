/**
 * "path" / "paths" trigger.
 *
 * Saying the bot's name gets a plain-text offer of help — no embed and no menu.
 * A per-member cooldown keeps the greeting from turning into spam when the word
 * comes up in normal conversation; anything more than the word is handed to the
 * chat/topic answers instead.
 */
export const PATHS_TRIGGER = /\bpaths?\b/i;
export const PATHS_COOLDOWN_MS = 60_000;

const cooldowns = new Map();

export function isPathsMessage(content) {
  return PATHS_TRIGGER.test(String(content || ''));
}

export function pathsGreeting() {
  return 'hey — how can I assist you today? ask me about the server, roles, values, builds or any command.';
}

/** True when this member may get another greeting right now. */
export function claimPathsCooldown(guildId, userId, now = Date.now(), ignore = false) {
  if (ignore) return true;
  const key = `${guildId}:${userId}`;
  const last = cooldowns.get(key) || 0;
  if (now - last < PATHS_COOLDOWN_MS) return false;
  cooldowns.set(key, now);
  if (cooldowns.size > 5000) {
    for (const [entry, timestamp] of cooldowns) {
      if (now - timestamp > PATHS_COOLDOWN_MS) cooldowns.delete(entry);
    }
  }
  return true;
}

/** Test helper: forget every cooldown. */
export function resetPathsCooldowns() {
  cooldowns.clear();
}
