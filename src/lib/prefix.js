/**
 * Text-command prefixes.
 *
 * `,`, `.` and `?` are the universal prefixes: `,rank`, `.daily` and `?help`
 * work for every registered command in every server. A guild's own configured
 * prefix (`guilds.prefix`, default `!`) and the historical `P` and `p` prefixes
 * keep working too, so no existing muscle memory breaks.
 */
export const UNIVERSAL_PREFIXES = [',', '.', '?'];
export const EXTRA_PREFIXES = [...UNIVERSAL_PREFIXES, 'P', 'p'];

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
