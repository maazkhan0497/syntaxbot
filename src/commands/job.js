import { slash, safeExecute, respondError } from './util.js';
import { PROFESSIONS } from '../lib/rpg-expansion-data.js';
import {
  jobView, jobApply, jobQuit, jobInfo, jobPromote, jobLeaderboard, jobSkills, jobTrain, jobContract,
} from '../lib/rpg-expansion.js';
import {
  companyCreate, companyTemplates, companyList, companyInfo, companyJoin, companyLeave,
  companyHire, companyFire, companySalary, companyPosition, companyPay, companyPayroll, companyLeaderboard,
} from '../lib/rpg-companies.js';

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
  .addSubcommand((sub) => sub.setName('contract').setDescription('Accept a contract for Shards and job XP'))
  .addSubcommandGroup((group) => group
    .setName('company')
    .setDescription('Run a company: become CEO, hire workers and pay their salaries')
    .addSubcommand((sub) => sub
      .setName('create')
      .setDescription('Found a company and become its CEO (5,000 Shards)')
      .addStringOption((option) => option.setName('name').setDescription('Company name').setRequired(true).setMaxLength(40)))
    .addSubcommand((sub) => sub.setName('templates').setDescription('See company name ideas and what founding costs'))
    .addSubcommand((sub) => sub.setName('list').setDescription('List the companies in this server'))
    .addSubcommand((sub) => sub
      .setName('info')
      .setDescription('Show your company, or a named one')
      .addStringOption((option) => option.setName('name').setDescription('Company name (omit for yours)')))
    .addSubcommand((sub) => sub
      .setName('join')
      .setDescription('Take a job at a company')
      .addStringOption((option) => option.setName('company').setDescription('Company name').setRequired(true)))
    .addSubcommand((sub) => sub.setName('leave').setDescription('Leave your company job'))
    .addSubcommand((sub) => sub
      .setName('hire')
      .setDescription('CEO only: give a member a job and a salary')
      .addUserOption((option) => option.setName('member').setDescription('Member to hire').setRequired(true))
      .addIntegerOption((option) => option.setName('salary').setDescription('Salary per pay').setMinValue(1).setMaxValue(1_000_000))
      .addStringOption((option) => option.setName('item').setDescription('RPG item or role given on every pay (optional)'))
      .addStringOption((option) => option.setName('position').setDescription('Job position').addChoices(
        { name: 'Intern', value: 'intern' },
        { name: 'Worker', value: 'worker' },
        { name: 'Supervisor', value: 'supervisor' },
        { name: 'Manager', value: 'manager' },
        { name: 'Director', value: 'director' },
        { name: 'Executive', value: 'executive' },
      )))
    .addSubcommand((sub) => sub
      .setName('fire')
      .setDescription('CEO only: release a worker')
      .addUserOption((option) => option.setName('member').setDescription('Worker to release').setRequired(true)))
    .addSubcommand((sub) => sub
      .setName('salary')
      .setDescription('CEO only: change a worker\'s salary')
      .addUserOption((option) => option.setName('member').setDescription('Worker').setRequired(true))
      .addIntegerOption((option) => option.setName('amount').setDescription('New salary per pay').setRequired(true).setMinValue(1).setMaxValue(1_000_000))
      .addStringOption((option) => option.setName('item').setDescription('RPG item or role to add to each pay (use none to clear)')))
    .addSubcommand((sub) => sub
      .setName('position')
      .setDescription('CEO only: give a worker a position')
      .addUserOption((option) => option.setName('member').setDescription('Worker').setRequired(true))
      .addStringOption((option) => option.setName('position').setDescription('New position').setRequired(true).addChoices(
        { name: 'Intern', value: 'intern' },
        { name: 'Worker', value: 'worker' },
        { name: 'Supervisor', value: 'supervisor' },
        { name: 'Manager', value: 'manager' },
        { name: 'Director', value: 'director' },
        { name: 'Executive', value: 'executive' },
      )))
    .addSubcommand((sub) => sub
      .setName('pay')
      .setDescription('CEO only: pay a worker from your wallet')
      .addUserOption((option) => option.setName('member').setDescription('Worker to pay').setRequired(true))
      .addIntegerOption((option) => option.setName('amount').setDescription('Override the salary with a bonus or partial pay').setMinValue(1).setMaxValue(1_000_000))
      .addStringOption((option) => option.setName('item').setDescription('Also give this RPG item or role (optional)')))
    .addSubcommand((sub) => sub.setName('payroll').setDescription('CEO only: pay every worker their salary at once'))
    .addSubcommand((sub) => sub.setName('leaderboard').setDescription('Top companies by Shards paid to workers')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    if (group === 'company') {
      const handlers = {
        create: companyCreate,
        templates: companyTemplates,
        list: companyList,
        info: companyInfo,
        join: companyJoin,
        leave: companyLeave,
        hire: companyHire,
        fire: companyFire,
        salary: companySalary,
        position: companyPosition,
        pay: companyPay,
        payroll: companyPayroll,
        leaderboard: companyLeaderboard,
      };
      const handler = handlers[sub];
      if (!handler) {
        await respondError(interaction, 'Unknown company subcommand.');
        return;
      }
      await handler(interaction);
      return;
    }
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
