/**
 * Dashboard pages for the modules that live outside the generation engine:
 * welcome embeds, XP and leveling, automatic leaderboards, the staff ladder,
 * vouches, moderation statistics, booster roles and the data/privacy page.
 *
 * Same rules as views.js: server-rendered strings, every value escaped.
 */
import { escapeHtml as e } from './html.js';
import { layout, guildHeader, tabs, flashBlock } from './views.js';

function frame({ title, user, loginUrl, guild, premium, botPresent, flash, active, body, subtitle = '' }) {
  return layout({
    title: `${title} · ${guild.name}`,
    user,
    loginUrl,
    body: `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, active)}
  ${subtitle ? `<p class="lead">${subtitle}</p>` : ''}
  ${body}
</main>`,
  });
}

function channelSelect(name, channels, selected, { includeEmpty = false, emptyLabel = 'None' } = {}) {
  const options = channels
    .map(
      (channel) =>
        `<option value="${e(channel.id)}" ${channel.id === selected ? 'selected' : ''}>#${e(channel.name)}</option>`,
    )
    .join('');
  const empty = includeEmpty
    ? `<option value="" ${!selected ? 'selected' : ''}>${e(emptyLabel)}</option>`
    : '';
  return `<select name="${name}">${empty}${options}</select>`;
}

function roleSelect(name, roles, selected, { includeEmpty = false, emptyLabel = 'None' } = {}) {
  const options = roles
    .map((role) => `<option value="${e(role.id)}" ${role.id === selected ? 'selected' : ''}>${e(role.name)}</option>`)
    .join('');
  const empty = includeEmpty
    ? `<option value="" ${!selected ? 'selected' : ''}>${e(emptyLabel)}</option>`
    : '';
  return `<select name="${name}">${empty}${options}</select>`;
}

function check(name, label, checked, value = '1') {
  return `<label class="check"><input type="checkbox" name="${name}" value="${e(value)}" ${checked ? 'checked' : ''}><span>${e(label)}</span></label>`;
}

function when(seconds) {
  if (!seconds) return '—';
  return new Date(seconds * 1000).toLocaleString();
}

/* ------------------------------------------------------------------ Welcome */

const WELCOME_PLACEHOLDERS = ['{user}', '{server}', '{memberCount}', '{accountAge}', '{joinedAt}', '{invitedBy}'];

function previewText(value, guild) {
  return String(value || '')
    .replace(/\{user\}/g, '@newmember')
    .replace(/\{server\}/g, guild.name)
    .replace(/\{memberCount\}/g, '128')
    .replace(/\{accountAge\}/g, '3 years')
    .replace(/\{joinedAt\}/g, new Date().toLocaleString())
    .replace(/\{invitedBy\}/g, '@inviter');
}

