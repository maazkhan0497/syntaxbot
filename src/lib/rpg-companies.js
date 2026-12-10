/**
 * Companies for the Titan RPG.
 *
 * A member founds a company and becomes its CEO. The CEO hires workers, sets
 * each salary and pays them from their own wallet, so company pay moves Shards
 * between members instead of creating new ones. State lives in SQLite tables
 * rpg_companies and rpg_employees (schema v28).
 */
import { getDb } from './db.js';
import { transferBalance } from './rpg-db.js';
import {
  COMPANY_CREATE_COST,
  COMPANY_MAX_EMPLOYEES,
  COMPANY_DEFAULT_SALARY,
  COMPANY_MAX_SALARY,
  COMPANY_POSITIONS,
  COMPANY_TEMPLATES,
} from './rpg-expansion-data.js';
import { now, show, warn, debit, getShards, trackAction, shards, COLOR } from './rpg-expansion-core.js';

function guildOf(interaction) {
  return String(interaction.guildId);
}

function companyById(guildId, id) {
  return getDb().prepare('SELECT * FROM rpg_companies WHERE guild_id=? AND id=?').get(String(guildId), Number(id)) || null;
}

function companyByName(guildId, name) {
  return getDb()
    .prepare('SELECT * FROM rpg_companies WHERE guild_id=? AND name=? COLLATE NOCASE')
    .get(String(guildId), String(name).trim()) || null;
}

function companyOfCeo(guildId, userId) {
  return getDb().prepare('SELECT * FROM rpg_companies WHERE guild_id=? AND ceo_id=?').get(String(guildId), String(userId)) || null;
}

function employmentOf(guildId, userId) {
  return getDb().prepare('SELECT * FROM rpg_employees WHERE guild_id=? AND user_id=?').get(String(guildId), String(userId)) || null;
}

function employeesOf(guildId, companyId) {
  return getDb()
    .prepare('SELECT * FROM rpg_employees WHERE guild_id=? AND company_id=? ORDER BY salary DESC, joined_at ASC')
    .all(String(guildId), Number(companyId));
}

function employeeOf(guildId, companyId, userId) {
  return getDb()
    .prepare('SELECT * FROM rpg_employees WHERE guild_id=? AND company_id=? AND user_id=?')
    .get(String(guildId), Number(companyId), String(userId)) || null;
}

function myCompany(guildId, userId) {
  const ceo = companyOfCeo(guildId, userId);
  if (ceo) return { company: ceo, role: 'ceo' };
  const job = employmentOf(guildId, userId);
  if (job) return { company: companyById(guildId, job.company_id), role: 'worker', job };
  return { company: null, role: null };
}

function salaryValue(raw) {
  const value = Math.trunc(Number(raw) || 0);
  return Math.max(1, Math.min(COMPANY_MAX_SALARY, value));
}

function positionMeta(key) {
  return COMPANY_POSITIONS[key] || COMPANY_POSITIONS.worker;
}

export async function companyTemplates(interaction) {
  const lines = COMPANY_TEMPLATES.map((template) => `${template.emoji} **${template.name}** — ${template.perk}`);
  await show(interaction, '🏢 Company ideas', [
    'Name your company after one of these, or invent your own.',
    '',
    ...lines,
    '',
    `Starting a company costs ${shards(COMPANY_CREATE_COST)}.`,
  ].join('\n'), [{ name: 'Found one', value: '`/job company create name:<name>`', inline: true }]);
}

export async function companyCreate(interaction) {
  const guildId = guildOf(interaction);
  const userId = String(interaction.user.id);
  const name = (interaction.options.getString('name') || '').trim().slice(0, 40);
  if (name.length < 2) return warn(interaction, 'Give your company a name of at least 2 characters.');
  if (companyOfCeo(guildId, userId)) return warn(interaction, 'You already run a company. Use `/job company info`.');
  if (employmentOf(guildId, userId)) return warn(interaction, 'Leave your current job before you start a company.');
  if (companyByName(guildId, name)) return warn(interaction, 'A company already has that name.');
  if (getShards(guildId, userId) < COMPANY_CREATE_COST) {
    return warn(interaction, `Starting a company costs ${shards(COMPANY_CREATE_COST)}.`);
  }
  debit(guildId, userId, COMPANY_CREATE_COST);
  const template = COMPANY_TEMPLATES.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  getDb()
    .prepare('INSERT INTO rpg_companies (guild_id, name, ceo_id, perk, created_at) VALUES (?,?,?,?,?)')
    .run(guildId, name, userId, template ? template.perk : 'Founder', now());
  trackAction(guildId, userId);
  await show(interaction, '🏢 Company founded', [
    `You are now **CEO** of **${name}**.`,
    '',
    'Next steps:',
    '• `/job company hire member:@user salary:<amount>` — give someone a job.',
    '• `/job company pay member:@user` — pay their salary from your wallet.',
    '• `/job company payroll` — pay every worker at once.',
  ].join('\n'), [], COLOR.gold);
}

