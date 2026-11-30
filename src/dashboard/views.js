/** Server-rendered views. No template engine, no client framework, no CDN. */

import { escapeHtml as e } from './html.js';

const CSS = `
:root{--bg:#0a0c11;--panel:#141822;--panel2:#1a1f2a;--line:#252b38;--text:#e9edf5;--muted:#98a2b8;
--brand:#5865f2;--brand2:#8b96ff;--ok:#3ba55d;--warn:#faa61a;--danger:#ed4245;--radius:16px;
--shadow:0 18px 40px -28px rgba(0,0,0,.9)}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:
radial-gradient(900px 520px at 12% -12%,rgba(88,101,242,.22) 0%,transparent 60%),
radial-gradient(900px 620px at 92% -8%,rgba(168,85,247,.18) 0%,transparent 55%),
var(--bg);
color:var(--text);font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
-webkit-font-smoothing:antialiased}
a{color:var(--brand2);text-decoration:none}a:hover{text-decoration:underline}
:focus-visible{outline:2px solid var(--brand2);outline-offset:2px}
header.top{display:flex;align-items:center;gap:14px;padding:14px 22px;border-bottom:1px solid var(--line);
background:rgba(10,12,17,.78);position:sticky;top:0;z-index:30;backdrop-filter:blur(14px)}
.brand{font-weight:800;letter-spacing:.2px;font-size:16.5px;display:flex;align-items:center;gap:10px;color:var(--text)}
.logo{width:30px;height:30px;border-radius:10px;background:linear-gradient(135deg,var(--brand),#a855f7);display:grid;place-items:center;
font-size:16px;color:#fff;box-shadow:0 6px 16px -8px rgba(88,101,242,.9)}
.top nav{display:flex;gap:6px;margin-left:auto;align-items:center;font-size:14px}
.top nav>a:not(.btn){padding:8px 12px;border-radius:10px;color:var(--muted)}
.top nav>a:not(.btn):hover{background:#151a24;color:var(--text);text-decoration:none}
.user{display:flex;align-items:center;gap:8px;color:var(--text);padding:5px 10px 5px 5px;border:1px solid var(--line);border-radius:999px;background:#11151d}
.user img{width:26px;height:26px;border-radius:50%;border:1px solid var(--line)}
main{max-width:1140px;margin:0 auto;padding:32px 20px 80px}
h1{font-size:28px;letter-spacing:-.5px;margin:0 0 6px;line-height:1.2}
h2{font-size:17px;margin:0 0 14px;letter-spacing:-.2px}
h3{font-size:12.5px;margin:0 0 10px;color:var(--muted);text-transform:uppercase;letter-spacing:.12em}
p.lead{color:var(--muted);margin:0 0 24px;max-width:74ch}
.grid{display:grid;gap:16px}
.cols-2{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.cols-3{grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.card{background:linear-gradient(180deg,var(--panel),var(--panel2));border:1px solid var(--line);border-radius:var(--radius);
padding:20px;box-shadow:var(--shadow)}
.stat{font-size:32px;font-weight:800;letter-spacing:-1px;background:linear-gradient(135deg,#fff,#b7c0ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.stat-label{color:var(--muted);font-size:13px}
.badge{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;
background:#222937;color:#c7d0e2;border:1px solid var(--line);letter-spacing:.02em}
.badge.ok{background:rgba(59,165,93,.14);color:#6fe08f;border-color:rgba(59,165,93,.35)}
.badge.warn{background:rgba(250,166,26,.12);color:#ffc861;border-color:rgba(250,166,26,.32)}
.badge.off{background:#1b2130;color:#8d97ad;border-color:#2b3344}
.badge.premium{background:linear-gradient(135deg,rgba(250,166,26,.2),rgba(168,85,247,.2));color:#ffd479;border-color:rgba(250,166,26,.35)}
label{display:block;font-size:12.5px;color:var(--muted);margin:0 0 6px;font-weight:600}
input[type=text],input[type=number],input[type=search],select,textarea{width:100%;padding:11px 13px;border-radius:12px;border:1px solid var(--line);
background:#0e121a;color:var(--text);font-size:14px;font-family:inherit;transition:border-color .15s,box-shadow .15s}
textarea{resize:vertical;line-height:1.5}
input:hover,select:hover,textarea:hover{border-color:#323b4d}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 3px rgba(88,101,242,.25)}
.preview{border:1px dashed var(--line);border-radius:12px;padding:16px;background:#0e121a}
.preview b{font-size:16px}
.field{margin-bottom:14px}
.row{display:flex;gap:12px;flex-wrap:wrap}.row>*{flex:1;min-width:150px}
.check{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:#10141c;margin-bottom:8px}
.check:hover{border-color:#323b4d}
.check input{accent-color:var(--brand);width:17px;height:17px}
.check span{font-size:14px;color:var(--text)}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 18px;border-radius:12px;border:0;
background:linear-gradient(135deg,var(--brand),#6f7bff);color:#fff;font-weight:700;font-size:14px;cursor:pointer;text-decoration:none;
transition:transform .12s,filter .12s,box-shadow .12s;box-shadow:0 10px 20px -14px rgba(88,101,242,1)}
button:hover,.btn:hover{filter:brightness(1.08);text-decoration:none;transform:translateY(-1px)}
button:active,.btn:active{transform:translateY(0)}
.btn.secondary{background:#212836;color:var(--text);border:1px solid var(--line);box-shadow:none}
.btn.secondary:hover{background:#28303f;filter:none}
.btn.danger{background:linear-gradient(135deg,#c0392f,#ed4245);box-shadow:none}
.btn.small{padding:7px 12px;font-size:13px;border-radius:10px}
button[disabled]{opacity:.55;cursor:not-allowed;transform:none}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:middle}
th{color:var(--muted);font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
tbody tr:hover{background:rgba(255,255,255,.018)}
tr:last-child td{border-bottom:0}
.muted{color:var(--muted)}small.muted{font-size:12.5px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;background:#0e121a;border:1px solid var(--line);
padding:2px 6px;border-radius:7px;color:#cdd4ff}
.flash{padding:12px 16px;border-radius:12px;margin-bottom:18px;font-size:14px;border:1px solid;display:flex;gap:10px;align-items:flex-start}
.flash.ok{background:rgba(59,165,93,.12);border-color:rgba(59,165,93,.4);color:#8bf0a7}
.flash.error{background:rgba(237,66,69,.12);border-color:rgba(237,66,69,.4);color:#ff9a9c}
nav.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 22px;padding-bottom:12px;border-bottom:1px solid var(--line)}
nav.tabs a{padding:8px 13px;border-radius:999px;font-size:13.5px;color:var(--muted);border:1px solid transparent}
nav.tabs a:hover{background:#151a24;text-decoration:none;color:var(--text)}
nav.tabs a.active{background:rgba(88,101,242,.16);border-color:rgba(88,101,242,.5);color:#cfd5ff;font-weight:600}
.guilds{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.guild{display:flex;align-items:center;gap:14px;padding:16px;border:1px solid var(--line);border-radius:var(--radius);
background:linear-gradient(180deg,var(--panel),var(--panel2));transition:transform .15s,border-color .15s;box-shadow:var(--shadow)}
.guild:hover{border-color:rgba(88,101,242,.55);transform:translateY(-2px);text-decoration:none}
.avatar{width:44px;height:44px;border-radius:12px;background:#2a3243;display:grid;place-items:center;font-weight:800;overflow:hidden;flex:none}
.avatar img{width:100%;height:100%;object-fit:cover}
.hero{padding:56px 24px 34px;text-align:center}
.hero h1{font-size:clamp(28px,4.2vw,44px);letter-spacing:-1.4px;margin-bottom:16px;line-height:1.1}
.hero p{color:var(--muted);max-width:640px;margin:0 auto 26px;font-size:16.5px}
.feature{padding:18px;border:1px solid var(--line);border-radius:var(--radius);background:var(--panel)}
.feature b{display:block;margin-bottom:4px}
.price{font-size:13px;color:var(--muted)}
.chart{width:100%;height:170px}
footer.foot{color:#5f6a7f;font-size:12.5px;text-align:center;padding:26px;border-top:1px solid var(--line)}
.checklist{max-height:440px;overflow:auto;padding-right:6px}
.checklist .check{align-items:flex-start}
.checklist .check span{display:block}
.checklist .check code{font-size:12.5px}
.toast{display:none}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 18px}
.toolbar input[type=search]{max-width:380px}
.catfilters{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 20px}
.catfilters button{background:#151a24;border:1px solid var(--line);color:var(--muted);font-weight:600;font-size:12.5px;padding:7px 12px;border-radius:999px;box-shadow:none}
.catfilters button:hover{filter:none;background:#1c2330;color:var(--text);transform:none}
.catfilters button.active{background:rgba(88,101,242,.2);border-color:rgba(88,101,242,.55);color:#cfd5ff}
.setup-steps{counter-reset:step;list-style:none;padding:0;margin:0 0 18px}
.setup-steps li{position:relative;padding:0 0 16px 42px;color:var(--muted)}
.setup-steps li:before{counter-increment:step;content:counter(step);position:absolute;left:0;top:-2px;width:26px;height:26px;border-radius:50%;
display:grid;place-items:center;background:rgba(88,101,242,.2);border:1px solid rgba(88,101,242,.5);color:#cfd5ff;font-weight:700;font-size:12.5px}
.setup-steps b{color:var(--text)}
.copyrow{display:flex;gap:8px;flex-wrap:wrap}
.copyrow input{flex:1;min-width:240px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px}
@media(max-width:760px){
header.top{flex-wrap:wrap;padding:12px 14px}.top nav{width:100%;margin-left:0;justify-content:flex-start;flex-wrap:wrap}
main{padding:22px 14px 70px}table{font-size:13px}
nav.tabs{flex-wrap:nowrap;overflow-x:auto;padding-bottom:10px}
nav.tabs a{white-space:nowrap}
}
`;