export function welcomePage({ user, loginUrl, guild, settings, channels, premium, botPresent, flash }) {
  const current = settings || {
    channel_id: '',
    title: 'Welcome to {server}!',
    description: 'Hello {user}, welcome to **{server}**! We hope you enjoy your time here!',
    banner_url: null,
    color: null,
    layout: 'card',
  };
  const placeholders = WELCOME_PLACEHOLDERS.map((token) => `<code>${e(token)}</code>`).join(' ');
  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>Welcome embed</h2>
      <form method="post" action="/dashboard/${guild.id}/welcome">
        <div class="field"><label>Channel</label>${channelSelect('channel_id', channels, current.channel_id, { includeEmpty: true, emptyLabel: 'Choose a channel' })}</div>
        <div class="field"><label>Title</label><input type="text" name="title" maxlength="256" value="${e(current.title)}" required></div>
        <div class="field"><label>Message</label><textarea name="description" rows="5" maxlength="2000" required>${e(current.description)}</textarea>
          <small class="muted">Placeholders: ${placeholders}</small></div>
        <div class="row">
          <div class="field"><label>Embed colour (optional)</label><input type="text" name="color" maxlength="7" value="${e(current.color || '')}" placeholder="#5865F2"></div>
          <div class="field"><label>Embed style</label><select name="layout">
            <option value="card"${current.layout === 'message' ? '' : ' selected'}>Rich card — title, member details and footer</option>
            <option value="message"${current.layout === 'message' ? ' selected' : ''}>Message only — your text, avatar and banner</option>
          </select></div>
        </div>
        <div class="field"><label>Banner image URL (optional, https)</label><input type="text" name="banner_url" maxlength="400" value="${e(current.banner_url || '')}" placeholder="https://…"></div>
        <button type="submit">${settings ? 'Save welcome' : 'Enable welcome'}</button>
      </form>
      ${
        settings
          ? `<form method="post" action="/dashboard/${guild.id}/welcome" style="margin-top:12px">
              <input type="hidden" name="action" value="disable">
              <button class="btn danger small" type="submit">Turn off welcome messages</button>
            </form>`
          : '<p class="muted" style="margin-top:12px">No welcome embed yet. Saving this form turns it on.</p>'
      }
    </div>
    <div class="card">
      <h2>Preview</h2>
      <div class="preview">
        ${current.layout === 'message' ? '' : `<b>${e(previewText(current.title, guild))}</b>`}
        <p style="white-space:pre-wrap;margin:${current.layout === 'message' ? '0' : '10px 0 0'}">${e(previewText(current.description, guild))}</p>
        ${current.color ? `<p class="muted" style="margin:10px 0 0;font-size:12.5px">Colour: ${e(current.color)}</p>` : ''}
        ${current.banner_url ? `<p class="muted" style="margin:12px 0 0;font-size:12.5px">Banner: ${e(current.banner_url)}</p>` : ''}
      </div>
      <h3 style="margin-top:20px">How it behaves</h3>
      <ul class="muted" style="margin:0;padding-left:18px;line-height:1.8">
        <li>Posted when a member joins, in the channel above.</li>
        <li>${current.layout === 'message' ? 'Uses your message as the full embed with the member avatar and optional banner.' : 'Includes member count, account age, join time and invite attribution when Discord can identify it.'}</li>
        <li>Use <code>/welcome test</code> in Discord to post the same embed privately.</li>
      </ul>
    </div>
  </div>`;
  return frame({
    title: 'Welcome',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'welcome',
    body,
    subtitle: 'Greet new members with a rich embed you can write here.',
  });
}

/* ----------------------------------------------------------------- Leveling */

export function levelingPage({ user, loginUrl, guild, settings, rewards, top, premium, botPresent, flash }) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const boostActive = settings.boost_until > nowSeconds;
  const icons = ['star', 'crystal', 'energy', 'hex', 'aot'];
  const iconLabels = {
    star: 'Star XP',
    crystal: 'Crystal XP',
    energy: 'Energy XP',
    hex: 'Hex XP',
    aot: 'Wings of Freedom XP',
  };
  const rewardRows = rewards
    .map(
      (reward) => `<tr><td>Level ${reward.level}</td><td>${e(reward.role_id)}</td><td style="text-align:right">
        <form method="post" action="/dashboard/${guild.id}/leveling/rewards"><input type="hidden" name="action" value="remove">
        <input type="hidden" name="level" value="${reward.level}">
        <button class="btn small secondary" type="submit">Remove</button></form></td></tr>`,
    )
    .join('');
  const topRows = top
    .map(
      (row, index) =>
        `<tr><td>${index + 1}</td><td>${e(row.user_id)}</td><td>${Number(row.total_xp).toLocaleString('en-US')} XP</td></tr>`,
    )
    .join('');

  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>XP settings</h2>
      <form method="post" action="/dashboard/${guild.id}/leveling">
        ${check('enabled', 'Award XP for messages', settings.enabled)}
        <div class="row" style="margin-top:12px">
          <div class="field"><label>Cooldown (seconds)</label><input type="number" name="cooldown_seconds" min="0" max="3600" value="${settings.cooldown_seconds}"></div>
          <div class="field"><label>XP icon</label><select name="icon_type">${icons
            .map((icon) => `<option value="${icon}" ${settings.icon_type === icon ? 'selected' : ''}>${e(iconLabels[icon])}</option>`)
            .join('')}</select></div>
        </div>
        <div class="row">
          <div class="field"><label>Minimum XP per message</label><input type="number" name="min_xp" min="0" max="1000" value="${settings.min_xp}"></div>
          <div class="field"><label>Maximum XP per message</label><input type="number" name="max_xp" min="0" max="1000" value="${settings.max_xp}"></div>
        </div>
        <div class="row">
          <div class="field"><label>Daily activity goal (messages)</label><input type="number" name="daily_goal" min="0" max="1000" value="${settings.daily_goal}"></div>
          <div class="field"><label>Daily bonus XP</label><input type="number" name="daily_bonus" min="0" max="5000" value="${settings.daily_bonus}"></div>
        </div>
        <button type="submit">Save XP settings</button>
      </form>
    </div>

    <div class="card">
      <h2>XP boost</h2>
      <p class="muted" style="margin-top:0">${
        boostActive
          ? `Active: <b>${settings.boost_multiplier}×</b> until ${e(when(settings.boost_until))}`
          : 'No boost running. Everyone earns normal XP.'
      }</p>
      <form method="post" action="/dashboard/${guild.id}/leveling/boost">
        <div class="row">
          <div class="field"><label>Multiplier</label><input type="text" name="multiplier" value="2" maxlength="5"></div>
          <div class="field"><label>Minutes</label><input type="number" name="minutes" min="1" max="10080" value="60"></div>
        </div>
        <button type="submit">Start boost</button>
      </form>
      ${
        boostActive
          ? `<form method="post" action="/dashboard/${guild.id}/leveling/boost" style="margin-top:12px">
              <input type="hidden" name="action" value="stop">
              <button class="btn danger small" type="submit">Stop boost</button></form>`
          : ''
      }
      <h3 style="margin-top:22px">Member XP</h3>
      <form method="post" action="/dashboard/${guild.id}/leveling/member">
        <div class="field"><label>Member ID</label><input type="text" name="user_id" maxlength="32" placeholder="123456789012345678" required></div>
        <div class="row">
          <div class="field"><label>Operation</label><select name="operation">
            <option value="add">Add</option><option value="remove">Remove</option>
            <option value="set">Set total</option><option value="reset">Reset to 0</option>
          </select></div>
          <div class="field"><label>Amount</label><input type="number" name="amount" min="0" max="10000000" value="100"></div>
        </div>
        <button type="submit">Apply</button>
      </form>
    </div>
  </div>

  <div class="grid cols-2" style="margin-top:16px">
    <div class="card">
      <h2>Level role rewards</h2>
      <p class="muted" style="margin-top:0">The role is granted when a member reaches the level. One role per level.</p>
      <form method="post" action="/dashboard/${guild.id}/leveling/rewards">
        <input type="hidden" name="action" value="add">
        <div class="row">
          <div class="field"><label>Level</label><input type="number" name="level" min="1" max="1000" value="5" required></div>
          <div class="field"><label>Role ID</label><input type="text" name="role_id" maxlength="32" placeholder="123456789012345678" required></div>
        </div>
        <button type="submit">Add reward</button>
      </form>
      ${rewards.length ? `<table style="margin-top:14px">${rewardRows}</table>` : '<p class="muted">No rewards configured.</p>'}
    </div>
    <div class="card">
      <h2>Top members</h2>
      ${
        top.length
          ? `<table><thead><tr><th>#</th><th>Member</th><th>XP</th></tr></thead><tbody>${topRows}</tbody></table>`
          : '<p class="muted">Nobody has earned XP yet.</p>'
      }
    </div>
  </div>`;
  return frame({
    title: 'Leveling',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'leveling',
    body,
    subtitle: 'Award XP, hand out level roles and run XP boosts without touching Discord.',
  });
}

/* ------------------------------------------------------------- Leaderboards */

export function leaderboardsPage({ user, loginUrl, guild, settings, channels, preview, nextResets, premium, botPresent, flash }) {
  const rows = preview
    .map((row, index) => `<tr><td>${index + 1}</td><td>${e(row.user_id)}</td><td>${Number(row.value).toLocaleString('en-US')}</td></tr>`)
    .join('');
  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>Automatic delivery</h2>
      <form method="post" action="/dashboard/${guild.id}/leaderboards">
        ${check('enabled', 'Post leaderboards automatically', settings.enabled)}
        <div class="field" style="margin-top:12px"><label>Channel</label>${channelSelect('channel_id', channels, settings.channel_id, { includeEmpty: true, emptyLabel: 'Choose a channel' })}</div>
        <div class="row">
          <div class="field"><label>Periods</label>
            ${check('weekly', 'Weekly', settings.weekly)}
            ${check('monthly', 'Monthly', settings.monthly)}
          </div>
          <div class="field"><label>Metrics</label>
            ${check('levels', 'Levels (XP)', settings.levels)}
            ${check('messages', 'Messages', settings.messages)}
          </div>
        </div>
        <div class="row">
          <div class="field"><label>Reset hour (0–23, local)</label><input type="number" name="reset_hour" min="0" max="23" value="${settings.reset_hour}"></div>
          <div class="field"><label>Week starts on</label><select name="week_start">
            ${[1, 2, 3, 4, 5, 6, 7]
              .map((day) => `<option value="${day}" ${settings.week_start === day ? 'selected' : ''}>${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][day - 1]}</option>`)
              .join('')}
          </select></div>
        </div>
        <div class="row">
          <div class="field"><label>Monthly reset day (1–28)</label><input type="number" name="month_day" min="1" max="28" value="${settings.month_day}"></div>
          <div class="field"><label>Time zone (IANA)</label><input type="text" name="timezone" maxlength="60" value="${e(settings.timezone)}" placeholder="Europe/London"></div>
        </div>
        <button type="submit">Save leaderboard settings</button>
      </form>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">Next weekly reset: ${e(nextResets.weekly)}<br>Next monthly reset: ${e(nextResets.monthly)}</p>
    </div>
    <div class="card">
      <h2>This week, by level</h2>
      <p class="muted" style="margin-top:0">XP earned inside the current period, not lifetime totals.</p>
      ${rows ? `<table><thead><tr><th>#</th><th>Member</th><th>XP</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No period activity yet.</p>'}
      <p class="muted" style="font-size:12.5px;margin-bottom:0">Post one now with <code>/leaderboard view</code>, or preview privately with <code>/leaderboard test</code>.</p>
    </div>
  </div>`;
  return frame({
    title: 'Leaderboards',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'leaderboards',
    body,
    subtitle: 'Weekly and monthly boards that post themselves.',
  });
}

/* -------------------------------------------------------------------- Staff */

export function staffPage({ user, loginUrl, guild, settings, ranks, promotions, channels, roles, premium, botPresent, flash }) {
  const rankRows = ranks
    .map(
      (rank) => `<tr>
        <td>${rank.position}</td>
        <td>${e(rank.label || rank.role_id)}<br><small class="muted">${e(rank.role_id)}</small></td>
        <td>${rank.weekly_quota || '—'}</td>
        <td>${rank.monthly_quota || '—'}</td>
        <td>${rank.monthly_ticket_quota || '—'}</td>
        <td>${e(rank.quota_metric)}</td>
        <td style="text-align:right"><form method="post" action="/dashboard/${guild.id}/staff/ranks">
          <input type="hidden" name="action" value="remove"><input type="hidden" name="role_id" value="${e(rank.role_id)}">
          <button class="btn small secondary" type="submit">Remove</button></form></td>
      </tr>`,
    )
    .join('');
  const promotionRows = promotions
    .map(
      (row) =>
        `<tr><td>${e(when(row.created_at))}</td><td>${e(row.user_id)}</td><td>${e(row.new_role_id)}</td><td>${e(row.promoted_by)}</td><td>${row.announced ? '<span class="badge ok">announced</span>' : '<span class="badge">logged</span>'}</td></tr>`,
    )
    .join('');

  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>Announcements</h2>
      <form method="post" action="/dashboard/${guild.id}/staff">
        <div class="field"><label>Announcement channel</label>${channelSelect('announcement_channel_id', channels, settings.announcement_channel_id, { includeEmpty: true, emptyLabel: 'None' })}</div>
        <div class="field"><label>Private log channel</label>${channelSelect('log_channel_id', channels, settings.log_channel_id, { includeEmpty: true, emptyLabel: 'None' })}</div>
        ${check('announce_default', 'Announce promotions by default', settings.announce_default)}
        ${check('ping_default', 'Ping the promoted member by default', settings.ping_default)}
        <div class="field" style="margin-top:12px"><label>Announcement template</label>
          <textarea name="message_template" rows="6" maxlength="2000">${e(settings.message_template)}</textarea>
          <small class="muted">Placeholders: {member} {memberName} {memberId} {promotedBy} {promotedByName} {previousRank} {newRank} {removedRoles} {reason} {server} {date}</small>
        </div>
        <button type="submit">Save staff settings</button>
      </form>
      <form method="post" action="/dashboard/${guild.id}/staff" style="margin-top:10px">
        <input type="hidden" name="action" value="template_reset">
        <button class="btn secondary small" type="submit">Restore default template</button>
      </form>
    </div>
    <div class="card">
      <h2>Rank ladder</h2>
      <p class="muted" style="margin-top:0">Larger position = more senior. Quotas are checked by <code>/staffquota</code>.</p>
      <form method="post" action="/dashboard/${guild.id}/staff/ranks">
        <input type="hidden" name="action" value="add">
        <div class="field"><label>Role</label>${roleSelect('role_id', roles, '', { includeEmpty: true, emptyLabel: 'Choose a role' })}</div>
        <div class="row">
          <div class="field"><label>Label</label><input type="text" name="label" maxlength="60" placeholder="Moderator"></div>
          <div class="field"><label>Position</label><input type="number" name="position" min="0" max="1000" value="0"></div>
        </div>
        <div class="row">
          <div class="field"><label>Weekly quota</label><input type="number" name="weekly_quota" min="0" max="100000" value="0"></div>
          <div class="field"><label>Monthly messages</label><input type="number" name="monthly_quota" min="0" max="1000000" value="0"></div>
          <div class="field"><label>Monthly tickets</label><input type="number" name="monthly_ticket_quota" min="0" max="100000" value="0"></div>
          <div class="field"><label>Metric</label><select name="metric"><option value="messages">Messages</option><option value="xp">XP</option></select></div>
        </div>
        <button type="submit">Add or update rank</button>
      </form>
      ${ranks.length ? `<table style="margin-top:14px"><thead><tr><th>Pos</th><th>Rank</th><th>Week</th><th>Month</th><th>Tickets</th><th>Metric</th><th></th></tr></thead><tbody>${rankRows}</tbody></table>` : '<p class="muted">No ranks configured yet.</p>'}
    </div>
  </div>
  <div class="card" style="margin-top:16px">
    <h2>Promotion log</h2>
    ${
      promotions.length
        ? `<table><thead><tr><th>When</th><th>Member</th><th>New rank</th><th>By</th><th>Status</th></tr></thead><tbody>${promotionRows}</tbody></table>`
        : '<p class="muted">No promotions recorded yet. They appear here after <code>/promote</code>.</p>'
    }
  </div>`;
  return frame({
    title: 'Staff',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'staff',
    body,
    subtitle: 'The promotion ladder, announcement template and audit trail.',
  });
}

