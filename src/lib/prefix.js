/**
 * Legacy message prefixes.
 *
 * Every guild has one configured prefix (`guilds.prefix`, default `!`). The
 * prefixes `.`, `P` and `p` are accepted everywhere as well, so `.help`,
 * `Phelp` and `phelp` work next to `!help` without changing the guild setting.
 */
export const EXTRA_PREFIXES = ['.', 'P', 'p'];

export function legacyPrefixes(configured) {
  const values = [configured, ...EXTRA_PREFIXES]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  return [...new Set(values)];
}

/** First configured prefix the message starts with, or null. */
export function matchPrefix(content, configured) {
  return legacyPrefixes(configured).find((prefix) => content.startsWith(prefix)) || null;
}
