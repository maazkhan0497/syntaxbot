/**
 * Titan RPG expansion, part one: jobs, quests, missions, character sheet,
 * achievements, crafting and gear operations.
 */
import { getDb } from './db.js';
import { isBotOwner } from './owners.js';
import { jobRankTitle, nextJobRank } from './rpg-job-ranks.js';
import { getRpgUser, getCooldown, setCooldown, listGear, listCollectibles, listInventory, getInventoryQuantity, addInventoryItem, consumeInventoryItem, getGear, setActiveBoost } from './rpg-db.js';
import { resolveItem, itemName, GEAR_KINDS } from './rpg-catalog.js';
import { formatShards, RPG } from './rpg-config.js';
import { PROFESSIONS, QUEST_TIERS, MISSIONS, RECIPES, EXPANSION_ACHIEVEMENTS, TITLES } from './rpg-expansion-data.js';
import { gearEmbed, showOverviewEmbed } from './rpg-actions.js';
import {
  now, dayKey, card, show, warn, parseJson, debit, pay, getShards, getCharacter, saveCharacter,
  statsFor, syncTitles, unlockAchievement, trackAction, shards, COLOR,
} from './rpg-expansion-core.js';

/* -------------------------------------------------------------------- jobs */

function getJob(guildId, userId) {
  return getDb().prepare('SELECT * FROM rpg_jobs WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId)) || null;
}

export async function jobView(interaction) {
  const lines = Object.values(PROFESSIONS).map((p) => `${p.emoji} **${p.label}** — ${p.bonus}`);
  await show(interaction, '🛠️ Professions', lines.join('\n'), [
    { name: 'Apply', value: '`/job apply profession:<name>`', inline: true },
    { name: 'Salaries', value: 'Claim promotions with `/job promote`', inline: true },
  ]);
}

export async function jobApply(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('profession');
  const meta = PROFESSIONS[key];
  if (!meta) return warn(interaction, 'That profession does not exist.');
  if (getJob(guildId, userId)) return warn(interaction, 'Leave your current profession first with `/job quit`.');
  getDb().prepare('INSERT INTO rpg_jobs (guild_id, user_id, profession, level, xp, contracts, joined_at, last_promote) VALUES (?,?,?,1,0,0,?,0)')
    .run(String(guildId), String(userId), key, now());
  unlockAchievement(guildId, userId, 'first_job');
  const streak = trackAction(guildId, userId);
  await show(interaction, `${meta.emoji} Profession joined`, `You are now a **${meta.label}**.\nBonus: ${meta.bonus}\nStreak: **${streak}** day(s).`, [], COLOR.good);
}

export async function jobQuit(interaction) {
  const job = getJob(interaction.guildId, interaction.user.id);
  if (!job) return warn(interaction, 'You do not have a profession.');
  getDb().prepare('DELETE FROM rpg_jobs WHERE guild_id=? AND user_id=?').run(String(interaction.guildId), String(interaction.user.id));
  await show(interaction, '👋 Profession left', `You left **${PROFESSIONS[job.profession]?.label || job.profession}**.`, [], COLOR.bad);
}

export async function jobInfo(interaction) {
  const job = getJob(interaction.guildId, interaction.user.id);
  if (!job) return warn(interaction, 'You do not have a profession. Use `/job apply`.');
  const meta = PROFESSIONS[job.profession] || { label: job.profession, emoji: '🛠️', bonus: '—', pay: 0 };
  const needed = job.level * 100;
  const next = nextJobRank(job.level);
  await show(interaction, `${meta.emoji} ${meta.label}`, [
    `Position: **${jobRankTitle(job.level, meta.label)}**`,
    `Level **${job.level}** · XP **${job.xp}/${needed}**`,
    `Contracts completed: **${job.contracts}**`,
    `Bonus: ${meta.bonus}`,
  ].join('\n'), [
    { name: 'Salary', value: shards(meta.pay * job.level), inline: true },
    { name: 'Next position', value: next ? `${next.emoji} ${next.label} at level ${next.minLevel}` : 'Top position reached', inline: true },
    { name: 'Next promotion', value: `${Math.max(0, needed - job.xp)} XP`, inline: true },
  ]);
}

export async function jobPromote(interaction) {
  const job = getJob(interaction.guildId, interaction.user.id);
  if (!job) return warn(interaction, 'You do not have a profession.');
  const owner = isBotOwner(interaction.user.id);
  const needed = job.level * 100;
  if (!owner && job.xp < needed) return warn(interaction, `You need **${needed - job.xp}** more job XP. Train with \`/job train\`.`);
  const meta = PROFESSIONS[job.profession];
  const salary = meta.pay * job.level;
  if (owner) {
    // Bot owner: no XP cost and no wait between promotions.
    getDb().prepare('UPDATE rpg_jobs SET level=level+1, last_promote=? WHERE guild_id=? AND user_id=?')
      .run(now(), String(interaction.guildId), String(interaction.user.id));
  } else {
    getDb().prepare('UPDATE rpg_jobs SET level=level+1, xp=xp-?, last_promote=? WHERE guild_id=? AND user_id=?')
      .run(needed, now(), String(interaction.guildId), String(interaction.user.id));
  }
  pay(interaction.guildId, interaction.user.id, salary, 'job_salary');
  trackAction(interaction.guildId, interaction.user.id);
  const newLevel = job.level + 1;
  const position = jobRankTitle(newLevel, meta.label);
  const next = nextJobRank(newLevel);
  const nextLine = next
    ? `\nNext position: **${next.emoji} ${next.label}** at level ${next.minLevel}.`
    : '\nYou reached the top position.';
  const ownerLine = owner ? '\nBot owner: no XP cost and no cooldown.' : '';
  await show(interaction, '📈 Promotion', `You reached **${position}** (level ${newLevel}) and earned ${shards(salary)}.${nextLine}${ownerLine}`, [], COLOR.good);
}

export async function jobLeaderboard(interaction) {
  const rows = getDb().prepare(
    `SELECT user_id, profession, level, xp FROM rpg_jobs WHERE guild_id=? ORDER BY level DESC, xp DESC LIMIT 10`,
  ).all(String(interaction.guildId));
  const lines = rows.length
    ? rows.map((row, index) => `**${index + 1}.** <@${row.user_id}> — ${PROFESSIONS[row.profession]?.label || row.profession} level ${row.level} (${row.xp} XP)`)
    : ['No professions yet. Be the first with `/job apply`.'];
  await show(interaction, '🏆 Top workers', lines.join('\n'));
}

export async function jobSkills(interaction) {
  const job = getJob(interaction.guildId, interaction.user.id);
  if (!job) return warn(interaction, 'You do not have a profession.');
  const meta = PROFESSIONS[job.profession];
  const lines = [
    `${meta.emoji} **${meta.label}**`,
    meta.bonus,
    '',
    `Level **${job.level}** unlocks:`,
    ...Array.from({ length: Math.min(5, job.level) }, (_, index) => `• Tier ${index + 1}: +${(index + 1) * 5}% profession efficiency`),
  ];
  await show(interaction, '📚 Profession skills', lines.join('\n'));
}

export async function jobTrain(interaction) {
  const job = getJob(interaction.guildId, interaction.user.id);
  if (!job) return warn(interaction, 'You do not have a profession.');
  const cost = 100;
  if (getShards(interaction.guildId, interaction.user.id) < cost) return warn(interaction, `Training costs ${shards(cost)}.`);
  debit(interaction.guildId, interaction.user.id, cost);
  getDb().prepare('UPDATE rpg_jobs SET xp = xp + 30 WHERE guild_id=? AND user_id=?').run(String(interaction.guildId), String(interaction.user.id));
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '🏋️ Training complete', `You gained **30 job XP** for ${shards(cost)}.`, [], COLOR.good);
}

