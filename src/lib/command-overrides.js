/**
 * Dashboard-controlled per-command settings.
 *
 * Discord identifies a slash command by its registered name, and its
 * description is baked into the registration payload, so both edits are stored
 * as overrides and the payload is rebuilt (`refreshCommandPayload`) after every
 * change. Disabled commands are dropped from the payload entirely, so they
 * disappear from Discord instead of silently failing.
 *
 * Keys are canonical command names; renames live in command-names.js.
 */
import { getDb } from './db.js';

const KEY = 'command_overrides';
export const MAX_DESCRIPTION = 100;

let cache = null;

function readOverrides() {
  try {
    const row = getDb().prepare('SELECT value FROM meta WHERE key=?').get(KEY);
    if (!row) return {};
    const parsed = JSON.parse(row.value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue;
      const entry = {};
      if (typeof value.description === 'string' && value.description.trim()) {
        entry.description = value.description.trim().slice(0, MAX_DESCRIPTION);
      }
      if (value.enabled === false) entry.enabled = false;
      if (Object.keys(entry).length) clean[name] = entry;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeOverrides(map) {
  getDb()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(KEY, JSON.stringify(map));
  cache = map;
}

/** Reload from the database (call after openDatabase). */
export function applyCommandOverrides() {
  cache = readOverrides();
  return { ...cache };
}

export function getCommandOverrides() {
  if (!cache) cache = readOverrides();
  return { ...cache };
}

export function commandOverride(canonical) {
  return getCommandOverrides()[String(canonical)] || {};
}

/** False only when a command was explicitly disabled from the dashboard. */
export function isCommandEnabled(canonical) {
  return commandOverride(canonical).enabled !== false;
}

/**
 * Replace a command's description. An empty value clears the override and
 * restores the description written in code.
 */
export function setCommandDescription(canonical, description) {
  const map = { ...getCommandOverrides() };
  const text = String(description || '').replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION);
  const entry = { ...(map[canonical] || {}) };
  if (text) entry.description = text;
  else delete entry.description;
  if (Object.keys(entry).length) map[canonical] = entry;
  else delete map[canonical];
  writeOverrides(map);
  return entry;
}

/** Enable or disable a command. Enabling clears the flag entirely. */
export function setCommandEnabled(canonical, enabled) {
  const map = { ...getCommandOverrides() };
  const entry = { ...(map[canonical] || {}) };
  if (enabled) delete entry.enabled;
  else entry.enabled = false;
  if (Object.keys(entry).length) map[canonical] = entry;
  else delete map[canonical];
  writeOverrides(map);
  return entry;
}

/** Drop every override for one command. */
export function clearCommandOverrides(canonical) {
  const map = { ...getCommandOverrides() };
  if (!(canonical in map)) return false;
  delete map[canonical];
  writeOverrides(map);
  return true;
}

/**
 * The registration payload for one command, with every override applied.
 * Returns null when the command is disabled.
 */
export function applyOverrideToPayload(json, renames) {
  const override = commandOverride(json.name);
  if (override.enabled === false) return null;
  const next = { ...json };
  if (renames && renames[json.name]) next.name = renames[json.name];
  if (override.description) next.description = override.description;
  return next;
}
