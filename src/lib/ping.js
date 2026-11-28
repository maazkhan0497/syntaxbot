/**
 * "Was the bot pinged?" detection for the AOTR help desk.
 *
 * A ping is any of:
 *   - the bot user mentioned,
 *   - a reply to one of the bot's own messages,
 *   - a mention of any role the bot itself holds,
 *   - the raw `<@id>` / `<@!id>` mention text, as a fallback for messages whose
 *     structured mention list was not populated.
 *
 * `@everyone` and `@here` are deliberately ignored: answering every
 * announcement ping would be spam.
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
  if (message.mentions?.repliedUser?.id === botId) return true;

  // Fallback: raw mention text. Only used when structured mentions missed it,
  // which happens on some partially-cached messages.
  const content = typeof message.content === 'string' ? message.content : '';
  if (content.includes(`<@${botId}>`) || content.includes(`<@!${botId}>`)) return true;

  const botRoles = message.guild?.members?.me?.roles?.cache;
  if (!botRoles || !message.mentions?.roles?.size) return false;
  for (const role of message.mentions.roles.values()) {
    if (role.id !== message.guild.id && botRoles.has(role.id)) return true;
  }
  return false;
}

/** True when this guild/user pair may get another help reply right now. */
export function claimAotrHelpCooldown(guildId, userId, now = Date.now()) {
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