export async function jobContract(interaction) {
  const job = getJob(interaction.guildId, interaction.user.id);
  if (!job) return warn(interaction, 'You do not have a profession.');
  const cooldown = getCooldown(interaction.guildId, interaction.user.id, 'job_contract');
  if (cooldown && cooldown.ready_at > now()) {
    return warn(interaction, `Your next contract is ready <t:${cooldown.ready_at}:R>.`);
  }
  const meta = PROFESSIONS[job.profession];
  const reward = meta.pay * job.level;
  setCooldown(interaction.guildId, interaction.user.id, 'job_contract', 4 * 3600);
  getDb().prepare('UPDATE rpg_jobs SET contracts = contracts + 1, xp = xp + 20 WHERE guild_id=? AND user_id=?')
    .run(String(interaction.guildId), String(interaction.user.id));
  pay(interaction.guildId, interaction.user.id, reward, 'job_contract');
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '📜 Contract complete', `You earned ${shards(reward)} and **20 job XP**. Next contract in 4 hours.`, [], COLOR.good);
}

/* ------------------------------------------------------------------ quests */

function latestQuest(guildId, userId, tier) {
  return getDb().prepare(
    'SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND quest_key=? ORDER BY id DESC LIMIT 1',
  ).get(String(guildId), String(userId), tier) || null;
}

