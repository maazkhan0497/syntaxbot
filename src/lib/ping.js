/**
 * "Was the bot directly mentioned?" detection for the AOTR help desk.
 *
 * Only an explicit user mention counts: either the structured bot mention or
 * the raw `<@id>` / `<@!id>` text when Discord did not populate the mention
 * list. Replies to the bot and role mentions are deliberately ignored.
 *
 * `@everyone` and `@here` are also ignored: answering every announcement ping
 * would be spam.
 */

export const AOTR_HELP_COOLDOWN_MS = 45_000;

const cooldowns = new Map();

function botIdOf(client) {
  return client?.user?.id || client?.client?.user?.id || null;
}

export function botWasPinged(message, client) {
  if (!message) return false;
  const botId = botIdOf(client);
  if (!botId) return false;

  if (message.mentions?.users?.has?.(botId)) return true;

  // Fallback: raw mention text. Only used when structured mentions missed it,
  // which happens on some partially-cached messages.
  const content = typeof message.content === 'string' ? message.content : '';
  return content.includes(`<@${botId}>`) || content.includes(`<@!${botId}>`);
}

/** True when this guild/user pair may get another help reply right now. */
export function claimAotrHelpCooldown(guildId, userId, now = Date.now(), ignore = false) {
  if (ignore) return true;
  const key = `${guildId}:${userId}`;
  const last = cooldowns.get(key) || 0;
  if (now - last < AOTR_HELP_COOLDOWN_MS) return false;
  cooldowns.set(key, now);
  if (cooldowns.size > 5000) {
    for (const [entry, timestamp] of cooldowns) {
      if (now - timestamp > AOTR_HELP_COOLDOWN_MS) cooldowns.delete(entry);
    }
  }
  return true;
}

/** Test helper: forget every cooldown. */
export function resetAotrHelpCooldowns() {
  cooldowns.clear();
}
