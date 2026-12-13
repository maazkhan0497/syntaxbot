import { slash, safeExecute, respondError } from './util.js';
import { TITLES } from '../lib/rpg-expansion-data.js';
import {
  characterProfile, characterStats, characterSkills, characterUpgrade, characterPrestige,
  characterTitles, characterTitle, characterStreak, characterCollection, characterCodex,
  achievementList, achievementClaim, achievementProgress,
} from '../lib/rpg-expansion.js';
import { duelOpponent } from '../lib/rpg-pvp.js';

const titleChoices = [
  ...Object.values(TITLES).map((title) => ({ name: title.label, value: title.key })),
  { name: 'None', value: 'none' },
];

export const data = slash('character', 'Your Titan RPG character: stats, skills, titles and achievements')
  .addSubcommand((sub) => sub.setName('profile').setDescription('Show your character profile'))
  .addSubcommand((sub) => sub.setName('stats').setDescription('Show your character stats'))
  .addSubcommand((sub) => sub.setName('skills').setDescription('Show your character skills and points'))
  .addSubcommand((sub) => sub
    .setName('upgrade')
    .setDescription('Spend a skill point on one skill')
    .addStringOption((option) => option
      .setName('skill')
      .setDescription('Skill to raise')
      .setRequired(true)
      .addChoices(
        { name: 'Strength', value: 'strength' },
        { name: 'Agility', value: 'agility' },
        { name: 'Defense', value: 'defense' },
        { name: 'Luck', value: 'luck' },
      )))
  .addSubcommand((sub) => sub.setName('prestige').setDescription('Prestige at level 50 and start again'))
  .addSubcommand((sub) => sub.setName('titles').setDescription('Show every title and your progress'))
  .addSubcommand((sub) => sub
    .setName('title')
    .setDescription('Equip one title you have unlocked')
    .addStringOption((option) => option.setName('title').setDescription('Title').setRequired(true).addChoices(...titleChoices)))
  .addSubcommand((sub) => sub.setName('streak').setDescription('Show your daily streak'))
  .addSubcommand((sub) => sub.setName('collection').setDescription('Show your gear, cards, pets and titans'))
  .addSubcommand((sub) => sub.setName('codex').setDescription('Show discovered titans, bosses and pets'))
  .addSubcommand((sub) => sub
    .setName('duel')
    .setDescription('Fight a member, yourself, a bot or a practice dummy')
    .addUserOption((option) => option.setName('opponent').setDescription('Member to duel. Leave empty or pick yourself or a bot for practice'))
    .addStringOption((option) => option
      .setName('dummy')
      .setDescription('Practice dummy (or the bot target) to fight')
      .addChoices(
        { name: 'Straw dummy · power 60', value: 'straw' },
        { name: 'Wooden dummy · power 250', value: 'wood' },
        { name: 'Iron dummy · power 800', value: 'iron' },
        { name: 'Titan dummy · power 2,000', value: 'titan' },
      ))
    .addIntegerOption((option) => option
      .setName('wager')
      .setDescription('Shards the loser pays the winner (max 5,000). Members only, no practice')
      .setMinValue(0)
      .setMaxValue(5000)))
  .addSubcommandGroup((group) => group
    .setName('achievement')
    .setDescription('Achievements: list, claim and progress')
    .addSubcommand((sub) => sub.setName('list').setDescription('List every achievement'))
    .addSubcommand((sub) => sub.setName('claim').setDescription('Claim one unlocked achievement reward'))
    .addSubcommand((sub) => sub.setName('progress').setDescription('Show achievement progress')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    if (group === 'achievement') {
      const handlers = { list: achievementList, claim: achievementClaim, progress: achievementProgress };
      const handler = handlers[sub];
      if (!handler) {
        await respondError(interaction, 'Unknown achievement subcommand.');
        return;
      }
      await handler(interaction);
      return;
    }
    const handlers = {
      profile: characterProfile,
      stats: characterStats,
      skills: characterSkills,
      upgrade: characterUpgrade,
      prestige: characterPrestige,
      titles: characterTitles,
      title: characterTitle,
      streak: characterStreak,
      collection: characterCollection,
      codex: characterCodex,
      duel: duelOpponent,
    };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown character subcommand.');
      return;
    }
    await handler(interaction);
  });
}