async function assignQuest(interaction, tier) {
  const meta = QUEST_TIERS[tier];
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const latest = latestQuest(guildId, userId, tier);
  if (latest && latest.status === 'active') {
    return show(interaction, `${meta.emoji} ${meta.label}`, `Already active: **${latest.progress}/${latest.target}** actions.`, [], COLOR.info);
  }
  if (latest && latest.status === 'claimed' && now() - latest.completed_at < meta.hours * 3600) {
    return warn(interaction, `Your next ${meta.label.toLowerCase()} is ready <t:${latest.completed_at + meta.hours * 3600}:R>.`);
  }
  getDb().prepare('INSERT INTO rpg_quests (guild_id, user_id, quest_key, status, progress, target, created_at) VALUES (?,?,?,?,0,?,?)')
    .run(String(guildId), String(userId), tier, 'active', meta.target, now());
  trackAction(guildId, userId, 1);
  await show(interaction, `${meta.emoji} ${meta.label} accepted`, [
    `Do **${meta.target}** RPG actions before it expires.`,
    `Reward: ${shards(meta.reward)}`,
    `Use \`/quest progress\` to see progress and \`/quest claim\` to collect.`,
  ].join('\n'), [], COLOR.good);
}

export const questDaily = (interaction) => assignQuest(interaction, 'daily');
export const questWeekly = (interaction) => assignQuest(interaction, 'weekly');
export const questSpecial = (interaction) => assignQuest(interaction, 'special');

export async function questProgress(interaction) {
  const rows = getDb().prepare("SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND status='active' ORDER BY id").all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `${QUEST_TIERS[row.quest_key]?.emoji || '📜'} **${QUEST_TIERS[row.quest_key]?.label || row.quest_key}** — ${row.progress}/${row.target} (reward ${formatShards(QUEST_TIERS[row.quest_key]?.reward || 0)})`)
    : ['No active quests. Start one with `/quest daily`, `/quest weekly` or `/quest special`.'];
  await show(interaction, '📜 Quest progress', lines.join('\n'));
}

export async function questClaim(interaction) {
  const row = getDb().prepare("SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND status='active' AND progress>=target ORDER BY id LIMIT 1")
    .get(String(interaction.guildId), String(interaction.user.id));
  if (!row) return warn(interaction, 'No finished quest to claim.');
  const meta = QUEST_TIERS[row.quest_key] || { reward: 100, label: row.quest_key };
  getDb().prepare("UPDATE rpg_quests SET status='claimed', completed_at=? WHERE id=?").run(now(), row.id);
  pay(interaction.guildId, interaction.user.id, meta.reward, 'quest');
  unlockAchievement(interaction.guildId, interaction.user.id, 'first_quest');
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '✅ Quest claimed', `You earned ${shards(meta.reward)} from **${meta.label}**.`, [], COLOR.good);
}

export async function questHistory(interaction) {
  const rows = getDb().prepare("SELECT * FROM rpg_quests WHERE guild_id=? AND user_id=? AND status='claimed' ORDER BY completed_at DESC LIMIT 10")
    .all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `• ${QUEST_TIERS[row.quest_key]?.label || row.quest_key} — <t:${row.completed_at}:d>`)
    : ['No claimed quests yet.'];
  await show(interaction, '🗂️ Quest history', lines.join('\n'));
}

/* ---------------------------------------------------------------- missions */

export async function missionList(interaction) {
  const active = getDb().prepare("SELECT mission_key, COUNT(*) AS n FROM rpg_missions WHERE guild_id=? AND user_id=? AND status='active' GROUP BY mission_key")
    .all(String(interaction.guildId), String(interaction.user.id));
  const activeMap = new Map(active.map((row) => [row.mission_key, row.n]));
  const lines = Object.values(MISSIONS).map((mission) => {
    const owned = activeMap.get(mission.key) ? ' · **active**' : '';
    return `${mission.emoji} **${mission.label}** — ${mission.target} actions · ${formatShards(mission.reward)}${owned}`;
  });
  await show(interaction, '🎯 Missions', lines.join('\n'), [{ name: 'Accept', value: '`/quest mission accept mission:<name>`', inline: true }]);
}