function nav({ user, loginUrl, active }) {
  const link = (href, label, key) => `<a href="${href}"${active === key ? ' style="color:var(--text);background:#151a24"' : ''}>${label}</a>`;
  return `<header class="top">
    <a class="brand" href="/"><span class="logo">∿</span> SyntaxBot</a>
    <nav>
      ${link('/commands', 'Commands', 'commands')}
      ${user ? link('/dashboard', 'Servers', 'dashboard') : ''}
      ${user?.owner ? link('/admin', 'Owner panel', 'admin') : ''}
      ${
        user
          ? `<span class="user"><img src="${e(user.avatar)}" alt=""> ${e(user.username)}</span>
             <a href="/auth/logout" class="btn small secondary">Sign out</a>`
          : `<a href="${e(loginUrl)}" class="btn small">Sign in with Discord</a>`
      }
    </nav>
  </header>`;
}

export function layout({ title, user, loginUrl, body, active = '', flash = null }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)} · SyntaxBot</title>
<meta name="description" content="Configure SyntaxBot — the Discord bot that learns how your server talks.">
<style>${CSS}</style>
</head>
<body>
${nav({ user, loginUrl, active })}
${body}
<footer class="foot">SyntaxBot · self-hosted Discord bot · original implementation</footer>
</body>
</html>`;
}

export function flashBlock(flash) {
  if (!flash) return '';
  return `<div class="flash ${flash.type === 'error' ? 'error' : 'ok'}">${e(flash.message)}</div>`;
}

export function landingPage({ user, loginUrl, stats, flash, loginStatus }) {
  const body = `<main>
  ${flashBlock(flash)}
  ${loginNotice(loginStatus)}
  <section class="hero">
    <h1>Your server already has a voice.<br>Let it speak for itself.</h1>
    <p>SyntaxBot learns the way your members actually type, then generates sentences, memes, quote cards and comics from those patterns — on demand or automatically.</p>
    <a class="btn" href="${user ? '/dashboard' : e(loginUrl)}">${user ? 'Open the dashboard' : 'Sign in with Discord'}</a>
    <a class="btn secondary" href="/commands" style="margin-left:8px">Browse commands</a>
  </section>
  <section class="grid cols-3" style="margin-bottom:22px">
    <div class="card"><div class="stat">${stats.guilds}</div><div class="stat-label">servers configured</div></div>
    <div class="card"><div class="stat">${stats.messages.toLocaleString('en-US')}</div><div class="stat-label">messages learned</div></div>
    <div class="card"><div class="stat">${stats.generated.toLocaleString('en-US')}</div><div class="stat-label">generations published</div></div>
  </section>
  <section class="grid cols-2">
    <div class="feature"><b>Markov text engine</b><span class="muted">Per-channel transition counts in SQLite, so every channel keeps its own personality and nothing is shared between servers.</span></div>
    <div class="feature"><b>Real image generation</b><span class="muted">Impact memes, demotivational posters, rage panels, quote cards, comic strips and emoji tiles — rendered on the server, no external meme API.</span></div>
    <div class="feature"><b>Automatic posting</b><span class="muted">After N messages, on a fixed or randomised timer, or on joins, boosts and a daily post.</span></div>
    <div class="feature"><b>Privacy first</b><span class="muted">Members can export or delete their data, admins can exclude channels, and every generated message is sanitised before it is sent.</span></div>
  </section>
