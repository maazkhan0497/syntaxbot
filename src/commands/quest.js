import { slash, safeExecute, respondError } from './util.js';
import { MISSIONS } from '../lib/rpg-expansion-data.js';
import {
  questDaily, questWeekly, questSpecial, questProgress, questClaim, questHistory,
  missionList, missionAccept, missionAbandon, missionProgress, missionHistory,
} from '../lib/rpg-expansion.js';

const missionChoices = Object.values(MISSIONS).map((mission) => ({ name: mission.label, value: mission.key }));

export const data = slash('quest', 'Daily, weekly and special quests, plus missions')
  .addSubcommand((sub) => sub.setName('daily').setDescription('Start the daily quest'))
  .addSubcommand((sub) => sub.setName('weekly').setDescription('Start the weekly quest'))
  .addSubcommand((sub) => sub.setName('special').setDescription('Start the special quest'))
  .addSubcommand((sub) => sub.setName('progress').setDescription('Show your active quest progress'))
  .addSubcommand((sub) => sub.setName('claim').setDescription('Claim a finished quest reward'))
  .addSubcommand((sub) => sub.setName('history').setDescription('Show claimed quests'))
  .addSubcommandGroup((group) => group
    .setName('mission')
    .setDescription('Missions: accept, track and finish')
    .addSubcommand((sub) => sub.setName('list').setDescription('List every mission'))
    .addSubcommand((sub) => sub
      .setName('accept')
      .setDescription('Accept a mission')
      .addStringOption((option) => option.setName('mission').setDescription('Mission').setRequired(true).addChoices(...missionChoices)))
    .addSubcommand((sub) => sub
      .setName('abandon')
      .setDescription('Abandon an active mission')
      .addStringOption((option) => option.setName('mission').setDescription('Mission').setRequired(true).addChoices(...missionChoices)))
    .addSubcommand((sub) => sub.setName('progress').setDescription('Show your active mission progress'))
    .addSubcommand((sub) => sub.setName('history').setDescription('Show finished missions')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    if (group === 'mission') {
      const handlers = {
        list: missionList,
        accept: missionAccept,
        abandon: missionAbandon,
        progress: missionProgress,
        history: missionHistory,
      };
      const handler = handlers[sub];
      if (!handler) {
        await respondError(interaction, 'Unknown mission subcommand.');
        return;
      }
      await handler(interaction);
      return;
    }
    const handlers = {
      daily: questDaily,
      weekly: questWeekly,
      special: questSpecial,
      progress: questProgress,
      claim: questClaim,
      history: questHistory,
    };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown quest subcommand.');
      return;
    }
    await handler(interaction);
  });
}