export async function missionAccept(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('mission');
  const meta = MISSIONS[key];
  if (!meta) return warn(interaction, 'That mission does not exist.');
  const existing = getDb().prepare("SELECT 1 FROM rpg_missions WHERE guild_id=? AND user_id=? AND mission_key=? AND status='active'")
    .get(String(guildId), String(userId), key);
  if (existing) return warn(interaction, 'You already have that mission active.');
  getDb().prepare('INSERT INTO rpg_missions (guild_id, user_id, mission_key, status, progress, target, accepted_at) VALUES (?,?,?,?,0,?,?)')
    .run(String(guildId), String(userId), key, 'active', meta.target, now());
  trackAction(guildId, userId);
  await show(interaction, `${meta.emoji} Mission accepted`, `**${meta.label}** — reach **${meta.target}** actions for ${shards(meta.reward)}.`, [], COLOR.good);
}

export async function missionAbandon(interaction) {
  const key = interaction.options.getString('mission');
  const res = getDb().prepare("UPDATE rpg_missions SET status='abandoned', completed_at=? WHERE guild_id=? AND user_id=? AND mission_key=? AND status='active'")
    .run(now(), String(interaction.guildId), String(interaction.user.id), key);
  if (!res.changes) return warn(interaction, 'You do not have that mission active.');
  await show(interaction, '🚪 Mission abandoned', `You dropped **${MISSIONS[key]?.label || key}**.`, [], COLOR.bad);
}

export async function missionProgress(interaction) {
  const rows = getDb().prepare("SELECT * FROM rpg_missions WHERE guild_id=? AND user_id=? AND status='active' ORDER BY id").all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `${MISSIONS[row.mission_key]?.emoji || '🎯'} **${MISSIONS[row.mission_key]?.label || row.mission_key}** — ${row.progress}/${row.target}`)
    : ['No active missions. Browse with `/quest mission list`.'];
  await show(interaction, '🎯 Mission progress', lines.join('\n'));
}

export async function missionHistory(interaction) {
  const rows = getDb().prepare("SELECT * FROM rpg_missions WHERE guild_id=? AND user_id=? AND status!='active' ORDER BY completed_at DESC LIMIT 10")
    .all(String(interaction.guildId), String(interaction.user.id));
  const lines = rows.length
    ? rows.map((row) => `• ${MISSIONS[row.mission_key]?.label || row.mission_key} — ${row.status}`)
    : ['No mission history yet.'];
  await show(interaction, '🗂️ Mission history', lines.join('\n'));
}

/* --------------------------------------------------------------- character */

export async function characterProfile(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const user = getRpgUser(guildId, userId);
  const character = getCharacter(guildId, userId);
  const job = getJob(guildId, userId);
  const prestige = getDb().prepare('SELECT level FROM rpg_prestige WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  await show(interaction, '👤 Character profile', [
    `<@${userId}>`,
    `Level **${user.level}** · XP **${user.xp}**`,
    `Balance: ${formatShards(user.balance)}`,
    `Title: **${character.active_title ? TITLES[character.active_title]?.label || character.active_title : 'none'}**`,
    `Streak: **${character.streak}** day(s) · Actions: **${character.actions}**`,
    `Prestige: **${prestige?.level || 0}**`,
    `Profession: **${job ? PROFESSIONS[job.profession]?.label || job.profession : 'none'}**`,
  ].join('\n'));
}

export async function characterStats(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const stats = statsFor(guildId, userId);
  const gear = listGear(guildId, userId);
  const best = gear.reduce((max, row) => Math.max(max, row.class), 0);
  await show(interaction, '📊 Character stats', [
    `Level **${stats.level}** · Actions **${stats.actions}** · Streak **${stats.streak}**`,
    `Best gear class **${best}** across **${gear.length}** pieces`,
    `Titans discovered **${stats.titans}** · Bosses fought **${stats.bosses}**`,
    `Pets **${stats.pets}** · Prestige **${stats.prestige}**`,
  ].join('\n'));
}