</main>`;
  return layout({ title: 'Learns how your server talks', user, loginUrl, body });
}

/**
 * Shown when Discord will not accept the OAuth2 callback (usually a redirect URL
 * that was never registered). Explains the exact fix instead of letting people
 * land on Discord's generic "Invalid OAuth2 redirect_uri" page.
 */
export function loginNotice(status) {
  if (!status || status.ok) return '';
  if (!status.checked) return '';
  return `<div class="flash error" style="display:block">
    <b>Dashboard sign-in is not ready yet.</b>
    <div style="margin:6px 0 8px">${e(status.problem || 'Discord rejected the login redirect.')}</div>
    <div class="muted" style="font-size:13px">One-time fix: open <a href="https://discord.com/developers/applications/${e(status.clientId || '')}/oauth2" target="_blank" rel="noreferrer">Developer Portal → OAuth2 → Redirects</a> and add <code>${e(status.redirectUri)}</code>, then reload this page.</div>
  </div>`;
}

export function loginSetupPage({ user, loginUrl, loginStatus, flash }) {
  const status = loginStatus || {};
  const body = `<main>
  ${flashBlock(flash)}
  <h1>Connect sign-in</h1>
  <p class="lead">Discord will only return people to a redirect URL that is registered on the bot's application. It cannot be set through the API, so this is a one-time step in the Developer Portal.</p>
  ${loginNotice(status)}
  <div class="grid cols-2">
    <div class="card">
      <h2>One-time setup</h2>
      <ol class="setup-steps">
        <li><b>Open the application.</b> Developer Portal → your app → <b>OAuth2</b>.</li>
        <li><b>Add the redirect.</b> Paste the URL below into <b>Redirects</b> and save.</li>
        <li><b>Reload this page.</b> Sign in with Discord becomes available immediately.</li>
      </ol>
      <label>Redirect URL to register</label>
      <div class="copyrow">
        <input id="redirect-uri" type="text" readonly value="${e(status.redirectUri || '')}">
        <button type="button" class="btn secondary" data-copy-redirect>Copy</button>
      </div>
      <p style="margin:16px 0 0">
        <a class="btn" href="https://discord.com/developers/applications/${e(status.clientId || '')}/oauth2" target="_blank" rel="noreferrer">Open OAuth2 settings</a>
      </p>
    </div>
    <div class="card">
      <h2>What the dashboard checked</h2>
      <table>
        <tr><td>Public URL</td><td><code>${e(status.publicUrl || '')}</code></td></tr>
        <tr><td>Callback</td><td><code>${e(status.redirectUri || '')}</code></td></tr>
        <tr><td>Registered URLs</td><td>${status.registered?.length ? status.registered.map((uri) => `<code>${e(uri)}</code>`).join('<br>') : '<span class="badge warn">none</span>'}</td></tr>
        <tr><td>Status</td><td>${status.ok ? '<span class="badge ok">ready</span>' : '<span class="badge warn">waiting for the redirect URL</span>'}</td></tr>
      </table>
      <p class="muted" style="margin:14px 0 0;font-size:12.5px">The bot keeps running while this is incomplete — only the web sign-in waits.</p>
    </div>
  </div>