/* ------------------------------------------------------------------ Vouches */

export function vouchesPage({ user, loginUrl, guild, settings, leaderboard, recent, channels, roles, premium, botPresent, flash }) {
  const board = leaderboard
    .map((row, index) => `<tr><td>${index + 1}</td><td>${e(row.target_id)}</td><td>${row.total}</td></tr>`)
    .join('');
  const feed = recent
    .map(
      (row) => `<tr>
        <td>${e(when(row.created_at))}</td>
        <td>${e(row.author_id)} → ${e(row.target_id)}</td>
        <td style="max-width:280px">${e(row.reason)}</td>
        <td>${row.removed_at ? '<span class="badge warn">removed</span>' : '<span class="badge ok">live</span>'}</td>
        <td style="text-align:right">${
          row.removed_at
            ? ''
            : `<form method="post" action="/dashboard/${guild.id}/vouches/${row.id}/remove" style="display:flex;gap:6px">
                <input type="text" name="reason" maxlength="200" placeholder="reason" style="width:120px">
                <button class="btn small danger" type="submit">Remove</button></form>`
        }</td>
      </tr>`,
    )
    .join('');

  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>Vouch channel and rules</h2>
      <form method="post" action="/dashboard/${guild.id}/vouches">
        <div class="field"><label>Vouch channel</label>${channelSelect('vouch_channel_id', channels, settings.vouch_channel_id, { includeEmpty: true, emptyLabel: 'Anywhere' })}</div>
        <div class="field"><label>Log channel</label>${channelSelect('log_channel_id', channels, settings.log_channel_id, { includeEmpty: true, emptyLabel: 'None' })}</div>
        <div class="row">
          <div class="field"><label>Cooldown (hours)</label><input type="number" name="cooldown_hours" min="0" max="720" value="${settings.cooldown_hours}"></div>
          <div class="field"><label>Minimum account age (days)</label><input type="number" name="min_account_age_days" min="0" max="3650" value="${settings.min_account_age_days}"></div>
        </div>
        <div class="field"><label>Required role</label>${roleSelect('required_role_id', roles, settings.required_role_id, { includeEmpty: true, emptyLabel: 'Anyone' })}</div>
        <div class="field"><label>Embed colour</label><input type="text" name="color" maxlength="7" value="${e(settings.color)}" placeholder="#57f287"></div>
        <p class="muted" style="font-size:12.5px">Self-vouches are reserved for bot owners.</p>
        <button type="submit">Save vouch settings</button>
      </form>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">One live vouch per member per target is always enforced.</p>
    </div>
    <div class="card">
      <h2>Most vouched</h2>
      ${board ? `<table><thead><tr><th>#</th><th>Member</th><th>Vouches</th></tr></thead><tbody>${board}</tbody></table>` : '<p class="muted">No vouches yet.</p>'}
    </div>
  </div>
  <div class="card" style="margin-top:16px">
    <h2>Recent vouches</h2>
    ${feed ? `<table><thead><tr><th>When</th><th>From → to</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>${feed}</tbody></table>` : '<p class="muted">Nothing yet. Members submit with <code>/vouch</code>.</p>'}
  </div>`;
  return frame({
    title: 'Vouches',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'vouches',
    body,
    subtitle: 'Reputation cards, rules and moderation in one place.',
  });
}

/* -------------------------------------------------------------- Moderation */

export function moderationPage({ user, loginUrl, guild, stats, recent, premium, botPresent, flash }) {
  const actions = ['warned', 'timed_out', 'kicked', 'banned', 'unbanned', 'jailed'];
  const rows = actions
    .map((action) => {
      const entry = stats[action] || { days7: 0, days14: 0, all: 0 };
      return `<tr><td>${e(action.replace('_', ' '))}</td><td>${entry.days7}</td><td>${entry.days14}</td><td><b>${entry.all}</b></td></tr>`;
    })
    .join('');
  const recentRows = recent
    .map(
      (row) =>
        `<tr><td>${e(when(row.created_at))}</td><td>${e(row.action.replace('_', ' '))}</td><td>${e(row.user_id)}</td><td>${e(row.moderator_id)}</td></tr>`,
    )
    .join('');
  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>Moderation totals</h2>
      <table><thead><tr><th>Action</th><th>7 days</th><th>14 days</th><th>All time</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">Staff record actions with <code>/staff stats record</code>; <code>/staff stats view</code> shows the same numbers in Discord.</p>
    </div>
    <div class="card">
      <h2>Recent actions</h2>
      ${
        recent.length
          ? `<table><thead><tr><th>When</th><th>Action</th><th>Member</th><th>Moderator</th></tr></thead><tbody>${recentRows}</tbody></table>`
          : '<p class="muted">No moderation actions recorded yet.</p>'
      }
    </div>
  </div>`;
  return frame({
    title: 'Moderation',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'moderation',
    body,
    subtitle: 'What the staff team has done, over 7 days, 14 days and all time.',
  });
}

