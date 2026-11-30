/** Command catalogue: the public list and the per-server editor. */
import { escapeHtml as e } from './html.js';
import { flashBlock, guildHeader, layout, tabs } from './views.js';

export const COMMANDS_JS = `
(() => {
  const search = document.querySelector('#command-search');
  const cards = [...document.querySelectorAll('[data-command-card], [data-command-row]')];
  const empty = document.querySelector('#command-empty');
  const count = document.querySelector('#command-count');
  const filters = [...document.querySelectorAll('[data-filter-category]')];
  let category = 'all';

  const visible = () => cards.filter((card) => !card.hidden).length;

  function apply() {
    const query = (search?.value || '').trim().toLowerCase();
    for (const card of cards) {
      const matchesQuery = !query || card.dataset.search.includes(query);
      const matchesCategory = category === 'all' || card.dataset.category === category;
      card.hidden = !(matchesQuery && matchesCategory);
    }
    if (empty) empty.style.display = visible() ? 'none' : 'block';
    if (count) count.textContent = String(visible());
  }

  if (search) search.addEventListener('input', apply);
  for (const button of filters) {
    button.addEventListener('click', () => {
      category = button.dataset.filterCategory;
      for (const other of filters) other.classList.toggle('active', other === button);
      apply();
    });
  }

  async function copy(value, status) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    if (status) {
      status.textContent = 'Copied ' + value;
      clearTimeout(status._timer);
      status._timer = setTimeout(() => { status.textContent = ''; }, 1800);
    }
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-copy]');
    if (!button) return;
    const card = button.closest('[data-command-card], [data-command-row]');
    copy(button.dataset.copy, card?.querySelector('.copy-status'));
  });
})();
`;

function chips(row) {
  const values = row.subcommands.length ? row.subcommands.map((sub) => `/${row.name} ${sub}`) : [row.usage];
  return values
    .map((value) => `<button class="chip" data-copy="${e(value)}">${e(value)}</button>`)
    .join('');
}

function categoryFilters(categories, total) {
  const buttons = [
    `<button type="button" class="active" data-filter-category="all">All <span class="muted">${total}</span></button>`,
    ...categories.map(
      (category) =>
        `<button type="button" data-filter-category="${e(category.key)}">${e(category.emoji)} ${e(category.label)} <span class="muted">${category.count}</span></button>`,
    ),
  ];
  return `<div class="catfilters">${buttons.join('')}</div>`;
}

/** Public catalogue: no sign-in required, copy a command into Discord. */
export function commandsPage({ user, loginUrl, catalog, categories, flash }) {
  const total = catalog.length;
  const cards = catalog
    .map((row) => {
      const search = [row.name, row.canonical, row.description, row.category.label, ...row.subcommands, row.ownerOnly ? 'owner only' : '']
        .join(' ')
        .toLowerCase();
      const badges = [
        row.ownerOnly ? '<span class="badge warn">Owner only</span>' : '',
        row.renamed ? `<span class="badge">was /${e(row.canonical)}</span>` : '',
        row.enabled ? '' : '<span class="badge off">Off</span>',
      ].join('');
      return `<article class="command" data-command-card data-category="${e(row.category.key)}" data-search="${e(search)}">
        <div class="command-head">
          <code>/${e(row.name)}</code>
          <span class="badge">${e(row.category.emoji)} ${e(row.category.label)}</span>
          ${badges}
        </div>
        <p>${e(row.description || 'No description provided.')}</p>
        ${row.subcommands.length ? `<small class="muted">Subcommands</small>` : ''}
        <div class="command-actions">${chips(row)}</div>
        <div class="copy-status" aria-live="polite"></div>
      </article>`;
    })
    .join('');

  const body = `<main>
  ${flashBlock(flash)}
  <h1>All commands</h1>
  <p class="lead">Every slash command this bot registers, grouped the same way as the in-Discord <code>/help</code> menu. Copy a command, then paste it into Discord in a channel where the bot is present. <b id="command-count">${total}</b> commands available.</p>
  <div class="toolbar">
    <input id="command-search" type="search" placeholder="Search commands, subcommands or descriptions" autocomplete="off" aria-label="Search commands">
  </div>
  ${categoryFilters(categories, total)}
  <section class="command-grid">${cards}</section>
  <div id="command-empty" class="card no-results">No commands match that search.</div>
  <script src="/commands.js" defer></script>
</main>`;
  return layout({ title: 'Commands', user, loginUrl, body, active: 'commands' });
}

