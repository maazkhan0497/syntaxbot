/**
 * Companies for the Titan RPG.
 *
 * A member founds a company and becomes its CEO. The CEO hires workers, sets
 * each salary and pays them from their own wallet, so company pay moves Shards
 * between members instead of creating new ones. State lives in SQLite tables
 * rpg_companies and rpg_employees (schema v28).
 */
import { getDb } from './db.js';
import { transferBalance, addInventoryItem } from './rpg-db.js';
import { findCatalogItem } from './rpg-catalog.js';
import { grantCardRole } from './rpg-roles.js';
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

/** Item types a pay can carry. Gear and rank cards are excluded. */
const SALARY_ITEM_TYPES = new Set(['collectible', 'role', 'ward', 'boost']);

/** An RPG item or role from the catalogue, or null. `none` clears it. */
function salaryItemFrom(raw) {
  const query = String(raw || '').trim();
  if (!query || query.toLowerCase() === 'none') return null;
  const item = findCatalogItem(query);
  if (!item || !SALARY_ITEM_TYPES.has(item.type)) return null;
  return item;
}

/** True when the text is meant to name an item, not clear one. */
function namesItem(raw) {
  const query = String(raw || '').trim();
  return Boolean(query) && query.toLowerCase() !== 'none';
}

/** Give one catalogue item to a worker. Roles also get their Discord role. */
async function deliverSalaryItem(interaction, guildId, userId, item) {
  if (!item) return null;
  if (item.type === 'role') {
    getDb()
      .prepare('INSERT OR IGNORE INTO rpg_collectibles (guild_id, user_id, item_key, equipped, created_at) VALUES (?, ?, ?, 0, ?)')
      .run(String(guildId), String(userId), item.key, now());
    const member = interaction.guild
      ? await interaction.guild.members.fetch(String(userId)).catch(() => null)
      : null;
    if (member) await grantCardRole(interaction.guild, member, item).catch(() => {});
    return item;
  }
  addInventoryItem(guildId, userId, item.key, 1);
  return item;
}

/** Readable name for a stored salary item key. */
function itemLabel(key) {
  const item = findCatalogItem(String(key || ''));
  return item ? `${item.emoji || '📦'} ${item.name}` : null;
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
      ? workers.map((row) =>     `• <@${row.user_id}> — ${positionMeta(row.position).emoji} ${positionMeta(row.position).label} · ${shards(row.salary)}/pay · ${shards(row.total_paid)} earned${row.salary_item ? ` · ${itemLabel(row.salary_item) || row.salary_item}` : ''}`)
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
  const bonusItem = salaryItemFrom(interaction.options.getString('item'));
  getDb()
    .prepare('INSERT INTO rpg_employees (guild_id, company_id, user_id, position, salary, salary_item, total_paid, last_paid, joined_at) VALUES (?,?,?,?,?,?,0,0,?)')
    .run(guildId, company.id, String(target.id), position.key, salary, bonusItem ? bonusItem.key : null, now());
  await show(interaction, '📋 Worker hired', [
    `<@${target.id}> now works for **${company.name}** as **${position.emoji} ${position.label}**.`,
    `Salary: ${shards(salary)} per pay.`,
    bonusItem ? `Each pay also gives ${bonusItem.emoji || '📦'} **${bonusItem.name}**.` : null,
    `Pay them with \`/job company pay member:@${target.username}\`.`,
  ].filter(Boolean).join('\n'), [], COLOR.good);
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
  const rawItem = interaction.options.getString('item');
  if (namesItem(rawItem) && !salaryItemFrom(rawItem)) {
    return warn(interaction, `\`${String(rawItem).slice(0, 50)}\` is not an RPG item or role. Try a name from \`/inventory\`.`);
  }
  const bonusItem = salaryItemFrom(rawItem);
  getDb().prepare('UPDATE rpg_employees SET salary=? WHERE guild_id=? AND user_id=?').run(salary, guildId, String(target.id));
  if (rawItem !== null && rawItem !== undefined) {
    getDb()
      .prepare('UPDATE rpg_employees SET salary_item=? WHERE guild_id=? AND user_id=?')
      .run(bonusItem ? bonusItem.key : null, guildId, String(target.id));
  }
  const itemLine = rawItem === null || rawItem === undefined
    ? ''
    : bonusItem
      ? ` Each pay also gives ${bonusItem.emoji || '📦'} **${bonusItem.name}**.`
      : ' No item is added to the pay now.';
  await show(interaction, '💵 Salary updated', `<@${target.id}> now earns ${shards(salary)} per pay at **${company.name}**.${itemLine}`, [], COLOR.good);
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
  const chosen = salaryItemFrom(interaction.options.getString('item'))
    || (row.salary_item ? findCatalogItem(String(row.salary_item)) : null);
  const given = await deliverSalaryItem(interaction, guildId, target.id, chosen);
  await show(interaction, '💸 Salary paid', [
    `You paid <@${target.id}> ${shards(amount)} from **${company.name}**.`,
    `Their total earned: ${shards(Number(row.total_paid) + amount)}.`,
    given ? `Also given: ${given.emoji || '📦'} **${given.name}**.` : null,
  ].filter(Boolean).join('\n'), [], COLOR.good);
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
  let itemsGiven = 0;
  for (const worker of workers) {
    const amount = Number(worker.salary || 0);
    if (amount <= 0) continue;
    transferBalance({ guildId, fromUser: userId, toUser: worker.user_id, amount });
    getDb()
      .prepare('UPDATE rpg_employees SET total_paid = total_paid + ?, last_paid = ? WHERE guild_id=? AND user_id=?')
      .run(amount, at, guildId, String(worker.user_id));
    const bonus = worker.salary_item ? findCatalogItem(String(worker.salary_item)) : null;
    if (bonus && await deliverSalaryItem(interaction, guildId, worker.user_id, bonus)) itemsGiven += 1;
  }
  trackAction(guildId, userId);
  await show(interaction, '💰 Payroll complete', [
    `You paid **${workers.length}** worker(s) a total of ${shards(total)}.`,
    itemsGiven ? `**${itemsGiven}** salary item(s) were handed out.` : null,
    `Remaining balance: ${shards(balance - total)}.`,
  ].filter(Boolean).join('\n'), [], COLOR.gold);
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
