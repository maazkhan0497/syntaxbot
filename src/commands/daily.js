import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('daily', 'Claim your daily Titan Shards reward');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'daily'));
}
