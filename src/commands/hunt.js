import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('hunt', 'Hunt for Titan Shards');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'hunt'));
}
