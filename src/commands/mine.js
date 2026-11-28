import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('mine', 'Mine Titan crystal for Titan Shards');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'mine'));
}
