#!/usr/bin/env node
/**
 * End-to-end checks for the dashboard routes, against a real Express server
 * and an in-memory database. Every page is fetched signed-in, and every POST
 * is exercised with a valid CSRF token so the assertions see what a browser
 * would: the redirect, the flash message and the stored row.
 *
 * No Discord token or network access is needed — the gateway client is a stub.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || 'test-client';
process.env.DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || 'test-secret';
process.env.SESSION_SECRET = 'dashboard-test-secret';
process.env.PUBLIC_URL = 'http://127.0.0.1:0';
process.env.ADMIN_USER_IDS = '1';
process.env.BOT_OWNER_IDS = '1';

const { openDatabase, closeDatabase, getDb } = await import('../src/lib/db.js');
const store = await import('../src/lib/store.js');
const xp = await import('../src/lib/xp.js');
const staff = await import('../src/lib/staff.js');
const vouches = await import('../src/lib/vouches.js');
const leaderboards = await import('../src/lib/leaderboards.js');
const { createApp } = await import('../src/dashboard/server.js');

openDatabase(':memory:');

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

/* --------------------------------------------------------------- fake guild */

const GUILD_ID = '100';
const TEXT = 0; // ChannelType.GuildText

function collection(items) {
  return new Map(items.map((item) => [item.id, item]));
}

const textChannel = { id: '200000000000000001', name: 'general', type: TEXT, rawPosition: 0, isTextBased: () => true, send: async () => ({ id: 'm1' }) };
const otherChannel = { id: '200000000000000002', name: 'memes', type: TEXT, rawPosition: 1, isTextBased: () => true };
const role = { id: '300000000000000001', name: 'Moderator', managed: false, rawPosition: 5 };
const member = {
  id: '1',
  roles: { cache: new Set(['300000000000000001']) },
  permissions: { has: () => true },
  displayName: 'Tester',
};

const fakeGuild = {
  id: GUILD_ID,
  name: 'Smoke Guild',
  icon: null,
  ownerId: '1',
  channels: { cache: collection([textChannel, otherChannel]) },
  roles: { cache: collection([{ id: GUILD_ID, name: '@everyone', managed: false, rawPosition: 0 }, role]) },
  members: { cache: collection([member]), fetch: async () => member },
};
const client = {
  user: { tag: 'SyntaxBot#0001', id: '999' },
  guilds: { cache: collection([fakeGuild]) },
};

/* ------------------------------------------------------------ test session */

const SECRET = 'dashboard-test-secret';
const SID = 'dashboard-test-session';
const CSRF = 'csrf-token-for-tests';

function sign(value) {
  const signature = crypto.createHmac('sha256', SECRET).update(value).digest('base64').replace(/=+$/, '');
  return `${value}.${signature}`;
}

const sessionCookie = `syntaxbot.sid=${encodeURIComponent(`s:${sign(SID)}`)}`;
getDb()
  .prepare('INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)')
  .run(
    SID,
    JSON.stringify({
      cookie: { originalMaxAge: 604800000, expires: new Date(Date.now() + 604800000).toISOString() },
      user: { id: '1', username: 'Tester', avatar: '' },
      guilds: [{ id: GUILD_ID, name: 'Smoke Guild', icon: null }],
      csrf: CSRF,
    }),
    Date.now() + 604800000,
  );

const app = createApp(client);
const server = await new Promise((resolve) => {
  const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
});
const base = `http://127.0.0.1:${server.address().port}`;

async function get(path) {
  const response = await fetch(`${base}${path}`, { headers: { Cookie: sessionCookie }, redirect: 'manual' });
  const html = await response.text();
  return { status: response.status, html };
}

async function post(path, fields) {
  // Repeated fields (checkbox groups such as commands[]) must be appended one
  // by one, so `extended: false` on the server turns them into an array.
  const body = new URLSearchParams();
  body.set('_csrf', CSRF);
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const item of value) body.append(key, item);
    else body.set(key, String(value));
  }
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { Cookie: sessionCookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    redirect: 'manual',
  });
  return { status: response.status, location: response.headers.get('location') };
}