export async function companyList(interaction) {
  const guildId = guildOf(interaction);
  const rows = getDb().prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM rpg_employees e WHERE e.guild_id=c.guild_id AND e.company_id=c.id) AS workers
     FROM rpg_companies c WHERE c.guild_id=? ORDER BY workers DESC, c.created_at ASC LIMIT 15`,
  ).all(guildId);
  const lines = rows.length
    ? rows.map((row, index) => `**${index + 1}. ${row.name}** — CEO <@${row.ceo_id}> · ${row.workers} worker(s)`)
    : ['No companies yet. Found the first one with `/job company create`.'];
  await show(interaction, '🏢 Companies', lines.join('\n'), [{ name: 'Work for one', value: '`/job company join company:<name>`', inline: true }]);
}

export async function companyInfo(interaction) {
  const guildId = guildOf(interaction);
  const name = interaction.options.getString('name');
  let company = name ? companyByName(guildId, name) : null;
  if (!company && !name) {
    const mine = myCompany(guildId, String(interaction.user.id));
    company = mine.company;
  }
  if (!company) return warn(interaction, 'No company found. Browse with `/job company list`.');
  const workers = employeesOf(guildId, company.id);
  const totalPaid = workers.reduce((sum, row) => sum + Number(row.total_paid || 0), 0);
  const lines = [
    `CEO: <@${company.ceo_id}>`,
    `Workers: **${workers.length}/${COMPANY_MAX_EMPLOYEES}**`,
    `Total paid to workers: ${shards(totalPaid)}`,
    company.perk ? `Perk: ${company.perk}` : null,
    '',
    ...(workers.length
      ? workers.map((row) =>     `• <@${row.user_id}> — ${positionMeta(row.position).emoji} ${positionMeta(row.position).label} · ${shards(row.salary)}/pay · ${shards(row.total_paid)} earned`)
      : ['No workers yet.']),
  ].filter(Boolean);
  await show(interaction, `🏢 ${company.name}`, lines.join('\n'), [
    { name: 'Join', value: '`/job company join company:<name>`', inline: true },
    { name: 'Hire (CEO)', value: '`/job company hire member:@user salary:<amount>`', inline: true },
    { name: 'Position (CEO)', value: '`/job company position member:@user position:<name>`', inline: true },
  ]);
}

export async function companyJoin(interaction) {
  const guildId = guildOf(interaction);
  const userId = String(interaction.user.id);
  const company = companyByName(guildId, interaction.options.getString('company') || '');
  if (!company) return warn(interaction, 'No company has that name. See `/job company list`.');
  if (company.ceo_id === userId) return warn(interaction, 'You are the CEO of this company.');
  if (companyOfCeo(guildId, userId)) return warn(interaction, 'You run a company. A CEO cannot work for another.');
  if (employmentOf(guildId, userId)) return warn(interaction, 'Leave your current job first with `/job company leave`.');
  const count = employeesOf(guildId, company.id).length;
  if (count >= COMPANY_MAX_EMPLOYEES) return warn(interaction, `**${company.name}** has no free jobs right now.`);
  getDb()
    .prepare('INSERT INTO rpg_employees (guild_id, company_id, user_id, position, salary, total_paid, last_paid, joined_at) VALUES (?,?,?,?,?,0,0,?)')
    .run(guildId, company.id, userId, 'worker', COMPANY_DEFAULT_SALARY, now());
  trackAction(guildId, userId);
  await show(interaction, '🧑‍💼 Job taken', [
    `You now work for **${company.name}**.`,
    `Starting salary: ${shards(COMPANY_DEFAULT_SALARY)} per pay.`,
    `The CEO is <@${company.ceo_id}>.`,
  ].join('\n'), [], COLOR.good);
}

export async function companyLeave(interaction) {
  const guildId = guildOf(interaction);
  const userId = String(interaction.user.id);
  const job = employmentOf(guildId, userId);
  if (!job) return warn(interaction, 'You do not have a company job.');
  const company = companyById(guildId, job.company_id);
  getDb().prepare('DELETE FROM rpg_employees WHERE guild_id=? AND user_id=?').run(guildId, userId);
  await show(interaction, '🚪 Job left', `You stopped working for **${company?.name || 'the company'}**.`, [], COLOR.bad);
}

export async function companyHire(interaction) {
  const guildId = guildOf(interaction);
  const userId = String(interaction.user.id);
  const company = companyOfCeo(guildId, userId);
  if (!company) return warn(interaction, 'Only a CEO can hire. Found a company first with `/job company create`.');
  const target = interaction.options.getUser('member');
  if (!target || target.bot) return warn(interaction, 'Pick a member to hire.');
  if (target.id === userId) return warn(interaction, 'You cannot hire yourself.');
  if (companyOfCeo(guildId, target.id)) return warn(interaction, 'That member runs their own company.');
  if (employmentOf(guildId, target.id)) return warn(interaction, 'That member already has a job.');
  if (employeesOf(guildId, company.id).length >= COMPANY_MAX_EMPLOYEES) {
    return warn(interaction, `**${company.name}** already has ${COMPANY_MAX_EMPLOYEES} workers.`);
  }
  const salary = salaryValue(interaction.options.getInteger('salary') ?? COMPANY_DEFAULT_SALARY);
  const position = positionMeta(interaction.options.getString('position') || 'worker');
  getDb()
    .prepare('INSERT INTO rpg_employees (guild_id, company_id, user_id, position, salary, total_paid, last_paid, joined_at) VALUES (?,?,?,?,?,0,0,?)')
    .run(guildId, company.id, String(target.id), position.key, salary, now());
  await show(interaction, '📋 Worker hired', [
    `<@${target.id}> now works for **${company.name}** as **${position.emoji} ${position.label}**.`,
    `Salary: ${shards(salary)} per pay.`,
    `Pay them with \`/job company pay member:@${target.username}\`.`,
  ].join('\n'), [], COLOR.good);
}