</main>
<script>
(() => {
  const button = document.querySelector('[data-copy-redirect]');
  const input = document.querySelector('#redirect-uri');
  if (!button || !input) return;
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(input.value); } catch { input.select(); document.execCommand('copy'); }
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
})();
</script>`;
  return layout({ title: 'Connect sign-in', user, loginUrl, body });
}

export function guildPicker({ user, loginUrl, guilds, botGuilds, flash }) {
  const cards = guilds
    .map((guild) => {
      const icon = guild.icon ? `<img src="${e(guild.icon)}" alt="">` : guild.name.slice(0, 2).toUpperCase();
      const present = botGuilds.has(guild.id);
      return `<a class="guild" href="/dashboard/${guild.id}">
        <span class="avatar">${icon}</span>
        <span style="flex:1"><b>${e(guild.name)}</b><br><small class="muted">${present ? 'bot is in this server' : 'bot not added yet'}</small></span>
        <span class="badge ${present ? 'ok' : 'warn'}">${present ? 'Ready' : 'Invite'}</span>
      </a>`;
    })
    .join('');
  const body = `<main>
  ${flashBlock(flash)}
  <h1>Choose a server</h1>
  <p class="lead">You can configure servers where you have <b>Manage Server</b>.</p>
  ${guilds.length ? `<section class="guilds">${cards}</section>` : `<div class="card"><b>No manageable servers found.</b><p class="muted">Either you do not have Manage Server anywhere, or Discord did not return your guild list. Try signing out and back in.</p></div>`}
</main>`;
  return layout({ title: 'Your servers', user, loginUrl, body });
}

export function tabs(guildId, active) {
  const items = [
    ['overview', 'Overview', `/dashboard/${guildId}`],
    ['commands', 'Commands', `/dashboard/${guildId}/commands`],
    ['settings', 'Settings', `/dashboard/${guildId}/settings`],
    ['channels', 'Channels', `/dashboard/${guildId}/channels`],
    ['automation', 'Automation', `/dashboard/${guildId}/automation`],
    ['welcome', 'Welcome', `/dashboard/${guildId}/welcome`],
    ['leveling', 'Leveling', `/dashboard/${guildId}/leveling`],
    ['leaderboards', 'Leaderboards', `/dashboard/${guildId}/leaderboards`],
    ['staff', 'Staff', `/dashboard/${guildId}/staff`],
    ['vouches', 'Vouches', `/dashboard/${guildId}/vouches`],
    ['moderation', 'Moderation', `/dashboard/${guildId}/moderation`],
    ['boosters', 'Boosters', `/dashboard/${guildId}/boosters`],
    ['filters', 'Filters', `/dashboard/${guildId}/filters`],
    ['stats', 'Statistics', `/dashboard/${guildId}/stats`],
    ['data', 'Data', `/dashboard/${guildId}/data`],
    ['premium', 'Premium', `/dashboard/${guildId}/premium`],
  ];
  return `<nav class="tabs">${items
    .map(([key, label, href]) => `<a href="${href}" class="${key === active ? 'active' : ''}">${label}</a>`)
    .join('')}</nav>`;
}

export function guildHeader(guild, { premium, premiumUntil, present }) {
  const icon = guild.icon ? `<img src="${e(guild.icon)}" alt="">` : e(guild.name.slice(0, 2).toUpperCase());
  return `<div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">
    <span class="avatar" style="width:52px;height:52px">${icon}</span>
    <div><h1 style="margin:0">${e(guild.name)}</h1>
    <div class="muted" style="font-size:13px">ID ${guild.id} ${premium ? '· <span class="badge premium">Premium</span>' : '· <span class="badge">Free</span>'} ${present ? '' : '· <span class="badge warn">bot not in server</span>'}</div></div>
  </div>`;
}

export function overviewPage({ user, loginUrl, guild, guildMeta, settings, stats, daily, channels, premium, limits, flash, botPresent }) {
  const chart = barChart(daily);
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'overview')}
  ${botPresent ? '' : `<div class="flash error">The bot is not in this server. <a href="${e(guildMeta.invite)}">Add it</a>, then reload this page.</div>`}
  <section class="grid cols-3" style="margin-bottom:16px">
    <div class="card"><div class="stat">${stats.messages.toLocaleString('en-US')}</div><div class="stat-label">messages learned</div></div>
    <div class="card"><div class="stat">${stats.transitions.toLocaleString('en-US')}</div><div class="stat-label">text transitions</div></div>
    <div class="card"><div class="stat">${stats.images.toLocaleString('en-US')}</div><div class="stat-label">images collected</div></div>
  </section>
  <section class="grid cols-2">
    <div class="card">
      <h2>Last 14 days</h2>
      ${chart}
      <p class="muted" style="font-size:12.5px;margin:10px 0 0">Blue = messages learned, purple = generations published.</p>
    </div>
    <div class="card">
      <h2>Current setup</h2>
      <table>
        <tr><td>Learning</td><td>${settings.read_enabled ? '<span class="badge ok">on</span>' : '<span class="badge">off</span>'}</td></tr>
        <tr><td>Automatic generation</td><td>${settings.autogen_enabled ? '<span class="badge ok">on</span>' : '<span class="badge">off</span>'}</td></tr>
        <tr><td>Post every</td><td>${settings.autogen_every} messages</td></tr>
        <tr><td>Timer</td><td>${settings.interval_min ? `${settings.interval_min}–${settings.interval_max || settings.interval_min} min` : 'off'}</td></tr>
        <tr><td>Channels in automation</td><td>${channels}</td></tr>
        <tr><td>Generation types</td><td>${escapeList(settings.autogen_types)}</td></tr>
        <tr><td>Language</td><td>${settings.language}</td></tr>
        <tr><td>Premium</td><td>${premium ? `until ${new Date(settings.premium_until * 1000).toLocaleDateString()}` : 'free plan'}</td></tr>
      </table>
      <p style="margin:16px 0 0"><a class="btn small secondary" href="/dashboard/${guild.id}/settings">Edit settings</a></p>
    </div>
  </section>
</main>`;
  return layout({ title: guild.name, user, loginUrl, body });
}

