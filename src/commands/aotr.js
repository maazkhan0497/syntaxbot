/**
 * `/aotr` — Attack on Titan: Revolution values, trade calculator and guides.
 */
import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { AOTR_TOPICS, AOTR_COLOR, topicEmbed } from '../lib/aotr-help.js';
import {
  calculateTrade,
  describeItem,
  findItem,
  formatKeys,
  rarityIcon,
  searchItems,
  topItems,
  tradeVerdict,
} from '../lib/aotr.js';
import { AOTR_META } from '../lib/aotr-data.js';

/** "-# …and 3 more items" when the priced list was cut off. */
function moreLine(side) {
  const hidden = (side.count || 0) - side.lines.length;
  return hidden > 0 ? `-# …and ${hidden} more item${hidden === 1 ? '' : 's'} counted in the total` : null;
}

const VALUE_CHOICES = [
  { name: 'Everything', value: 'all' },
  { name: 'Cosmetics & crates', value: 'cosmetic' },
  { name: 'Families', value: 'family' },
  { name: 'Perks', value: 'perk' },
  { name: 'Artifacts', value: 'artifact' },
  { name: 'Serums', value: 'serum' },
];

function notFound(query) {
  const matches = searchItems(query, 5);
  if (!matches.length) {
    return `I could not find **${query}** in the AOTR database. Try \`/aotr search <word>\` or the menu from \`/aotr guide\`.`;
  }
  return [
    `I could not find an exact match for **${query}**. Did you mean:`,
    ...matches.map((item) => `• **${item.name}** — ${formatKeys(item.value)}`),
  ].join('\n');
}

export const data = slash('aotr', 'Attack on Titan: Revolution values, trading and game guides')
  .addSubcommand((sub) =>
    sub
      .setName('value')
      .setDescription('Price check an item, family, perk, artifact or serum')
      .addStringOption((option) =>
        option.setName('item').setDescription('Item name, e.g. Third Eye, Helos, Colossal Serum').setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('trade')
      .setDescription('Check whether a trade is fair')
      .addStringOption((option) =>
        option
          .setName('offer')
          .setDescription('What you are giving, e.g. Third Eye or 2 Helos, Colossal Serum')
          .setRequired(true),
      )
      .addStringOption((option) =>
        option.setName('want').setDescription('What you are getting, e.g. Vulcan’s Grace').setRequired(false),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('top')
      .setDescription('Most valuable AOTR items')
      .addStringOption((option) =>
        option
          .setName('category')
          .setDescription('Limit the list to one category')
          .addChoices(...VALUE_CHOICES),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('search')
      .setDescription('Search the AOTR item database')
      .addStringOption((option) =>
        option.setName('query').setDescription('Name or part of a name').setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('guide')
      .setDescription('Open a full AOTR guide: families, perks, raids, waves, prestige and more')
      .addStringOption((option) =>
        option
          .setName('topic')
          .setDescription('Which guide to open')
          .setRequired(true)
          .addChoices(...AOTR_TOPICS.map((topic) => ({ name: topic.label.slice(0, 100), value: topic.id }))),
      ),
  );

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const subcommand = interaction.options.getSubcommand(true);

    if (subcommand === 'value') {
      const query = interaction.options.getString('item', true);
      const item = findItem(query);
      if (!item) {
        await respond(interaction, { content: notFound(query), ephemeral: true });
        return;
      }
      const embed = new EmbedBuilder()
        .setColor(AOTR_COLOR)
        .setTitle(`💰 ${item.name}`)
        .setDescription(describeItem(item))
        .setFooter({ text: `${AOTR_META.game} · values snapshot ${AOTR_META.valuesUpdated}` });
      await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    if (subcommand === 'trade') {
      const offerText = interaction.options.getString('offer', true);
      const wantText = interaction.options.getString('want') || '';
      const trade = calculateTrade(offerText, wantText);

      const description = [
        `**You give**${trade.offer.lines.length ? '' : ' — nothing priced'}`,
        ...(trade.offer.lines.length ? trade.offer.lines : ['_No prices found._']),
        `**Total:** ${formatKeys(trade.offer.total)}`,
        moreLine(trade.offer),
        trade.offer.unknown.length ? `-# Not priced: ${trade.offer.unknown.join(', ')}` : null,
        '',
        `**You get**${trade.want.lines.length ? '' : ' — nothing priced'}`,
        ...(trade.want.lines.length ? trade.want.lines : ['_Nothing entered._']),
        `**Total:** ${formatKeys(trade.want.total)}`,
        moreLine(trade.want),
        trade.want.unknown.length ? `-# Not priced: ${trade.want.unknown.join(', ')}` : null,
      ]
        .filter((line) => line !== null)
        .join('\n');

      const embed = new EmbedBuilder()
        .setColor(AOTR_COLOR)
        .setTitle('🤝 Trade check')
        .setDescription(description.slice(0, 4096))
        .addFields({
          name: 'Verdict',
          value: trade.want.total > 0 || trade.offer.total > 0
            ? tradeVerdict(trade)
            : 'Add at least one item the bot recognises.',
        })
        .setFooter({
          text: `Values are estimates · trade tax is charged separately · ${AOTR_META.valuesUpdated}`,
        });

      await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    if (subcommand === 'top') {
      const category = interaction.options.getString('category') || 'all';
      const filters = {
        cosmetic: ['Cosmetic', 'Crate'],
        family: ['Family'],
        perk: ['Perk'],
        artifact: ['Artifact'],
        serum: ['Serum'],
      };
      const items = topItems(20, filters[category] || null);
      const embed = new EmbedBuilder()
        .setColor(AOTR_COLOR)
        .setTitle('💰 Most valuable AOTR items')
        .setDescription(
          items
            .map(
              (item, index) =>
                `**${index + 1}.** ${rarityIcon(item.rarity)} **${item.name}** — ${formatKeys(item.value)}${item.demand ? ` · demand ${item.demand}/10` : ''}`,
            )
            .join('\n') || 'No priced items in that category yet.',
        )
        .setFooter({ text: `${AOTR_META.game} · values snapshot ${AOTR_META.valuesUpdated}` });
      await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    if (subcommand === 'search') {
      const query = interaction.options.getString('query', true);
      const matches = searchItems(query, 10);
      if (!matches.length) {
        await respond(interaction, { content: `No AOTR item matched **${query}**.`, ephemeral: true });
        return;
      }
      const embed = new EmbedBuilder()
        .setColor(AOTR_COLOR)
        .setTitle(`🔎 Results for “${query.slice(0, 60)}”`)
        .setDescription(
          matches
            .map(
              (item) =>
                `${rarityIcon(item.rarity)} **${item.name}** — ${item.category} · ${formatKeys(item.value)}`,
            )
            .join('\n'),
        )
        .setFooter({ text: 'Use /aotr value <name> for the full card' });
      await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    if (subcommand === 'guide') {
      const topic = interaction.options.getString('topic', true);
      const embed = topicEmbed(topic);
      if (!embed) {
        await respond(interaction, { content: 'That guide is not available.', ephemeral: true });
        return;
      }
      await respond(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
    }
  });
}
