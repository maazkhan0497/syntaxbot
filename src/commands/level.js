import { slash, safeExecute } from './util.js';
import { showRank } from './rank.js';

/** Kept for existing members; it now shows the same unified card as /rank. */
export const data = slash('level', 'Alias for /rank — shows the same unified level card').addUserOption((o) =>
  o.setName('user').setDescription('Member to view (defaults to you)'),
);

export async function execute(interaction) {
  await safeExecute(interaction, () => showRank(interaction));
}