export async function companyFire(interaction) {
  const guildId = guildOf(interaction);
  const company = companyOfCeo(guildId, String(interaction.user.id));
  if (!company) return warn(interaction, 'Only a CEO can fire a worker.');
  const target = interaction.options.getUser('member');
  if (!target) return warn(interaction, 'Pick the worker to release.');
  const row = employeeOf(guildId, company.id, target.id);
  if (!row) return warn(interaction, 'That member does not work for your company.');
  getDb().prepare('DELETE FROM rpg_employees WHERE guild_id=? AND user_id=?').run(guildId, String(target.id));
  await show(interaction, '📤 Worker released', `<@${target.id}> no longer works for **${company.name}**.`, [], COLOR.bad);
}

export async function companySalary(interaction) {
  const guildId = guildOf(interaction);
  const company = companyOfCeo(guildId, String(interaction.user.id));
  if (!company) return warn(interaction, 'Only a CEO can set salaries.');
  const target = interaction.options.getUser('member');
  if (!target) return warn(interaction, 'Pick the worker.');
  const row = employeeOf(guildId, company.id, target.id);
  if (!row) return warn(interaction, 'That member does not work for your company.');
  const salary = salaryValue(interaction.options.getInteger('amount'));
  getDb().prepare('UPDATE rpg_employees SET salary=? WHERE guild_id=? AND user_id=?').run(salary, guildId, String(target.id));
  await show(interaction, '💵 Salary updated', `<@${target.id}> now earns ${shards(salary)} per pay at **${company.name}**.`, [], COLOR.good);
}

