import { slash, respond, safeExecute } from './util.js';
import { getVouchSettings } from '../lib/vouches.js';
import { vouchProfilePayload, vouchTopPayload } from '../lib/vouches-ui.js';

export const data = slash('vouches', 'Show a member’s vouch reputation or the server vouch leaderboard')
  .addUserOption((o) => o.setName('user').setDescription('Member to look up (defaults to you)'))
  .addBooleanOption((o) => o.setName('top').setDescription('Show the server vouch leaderboard instead'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const guild = interaction.guild;
    getVouchSettings(guild.id);

    if (interaction.options.getBoolean('top')) {
      await respond(interaction, vouchTopPayload(interaction, 0));
      return;
    }

    const user = interaction.options.getUser('user') || interaction.user;
    await respond(interaction, vouchProfilePayload(interaction, user, 0));
  });
}
