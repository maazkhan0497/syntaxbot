/** Per-user, per-command cooldowns held in memory (cheap and good enough). */
import { isBotOwner } from './owners.js';

const buckets = new Map();

export function checkCooldown({ userId, command, guildId, seconds }) {
  // Bot owners are never throttled, anywhere.
  if (isBotOwner(userId)) return { ok: true, remaining: 0 };
  if (!seconds || seconds <= 0) return { ok: true, remaining: 0 };
  const key = `${guildId}:${userId}:${command}`;
  const now = Date.now();
  const expiresAt = buckets.get(key) || 0;
  if (expiresAt > now) {
    return { ok: false, remaining: Math.ceil((expiresAt - now) / 1000) };
  }
  buckets.set(key, now + seconds * 1000);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v <= now) buckets.delete(k);
  }
  return { ok: true, remaining: seconds };
}

export function resetCooldown(userId, command, guildId) {
  buckets.delete(`${guildId}:${userId}:${command}`);
}