export function settingsPage({ user, loginUrl, guild, settings, premium, limits, flash, botPresent }) {
  const typeOptions = limits.autogenTypes;
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'settings')}
  <form method="post" action="/dashboard/${guild.id}/settings" class="grid cols-2">
    <div class="card">
      <h2>General</h2>
      <div class="field"><label>Language</label>
        <select name="language">
          <option value="en" ${settings.language === 'en' ? 'selected' : ''}>English</option>
          <option value="ru" ${settings.language === 'ru' ? 'selected' : ''}>Русский</option>
        </select>
      </div>
      <div class="field"><label>Legacy prefix (leave empty to disable)</label>
        <input type="text" name="prefix" maxlength="3" value="${e(settings.prefix || '')}" placeholder="!">
        <small class="muted">Enables typed commands such as <code>!gen</code> next to slash commands.</small>
      </div>
      <div class="field"><label>Messages between automatic posts</label>
        <input type="number" name="autogen_every" min="${limits.minAutogenEvery}" max="10000" value="${settings.autogen_every}">
        <small class="muted">Minimum on your plan: ${limits.minAutogenEvery}</small>
      </div>
      <div class="row">
        <div class="field"><label>Timer minimum (minutes)</label>
          <input type="number" name="interval_min" min="0" max="1440" value="${settings.interval_min}"></div>
        <div class="field"><label>Timer maximum</label>
          <input type="number" name="interval_max" min="0" max="1440" value="${settings.interval_max}"></div>
      </div>
      <small class="muted">Minimum timer on your plan: ${limits.minIntervalMinutes} minutes. Set both to 0 to disable the timer.</small>
    </div>
    <div class="card">
      <h2>Behaviour</h2>
      <label class="check"><input type="checkbox" name="read_enabled" value="1" ${settings.read_enabled ? 'checked' : ''}><span>Learn from messages</span></label>
      <label class="check"><input type="checkbox" name="autogen_enabled" value="1" ${settings.autogen_enabled ? 'checked' : ''}><span>Automatic generation</span></label>
      <label class="check"><input type="checkbox" name="mentions_enabled" value="1" ${settings.mentions_enabled ? 'checked' : ''}><span>Allow mentions in generated output</span></label>
      <label class="check"><input type="checkbox" name="links_enabled" value="1" ${settings.links_enabled ? 'checked' : ''}><span>Allow links in generated output</span></label>
      <h3 style="margin-top:20px">Generation types</h3>
      ${typeOptions
        .map(
          (type) => `<label class="check"><input type="checkbox" name="types" value="${type}" ${settings.autogen_types.includes(type) ? 'checked' : ''}><span>${type}</span></label>`,
        )
        .join('')}
      <p style="margin:18px 0 0"><button type="submit">Save changes</button></p>
    </div>
  </form>
</main>`;
  return layout({ title: `Settings · ${guild.name}`, user, loginUrl, body });
}

export function channelsPage({ user, loginUrl, guild, channels, overrides, premium, limits, flash, botPresent }) {
  const rows = channels
    .map((channel) => {
      const override = overrides.find((row) => row.channel_id === channel.id) || {};
      return `<tr>
        <td><b>#${e(channel.name)}</b><br><small class="muted">${channel.id}</small></td>
        <td>
          <form method="post" action="/dashboard/${guild.id}/channels/${channel.id}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <input type="hidden" name="name" value="${e(channel.name)}">
            <label class="check" style="margin:0;padding:6px 10px"><input type="checkbox" name="read_enabled" value="1" ${override.read_enabled !== 0 ? 'checked' : ''}><span>Read</span></label>
            <label class="check" style="margin:0;padding:6px 10px"><input type="checkbox" name="autogen_enabled" value="1" ${override.autogen_enabled === 1 ? 'checked' : ''}><span>Auto</span></label>
            <input type="number" name="autogen_every" min="0" max="10000" value="${override.autogen_every ?? ''}" placeholder="every N" style="width:110px">
            <button class="btn small secondary" type="submit">Save</button>
          </form>
        </td>
      </tr>`;
    })
    .join('');

  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'channels')}
  <div class="card" style="margin-bottom:16px">
    <h2>Per-channel configuration</h2>
    <p class="muted" style="margin-top:0">Read = learn messages. Auto = include in automatic generation (${limits.maxAutogenChannels} channels max on your plan). Channel overrides win over server defaults.</p>
    ${
      channels.length
        ? `<table><thead><tr><th>Channel</th><th>Configuration</th></tr></thead><tbody>${rows}</tbody></table>`
        : `<p class="muted">No text channels found. ${botPresent ? '' : 'Add the bot to this server first.'}</p>`
    }
  </div>
</main>`;
  return layout({ title: `Channels · ${guild.name}`, user, loginUrl, body });
}

