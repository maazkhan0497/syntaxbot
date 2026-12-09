import { slash, safeExecute, respondError } from './util.js';
import { ZONES, DUNGEONS, BOSSES, RAIDS } from '../lib/rpg-expansion-data.js';
import {
  expeditionMap, expeditionStart, expeditionClaim, expeditionHistory,
  dungeonList, dungeonEnter, dungeonProgress, dungeonRewards,
  bossList, bossInfo, bossAttack, bossRewards, bossLeaderboard,
  titanDiscover, titanBestiary, titanRelics, titanCollection,
  raidStatus, raidJoin, raidRewards,
} from '../lib/rpg-expansion-world.js';

const zoneChoices = Object.values(ZONES).map((zone) => ({ name: zone.label, value: zone.key }));
const dungeonChoices = Object.values(DUNGEONS).map((dungeon) => ({ name: dungeon.label, value: dungeon.key }));
const bossChoices = Object.values(BOSSES).map((boss) => ({ name: boss.label, value: boss.key }));
const raidChoices = Object.values(RAIDS).map((raid) => ({ name: raid.label, value: raid.key }));

export const data = slash('expedition', 'Expeditions, dungeons, world bosses, titans and raids')
  .addSubcommand((sub) => sub.setName('map').setDescription('Show the expedition map'))
  .addSubcommand((sub) => sub
    .setName('start')
    .setDescription('Start an expedition to a zone')
    .addStringOption((option) => option.setName('zone').setDescription('Zone').setRequired(true).addChoices(...zoneChoices)))
  .addSubcommand((sub) => sub.setName('claim').setDescription('Claim a finished expedition'))
  .addSubcommand((sub) => sub.setName('history').setDescription('Show your expedition history'))
  .addSubcommandGroup((group) => group
    .setName('dungeon')
    .setDescription('Dungeons: enter, advance and claim')
    .addSubcommand((sub) => sub.setName('list').setDescription('List every dungeon'))
    .addSubcommand((sub) => sub
      .setName('enter')
      .setDescription('Pay to enter a dungeon')
      .addStringOption((option) => option.setName('dungeon').setDescription('Dungeon').setRequired(true).addChoices(...dungeonChoices)))
    .addSubcommand((sub) => sub
      .setName('progress')
      .setDescription('Advance one stage, or show all progress')
      .addStringOption((option) => option.setName('dungeon').setDescription('Dungeon (omit to show all)').addChoices(...dungeonChoices)))
    .addSubcommand((sub) => sub.setName('rewards').setDescription('Claim a finished dungeon run')))
  .addSubcommandGroup((group) => group
    .setName('boss')
    .setDescription('World bosses: fight, track and claim')
    .addSubcommand((sub) => sub.setName('list').setDescription('List every world boss'))
    .addSubcommand((sub) => sub
      .setName('info')
      .setDescription('Show one boss and its health')
      .addStringOption((option) => option.setName('boss').setDescription('Boss').setRequired(true).addChoices(...bossChoices)))
    .addSubcommand((sub) => sub
      .setName('attack')
      .setDescription('Attack a world boss (60 second cooldown)')
      .addStringOption((option) => option.setName('boss').setDescription('Boss').setRequired(true).addChoices(...bossChoices)))
    .addSubcommand((sub) => sub.setName('rewards').setDescription('Claim your share of a defeated boss'))
    .addSubcommand((sub) => sub.setName('leaderboard').setDescription('Show the top boss damage')))
  .addSubcommandGroup((group) => group
    .setName('titan')
    .setDescription('Titan bestiary and relics')
    .addSubcommand((sub) => sub.setName('discover').setDescription('Search for a titan (250 Shards)'))
    .addSubcommand((sub) => sub.setName('bestiary').setDescription('Show every titan and your discoveries'))
    .addSubcommand((sub) => sub.setName('relics').setDescription('Show the titan relics you own'))
    .addSubcommand((sub) => sub.setName('collection').setDescription('Show your titan collection')))
  .addSubcommandGroup((group) => group
    .setName('raid')
    .setDescription('Raids: join and claim')
    .addSubcommand((sub) => sub.setName('status').setDescription('Show every raid and its progress'))
    .addSubcommand((sub) => sub
      .setName('join')
      .setDescription('Join a raid')
      .addStringOption((option) => option.setName('raid').setDescription('Raid').setRequired(true).addChoices(...raidChoices)))
    .addSubcommand((sub) => sub.setName('rewards').setDescription('Claim your raid reward')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    const groups = {
      dungeon: { list: dungeonList, enter: dungeonEnter, progress: dungeonProgress, rewards: dungeonRewards },
      boss: { list: bossList, info: bossInfo, attack: bossAttack, rewards: bossRewards, leaderboard: bossLeaderboard },
      titan: { discover: titanDiscover, bestiary: titanBestiary, relics: titanRelics, collection: titanCollection },
      raid: { status: raidStatus, join: raidJoin, rewards: raidRewards },
    };
    if (group) {
      const handler = groups[group]?.[sub];
      if (!handler) {
        await respondError(interaction, 'Unknown expedition subcommand.');
        return;
      }
      await handler(interaction);
      return;
    }
    const handlers = { map: expeditionMap, start: expeditionStart, claim: expeditionClaim, history: expeditionHistory };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown expedition subcommand.');
      return;
    }
    await handler(interaction);
  });
}
