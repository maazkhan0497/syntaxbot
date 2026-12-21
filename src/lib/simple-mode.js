/**
 * Simple mode: a clean, small slash-command list for a server that does not
 * want the full command set.
 *
 * Switch it on in any of three ways:
 *   - `/config simple enabled:true` in Discord (needs Manage Server),
 *   - the Simple mode checkbox on the dashboard settings page, or
 *   - SIMPLE_MODE=true in .env, which forces it for every server.
 *
 * While simple mode is on:
 *   - Discord shows only the core slash commands listed below.
 *   - Typed commands, prefix commands and bare-text triggers are off.
 *     Members use slash commands only.
 *   - Chat AI replies are off. Message XP and level-ups still work.
 *   - `/help` shows only the simple command list.
 */
import { config } from './config.js';
import { getGuildSettings } from './store.js';

/** The small command list kept in simple mode (all core sets). */
export const SIMPLE_COMMANDS = [
  // Setup and help
  'config', 'help',
  // Economy
  'balance', 'daily', 'work', 'give', 'shop', 'inventory',
  // Moderation
  'ban', 'kick', 'warn', 'timeout',
  // Welcome and roles
  'welcome', 'role',
  // Tickets
  'ticket', 'tickethelp',
  // Protection owner alerts
  'protection',
  // Levels and rank
  'rank', 'xp', 'xpleaderboard',
];

const SIMPLE_SET = new Set(SIMPLE_COMMANDS);

/** True when a command name (canonical, lowercase) is kept in simple mode. */
export function isSimpleCommand(name) {
  return SIMPLE_SET.has(String(name || '').toLowerCase());
}

/** True when simple mode is forced by the SIMPLE_MODE environment switch. */
export function simpleModeForced() {
  return Boolean(config.simpleMode);
}

/** True when this server uses simple mode. */
export function isSimpleMode(guildId) {
  if (config.simpleMode) return true;
  if (!guildId) return false;
  try {
    return Boolean(Number(getGuildSettings(String(guildId)).simple_mode));
  } catch {
    return false;
  }
}

/** A copy of the simple command list, in display order. */
export function simpleCommandList() {
  return [...SIMPLE_COMMANDS];
}
