/**
 * Text-command prefixes.
 *
 * The comma is the universal prefix: `,rank`, `,daily`, `,staffquota` and every
 * other registered command always work. A guild's own configured prefix
 * (`guilds.prefix`, default `!`) and the historical `.`, `P` and `p` prefixes
 * keep working, so no existing muscle memory breaks.
 */
export const UNIVERSAL_PREFIX = ',';
export const EXTRA_PREFIXES = [UNIVERSAL_PREFIX, '.', 'P', 'p'];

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