/* ------------------------------------------------------------------- pages */

const routes = [
  ['overview', ''],
  ['settings', '/settings'],
  ['channels', '/channels'],
  ['automation', '/automation'],
  ['welcome', '/welcome'],
  ['leveling', '/leveling'],
  ['leaderboards', '/leaderboards'],
  ['staff', '/staff'],
  ['vouches', '/vouches'],
  ['moderation', '/moderation'],
  ['boosters', '/boosters'],
  ['filters', '/filters'],
  ['stats', '/stats'],
  ['data', '/data'],
  ['premium', '/premium'],
];

for (const [name, suffix] of routes) {
  await check(`signed-in GET ${name} renders`, async () => {
    const { status, html } = await get(`/dashboard/${GUILD_ID}${suffix}`);
    assert.equal(status, 200);
    assert.ok(html.includes('<!doctype html>'), 'missing doctype');
    assert.ok(html.includes('Smoke Guild'), 'guild header missing');
    assert.ok(!html.includes('undefined</'), 'template leaked undefined');
  });
}

await check('every POST form carries a CSRF token', async () => {
  const pages = [...routes.map(([name, suffix]) => [name, `/dashboard/${GUILD_ID}${suffix}`]), ['owner panel', '/admin']];
  for (const [name, path] of pages) {
    const { html } = await get(path);
    const forms = (html.match(/<form method="post"/g) || []).length;
    const tokens = (html.match(/name="_csrf"/g) || []).length;
    assert.equal(tokens, forms, `${name} has ${forms} POST forms but ${tokens} CSRF tokens`);
  }
});

await check('operator page lists bot owners', async () => {
  const { status, html } = await get('/admin');
  assert.equal(status, 200);
  assert.ok(html.includes('Bot owners'));
  assert.ok(html.includes('BOT_OWNER_IDS'));
});

/* ----------------------------------------------------------------- welcome */

await check('welcome saves, renders the preview and can be turned off', async () => {
  const saved = await post(`/dashboard/${GUILD_ID}/welcome`, {
    channel_id: '200000000000000001',
    title: 'Welcome to {server}',
    description: 'Hello {user}, ready for {server}?',
    banner_url: 'https://example.com/banner.png',
  });
  assert.equal(saved.status, 302);
  assert.equal(saved.location, `/dashboard/${GUILD_ID}/welcome`);
  const settings = store.getWelcomeSettings(GUILD_ID);
  assert.equal(settings.channel_id, '200000000000000001');
  assert.equal(settings.title, 'Welcome to {server}');

  const page = await get(`/dashboard/${GUILD_ID}/welcome`);
  assert.ok(page.html.includes('Hello @newmember'), 'preview did not fill placeholders');

  const off = await post(`/dashboard/${GUILD_ID}/welcome`, { action: 'disable' });
  assert.equal(off.status, 302);
  assert.equal(store.getWelcomeSettings(GUILD_ID), null);
});

await check('welcome rejects a channel from another server', async () => {
  await post(`/dashboard/${GUILD_ID}/welcome`, {
    channel_id: '999999999999',
    title: 'x',
    description: 'y',
  });
  assert.equal(store.getWelcomeSettings(GUILD_ID), null);
});

/* ---------------------------------------------------------------- leveling */

await check('leveling settings clamp and order min/max XP', async () => {
  const response = await post(`/dashboard/${GUILD_ID}/leveling`, {
    enabled: '1',
    cooldown_seconds: '45',
    min_xp: '90',
    max_xp: '20',
    daily_goal: '12',
    daily_bonus: '80',
    icon_type: 'crystal',
  });
  assert.equal(response.status, 302);
  const settings = xp.getXPSettings(GUILD_ID);
  assert.equal(settings.min_xp, 20);
  assert.equal(settings.max_xp, 90);
  assert.equal(settings.icon_type, 'crystal');
  assert.equal(settings.cooldown_seconds, 45);
});

