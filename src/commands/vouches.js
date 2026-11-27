import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { config } from '../lib/config.js';
import {
  getVouchSettings, recentVouches, vouchLeaderboard, vouchStats, vouchColor,
} from '../lib/vouches.js';

const MEDALS = ['🥇', '🥈', '🥉'];

export const data = slash('vouches', 'Show a member’s vouch reputation or the server vouch leaderboard')
  .addUserOption((o) => o.setName('user').setDescription('Member to look up (defaults to you)'))
  .addBooleanOption((o) => o.setName('top').setDescription('Show the server vouch leaderboard instead'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const guild = interaction.guild;
    const settings = getVouchSettings(guild.id);

    if (interaction.options.getBoolean('top')) {
      const rows = vouchLeaderboard(guild.id, 10);
      const description = rows.length
        ? rows.map((row, index) => `${MEDALS[index] || `**${index + 1}.**`} <@${row.target_id}> — **${row.total}** vouches`).join('\n')
        : 'No vouches recorded yet. Use `/vouch` to start building reputation.';
      await respond(interaction, {
        embeds: [new EmbedBuilder()
          .setColor(vouchColor(settings.color))
          .setTitle('🏆 Vouch Leaderboard')
          .setDescription(description)
          .setFooter({ text: `${guild.name} · top ${rows.length || 0} by vouches received` })
          .setTimestamp()],
        allowedMentions: { parse: [] },
      });
      return;
    }

    const user = interaction.options.getUser('user') || interaction.user;
    const member = await guild.members.fetch(user.id).catch(() => null);
    const stats = vouchStats(guild.id, user.id);
    const recent = recentVouches(guild.id, user.id, 5);
    const displayName = member?.displayName || user.displayName || user.username;

    const description = recent.length
      ? recent.map((vouch) => `> ${vouch.reason}\n— <@${vouch.author_id}> · <t:${Math.floor(vouch.created_at / 1000)}:R>`).join('\n\n')
      : 'No vouches received yet.';

    await respond(interaction, {
      embeds: [new EmbedBuilder()
        .setColor(vouchColor(settings.color))
        .setAuthor({ name: `${displayName}’s reputation`, iconURL: user.displayAvatarURL({ extension: 'png', size: 128 }) })
        .setTitle(`⭐ ${stats.received} ${stats.received === 1 ? 'vouch' : 'vouches'} received`)
        .setDescription(description.slice(0, 4096))
        .addFields(
          { name: 'Received', value: `**${stats.received}**`, inline: true },
          { name: 'Given', value: `**${stats.given}**`, inline: true },
          { name: 'First vouch', value: stats.firstAt ? `<t:${Math.floor(stats.firstAt / 1000)}:R>` : '—', inline: true },
        )
        .setFooter({ text: `${guild.name} · last ${recent.length} of ${stats.received}` })
        .setTimestamp()],
      allowedMentions: { parse: [] },
    });
  });
}
