import { slash, safeExecute, respondError } from './util.js';
import { PROFESSIONS } from '../lib/rpg-expansion-data.js';
import {
  jobView, jobApply, jobQuit, jobInfo, jobPromote, jobLeaderboard, jobSkills, jobTrain, jobContract,
} from '../lib/rpg-expansion.js';

const professionChoices = Object.entries(PROFESSIONS).map(([key, profession]) => ({ name: profession.label, value: key }));

export const data = slash('job', 'Professions, job levels, training and contracts')
  .addSubcommand((sub) => sub.setName('view').setDescription('View every available profession'))
  .addSubcommand((sub) => sub
    .setName('apply')
    .setDescription('Apply for a profession')
    .addStringOption((option) => option.setName('profession').setDescription('Profession').setRequired(true).addChoices(...professionChoices)))
  .addSubcommand((sub) => sub.setName('quit').setDescription('Leave your current profession'))
  .addSubcommand((sub) => sub.setName('info').setDescription('View your profession details'))
  .addSubcommand((sub) => sub.setName('promote').setDescription('Claim a promotion and your salary'))
  .addSubcommand((sub) => sub.setName('leaderboard').setDescription('Top workers in this server'))
  .addSubcommand((sub) => sub.setName('skills').setDescription('View your professional skills'))
  .addSubcommand((sub) => sub.setName('train').setDescription('Train your profession for 100 Shards'))
  .addSubcommand((sub) => sub.setName('contract').setDescription('Accept a contract for Shards and job XP'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    const handlers = {
      view: jobView,
      apply: jobApply,
      quit: jobQuit,
      info: jobInfo,
      promote: jobPromote,
      leaderboard: jobLeaderboard,
      skills: jobSkills,
      train: jobTrain,
      contract: jobContract,
    };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown job subcommand.');
      return;
    }
    await handler(interaction);
  });
}