/** Per-server editor: rename, re-describe, enable/disable every command. */
export function guildCommandsPage({ user, loginUrl, guild, catalog, categories, flash, loginStatus }) {
  const rows = catalog
    .map((row) => {
      const search = [row.name, row.canonical, row.description, row.category.label, ...row.subcommands]
        .join(' ')
        .toLowerCase();
      return `<tr data-command-row data-category="${e(row.category.key)}" data-search="${e(search)}">
        <td style="min-width:210px">
          <div class="command-head"><code>/${e(row.name)}</code>${row.enabled ? '' : '<span class="badge off">Off</span>'}${row.ownerOnly ? '<span class="badge warn">Owner</span>' : ''}</div>
          <small class="muted">${e(row.category.emoji)} ${e(row.category.label)}${row.renamed ? ` · from /${e(row.canonical)}` : ''}</small>
          ${row.page ? `<div style="margin-top:6px"><a class="badge" href="/dashboard/${guild.id}/${e(row.page.key)}">Configure in ${e(row.page.label)} →</a></div>` : ''}
          <div class="command-actions" style="margin-top:8px">${chips(row)}</div>
          <div class="copy-status" aria-live="polite"></div>
        </td>
        <td style="min-width:260px">
          <form method="post" action="/dashboard/${guild.id}/commands/${e(row.canonical)}">
            <input type="hidden" name="action" value="description">
            <input type="text" name="description" value="${e(row.description)}" maxlength="100" placeholder="${e(row.baseDescription || 'Command description')}" aria-label="Description for /${e(row.name)}">
            <div style="display:flex;gap:6px;margin-top:6px;align-items:center">
              <button class="btn small secondary" type="submit">Save description</button>
              ${row.customDescription ? '<small class="muted">custom</small>' : '<small class="muted">from code</small>'}
            </div>
          </form>
        </td>
        <td style="min-width:200px">
          <form method="post" action="/dashboard/${guild.id}/commands/${e(row.canonical)}">
            <input type="hidden" name="action" value="rename">
            <input type="text" name="name" value="${e(row.name)}" maxlength="32" pattern="[a-z0-9_-]{1,32}" aria-label="Name for /${e(row.name)}">
            <div style="display:flex;gap:6px;margin-top:6px;align-items:center">
              <button class="btn small secondary" type="submit">Rename</button>
              ${row.renamed ? '<small class="muted">renamed</small>' : ''}
            </div>
          </form>
        </td>
        <td style="text-align:right;min-width:120px">
          <form method="post" action="/dashboard/${guild.id}/commands/${e(row.canonical)}">
            <input type="hidden" name="action" value="${row.enabled ? 'disable' : 'enable'}">
            <button class="btn small ${row.enabled ? 'danger' : ''}" type="submit">${row.enabled ? 'Turn off' : 'Turn on'}</button>
          </form>
        </td>
      </tr>`;
    })
    .join('');

  const on = catalog.filter((row) => row.enabled).length;
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, {})}
  ${tabs(guild.id, 'commands')}
  <div class="grid cols-3" style="margin-bottom:16px">
    <div class="card"><div class="stat">${catalog.length}</div><div class="stat-label">commands in this build</div></div>
    <div class="card"><div class="stat">${on}</div><div class="stat-label">turned on</div></div>
    <div class="card"><div class="stat">${catalog.length - on}</div><div class="stat-label">turned off</div></div>
  </div>
  <div class="card" style="margin-bottom:16px">
    <h2>How command editing works</h2>
    <p class="muted" style="margin-top:0">Every slash command can be edited here: the <b>name</b> it is registered with, the <b>description</b> Discord shows in the picker, and whether it is <b>available at all</b>. Saving re-registers the command list with Discord immediately. Copy buttons put the ready-to-paste command on your clipboard; the pages in the tabs above (Leveling, Welcome, Moderation, …) are where each feature is configured.</p>
    ${loginStatus && !loginStatus.ok ? '<p class="muted" style="margin-bottom:0"><span class="badge warn">Heads up</span> Dashboard sign-in still needs a redirect URL in the Discord Developer Portal — see the notice on the home page.</p>' : ''}
  </div>
  <div class="toolbar">
    <input id="command-search" type="search" placeholder="Search commands, subcommands or descriptions" autocomplete="off" aria-label="Search commands">
  </div>
  ${categoryFilters(categories, catalog.length)}
  <div class="card" style="padding:8px 14px">
    <table>
      <thead><tr><th>Command <span class="muted">(<b id="command-count">${catalog.length}</b>)</span></th><th>Description</th><th>Name</th><th style="text-align:right">Available</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div id="command-empty" class="no-results">No commands match that search.</div>
  </div>
  <script src="/commands.js" defer></script>
</main>`;
  return layout({ title: `Commands · ${guild.name}`, user, loginUrl, body });
}

