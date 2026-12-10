import { slash, safeExecute, respondError } from './util.js';
import { PETS } from '../lib/rpg-expansion-data.js';
import { petView, petAdopt, petFeed, petTrain, petEquip, petCollection, petEvolve } from '../lib/rpg-expansion-world.js';
import { petPowerView } from '../lib/rpg-pvp.js';

const adoptable = Object.values(PETS).filter((pet) => pet.cost > 0).map((pet) => ({ name: pet.label, value: pet.key }));

export const data = slash('pet', 'Adopt, feed, train and evolve a Titan pet')
  .addSubcommand((sub) => sub.setName('view').setDescription('Show your pets'))
  .addSubcommand((sub) => sub
    .setName('adopt')
    .setDescription('Adopt a pet')
    .addStringOption((option) => option.setName('pet').setDescription('Pet').setRequired(true).addChoices(...adoptable)))
  .addSubcommand((sub) => sub
    .setName('feed')
    .setDescription('Feed a pet for 100 Shards')
    .addIntegerOption((option) => option.setName('pet_id').setDescription('Pet ID from /pet view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('train')
    .setDescription('Train a pet (hourly)')
    .addIntegerOption((option) => option.setName('pet_id').setDescription('Pet ID from /pet view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('equip')
    .setDescription('Make one pet your active companion')
    .addIntegerOption((option) => option.setName('pet_id').setDescription('Pet ID from /pet view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub.setName('collection').setDescription('Show your pet collection'))
  .addSubcommand((sub) => sub.setName('power').setDescription('Show the battle power of every pet you own'))
  .addSubcommand((sub) => sub
    .setName('evolve')
    .setDescription('Evolve a pet that reached level 10')
    .addIntegerOption((option) => option.setName('pet_id').setDescription('Pet ID from /pet view').setRequired(true).setMinValue(1)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    const handlers = {
      view: petView,
      adopt: petAdopt,
      feed: petFeed,
      train: petTrain,
      equip: petEquip,
      collection: petCollection,
      evolve: petEvolve,
      power: petPowerView,
    };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown pet subcommand.');
      return;
    }
    await handler(interaction);
  });
}
