import { slash, respond, safeExecute } from './util.js';
import { EmbedBuilder } from 'discord.js';
import { webSearch, webSearchEnabled, formatSearchContext } from '../lib/web-search.js';

export const data = slash('search', 'Search the web for an instant answer with sources')
  .addStringOption((option) =>
    option.setName('query').setDescription('What to search for').setRequired(true),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const query = interaction.options.getString('query', true).trim();
    if (!webSearchEnabled()) {
      await respond(interaction, {
        content: 'Web search is not configured. Set TAVILY_API_KEY (or SERPER_API_KEY / BRAVE_SEARCH_API_KEY).',
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply();
    const result = await webSearch(query);
    if (!result || (!result.answer && !result.results.length)) {
      await respond(interaction, { content: 'No results found.' });
      return;
    }
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`Search: ${query.slice(0, 250)}`)
      .setDescription((result.answer || result.results.map((r) => r.snippet).join(' ')).slice(0, 4096) || 'No summary available.')
      .setFooter({ text: `Source: ${result.provider}` })
      .setTimestamp();
    const fields = result.results.slice(0, 5).map((r) => ({
      name: r.title.slice(0, 256) || 'Result',
      value: (r.url ? `[link](${r.url})` : '') + (r.snippet ? `\n${r.snippet.slice(0, 200)}` : ''),
      inline: false,
    }));
    if (fields.length) embed.addFields(fields);
    await respond(interaction, { embeds: [embed] });
  });
}