/* ---------------------------------------------------------------- Boosters */

export function rpgControlCenterPage({ user, loginUrl, guild, premium, botPresent, flash, configs, activity, transactions, channels, roles }) {
  const configForms = (configs || []).map((cfg) => {
    const channelOpts = (channels || []).map((c) => `<option value="${e(c.id)}" ${cfg.allowedChannels.includes(c.id) ? 'selected' : ''}>#${e(c.name)}</option>`).join('');
    const roleOpts = (roles || []).map((r) => `<option value="${e(r.id)}" ${cfg.allowedRoles.includes(r.id) ? 'selected' : ''}>${e(r.name)}</option>`).join('');
    return `<div class="card" style="margin-bottom:16px">
      <h2>${e(cfg.featureKey)} <span class="badge ${cfg.enabled ? 'ok' : ''}">${cfg.enabled ? 'enabled' : 'disabled'}</span></h2>
      <form method="post" action="/dashboard/${e(guild.id)}/rpg/${e(cfg.featureKey)}">
        <label><input type="checkbox" name="enabled" value="1" ${cfg.enabled ? 'checked' : ''}> Enabled</label>
        <div class="grid cols-2" style="margin-top:8px">
          <div><label>Trigger<input name="trigger" value="${e(cfg.trigger)}"></label></div>
          <div><label>Aliases (comma)<input name="aliases" value="${e((cfg.aliases||[]).join(', '))}"></label></div>
          <div><label>Cooldown (s)<input name="cooldown_seconds" type="number" value="${e(cfg.cooldownSeconds)}"></label></div>
          <div><label>Reward amount<input name="reward_amount" type="number" value="${e(cfg.rewardAmount)}"></label></div>
          <div><label>Reward item<input name="reward_item" value="${e(cfg.rewardItem || '')}"></label></div>
          <div><label>Cost<input name="cost" type="number" value="${e(cfg.cost)}"></label></div>
          <div><label>Item requirement<input name="item_requirement" value="${e(cfg.itemRequirement || '')}"></label></div>
        </div>
        <div style="margin-top:8px"><label>Allowed channels<select name="allowed_channels" multiple>${channelOpts}</select></label></div>
        <div style="margin-top:8px"><label>Allowed roles<select name="allowed_roles" multiple>${roleOpts}</select></label></div>
        <div style="margin-top:8px">
          <label><input type="checkbox" name="perm_use" value="1" ${cfg.permissions?.use !== false ? 'checked' : ''}> Members can use</label>
          <label style="margin-left:12px"><input type="checkbox" name="perm_admin" value="1" ${cfg.permissions?.admin ? 'checked' : ''}> Admin-only</label>
        </div>
        <div style="margin-top:8px"><label>Settings JSON<textarea name="settings_json" rows="3" style="width:100%">${e(JSON.stringify(cfg.settings || {}, null, 2))}</textarea></label></div>
        <button type="submit" class="btn" style="margin-top:8px">Save ${e(cfg.featureKey)}</button>
      </form>
    </div>`;
  }).join('');

  const activityRows = (activity || []).map((a) => `<tr><td>${e(a.created_at)}</td><td>${e(a.feature_key)}</td><td>${e(a.user_id || '')}</td><td>${e(a.action)}</td><td>${e(a.detail || '')}</td></tr>`).join('');
  const txRows = (transactions || []).map((t) => `<tr><td>${e(t.created_at)}</td><td>${e(t.feature_key)}</td><td>${e(t.user_id)}</td><td>${e(t.direction)}</td><td>${e(t.amount)}</td><td>${e(t.item_key || '')}</td></tr>`).join('');

  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'rpg')}
  <h2>RPG Control Center</h2>
  <p class="lead">Configure prefix-free RPG features. Changes take effect immediately.</p>
  ${configForms}
  <h2>Recent Activity</h2>
  <table><thead><tr><th>Time</th><th>Feature</th><th>User</th><th>Action</th><th>Detail</th></tr></thead><tbody>${activityRows}</tbody></table>
  <h2>Recent Transactions</h2>
  <table><thead><tr><th>Time</th><th>Feature</th><th>User</th><th>Dir</th><th>Amount</th><th>Item</th></tr></thead><tbody>${txRows}</tbody></table>
