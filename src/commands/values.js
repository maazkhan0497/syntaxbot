/**
 * `/values` — interactive AOTR trading value browser.
 *
 * Families → item list (paginated) → individual item card, with Back and Main
 * Menu buttons. Owners are pinned to their own menu by the component ids.
 */
import { slash, respond, safeExecute } from './util.js';
import { valueBrowserPayload } from '../lib/aotr-values-ui.js';

export const data = slash(
  'values',
  'Browse the complete AOTR value database — all families, perks, items and leaderboards',
);

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, valueBrowserPayload(interaction));
  });
}
