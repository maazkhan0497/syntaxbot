import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { logger } from '../lib/logger.js';
import { canonicalCommandName, getCommandRenames } from '../lib/command-names.js';
import { applyOverrideToPayload } from '../lib/command-overrides.js';
import { blockedFeatureFor, blockedFeatureReply } from '../lib/guild-features.js';
import { isSimpleMode, isSimpleCommand } from '../lib/simple-mode.js';
import { isDmCommand } from '../lib/dm.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXCLUDED = new Set([
  'index.js', 'deploy.js', 'util.js', 'guards.js', 'legacy.js', 'bruh.js', 'bugurt.js',
  // Subcommand modules for /vouch; they are imported by vouch.js instead of
  // being registered as their own top-level commands.
  'vouch-add.js', 'vouches.js', 'vouchremove.js', 'vouchconfig.js',
  // Folded into /troll to keep the global command list at 100.
  'uwulock.js', 'lisplock.js', 'shakelock.js', 'mock.js', 'unlock.js',
  // Folded to make room for /protection (anti-nuke and anti-raid toggle).
  'demotivator.js',
  // Folded into /owner to keep the global command list at 100.
  'renamecommand.js', 'deploycommand.js', 'wipe.js',
  'requestdata.js', 'the-worst.js',
  // Folded into /xp as the public `info` subcommand; /botowner took its slot.
  'xpinfo.js',
  // Folded into /config as the mentions and links settings.
  'togglelinks.js', 'togglementions.js',
  // Folded into /channel to keep the global command list at 100.
  'syncperms.js',
  // Folded into /staff stats to keep the global command list at 100.
  'modstats.js',
  // Folded into the /gear command so the Titan RPG expansion fits 100 slots.
  'sword.js', 'armor.js', 'helmet.js', 'foot.js', 'rings.js', 'show.js', 'merge.js',
  // Folded into /balance view as assets, earning and cooldowns.
  'assets.js', 'earning.js', 'cd.js',
  // Folded into /autogen as the randominterval subcommand so /purge fits the
  // global command list at 100.
  'randominterval.js',
  // Folded into /config as the language subcommand so /boostgift fits the
  // global command list at 100.
  'language.js',
]);

const log = logger.child('commands');

/**
 * Servers in GUILD_FEATURE_BLOCKS do not run some command groups. The gate sits
 * here so the slash command, the typed command and every other caller stop at
 * the same place.
 */
function withFeatureGate(name, module) {
  return {
    ...module,
    async execute(interaction) {
      const feature = blockedFeatureFor(interaction?.guildId, name);
      if (feature) {
        const reply = interaction?.reply?.({ content: blockedFeatureReply(feature), ephemeral: true });
        if (reply?.catch) await reply.catch(() => {});
        return;
      }
      return module.execute(interaction);
    },
  };
}

export const commands = new Map();
export const commandPayload = [];
/** Payloads exactly as coded, before owner renames. */
const basePayload = [];

const files = fs
  .readdirSync(here)
  .filter((file) => file.endsWith('.js') && !EXCLUDED.has(file))
  .sort();

for (const file of files) {
  const module = await import(pathToFileURL(path.join(here, file)).href);
  if (!module.data || typeof module.execute !== 'function') {
    log.warn(`skipping ${file}: missing data/execute export`);
    continue;
  }
  const json = module.data.toJSON();
  if (commands.has(json.name)) {
    log.warn(`duplicate command name ${json.name} in ${file}`);
    continue;
  }
  commands.set(json.name, withFeatureGate(json.name, module));
  basePayload.push(json);
  commandPayload.push(json);
}

/** Canonical command names, as coded. */
export const canonicalCommandNames = new Set(commands.keys());

/**
 * Rebuild the registration payload with the owner's renames and the
 * dashboard's description/enabled overrides. Call this after `openDatabase()`;
 * at import time no database is assumed, so the payload starts with canonical
 * names and names only.
 */
export function refreshCommandPayload() {
  const renames = getCommandRenames();
  commandPayload.length = 0;
  for (const json of basePayload) {
    const next = applyOverrideToPayload(json, renames);
    if (next) commandPayload.push(next);
  }
  return commandPayload;
}

/** Payloads exactly as coded, before renames and overrides (for the dashboard). */
export function canonicalPayloads() {
  return basePayload.map((json) => ({ ...json }));
}

/** Look up a command by its registered or canonical name. */
export function getCommand(name) {
  return commands.get(canonicalCommandName(name)) || commands.get(String(name));
}

/**
 * The slash command payload for one guild. Simple mode returns only the small
 * core list; every other guild gets the full list.
 */
export function commandsForGuild(guildId) {
  if (!isSimpleMode(guildId)) return commandPayload;
  return commandPayload.filter((json) => isSimpleCommand(canonicalCommandName(json.name)));
}

/**
 * The global payload for DMs: only the commands that work without a server.
 * Discord shows only global commands in a DM with the bot.
 */
export function commandsForDm() {
  return commandPayload.filter((json) => isDmCommand(canonicalCommandName(json.name)));
}

log.info(`loaded ${commands.size} commands`);
