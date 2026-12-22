/**
 * DM support: economy and personal commands work in a direct message with the
 * bot, without a server.
 *
 * How it works:
 *   - Commands in DM_COMMANDS get the BotDM context, so Discord lists them in
 *     a DM with the bot. All other commands stay server-only.
 *   - DM commands are registered globally (Discord shows only global commands
 *     in DMs). Servers keep their own guild command list as before.
 *   - A DM has no server id, so DM interactions use one shared scope id
 *     (DM_SCOPE) for the economy database. DM balances, cooldowns and items
 *     are separate from every server.
 */
export const DM_SCOPE = 'dm';

/** Commands that work in a DM with the bot. */
export const DM_COMMANDS = [
  // Help and status
  'help', 'botinfo',
  // Earning and money
  'balance', 'daily', 'work', 'beg', 'crime', 'fish', 'hunt', 'mine', 'scavenge', 'explore',
  'invest', 'rob', 'pick', 'rich', 'roll',
  // Shop and items
  'shop', 'inventory', 'give', 'bracket', 'gear',
  // RPG features
  'quest', 'job', 'pet', 'craft', 'market', 'auction', 'property', 'character', 'clan', 'expedition',
  // Account tools
  'premium', 'grant',
];

const DM_SET = new Set(DM_COMMANDS);

/** True when a command name (canonical, lowercase) works in a DM. */
export function isDmCommand(name) {
  return DM_SET.has(String(name || '').toLowerCase());
}

/** True when a scope id is the shared DM scope. */
export function isDmScope(guildId) {
  return String(guildId || '') === DM_SCOPE;
}

/**
 * Give a DM interaction the shared DM scope id. Returns true when the
 * interaction is a DM interaction. Call this before a DM command or button
 * runs, so database code that reads interaction.guildId uses one wallet.
 */
export function scopeInteraction(interaction) {
  if (!interaction || interaction.guildId) return false;
  try {
    interaction.guildId = DM_SCOPE;
  } catch {
    /* read-only mock or object */
  }
  return true;
}