await check('leveling adjusts member XP and honours reset', async () => {
  await post(`/dashboard/${GUILD_ID}/leveling/member`, { user_id: '400000000000000002', operation: 'add', amount: '250' });
  assert.equal(xp.getXPBalance(GUILD_ID, '400000000000000002'), 250);
  await post(`/dashboard/${GUILD_ID}/leveling/member`, { user_id: '400000000000000002', operation: 'remove', amount: '100' });
  assert.equal(xp.getXPBalance(GUILD_ID, '400000000000000002'), 150);
  await post(`/dashboard/${GUILD_ID}/leveling/member`, { user_id: '400000000000000002', operation: 'reset' });
  assert.equal(xp.getXPBalance(GUILD_ID, '400000000000000002'), 0);
});

await check('leveling adds and removes a role reward', async () => {
  await post(`/dashboard/${GUILD_ID}/leveling/rewards`, { action: 'add', level: '5', role_id: '300000000000000001' });
  assert.deepEqual(xp.listLevelRewards(GUILD_ID).map((row) => [row.level, row.role_id]), [[5, '300000000000000001']]);
  await post(`/dashboard/${GUILD_ID}/leveling/rewards`, { action: 'remove', level: '5' });
  assert.equal(xp.listLevelRewards(GUILD_ID).length, 0);
});

await check('leveling starts and stops an XP boost', async () => {
  await post(`/dashboard/${GUILD_ID}/leveling/boost`, { multiplier: '2.5', minutes: '30' });
  let settings = xp.getXPSettings(GUILD_ID);
  assert.equal(settings.boost_multiplier, 2.5);
  assert.ok(settings.boost_until * 1000 > Date.now());
  await post(`/dashboard/${GUILD_ID}/leveling/boost`, { action: 'stop' });
  settings = xp.getXPSettings(GUILD_ID);
  assert.ok(settings.boost_until * 1000 <= Date.now() + 1000);
});

/* ------------------------------------------------------------ leaderboards */

await check('leaderboards reject an unknown time zone and accept a real one', async () => {
  await post(`/dashboard/${GUILD_ID}/leaderboards`, {
    enabled: '1',
    channel_id: '200000000000000001',
    timezone: 'Mars/Olympus',
    reset_hour: '6',
  });
  assert.equal(leaderboards.getLeaderboardSettings(GUILD_ID).timezone, 'UTC');

  await post(`/dashboard/${GUILD_ID}/leaderboards`, {
    enabled: '1',
    channel_id: '200000000000000001',
    weekly: '1',
    monthly: '1',
    levels: '1',
    messages: '1',
    timezone: 'Europe/London',
    reset_hour: '6',
    week_start: '1',
    month_day: '1',
  });
  const settings = leaderboards.getLeaderboardSettings(GUILD_ID);
  assert.equal(settings.enabled, 1);
  assert.equal(settings.timezone, 'Europe/London');
  assert.equal(settings.channel_id, '200000000000000001');
});

await check('leaderboards refuse to enable without a channel', async () => {
  await post(`/dashboard/${GUILD_ID}/leaderboards`, { enabled: '1', channel_id: '', timezone: 'UTC' });
  assert.equal(leaderboards.getLeaderboardSettings(GUILD_ID).channel_id, '200000000000000001');
});

/* ------------------------------------------------------------------- staff */

await check('staff saves channels, toggles and the template', async () => {
  await post(`/dashboard/${GUILD_ID}/staff`, {
    announcement_channel_id: '200000000000000001',
    log_channel_id: '200000000000000002',
    announce_default: '1',
    message_template: 'GG {member} → {newRank}',
  });
  const settings = staff.getStaffSettings(GUILD_ID);
  assert.equal(settings.announcement_channel_id, '200000000000000001');
  assert.equal(settings.log_channel_id, '200000000000000002');
  assert.equal(settings.message_template, 'GG {member} → {newRank}');

  await post(`/dashboard/${GUILD_ID}/staff`, { action: 'template_reset' });
  assert.equal(staff.getStaffSettings(GUILD_ID).message_template, staff.DEFAULT_PROMOTION_TEMPLATE);
});

