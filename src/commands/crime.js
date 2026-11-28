import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('crime', 'Risk a penalty for a large Titan Shard payout');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'crime'));
}
