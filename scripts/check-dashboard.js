#!/usr/bin/env node
/**
 * Dashboard checks: boots the real Express app against a throwaway database and
 * exercises the public pages plus the per-server command editor (description,
 * rename, on/off) through actual HTTP requests and a signed session cookie.
 *
 * Discord is never contacted: the fake client has no guilds, which is the same
 * state the dashboard treats as "bot not added yet".
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syntaxbot-dashboard-'));
process.env.DATABASE_PATH = path.join(tempDir, 'test.db');
process.env.DASHBOARD_ENABLED = 'true';
process.env.SESSION_SECRET = 'dashboard-check-secret-0123456789abcdef';
process.env.DISCORD_CLIENT_ID = '1575490696671010896';
process.env.DISCORD_CLIENT_SECRET = 'check-only-secret';
process.env.PUBLIC_URL = 'https://example.test';
process.env.ALLOWED_GUILD_IDS = '';
process.env.BOT_OWNER_IDS = '1241262207795331106';
process.env.DISCORD_TOKEN = 'check-only-token';

const GUILD = '1516423038516858971';
const USER = '1241262207795331106';
const CSRF = 'checkcsrf';

function sign(value, secret) {
  const signature = crypto.createHmac('sha256', secret).update(value).digest('base64').replace(/=+$/, '');
  return `${value}.${signature}`;
}

async function main() {
  const { openDatabase, getDb, closeDatabase } = await import('../src/lib/db.js');
  const { applyCommandRenames } = await import('../src/lib/command-names.js');
  const { applyCommandOverrides, getCommandOverrides } = await import('../src/lib/command-overrides.js');
  const { commandPayload, refreshCommandPayload } = await import('../src/commands/index.js');
  const { createApp } = await import('../src/dashboard/server.js');
  const { loginSetupPage } = await import('../src/dashboard/views.js');

  openDatabase();
  applyCommandRenames();
  applyCommandOverrides();
  refreshCommandPayload();

  getDb()
    .prepare('INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)')
    .run(
      'check-session',
      JSON.stringify({
        cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString() },
        user: { id: USER, username: 'Check', avatar: 'https://cdn.discordapp.com/embed/avatars/0.png' },
        guilds: [{ id: GUILD, name: 'The Titan Ghouls', icon: null, manageable: true }],
        csrf: CSRF,
      }),
      Date.now() + 3600000,
    );

  const app = createApp({ guilds: { cache: new Map() }, isReady: () => false });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `syntaxbot.sid=${encodeURIComponent(`s:${sign('check-session', process.env.SESSION_SECRET)}`)}`;

  const get = async (url, withSession = true) =>
    fetch(base + url, { headers: withSession ? { cookie } : {}, redirect: 'manual' });
  const post = async (url, body) =>
    fetch(base + url, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _csrf: CSRF, ...body }).toString(),
      redirect: 'manual',
    });

  try {
    let response = await get('/healthz', false);
    assert.equal(response.status, 200, 'healthz answers');

    // Public catalogue needs no session and lists every command in categories.
    response = await get('/commands', false);
    assert.equal(response.status, 200, 'public /commands renders');
    let html = await response.text();
    assert.match(html, /All commands/);
    assert.match(html, /data-filter-category/);
    assert.match(html, /data-command-card/);
    assert.ok((html.match(/data-command-card/g) || []).length >= 90, 'catalogue lists the commands');

    // The editor page is behind auth and lists editable rows.
    response = await get(`/dashboard/${GUILD}/commands`);
    assert.equal(response.status, 200, 'editor page renders');
    html = await response.text();
    assert.match(html, /How command editing works/);
    assert.match(html, /Save description/);
    assert.match(html, /data-command-row/);

    // Description override round-trips into the page and the payload.
    response = await post(`/dashboard/${GUILD}/commands/balance`, {
      action: 'description',
      description: 'Check your Shards and net worth',
    });
    assert.equal(response.status, 302, 'description save redirects');
    assert.equal(getCommandOverrides().balance.description, 'Check your Shards and net worth');
    html = await (await get(`/dashboard/${GUILD}/commands`)).text();
    assert.match(html, /Check your Shards and net worth/);

    // Turning a command off drops it from the registration payload.
    response = await post(`/dashboard/${GUILD}/commands/balance`, { action: 'disable' });
    assert.equal(response.status, 302);
    assert.equal(getCommandOverrides().balance.enabled, false);
    assert.ok(!commandPayload.some((command) => command.name === 'balance'), 'disabled command is unregistered');

    // …and back on again.
    await post(`/dashboard/${GUILD}/commands/balance`, { action: 'enable' });
    assert.equal(getCommandOverrides().balance.enabled, undefined);
    assert.ok(commandPayload.some((command) => command.name === 'balance'), 'enabled command is registered again');

    // Renames are validated and applied to the payload.
    await post(`/dashboard/${GUILD}/commands/balance`, { action: 'rename', name: 'wallet' });
    assert.ok(commandPayload.some((command) => command.name === 'wallet'), 'rename reaches the payload');
    await post(`/dashboard/${GUILD}/commands/balance`, { action: 'rename', name: 'balance' });
    assert.ok(commandPayload.some((command) => command.name === 'balance'), 'rename can be reverted');
    await post(`/dashboard/${GUILD}/commands/balance`, { action: 'rename', name: 'bad name!' });
    assert.ok(commandPayload.some((command) => command.name === 'balance'), 'invalid rename is refused');

    // /help is protected from being switched off.
    await post(`/dashboard/${GUILD}/commands/help`, { action: 'disable' });
    assert.ok(commandPayload.some((command) => command.name === 'help'), '/help cannot be disabled');

    // A missing CSRF token is rejected.
    response = await fetch(`${base}/dashboard/${GUILD}/commands/balance`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'action=disable',
      redirect: 'manual',
    });
    assert.equal(response.status, 403, 'csrf still enforced');

    // Unknown commands are refused without touching the payload.
    response = await post(`/dashboard/${GUILD}/commands/notacommand`, { action: 'disable' });
    assert.equal(response.status, 302);

    // The login-setup page explains the redirect URL instead of failing silently.
    const setup = loginSetupPage({
      user: null,
      loginUrl: '/auth/login',
      loginStatus: {
        checked: true,
        ok: false,
        confirmedMissing: true,
        redirectUri: 'https://example.test/auth/callback',
        publicUrl: 'https://example.test',
        clientId: '1575490696671010896',
        registered: [],
        problem: 'Discord does not have the redirect registered.',
      },
    });
    assert.match(setup, /Redirect URL to register/);
    assert.match(setup, /https:\/\/example\.test\/auth\/callback/);
    assert.match(setup, /developers\/applications\/1575490696671010896\/oauth2/);

    // Reset the override so the check leaves no state behind.
    await post(`/dashboard/${GUILD}/commands/balance`, { action: 'reset' });
    assert.equal(getCommandOverrides().balance, undefined);

    console.log('dashboard checks passed (public catalogue, command editor, csrf, login setup)');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
