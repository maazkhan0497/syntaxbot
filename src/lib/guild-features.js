/**
 * Per-server feature blocks.
 *
 * Some servers use PATHS for support, tickets and moderation only. A feature
 * block turns a group of commands off in one guild: the slash command, the
 * typed command, the RPG bare-word triggers and the `/help` entries all stop.
 * Every other server keeps the full command list.
 *
 * Add a guild id to GUILD_FEATURE_BLOCKS with the features to remove. A guild
 * that is not in the map keeps every feature.
 */

/** Everything that spends, earns or stores Shards, role cards and gear. */
export const ECONOMY_COMMANDS = [
  'daily', 'work', 'fish', 'hunt', 'mine', 'beg', 'crime', 'explore', 'scavenge',
  'pick', 'rob', 'balance', 'rich', 'invest', 'give', 'trade', 'messages',
  'shop', 'gear', 'inventory', 'market', 'bracket', 'roll',
];

/** The Titan RPG systems. */
export const RPG_COMMANDS = [
  'job', 'quest', 'character', 'craft', 'expedition', 'clan', 'pet', 'auction', 'property',
];

const FEATURE_COMMANDS = {
  economy: new Set(ECONOMY_COMMANDS),
  rpg: new Set(RPG_COMMANDS),
};

const FEATURE_LABELS = {
  economy: 'Economy',
  rpg: 'RPG',
};

/** `/help` categories that belong to each feature. */
const FEATURE_HELP_CATEGORIES = {
  economy: ['economy', 'shop', 'gear'],
  rpg: ['titan'],
};

/** Guild id -> features removed in that guild. */
export const GUILD_FEATURE_BLOCKS = {
  // These servers run support and community only: no game systems.
  '1433792191175721003': ['economy', 'rpg'],
  '1581242697736396894': ['economy', 'rpg'],
};

/** The features removed in one guild. Empty for every other guild. */
export function guildFeatureBlocks(guildId) {
  return GUILD_FEATURE_BLOCKS[String(guildId || '')] || [];
}

/** True when a whole feature is removed in this guild. */
export function isFeatureBlocked(guildId, feature) {
  return guildFeatureBlocks(guildId).includes(String(feature || ''));
}

/** The blocked feature a command belongs to, or null when it may run. */
export function blockedFeatureFor(guildId, commandName) {
  const name = String(commandName || '');
  if (!name) return null;
  for (const feature of guildFeatureBlocks(guildId)) {
    if (FEATURE_COMMANDS[feature]?.has(name)) return feature;
  }
  return null;
}

/** The help category keys that are hidden in this guild. */
export function blockedHelpCategories(guildId) {
  const keys = new Set();
  for (const feature of guildFeatureBlocks(guildId)) {
    for (const key of FEATURE_HELP_CATEGORIES[feature] || []) keys.add(key);
  }
  return keys;
}

/** A short reply for a blocked command. */
export function blockedFeatureReply(feature) {
  const label = FEATURE_LABELS[feature] || 'That';
  return `${label} commands are turned off in this server.`;
}