</main>`;
  return layout({ title: `RPG Control · ${guild.name}`, user, loginUrl, body });
}

export function boostersPage({ user, loginUrl, guild, settings, tracked, premium, botPresent, flash }) {
  const rows = tracked
    .map(
      (row) =>
        `<tr><td>${e(row.user_id)}</td><td>${e(row.role_id)}</td><td>${row.owner_override ? 'owner override' : 'booster'}</td><td>${e(when(row.created_at))}</td></tr>`,
    )
    .join('');
  const body = `
  <div class="grid cols-2">
    <div class="card">
      <h2>Personal booster roles</h2>
      <p class="muted" style="margin-top:0">Members who boost the server can create one personal name-and-colour role. The bot needs <b>Manage Roles</b> with its role above theirs.</p>
      <form method="post" action="/dashboard/${guild.id}/boosters">
        ${check('enabled', 'Let boosters create personal roles', settings.enabled)}
        <div class="field" style="margin-top:12px"><label>Default colour</label><input type="text" name="default_color" maxlength="7" value="${e(settings.default_color)}" placeholder="#5865F2"></div>
        <button type="submit">Save booster settings</button>
      </form>
    </div>
    <div class="card">
      <h2>Tracked roles (${tracked.length})</h2>
      ${
        tracked.length
          ? `<table><thead><tr><th>Member</th><th>Role</th><th>Type</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>`
          : '<p class="muted">No personal roles created yet.</p>'
      }
    </div>
  </div>`;
  return frame({
    title: 'Boosters',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'boosters',
    body,
    subtitle: 'Perks for the people paying for your boosts.',
  });
}

/* -------------------------------------------------------------------- Data */

export function dataPage({ user, loginUrl, guild, stats, channels, learnedChannels, premium, botPresent, flash }) {
  const channelOptions = learnedChannels
    .map((row) => {
      const name = channels.find((channel) => channel.id === row.channel_id)?.name || row.channel_id;
      return `<option value="${e(row.channel_id)}">#${e(name)} (${row.messages})</option>`;
    })
    .join('');
  const body = `
  <div class="grid cols-3" style="margin-bottom:16px">
    <div class="card"><div class="stat">${stats.messages.toLocaleString('en-US')}</div><div class="stat-label">messages stored</div></div>
    <div class="card"><div class="stat">${stats.transitions.toLocaleString('en-US')}</div><div class="stat-label">text transitions</div></div>
    <div class="card"><div class="stat">${stats.images.toLocaleString('en-US')}</div><div class="stat-label">images collected</div></div>
  </div>
  <div class="card">
    <h2>Delete stored data</h2>
    <p class="muted" style="margin-top:0">These actions are permanent. Type <code>DELETE</code> in the confirmation box to run one. Server settings, staff ranks, XP and vouches are kept unless you choose the full wipe.</p>
    <div class="grid cols-2">
      <form method="post" action="/dashboard/${guild.id}/data">
        <input type="hidden" name="action" value="channel">
        <div class="field"><label>Clear one channel's learned text</label>
          ${channelOptions ? `<select name="channel_id">${channelOptions}</select>` : '<p class="muted">No learned channels yet.</p>'}
        </div>
        <div class="field"><label>Confirmation</label><input type="text" name="confirm" placeholder="DELETE" required></div>
        <button class="btn danger" type="submit">Clear channel</button>
      </form>
      <form method="post" action="/dashboard/${guild.id}/data">
        <input type="hidden" name="action" value="user">
        <div class="field"><label>Delete one member's messages</label><input type="text" name="user_id" maxlength="32" placeholder="123456789012345678" required></div>
        <div class="field"><label>Confirmation</label><input type="text" name="confirm" placeholder="DELETE" required></div>
        <button class="btn danger" type="submit">Delete member data</button>
      </form>
      <form method="post" action="/dashboard/${guild.id}/data">
        <input type="hidden" name="action" value="images">
        <div class="field"><label>Delete every collected image</label><p class="muted" style="margin:0">Meme commands then fall back to avatars until new images are seen.</p></div>
        <div class="field"><label>Confirmation</label><input type="text" name="confirm" placeholder="DELETE" required></div>
        <button class="btn danger" type="submit">Delete images</button>
      </form>
      <form method="post" action="/dashboard/${guild.id}/data">
        <input type="hidden" name="action" value="all">
        <div class="field"><label>Full wipe — messages, chains, images, counts</label><p class="muted" style="margin:0">The server starts learning from scratch.</p></div>
        <div class="field"><label>Confirmation</label><input type="text" name="confirm" placeholder="DELETE" required></div>
        <button class="btn danger" type="submit">Wipe everything</button>
      </form>
    </div>
    <p class="muted" style="font-size:12.5px;margin-bottom:0">Members can request their own export with <code>/owner data</code>.</p>
  </div>`;
  return frame({
    title: 'Data',
    user,
    loginUrl,
    guild,
    premium,
    botPresent,
    flash,
    active: 'data',
    body,
    subtitle: 'See what is stored and remove it when you need to.',
  });
}
