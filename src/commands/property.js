import { slash, safeExecute, respondError } from './util.js';
import { PROPERTY_CATEGORIES } from '../lib/rpg-expansion-data.js';
import { propertyView, propertyList, propertyBuy, propertyUpgrade, propertyCollect, propertySell } from '../lib/rpg-expansion-world.js';

const categoryChoices = PROPERTY_CATEGORIES.map((category) => ({ name: category, value: category }));

export const data = slash('property', 'Buy, upgrade and earn income from property')
  .addSubcommand((sub) => sub.setName('view').setDescription('Show the property you own'))
  .addSubcommand((sub) => sub
    .setName('list')
    .setDescription('List property for sale')
    .addStringOption((option) => option.setName('category').setDescription('Property type').addChoices(...categoryChoices)))
  .addSubcommand((sub) => sub
    .setName('buy')
    .setDescription('Buy a property')
    .addStringOption((option) => option.setName('property').setDescription('Property key from /property list').setRequired(true)))
  .addSubcommand((sub) => sub
    .setName('upgrade')
    .setDescription('Upgrade one property (max level 5)')
    .addStringOption((option) => option.setName('property').setDescription('Property key from /property view').setRequired(true)))
  .addSubcommand((sub) => sub.setName('collect').setDescription('Collect daily property income'))
  .addSubcommand((sub) => sub
    .setName('sell')
    .setDescription('Sell a property for half its price')
    .addStringOption((option) => option.setName('property').setDescription('Property key from /property view').setRequired(true)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    const handlers = {
      view: propertyView,
      list: propertyList,
      buy: propertyBuy,
      upgrade: propertyUpgrade,
      collect: propertyCollect,
      sell: propertySell,
    };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown property subcommand.');
      return;
    }
    await handler(interaction);
  });
}