export async function characterSkills(interaction) {
  const character = getCharacter(interaction.guildId, interaction.user.id);
  const skills = parseJson(character.skills, {});
  const lines = ['strength', 'agility', 'defense', 'luck'].map((key) => {
    const level = Number(skills[key] || 0);
    return `${key === 'strength' ? '💪' : key === 'agility' ? '🏃' : key === 'defense' ? '🛡️' : '🍀'} **${key}** — level ${level}/10`;
  });
  await show(interaction, '🧠 Character skills', lines.join('\n'), [
    { name: 'Skill points', value: `${character.skill_points}`, inline: true },
    { name: 'Spend', value: '`/character upgrade skill:<name>`', inline: true },
  ]);
}

export async function characterUpgrade(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const character = getCharacter(guildId, userId);
  const skill = interaction.options.getString('skill');
  if (!['strength', 'agility', 'defense', 'luck'].includes(skill)) return warn(interaction, 'Unknown skill.');
  if (character.skill_points < 1) return warn(interaction, 'You have no skill points. Keep playing to earn them.');
  const skills = parseJson(character.skills, {});
  const current = Number(skills[skill] || 0);
  if (current >= 10) return warn(interaction, `${skill} is already at level 10.`);
  skills[skill] = current + 1;
  saveCharacter(guildId, userId, { skills: JSON.stringify(skills), skill_points: character.skill_points - 1 });
  trackAction(guildId, userId);
  await show(interaction, '⬆️ Skill upgraded', `**${skill}** is now level **${skills[skill]}**.`, [], COLOR.good);
}

