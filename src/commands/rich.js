import { slash, respond, safeExecute } from './util.js';
import { richEmbed } from '../lib/rpg-actions.js';

export const data = slash('rich', 'View the richest Titan Shard holders in this server');

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    await respond(interaction, { embeds: [richEmbed(interaction)], allowedMentions: { parse: [] } });
  });
}