export function automationPage({ user, loginUrl, guild, settings, activeChannels, premium, limits, flash, botPresent }) {
  const events = [
    ['member_join', 'When a member joins'],
    ['member_leave', 'When a member leaves'],
    ['boost', 'When someone boosts the server'],
    ['daily', 'Once a day'],
  ];
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'automation')}
  <form method="post" action="/dashboard/${guild.id}/automation" class="grid cols-2">
    <div class="card">
      <h2>Automation switches</h2>
      <label class="check"><input type="checkbox" name="autogen_enabled" value="1" ${settings.autogen_enabled ? 'checked' : ''}><span>Automatic generation</span></label>
      <label class="check"><input type="checkbox" name="randomize_interval" value="1" ${settings.randomize_interval ? 'checked' : ''}><span>Randomise the timer between min and max</span></label>
      <div class="row" style="margin-top:14px">
        <div class="field"><label>Timer min (minutes)</label><input type="number" name="interval_min" min="0" max="1440" value="${settings.interval_min}"></div>
        <div class="field"><label>Timer max</label><input type="number" name="interval_max" min="0" max="1440" value="${settings.interval_max}"></div>
      </div>
      <div class="field"><label>Messages between posts</label><input type="number" name="autogen_every" min="${limits.minAutogenEvery}" max="10000" value="${settings.autogen_every}"></div>
      <h3 style="margin-top:18px">Event triggers</h3>
      ${events
        .map(
          ([value, label]) => `<label class="check"><input type="checkbox" name="events" value="${value}" ${settings.event_types.includes(value) ? 'checked' : ''}><span>${label}</span></label>`,
        )
        .join('')}
      <p style="margin:18px 0 0"><button type="submit">Save automation</button></p>
    </div>
    <div class="card">
      <h2>Active channels</h2>
      <p class="muted" style="margin-top:0">Automatic posts go to the channels you enable below. ${activeChannels.length}/${limits.maxAutogenChannels} in use.</p>
      ${
        activeChannels.length
          ? `<table>${activeChannels
              .map(
                (channel) => `<tr><td>#${e(channel.name)}</td><td style="text-align:right"><form method="post" action="/dashboard/${guild.id}/automation/channels/${channel.id}">
                  <input type="hidden" name="action" value="remove">
                  <button class="btn small danger" type="submit">Remove</button></form></td></tr>`,
              )
              .join('')}</table>`
          : '<p class="muted">No channels yet.</p>'
      }
      <p class="muted" style="font-size:12.5px">Add channels on the <a href="/dashboard/${guild.id}/channels">Channels</a> tab by ticking “Auto”.</p>
    </div>
  </form>
</main>`;
  return layout({ title: `Automation · ${guild.name}`, user, loginUrl, body });
}

export function filtersPage({ user, loginUrl, guild, filters, premium, limits, flash, botPresent }) {
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'filters')}
  <div class="grid cols-2">
    <div class="card">
      <h2>Add a filter</h2>
      <p class="muted" style="margin-top:0">Messages containing a filtered word are ignored while learning. ${filters.length}/${limits.maxFilters} used.</p>
      <form method="post" action="/dashboard/${guild.id}/filters">
        <input type="hidden" name="action" value="add">
        <div class="field"><label>Word</label><input type="text" name="word" maxlength="40" required></div>
        <button type="submit">Add filter</button>
      </form>
    </div>
    <div class="card">
      <h2>Current filters</h2>
      ${
        filters.length
          ? `<table>${filters
              .map(
                (word) => `<tr><td><code>${e(word)}</code></td><td style="text-align:right">
                <form method="post" action="/dashboard/${guild.id}/filters"><input type="hidden" name="action" value="remove"><input type="hidden" name="word" value="${e(word)}">
                <button class="btn small secondary" type="submit">Remove</button></form></td></tr>`,
              )
              .join('')}</table>`
          : '<p class="muted">No filters yet.</p>'
      }
    </div>
  </div>
</main>`;
  return layout({ title: `Filters · ${guild.name}`, user, loginUrl, body });
}