export async function companyPosition(interaction) {
  const guildId = guildOf(interaction);
  const company = companyOfCeo(guildId, String(interaction.user.id));
  if (!company) return warn(interaction, 'Only a CEO can set positions.');
  const target = interaction.options.getUser('member');
  if (!target) return warn(interaction, 'Pick the worker.');
  const row = employeeOf(guildId, company.id, target.id);
  if (!row) return warn(interaction, 'That member does not work for your company.');
  const position = positionMeta(interaction.options.getString('position'));
  getDb()
    .prepare('UPDATE rpg_employees SET position=? WHERE guild_id=? AND user_id=?')
    .run(position.key, guildId, String(target.id));
  await show(interaction, '🏷️ Position updated', `<@${target.id}> is now **${position.emoji} ${position.label}** at **${company.name}**.`, [], COLOR.good);
}

export async function companyPay(interaction) {
  const guildId = guildOf(interaction);
  const userId = String(interaction.user.id);
  const company = companyOfCeo(guildId, userId);
  if (!company) return warn(interaction, 'Only a CEO can pay workers.');
  const target = interaction.options.getUser('member');
  if (!target) return warn(interaction, 'Pick the worker to pay.');
  const row = employeeOf(guildId, company.id, target.id);
  if (!row) return warn(interaction, 'That member does not work for your company.');
  const amount = interaction.options.getInteger('amount') ? salaryValue(interaction.options.getInteger('amount')) : Number(row.salary);
  if (getShards(guildId, userId) < amount) {
    return warn(interaction, `You need ${shards(amount)} to pay this salary.`);
  }
  transferBalance({ guildId, fromUser: userId, toUser: target.id, amount });
  getDb()
    .prepare('UPDATE rpg_employees SET total_paid = total_paid + ?, last_paid = ? WHERE guild_id=? AND user_id=?')
    .run(amount, now(), guildId, String(target.id));
  await show(interaction, '💸 Salary paid', [
    `You paid <@${target.id}> ${shards(amount)} from **${company.name}**.`,
    `Their total earned: ${shards(Number(row.total_paid) + amount)}.`,
  ].join('\n'), [], COLOR.good);
}

export async function companyPayroll(interaction) {
  const guildId = guildOf(interaction);
  const userId = String(interaction.user.id);
  const company = companyOfCeo(guildId, userId);
  if (!company) return warn(interaction, 'Only a CEO can run payroll.');
  const workers = employeesOf(guildId, company.id);
  if (!workers.length) return warn(interaction, 'You have no workers to pay. Hire someone with `/job company hire`.');
  const total = workers.reduce((sum, row) => sum + Number(row.salary || 0), 0);
  const balance = getShards(guildId, userId);
  if (balance < total) {
    return warn(interaction, `Payroll needs ${shards(total)} but you have ${shards(balance)}.`);
  }
  const at = now();
  for (const worker of workers) {
    const amount = Number(worker.salary || 0);
    if (amount <= 0) continue;
    transferBalance({ guildId, fromUser: userId, toUser: worker.user_id, amount });
    getDb()
      .prepare('UPDATE rpg_employees SET total_paid = total_paid + ?, last_paid = ? WHERE guild_id=? AND user_id=?')
      .run(amount, at, guildId, String(worker.user_id));
  }
  trackAction(guildId, userId);
  await show(interaction, '💰 Payroll complete', [
    `You paid **${workers.length}** worker(s) a total of ${shards(total)}.`,
    `Remaining balance: ${shards(balance - total)}.`,
  ].join('\n'), [], COLOR.gold);
}

export async function companyLeaderboard(interaction) {
  const guildId = guildOf(interaction);
  const rows = getDb().prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM rpg_employees e WHERE e.guild_id=c.guild_id AND e.company_id=c.id) AS workers,
            (SELECT COALESCE(SUM(e.total_paid),0) FROM rpg_employees e WHERE e.guild_id=c.guild_id AND e.company_id=c.id) AS paid
     FROM rpg_companies c WHERE c.guild_id=? ORDER BY paid DESC, workers DESC LIMIT 10`,
  ).all(guildId);
  const lines = rows.length
    ? rows.map((row, index) => `**${index + 1}. ${row.name}** — CEO <@${row.ceo_id}> · ${row.workers} worker(s) · ${shards(row.paid)} paid`)
    : ['No companies yet.'];
  await show(interaction, '🏆 Company leaderboard', lines.join('\n'));
}