await check('staff adds, updates and removes a rank', async () => {
  await post(`/dashboard/${GUILD_ID}/staff/ranks`, {
    action: 'add',
    role_id: '300000000000000001',
    label: 'Moderator',
    position: '3',
    weekly_quota: '50',
    monthly_quota: '200',
    metric: 'xp',
  });
  const [rank] = staff.listStaffRanks(GUILD_ID);
  assert.equal(rank.label, 'Moderator');
  assert.equal(rank.position, 3);
  assert.equal(rank.quota_metric, 'xp');

  await post(`/dashboard/${GUILD_ID}/staff/ranks`, { action: 'remove', role_id: '300000000000000001' });
  assert.equal(staff.listStaffRanks(GUILD_ID).length, 0);
});

await check('staff removes a rank whose role disappeared from Discord', async () => {
  await post(`/dashboard/${GUILD_ID}/staff/ranks`, { action: 'add', role_id: '300000000000000001', label: 'Moderator' });
  assert.equal(staff.listStaffRanks(GUILD_ID).length, 1);
  fakeGuild.roles.cache.delete('300000000000000001');
  try {
    await post(`/dashboard/${GUILD_ID}/staff/ranks`, { action: 'remove', role_id: '300000000000000001' });
    assert.equal(staff.listStaffRanks(GUILD_ID).length, 0, 'stale rank could not be removed');
  } finally {
    fakeGuild.roles.cache.set('300000000000000001', role);
  }
});

await check('staff rejects a role that is not in the server', async () => {
  await post(`/dashboard/${GUILD_ID}/staff/ranks`, { action: 'add', role_id: '5555555555', label: 'Ghost' });
  assert.equal(staff.listStaffRanks(GUILD_ID).length, 0);
});

/* ----------------------------------------------------------------- vouches */

