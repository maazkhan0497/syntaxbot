import { slash, safeExecute, respondError } from './util.js';
import { itemName } from '../lib/rpg-catalog.js';
import { craftCreate, craftRecipes, craftMaterials } from '../lib/rpg-expansion.js';
import { RECIPES } from '../lib/rpg-expansion-data.js';

export const data = slash('craft', 'Craft items from the materials you collect')
  .addSubcommand((sub) => sub
    .setName('create')
    .setDescription('Craft one item from a recipe')
    .addStringOption((option) => option
      .setName('recipe')
      .setDescription('Recipe to craft')
      .setRequired(true)
      .setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName('recipes').setDescription('List every crafting recipe'))
  .addSubcommand((sub) => sub.setName('materials').setDescription('List the crafting materials you own'));

export async function autocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'recipe') {
    await interaction.respond([]).catch(() => {});
    return;
  }
  const query = String(focused.value || '').toLowerCase();
  const choices = Object.values(RECIPES)
    .map((recipe) => ({ name: itemName(recipe.key).slice(0, 100), value: recipe.key }))
    .filter((choice) => !query || choice.name.toLowerCase().includes(query) || choice.value.toLowerCase().includes(query))
    .slice(0, 25);
  await interaction.respond(choices).catch(() => {});
}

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
