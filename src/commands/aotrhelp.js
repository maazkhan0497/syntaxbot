/**
 * `/aotrhelp` — posts the Attack on Titan: Revolution help desk embed.
 *
 * This is the only place the help desk is posted: pings and ordinary messages
 * never send it. The topic menu and its Back button are handled by
 * `handleAotrComponent` in `src/lib/aotr-help.js`.
 */
import { slash, respond, safeExecute } from './util.js';
import { helpPayload } from '../lib/aotr-help.js';

export const data = slash(
  'aotrhelp',
  'Attack on Titan: Revolution help desk — values, trades, families, serums and guides',
);

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, helpPayload());
  });
}