export function statsPage({ user, loginUrl, guild, settings, stats, daily, premium, flash, botPresent }) {
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'stats')}
  <div class="grid cols-3" style="margin-bottom:16px">
    <div class="card"><div class="stat">${stats.messages.toLocaleString('en-US')}</div><div class="stat-label">messages stored</div></div>
    <div class="card"><div class="stat">${stats.channels}</div><div class="stat-label">channels learned</div></div>
    <div class="card"><div class="stat">${stats.transitions.toLocaleString('en-US')}</div><div class="stat-label">markov transitions</div></div>
  </div>
  <div class="card" style="margin-bottom:16px">
    <h2>Activity, last 14 days</h2>
    ${barChart(daily, { tall: true })}
    <table style="margin-top:18px">
      <thead><tr><th>Day</th><th>Learned</th><th>Generated</th><th>Commands</th></tr></thead>
      <tbody>${daily.length ? daily.map((row) => `<tr><td>${row.day}</td><td>${row.learned}</td><td>${row.generated}</td><td>${row.commands}</td></tr>`).join('') : '<tr><td colspan="4" class="muted">No activity recorded yet.</td></tr>'}</tbody>
    </table>
  </div>
  <div class="card">
    <h2>Quality tips</h2>
    <ul class="muted" style="margin:0;padding-left:18px;line-height:1.8">
      <li>Around 500+ learned messages per channel is where output starts sounding like the server.</li>
      <li>Exclude meme and bot channels so the chain focuses on real conversation.</li>
      <li>Different channels keep separate patterns — enable automation where the vibe fits.</li>
      <li>Use filters for words that should never appear in generated text.</li>
    </ul>
  </div>
</main>`;
  return layout({ title: `Statistics · ${guild.name}`, user, loginUrl, body });
}

export function premiumPage({ user, loginUrl, guild, settings, premium, limits, freeLimits, flash, botPresent }) {
  const rows = [
    ['Generation cooldown', `${freeLimits.cooldownSeconds}s`, `${limits.cooldownSeconds}s`],
    ['Automatic channels', freeLimits.maxAutogenChannels, limits.maxAutogenChannels],
    ['Minimum timer', `${freeLimits.minIntervalMinutes} min`, `${limits.minIntervalMinutes} min`],
    ['Messages between posts', freeLimits.minAutogenEvery, limits.minAutogenEvery],
    ['Word filters', freeLimits.maxFilters, limits.maxFilters],
    ['Generation types', freeLimits.autogenTypes.length, limits.autogenTypes.length],
    ['Emoji tile images', '—', 'yes'],
  ];
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'premium')}
  <div class="grid cols-2">
    <div class="card">
      <h2>${premium ? 'Premium is active' : 'Free plan'}</h2>
      <p class="muted" style="margin-top:0">${premium ? `Active until ${new Date(settings.premium_until * 1000).toLocaleDateString()}.` : 'The free plan includes every command, the text engine, all image styles from commands, and up to 3 automatic channels.'}</p>
      <table><thead><tr><th>Feature</th><th>Free</th><th>Premium</th></tr></thead>
      <tbody>${rows.map(([name, free, pro]) => `<tr><td>${name}</td><td>${free}</td><td><b>${pro}</b></td></tr>`).join('')}</tbody></table>
    </div>
    <div class="card">
      <h2>Activate a key</h2>
      <p class="muted" style="margin-top:0">Premium keys are issued by the bot operator. Paste a key to extend this server.</p>
      <form method="post" action="/dashboard/${guild.id}/premium/redeem">
        <div class="field"><label>Premium key</label><input type="text" name="key" required maxlength="80" placeholder="SB-XXXX-XXXX-XXXX"></div>
        <button type="submit">Activate premium</button>
      </form>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">Self-hosting? Mint keys with <code>npm run premium-key</code>.</p>
    </div>
  </div>
</main>`;
  return layout({ title: `Premium · ${guild.name}`, user, loginUrl, body });
}

