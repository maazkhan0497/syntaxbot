/** `/builds` — AOTR build database browser (separate from the RPG). */
import { slash, respond, safeExecute } from './util.js';
import { buildBrowserPayload } from '../lib/builds-ui.js';

export const data = slash('builds', 'Browse verified AOTR builds by family, weapon and purpose');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, buildBrowserPayload(interaction));
  });
}
