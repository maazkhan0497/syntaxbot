import { slash, safeExecute, respondError } from './util.js';
import { RECIPES } from '../lib/rpg-expansion-data.js';
import { itemName } from '../lib/rpg-catalog.js';
import { craftCreate, craftRecipes, craftMaterials } from '../lib/rpg-expansion.js';

const recipeChoices = Object.keys(RECIPES).map((key) => ({ name: itemName(key), value: key }));

export const data = slash('craft', 'Craft items from the materials you collect')
  .addSubcommand((sub) => sub
    .setName('create')
    .setDescription('Craft one item from a recipe')
    .addStringOption((option) => option.setName('recipe').setDescription('Recipe').setRequired(true).addChoices(...recipeChoices)))
  .addSubcommand((sub) => sub.setName('recipes').setDescription('List every crafting recipe'))
  .addSubcommand((sub) => sub.setName('materials').setDescription('List the crafting materials you own'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    const handlers = { create: craftCreate, recipes: craftRecipes, materials: craftMaterials };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown craft subcommand.');
      return;
    }
    await handler(interaction);
  });
}