await check('vouches saves rules and validates the colour', async () => {
  await post(`/dashboard/${GUILD_ID}/vouches`, {
    vouch_channel_id: '200000000000000001',
    log_channel_id: '200000000000000002',
    cooldown_hours: '12',
    min_account_age_days: '7',
    required_role_id: '300000000000000001',
    color: 'not-a-colour',
  });
  const settings = vouches.getVouchSettings(GUILD_ID);
  assert.equal(settings.vouch_channel_id, '200000000000000001');
  assert.equal(settings.cooldown_hours, 12);
  assert.equal(settings.required_role_id, '300000000000000001');
  assert.match(settings.color, /^#[0-9a-f]{6}$/i);
});

await check('vouches removes one from the dashboard feed', async () => {
  const id = vouches.insertVouch({
    guildId: GUILD_ID,
    authorId: '400000000000000002',
    targetId: '400000000000000003',
    reason: 'great trader',
    channelId: '200000000000000001',
    messageId: 'm1',
  });
  assert.equal(vouches.countVouches(GUILD_ID, '400000000000000003'), 1);
  const response = await post(`/dashboard/${GUILD_ID}/vouches/${id}/remove`, { reason: 'duplicate' });
  assert.equal(response.status, 302);
  assert.equal(vouches.countVouches(GUILD_ID, '400000000000000003'), 0);
  const feed = await get(`/dashboard/${GUILD_ID}/vouches`);
  assert.ok(feed.html.includes('removed'), 'removed vouch missing from the audit feed');
  // Vouches store milliseconds and the view formats seconds; a mismatch shows
  // dates tens of thousands of years in the future.
  assert.ok(
    feed.html.includes(String(new Date().getFullYear())),
    'the vouch feed did not render a current date',
  );
});

/* ---------------------------------------------------------------- boosters */

await check('boosters saves the enable switch and colour', async () => {
  await post(`/dashboard/${GUILD_ID}/boosters`, { enabled: '1', default_color: '#ff00aa' });
  const settings = store.getBoosterSettings(GUILD_ID);
  assert.equal(settings.enabled, 1);
  assert.equal(settings.default_color, '#ff00aa');
});

/* -------------------------------------------------------------------- data */

await check('data refuses deletion without the confirmation word', async () => {
  store.insertMessage({ id: 'm1', guildId: GUILD_ID, channelId: '200000000000000001', authorId: '400000000000000002', content: 'hello world', createdAt: Date.now() });
  await post(`/dashboard/${GUILD_ID}/data`, { action: 'all', confirm: 'yes' });
  assert.equal(store.corpusStats(GUILD_ID).messages, 1);
});

await check('data clears one channel with the confirmation word', async () => {
  await post(`/dashboard/${GUILD_ID}/data`, { action: 'channel', channel_id: '200000000000000001', confirm: 'DELETE' });
  assert.equal(store.corpusStats(GUILD_ID).messages, 0);
});

await check('data wipes a member and all images', async () => {
  store.insertMessage({ id: 'm2', guildId: GUILD_ID, channelId: '200000000000000001', authorId: '400000000000000004', content: 'second message', createdAt: Date.now() });
  await post(`/dashboard/${GUILD_ID}/data`, { action: 'user', user_id: '400000000000000004', confirm: 'delete' });
  assert.equal(store.corpusStats(GUILD_ID).messages, 0);
  await post(`/dashboard/${GUILD_ID}/data`, { action: 'images', confirm: 'DELETE' });
});

/* ------------------------------------------------------------------- admin */

await check('command catalogue lists every registered command with copy controls', async () => {
  const { status, html } = await get('/commands');
  assert.equal(status, 200);
  assert.ok(html.includes('All commands'), 'command catalogue heading missing');
  const registry = await import('../src/commands/index.js');
  for (const command of registry.commandPayload) {
    assert.ok(html.includes(`/${command.name}`), `command /${command.name} missing from the catalogue`);
  }
  assert.ok(html.includes('data-copy="/help"'), 'copy control missing');
  assert.ok(html.includes('src="/commands.js"'), 'catalogue script missing');
  const script = await get('/commands.js');
  assert.equal(script.status, 200);
  assert.ok(script.html.includes('navigator.clipboard'), 'copy script missing clipboard support');
});

await check('owner panel shows bot status and the owner-only command list', async () => {
  const { status, html } = await get('/admin');
  assert.equal(status, 200);
  assert.ok(html.includes('Owner panel'), 'owner panel heading missing');
  assert.ok(html.includes('Owner-only commands'), 'owner-only command card missing');
  assert.ok(html.includes('value="wipe"'), 'registered commands missing from the config list');
  assert.ok(html.includes('Uptime'), 'bot status missing');
  const dashboard = await get(`/dashboard/${GUILD_ID}`);
  assert.ok(dashboard.html.includes('href="/admin"'), 'owner panel link missing from the navigation');
});

await check('owner-only command list is saved and enforced', async () => {
  const owners = await import('../src/lib/owners.js');
  assert.equal(owners.requiresBotOwner('help'), false);
  const response = await post('/admin/commands', { commands: ['botowner', 'deploy', 'help'] });
  assert.equal(response.status, 302);
  assert.equal(response.location, '/admin');
  assert.deepEqual(owners.listOwnerOnlyCommands(), ['botjoin', 'botowner', 'deploy', 'grant', 'help', 'renamecommand']);
  assert.equal(owners.requiresBotOwner('help'), true);
  assert.equal(owners.requiresBotOwner('wipe'), false);
  assert.equal(owners.requiresBotOwner('premium', 'redeem'), false);

  // /botowner cannot be dropped from the guarded list.
  await post('/admin/commands', { commands: ['help'] });
  assert.ok(owners.listOwnerOnlyCommands().includes('botowner'));

  // Unknown names are ignored instead of stored.
  await post('/admin/commands', { commands: ['not-a-command', 'help'] });
  assert.deepEqual(owners.listOwnerOnlyCommands(), ['botjoin', 'botowner', 'grant', 'help', 'renamecommand']);

  await post('/admin/commands', { commands: ['botowner', 'deploy', 'premium', 'wipe'] });
  assert.equal(owners.requiresBotOwner('help'), false);
});

await check('a bot owner without ADMIN_USER_IDS can still open the owner panel', async () => {
  const { config } = await import('../src/lib/config.js');
  const savedAdmins = config.adminUserIds;
  const savedOwners = config.ownerIds;
  try {
    config.adminUserIds = [];
    const allowed = await get('/admin');
    assert.equal(allowed.status, 200, 'BOT_OWNER_IDS account was refused');
    config.ownerIds = [];
    const denied = await get('/admin');
    assert.equal(denied.status, 403, 'a non-owner reached the owner panel');
  } finally {
    config.adminUserIds = savedAdmins;
    config.ownerIds = savedOwners;
  }
});

await check('admin adds and removes a bot owner', async () => {
  await post('/admin/owners', { user_id: '4242424242' });
  const { listBotOwners } = await import('../src/lib/owners.js');
  assert.ok(listBotOwners().some((owner) => owner.id === '4242424242'), 'owner was not added');
  await post('/admin/owners', { action: 'remove', user_id: '4242424242' });
  assert.ok(!listBotOwners().some((owner) => owner.id === '4242424242'), 'owner was not removed');
});

await check('a non-owner admin keeps access while a plain member is refused', async () => {
  // The mock guild belongs to user '1', so these two exercise the live Discord
  // permission check instead of the owner short-circuit. A regression here
  // once made every non-owner dashboard login fail.
  fakeGuild.members.cache.set('2', { id: '2', permissions: { has: () => true }, roles: { cache: new Set() } });
  fakeGuild.members.cache.set('3', { id: '3', permissions: { has: () => false }, roles: { cache: new Set() } });
  const sessionFor = (sid, userId) => {
    getDb()
      .prepare(`INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expire = excluded.expire`)
      .run(
        sid,
        JSON.stringify({
          cookie: { originalMaxAge: 604800000, expires: new Date(Date.now() + 604800000).toISOString() },
          user: { id: userId, username: `Member ${userId}`, avatar: '' },
          guilds: [{ id: GUILD_ID, name: 'Smoke Guild', icon: null }],
          csrf: CSRF,
        }),
        Date.now() + 604800000,
      );
    return `syntaxbot.sid=${encodeURIComponent(`s:${sign(sid)}`)}`;
  };

  const admin = await fetch(`${base}/dashboard/${GUILD_ID}`, {
    headers: { Cookie: sessionFor('dashboard-test-admin', '2') },
    redirect: 'manual',
  });
  assert.equal(admin.status, 200, 'a Manage Server member was refused');

  const plain = await fetch(`${base}/dashboard/${GUILD_ID}`, {
    headers: { Cookie: sessionFor('dashboard-test-plain', '3') },
    redirect: 'manual',
  });
  assert.equal(plain.status, 403, 'a member without Manage Server reached the dashboard');
});

/* -------------------------------------------------------------------- csrf */

await check('module POSTs reject a missing CSRF token', async () => {
  for (const path of ['/welcome', '/leveling', '/staff', '/vouches', '/boosters', '/data', '/leaderboards']) {
    const response = await fetch(`${base}/dashboard/${GUILD_ID}${path}`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'action=all&confirm=DELETE',
      redirect: 'manual',
    });
    assert.equal(response.status, 403, `${path} accepted a POST without a token`);
  }
});

await check('a signed-out request cannot reach a module page', async () => {
  const response = await fetch(`${base}/dashboard/${GUILD_ID}/leveling`, { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/auth/login');
});

server.close();
closeDatabase();

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} dashboard checks passed`);
if (failed) process.exit(1);
