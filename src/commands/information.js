import { slash, respond, langOf, safeExecute, embed, timeLeft } from './util.js';
import { config } from '../lib/config.js';
import { activeChannels } from '../lib/autogen.js';
import { corpusStats, getGuildSettings, guildStats, isPremiumGuild, listFilters } from '../lib/store.js';
import { limitsFor } from '../lib/premium.js';
import { c, languageLabel } from '../lib/i18n.js';

export const data = slash('information', 'Statistics about what the bot learned on this server');

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      const guildId = interaction.guildId;
      const settings = getGuildSettings(guildId);
      const stats = corpusStats(guildId);
      const premium = isPremiumGuild(guildId);
      const limits = limitsFor(premium);
      const daily = guildStats(guildId, 7);
      // guildStats is ascending by day; the last row may be an older day when
      // nothing happened today, so look today up explicitly.
      const todayKey = new Date().toISOString().slice(0, 10);
      const today = daily.find((row) => row.day === todayKey);

      const fields = [
        { name: 'Stored messages', value: `${stats.messages.toLocaleString('en-US')}`, inline: true },
        { name: 'Text transitions', value: `${stats.transitions.toLocaleString('en-US')}`, inline: true },
        { name: 'Channels learned', value: `${stats.channels}`, inline: true },
        { name: 'Images collected', value: `${stats.images}`, inline: true },
        { name: 'Custom filters', value: `${listFilters(guildId).length} / ${limits.maxFilters}`, inline: true },
        { name: 'Plan', value: premium ? `Premium (${timeLeft(settings.premium_until)})` : 'Free', inline: true },
        {
          name: 'Reading',
          value: settings.read_enabled ? c(lang, 'on') : c(lang, 'off'),
          inline: true,
        },
        {
          name: 'Automatic generation',
          value: settings.autogen_enabled
            ? `${c(lang, 'on')} · ${activeChannels(guildId).length} channel(s)`
            : c(lang, 'off'),
          inline: true,
        },
        { name: c(lang, 'language'), value: languageLabel(settings.language), inline: true },
      ];

      if (today) {
        fields.push({
          name: 'Today',
          value: `${today.learned} learned · ${today.generated} generated · ${today.commands} commands`,
        });
      }
      if (daily.length > 1) {
        fields.push({
          name: 'Last 7 days (learned / generated)',
          value: daily.map((row) => `${row.day}: ${row.learned} / ${row.generated}`).join('\n'),
        });
      }
      if (stats.transitions < 50) {
        fields.push({
          name: 'Getting started',
          value: 'Let me read more messages with `/read set enabled:true backfill:true` — generation gets much better after a few hundred lines.',
        });
      }

      await respond(interaction, {
        embeds: [
          embed({
            title: `Information for ${interaction.guild.name}`,
            color: premium ? config.colors.success : config.colors.brand,
            fields,
            footer: `Dashboard: ${config.publicUrl}`,
          }),
        ],
        ephemeral: true,
      });
    },
    lang,
  );
}
