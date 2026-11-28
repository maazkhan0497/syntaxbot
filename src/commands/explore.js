import { slash, safeExecute } from './util.js';
import { runEarning } from '../lib/rpg-actions.js';

export const data = slash('explore', 'Explore the ruins for rewards and Titan Shard drops');

export async function execute(interaction) {
  await safeExecute(interaction, () => runEarning(interaction, 'explore'));
}
