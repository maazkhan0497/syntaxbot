import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('beg', 'Ask for a small amount of Titan Shards');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'beg'));
}