export async function characterPrestige(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const user = getRpgUser(guildId, userId);
  if (user.level < 50) return warn(interaction, `Prestige needs level 50. You are level ${user.level}.`);
  const row = getDb().prepare('SELECT level FROM rpg_prestige WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId));
  if (row) {
    getDb().prepare('UPDATE rpg_prestige SET level=level+1, prestige_at=? WHERE guild_id=? AND user_id=?').run(now(), String(guildId), String(userId));
  } else {
    getDb().prepare('INSERT INTO rpg_prestige (guild_id, user_id, level, prestige_at) VALUES (?,?,1,?)').run(String(guildId), String(userId), now());
  }
  getDb().prepare('UPDATE rpg_users SET level=1, xp=0 WHERE guild_id=? AND user_id=?').run(String(guildId), String(userId));
  trackAction(guildId, userId);
  await show(interaction, '✨ Prestige', `You are reborn at **prestige ${(row?.level || 0) + 1}**.\nLevel reset to 1. Your Shards and items are safe.`, [], COLOR.gold);
}

export async function characterTitles(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  syncTitles(guildId, userId);
  const character = getCharacter(guildId, userId);
  const owned = new Set(parseJson(character.titles, []));
  const lines = Object.values(TITLES).map((title) => `${owned.has(title.key) ? '✅' : '🔒'} **${title.label}** — ${title.requirement}`);
  await show(interaction, '🎖️ Titles', lines.join('\n'), [
    { name: 'Equip a title', value: '`/character title title:<name>`', inline: true },
    { name: 'Active title', value: character.active_title ? TITLES[character.active_title]?.label || character.active_title : 'none', inline: true },
  ]);
}

export async function characterTitle(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  syncTitles(guildId, userId);
  const character = getCharacter(guildId, userId);
  const owned = new Set(parseJson(character.titles, []));
  const key = interaction.options.getString('title');
  if (key !== 'none' && !owned.has(key)) return warn(interaction, 'You have not unlocked that title yet. See `/character titles`.');
  saveCharacter(guildId, userId, { active_title: key === 'none' ? null : key });
  await show(interaction, '🎖️ Title set', key === 'none' ? 'Your title is now hidden.' : `Your title is now **${TITLES[key]?.label || key}**.`, [], COLOR.good);
}

export async function characterStreak(interaction) {
  const character = getCharacter(interaction.guildId, interaction.user.id);
  const today = dayKey();
  const active = character.last_streak_day === today;
  await show(interaction, '🔥 Daily streak', [
    `Current streak: **${character.streak}** day(s)`,
    active ? 'Today is already counted.' : 'Use any RPG command today to keep the streak alive.',
    'Each new day gives **1 skill point** and a small XP boost.',
  ].join('\n'));
}

export async function characterCollection(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const gear = listGear(guildId, userId);
  const collectibles = listCollectibles(guildId, userId);
  const inventory = listInventory(guildId, userId);
  const pets = getDb().prepare('SELECT COUNT(*) AS n FROM rpg_pets WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))?.n || 0;
  const titans = getDb().prepare('SELECT COUNT(*) AS n FROM rpg_titans WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId))?.n || 0;
  await show(interaction, '🎒 Collection', [
    `⚔️ Gear pieces: **${gear.length}**`,
    `🎭 Collectible cards: **${collectibles.length}**`,
    `📦 Inventory stacks: **${inventory.length}**`,
    `🐾 Pets: **${pets}**`,
    `🩸 Titans discovered: **${titans}**`,
    `📚 Crafting recipes: **${Object.keys(RECIPES).length}**`,
  ].join('\n'));
}

export async function characterCodex(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const titans = getDb().prepare('SELECT titan_key FROM rpg_titans WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId));
  const bosses = getDb().prepare('SELECT boss_key FROM rpg_boss_hits WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId));
  const pets = getDb().prepare('SELECT pet_key FROM rpg_pets WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId));
  const lines = [
    `**Titans** — ${titans.length ? titans.map((row) => row.titan_key).join(', ') : 'none discovered'}`,
    `**Bosses** — ${bosses.length ? bosses.map((row) => row.boss_key).join(', ') : 'none fought'}`,
    `**Pets** — ${pets.length ? pets.map((row) => row.pet_key).join(', ') : 'none adopted'}`,
  ];
  await show(interaction, '📖 Codex', lines.join('\n'));
}

/* ------------------------------------------------------------ achievements */

export async function achievementList(interaction) {
  const rows = getDb().prepare('SELECT achievement_key, claimed FROM rpg_achievements WHERE guild_id=? AND user_id=?').all(String(interaction.guildId), String(interaction.user.id));
  const owned = new Map(rows.map((row) => [row.achievement_key, row.claimed]));
  const lines = Object.values(EXPANSION_ACHIEVEMENTS).map((achievement) => {
    const state = owned.has(achievement.key) ? (owned.get(achievement.key) ? '💰 claimed' : '✅ unlocked') : `🔒 ${achievement.requirement}`;
    return `**${achievement.label}** — ${state} · ${formatShards(achievement.reward)}`;
  });
  await show(interaction, '🏅 Achievements', lines.join('\n'), [{ name: 'Claim', value: '`/character achievement claim`', inline: true }]);
}

export async function achievementClaim(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const row = getDb().prepare('SELECT achievement_key FROM rpg_achievements WHERE guild_id=? AND user_id=? AND claimed=0 LIMIT 1')
    .get(String(guildId), String(userId));
  if (!row) return warn(interaction, 'No achievement is ready to claim.');
  const meta = EXPANSION_ACHIEVEMENTS[row.achievement_key];
  getDb().prepare('UPDATE rpg_achievements SET claimed=1 WHERE guild_id=? AND user_id=? AND achievement_key=?')
    .run(String(guildId), String(userId), row.achievement_key);
  pay(guildId, userId, meta.reward, 'achievement');
  await show(interaction, '🏅 Achievement claimed', `**${meta.label}** paid ${shards(meta.reward)}.`, [], COLOR.good);
}

export async function achievementProgress(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const rows = getDb().prepare('SELECT achievement_key, claimed FROM rpg_achievements WHERE guild_id=? AND user_id=?').all(String(guildId), String(userId));
  const total = Object.keys(EXPANSION_ACHIEVEMENTS).length;
  await show(interaction, '📈 Achievement progress', [
    `Unlocked **${rows.length}/${total}** achievements.`,
    `Claimed **${rows.filter((row) => row.claimed).length}** rewards.`,
    `Unclaimed rewards: **${rows.filter((row) => !row.claimed).length}**`,
  ].join('\n'));
}

/* ---------------------------------------------------------------- crafting */

export async function craftRecipes(interaction) {
  const lines = Object.values(RECIPES).map((recipe) => {
    const materials = Object.entries(recipe.materials).map(([key, qty]) => `${qty}× ${itemName(key)}`).join(' + ');
    return `**${itemName(recipe.key)}** — ${materials} + ${formatShards(recipe.cost)}`;
  });
  await show(interaction, '📜 Crafting recipes', lines.join('\n'), [{ name: 'Craft', value: '`/craft create recipe:<item>`', inline: true }]);
}

export async function craftMaterials(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const needed = new Set(Object.values(RECIPES).flatMap((recipe) => Object.keys(recipe.materials)));
  const inventory = listInventory(guildId, userId).filter((row) => needed.has(row.item_key));
  const lines = inventory.length
    ? inventory.map((row) => `${itemName(row.item_key)} — **${row.quantity}**`)
    : ['You have no crafting materials. Buy packs from `/shop` or win them from rolls.'];
  await show(interaction, '🧪 Crafting materials', lines.join('\n'));
}

function materialSource(key) {
  if (key.startsWith('cigarettes:')) return 'buy from `/shop` (Cigarettes & lighters); fishing can drop a Marlboro pack';
  if (key.startsWith('cards:')) return 'buy from `/shop` (cards), roll with `/roll`, or trade via `/market`';
  if (key.startsWith('gear:')) return 'buy from `/shop` (RPG equipment) or roll with `/roll`';
  const item = resolveItem(key);
  if (item?.category) return `buy from \`/shop\` (${item.category})`;
  return 'buy from `/shop` or earn from commands';
}

export async function craftCreate(interaction) {
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const key = interaction.options.getString('recipe');
  const recipe = RECIPES[key];
  if (!recipe) return warn(interaction, 'That recipe does not exist.');
  const missing = [];
  for (const [material, quantity] of Object.entries(recipe.materials)) {
    const owned = getInventoryQuantity(guildId, userId, material);
    if (owned < quantity) {
      missing.push({ material, quantity, owned, need: quantity - owned });
    }
  }
  if (missing.length) {
    const lines = missing.map(({ material, quantity, owned, need }) =>
      `• **${need}× ${itemName(material)}** (you have ${owned}/${quantity}) — get it: ${materialSource(material)}`);
    return warn(interaction, `Missing materials:\n${lines.join('\n')}`);
  }
  if (getShards(guildId, userId) < recipe.cost) return warn(interaction, `Crafting costs ${shards(recipe.cost)}.`);
  debit(guildId, userId, recipe.cost);
  for (const [material, quantity] of Object.entries(recipe.materials)) {
    consumeInventoryItem(guildId, userId, material, quantity);
  }
  const craftedItem = resolveItem(recipe.key);
  if (craftedItem?.type === 'boost') {
    const multiplier = 1 + (Number(craftedItem.percent) || 0) / 100;
    setActiveBoost(guildId, userId, craftedItem.boostType === 'xp' ? 'xp' : 'gold', multiplier, Number(craftedItem.seconds) || 0);
  } else {
    addInventoryItem(guildId, userId, recipe.key, 1);
  }
  unlockAchievement(guildId, userId, 'first_craft');
  trackAction(guildId, userId);
  await show(interaction, '🛠️ Crafted', `You made **${itemName(recipe.key)}** for ${shards(recipe.cost)}.`, [], COLOR.good);
}

/* -------------------------------------------------------------------- gear */

const SLOT_CHOICES = Object.values(GEAR_KINDS).map((kind) => ({ name: kind.label, value: kind.key }));

export async function gearView(interaction) {
  const slot = interaction.options.getString('slot');
  if (!slot || slot === 'all') {
    await show(interaction, '⚔️ Equipment overview', showOverviewEmbed(interaction).data.description);
    return;
  }
  const embed = gearEmbed(interaction, slot);
  if (!embed) return warn(interaction, 'Unknown equipment slot.');
  await show(interaction, embed.data.title, embed.data.description || '—', embed.data.fields || []);
}

function ownedGear(interaction, gearId) {
  const gear = getGear(interaction.guildId, gearId);
  if (!gear || gear.user_id !== interaction.user.id) return null;
  return gear;
}

export async function gearEquip(interaction) {
  const gear = ownedGear(interaction, interaction.options.getInteger('gear_id'));
  if (!gear) return warn(interaction, 'That gear piece is not in your inventory.');
  getDb().prepare('UPDATE rpg_gear SET equipped=0 WHERE guild_id=? AND user_id=? AND kind=?')
    .run(String(interaction.guildId), String(interaction.user.id), gear.kind);
  getDb().prepare('UPDATE rpg_gear SET equipped=1 WHERE id=?').run(gear.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '✅ Equipped', `**${itemName(`gear:${gear.kind}:${gear.class}`)}** is now equipped.`, [], COLOR.good);
}

export async function gearUnequip(interaction) {
  const slot = interaction.options.getString('slot');
  const res = getDb().prepare('UPDATE rpg_gear SET equipped=0 WHERE guild_id=? AND user_id=? AND kind=? AND equipped=1')
    .run(String(interaction.guildId), String(interaction.user.id), slot);
  if (!res.changes) return warn(interaction, 'You have nothing equipped in that slot.');
  await show(interaction, '🧷 Unequipped', `Your **${GEAR_KINDS[slot]?.label || slot}** slot is now empty.`, [], COLOR.bad);
}

export async function gearUpgrade(interaction) {
  const gear = ownedGear(interaction, interaction.options.getInteger('gear_id'));
  if (!gear) return warn(interaction, 'That gear piece is not in your inventory.');
  if (gear.class >= RPG.maxClass) return warn(interaction, `Class ${RPG.maxClass} is the maximum.`);
  const cost = 300 * gear.class;
  if (getShards(interaction.guildId, interaction.user.id) < cost) return warn(interaction, `Upgrading costs ${shards(cost)}.`);
  debit(interaction.guildId, interaction.user.id, cost);
  getDb().prepare('UPDATE rpg_gear SET class=class+1 WHERE id=?').run(gear.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '⬆️ Gear upgraded', `Your **${itemName(`gear:${gear.kind}:${gear.class}`)}** is now class **${gear.class + 1}** for ${shards(cost)}.`, [], COLOR.good);
}

export async function gearRepair(interaction) {
  const gear = ownedGear(interaction, interaction.options.getInteger('gear_id'));
  if (!gear) return warn(interaction, 'That gear piece is not in your inventory.');
  if (gear.durability >= 100) return warn(interaction, 'That piece is already at full durability.');
  const cost = Math.max(50, (100 - gear.durability) * 3);
  if (getShards(interaction.guildId, interaction.user.id) < cost) return warn(interaction, `Repairing costs ${shards(cost)}.`);
  debit(interaction.guildId, interaction.user.id, cost);
  getDb().prepare('UPDATE rpg_gear SET durability=100 WHERE id=?').run(gear.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '🔧 Repaired', `Durability restored to **100** for ${shards(cost)}.`, [], COLOR.good);
}

export async function gearEnhance(interaction) {
  const gear = ownedGear(interaction, interaction.options.getInteger('gear_id'));
  if (!gear) return warn(interaction, 'That gear piece is not in your inventory.');
  const enhance = Number(gear.enhance || 0);
  if (enhance >= 5) return warn(interaction, 'That piece is fully enhanced (+5).');
  const cost = 500 * (enhance + 1);
  if (getShards(interaction.guildId, interaction.user.id) < cost) return warn(interaction, `Enhancing costs ${shards(cost)}.`);
  debit(interaction.guildId, interaction.user.id, cost);
  getDb().prepare('UPDATE rpg_gear SET enhance=enhance+1 WHERE id=?').run(gear.id);
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '✨ Enhanced', `**${itemName(`gear:${gear.kind}:${gear.class}`)}** is now **+${enhance + 1}** for ${shards(cost)}.`, [], COLOR.good);
}

export async function gearLoadout(interaction) {
  const gear = listGear(interaction.guildId, interaction.user.id);
  const lines = Object.values(GEAR_KINDS).map((kind) => {
    const equipped = gear.find((row) => row.kind === kind.key && row.equipped);
    return `${kind.emoji} **${kind.label}** — ${equipped ? `${itemName(`gear:${kind.key}:${equipped.class}`)} (+${equipped.enhance || 0}, durability ${equipped.durability})` : 'empty'}`;
  });
  await show(interaction, '🎽 Loadout', lines.join('\n'));
}

export async function gearSalvage(interaction) {
  const gear = ownedGear(interaction, interaction.options.getInteger('gear_id'));
  if (!gear) return warn(interaction, 'That gear piece is not in your inventory.');
  if (gear.equipped) return warn(interaction, 'Unequip that piece before salvaging it.');
  const value = Math.floor((resolveItem(`gear:${gear.kind}:${gear.class}`)?.price || 0) * RPG.bracketRate);
  const job = getJob(interaction.guildId, interaction.user.id);
  const payout = job?.profession === 'blacksmith' && job.level >= 5 ? Math.floor(value * 1.1) : value;
  getDb().prepare('DELETE FROM rpg_gear WHERE id=?').run(gear.id);
  pay(interaction.guildId, interaction.user.id, payout, 'salvage');
  trackAction(interaction.guildId, interaction.user.id);
  await show(interaction, '♻️ Salvaged', `You broke down the piece and received ${shards(payout)}.`, [], COLOR.good);
}

export { SLOT_CHOICES };
