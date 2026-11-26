import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { logger } from '../lib/logger.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const EXCLUDED = new Set(['index.js', 'deploy.js', 'util.js', 'guards.js', 'legacy.js']);

const log = logger.child('commands');

export const commands = new Map();
export const commandPayload = [];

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
  commands.set(json.name, module);
  commandPayload.push(json);
}

log.info(`loaded ${commands.size} commands`);

export function getCommand(name) {
  return commands.get(name);
}