function formatUptime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function adminPage({
  user,
  loginUrl,
  keys,
  flash,
  stats,
  owners = [],
  ownerOnly = [],
  commands = [],
  adminUserIds = [],
  bot = null,
}) {
  const rows = keys
    .map(
      (key) => `<tr><td><code>${e(key.key)}</code></td><td>${key.duration_days}d</td><td>${key.redeemed_at ? `redeemed by ${e(key.redeemed_guild || '')}` : '<span class="badge ok">unused</span>'}</td><td>${new Date(key.created_at * 1000).toLocaleDateString()}</td></tr>`,
    )
    .join('');
  const ownerRows = owners
    .map(
      (owner) => `<tr><td>${e(owner.id)}</td><td>${owner.source === 'env' ? '<span class="badge">BOT_OWNER_IDS</span>' : '<span class="badge ok">added</span>'}</td><td style="text-align:right">${
        owner.source === 'env'
          ? ''
          : `<form method="post" action="/admin/owners"><input type="hidden" name="action" value="remove"><input type="hidden" name="user_id" value="${e(owner.id)}"><button class="btn small danger" type="submit">Remove</button></form>`
      }</td></tr>`,
    )
    .join('');
  const ownerOnlySet = new Set(ownerOnly);
  const commandRows = commands
    .map(
      (command) => `<label class="check"><input type="checkbox" name="commands" value="${e(command.name)}" ${ownerOnlySet.has(command.name) ? 'checked' : ''} ${command.name === 'botowner' ? 'disabled checked' : ''}><span><code>/${e(command.name)}</code> — ${e(command.description || '')}</span></label>`,
    )
    .join('');
  const guardedNote = ownerOnlySet.has('botowner')
    ? ''
    : '<p class="muted" style="font-size:12.5px">Saving adds <code>/botowner</code> back — it must stay owner-only so the list cannot be edited by someone who is not an owner.</p>';
  const body = `<main>
  ${flashBlock(flash)}
  <h1>Owner panel</h1>
  <p class="lead">Everything an instance owner needs: bot health, owners, premium keys and which commands stay owner-only.</p>
  <section class="grid cols-3" style="margin-bottom:16px">
    <div class="card">
      <h3>Bot status</h3>
      <p style="margin:0 0 4px"><b>${e(bot ? bot.tag : 'not connected')}</b></p>
      <p class="muted" style="margin:0;font-size:13px">${bot ? `${bot.guilds} server${bot.guilds === 1 ? '' : 's'} · ${bot.ping === null ? 'no gateway ping' : `${bot.ping} ms`}` : 'No gateway client in this process'}</p>
      <p class="muted" style="margin:6px 0 0;font-size:13px">Uptime ${e(formatUptime(bot?.uptimeSeconds))}</p>
    </div>
    <div class="card">
      <h3>Instance totals</h3>
      <p class="stat" style="font-size:24px;margin:0">${stats.guilds} <span class="stat-label">servers</span></p>
      <p class="muted" style="margin:6px 0 0;font-size:13px">${stats.messages.toLocaleString('en-US')} messages learned<br>${stats.generated.toLocaleString('en-US')} generations published</p>
    </div>
    <div class="card">
      <h3>Access</h3>
      <p class="muted" style="margin:0;font-size:13px">${owners.length} bot owner${owners.length === 1 ? '' : 's'}<br>${ownerOnlySet.size} owner-only command${ownerOnlySet.size === 1 ? '' : 's'}<br>${adminUserIds.length} ADMIN_USER_IDS operator${adminUserIds.length === 1 ? '' : 's'}</p>
      <p class="muted" style="margin:6px 0 0;font-size:12.5px">${adminUserIds.length ? `Operators: ${adminUserIds.map((id) => e(id)).join(', ')}` : 'No extra ADMIN_USER_IDS configured.'}</p>
    </div>
  </section>
  <div class="grid cols-2" style="margin-bottom:16px">
    <div class="card">
      <h2>Owner-only commands</h2>
      <p class="muted">Only bot owners can run the commands ticked below. Everyone else gets “restricted to the bot owner”. <code>/premium redeem</code> always stays available to server managers.</p>
      ${commands.length
        ? `<form method="post" action="/admin/commands">
            <div class="checklist">${commandRows}</div>
            ${guardedNote}
            <p style="margin:14px 0 0"><button type="submit">Save owner-only commands</button></p>
          </form>`
        : '<p class="muted">No commands are registered in this process.</p>'}
    </div>
    <div class="card">
      <h2>Bot owners</h2>
      <p class="muted" style="margin-top:0">Owners may run the owner-only commands and open this panel. Accounts from <code>BOT_OWNER_IDS</code> are permanent.</p>
    <form method="post" action="/admin/owners" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:14px">
      <div class="field" style="flex:1;min-width:220px;margin:0"><label>Discord user ID</label><input type="text" name="user_id" maxlength="32" placeholder="123456789012345678" required></div>
      <button type="submit">Add owner</button>
    </form>
      ${owners.length ? `<table><thead><tr><th>Account</th><th>Source</th><th></th></tr></thead><tbody>${ownerRows}</tbody></table>` : '<p class="muted">No owners configured.</p>'}
    </div>
  </div>
  <div class="grid cols-2">
    <div class="card">
      <h2>Mint a premium key</h2>
      <form method="post" action="/admin/keys">
        <div class="field"><label>Duration (days)</label><input type="number" name="days" min="1" max="3650" value="30"></div>
        <div class="field"><label>Note (optional)</label><input type="text" name="note" maxlength="120" placeholder="for @community"></div>
        <button type="submit">Create key</button>
      </form>
    </div>
    <div class="card">
      <h2>Recent keys</h2>
      ${keys.length ? `<table><thead><tr><th>Key</th><th>Days</th><th>Status</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No keys yet.</p>'}
    </div>
  </div>
</main>`;
  return layout({ title: 'Owner panel', user, loginUrl, body });
}

export function errorPage({ user, loginUrl, title, message, status }) {
  const body = `<main><h1>${status || ''} ${e(title)}</h1><p class="lead">${e(message)}</p><p><a class="btn" href="/dashboard">Back to the dashboard</a></p></main>`;
  return layout({ title, user, loginUrl, body });
}

function escapeList(values) {
  return values?.length ? values.map((value) => e(value)).join(', ') : '—';
}

export function barChart(rows, { tall = false } = {}) {
  const days = rows.length ? rows : [];
  if (!days.length) return '<p class="muted">No data yet.</p>';
  const width = 720;
  const height = tall ? 220 : 170;
  const pad = 26;
  const max = Math.max(4, ...days.map((row) => Math.max(row.learned, row.generated)));
  const step = (width - pad * 2) / days.length;
  const barW = Math.max(6, step / 3.2);
  const bars = days
    .map((row, index) => {
      const x = pad + index * step;
      const learnedH = Math.round(((height - 40) * row.learned) / max);
      const generatedH = Math.round(((height - 40) * row.generated) / max);
      return `<g>
        <rect x="${x}" y="${height - 24 - learnedH}" width="${barW}" height="${learnedH}" rx="3" fill="#5865f2"></rect>
        <rect x="${x + barW + 3}" y="${height - 24 - generatedH}" width="${barW}" height="${generatedH}" rx="3" fill="#a855f7"></rect>
        <text x="${x}" y="${height - 8}" fill="#6b7589" font-size="9">${row.day.slice(5)}</text>
      </g>`;
    })
    .join('');
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Activity chart">${bars}</svg>`;
}
