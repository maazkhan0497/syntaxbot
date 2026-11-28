import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('fish', 'Fish for Titan Shards and the occasional bonus item');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'fish'));
}
