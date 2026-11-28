/**
 * Owner-controlled slash-command names.
 *
 * Discord identifies a slash command by its registered name, so renaming one
 * means storing an override and re-registering the payload. The registry keeps
 * canonical names for code, and `canonicalCommandName` maps an invoked name
 * back to its command module, so owner gates, help and handlers keep working.
 */
import { getDb } from './db.js';

export const COMMAND_NAME_PATTERN = /^[a-z0-9_-]{1,32}$/;
const KEY = 'command_renames';

let renames = null;
let reverse = null;

function readRenames() {
  try {
    const row = getDb().prepare('SELECT value FROM meta WHERE key=?').get(KEY);
    if (!row) return {};
    const parsed = JSON.parse(row.value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [canonical, name] of Object.entries(parsed)) {
      if (COMMAND_NAME_PATTERN.test(canonical) && COMMAND_NAME_PATTERN.test(String(name || '')) && canonical !== name) {
        clean[canonical] = String(name);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeRenames(map) {
  getDb().prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(KEY, JSON.stringify(map));
  renames = map;
  reverse = null;
}

/** Reload the overrides from the database (call after openDatabase). */
export function applyCommandRenames() {
  renames = readRenames();
  reverse = null;
  return { ...renames };
}

export function getCommandRenames() {
  if (!renames) renames = readRenames();
  return { ...renames };
}

function reverseMap() {
  if (!reverse) {
    reverse = new Map();
    for (const [canonical, name] of Object.entries(getCommandRenames())) reverse.set(name, canonical);
  }
  return reverse;
}

/** The registered name for a canonical command. */
export function registeredCommandName(canonical) {
  return getCommandRenames()[String(canonical)] || String(canonical);
}

/** The canonical command behind a registered name (identity when unchanged). */
export function canonicalCommandName(name) {
  const key = String(name || '');
  return reverseMap().get(key) || key;
}

/** Why `newName` cannot be used, or null when it is valid. */
export function renameError({ canonical, newName, canonicalNames }) {
  if (!canonicalNames.has(canonical)) return 'That command does not exist.';
  if (!COMMAND_NAME_PATTERN.test(newName)) {
    return 'Names must be 1–32 characters of lowercase letters, numbers, `-` or `_`.';
  }
  if (newName === canonical) return 'That is already the command’s name.';
  const current = getCommandRenames();
  for (const other of canonicalNames) {
    if (other === canonical) continue;
    if (other === newName) return `\`/${newName}\` is another command’s name.`;
    if (current[other] === newName) return `\`/${newName}\` is already used by \`/${other}\`.`;
  }
  return null;
}

/** Store an override. Throws when the rename is invalid. */
export function setCommandRename(canonical, newName, canonicalNames) {
  const name = String(newName || '').trim().toLowerCase();
  const error = renameError({ canonical, newName: name, canonicalNames });
  if (error) throw new Error(error);
  const map = { ...getCommandRenames(), [canonical]: name };
  writeRenames(map);
  return map;
}

export function clearCommandRename(canonical) {
  const map = { ...getCommandRenames() };
  if (!(canonical in map)) return false;
  delete map[canonical];
  writeRenames(map);
  return true;
}

/** Every override plus the effective registered name, for listings. */
export function listCommandRenames(canonicalNames) {
  const map = getCommandRenames();
  return [...canonicalNames].sort().map((canonical) => ({
    canonical,
    registered: map[canonical] || canonical,
    renamed: Boolean(map[canonical]),
  }));
}
