/** Command catalogue: the public list and the per-server editor. */
import { escapeHtml as e } from './html.js';
import { SHOP_CATEGORIES, shopItems } from '../lib/rpg-catalog.js';
import { flashBlock, guildHeader, layout, tabs } from './views.js';

export const COMMANDS_JS = `
(() => {
  const search = document.querySelector('#command-search');
  const cards = [...document.querySelectorAll('[data-command-card], [data-command-row]')];
  const empty = document.querySelector('#command-empty');
  const count = document.querySelector('#command-count');
  const filters = [...document.querySelectorAll('[data-filter-category]')];
  const modal = document.querySelector('#command-preview');
  const previewBody = modal?.querySelector('[data-preview-body]');
  const emptyList = document.querySelector('#command-empty-list');
  let category = 'all';
  let lastFocus = null;

  const visible = () => cards.filter((card) => !card.hidden).length;

  function apply() {
    const query = (search?.value || '').trim().toLowerCase();
    for (const card of cards) {
      const matchesQuery = !query || card.dataset.search.includes(query);
      const matchesCategory = category === 'all' || card.dataset.category === category;
      card.hidden = !(matchesQuery && matchesCategory);
    }
    if (empty) empty.style.display = visible() ? 'none' : 'block';
    if (emptyList) emptyList.textContent = String(visible());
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

  function openPreview(button) {
    const card = button.closest('[data-command-card]');
    const template = card?.querySelector('[data-preview-template]');
    if (!modal || !previewBody || !template) return;
    previewBody.replaceChildren(template.content.cloneNode(true));
    const color = card.style.getPropertyValue('--cat').trim();
    if (color) modal.style.setProperty('--cat', color);
    modal.dataset.open = 'true';
    document.body.style.overflow = 'hidden';
    lastFocus = button;
    modal.querySelector('[data-preview-close]')?.focus();
  }

  function closePreview() {
    if (!modal || modal.dataset.open !== 'true') return;
    modal.dataset.open = 'false';
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }

  document.addEventListener('click', (event) => {
    const preview = event.target.closest('[data-preview]');
    if (preview) {
      openPreview(preview);
      return;
    }
    const copyButton = event.target.closest('[data-copy]');
    if (copyButton) {
      const card = copyButton.closest('[data-command-card], [data-command-row]');
      copy(copyButton.dataset.copy, card?.querySelector('.copy-status'));
      return;
    }
    if (event.target.closest('[data-preview-close]') || event.target === modal) closePreview();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePreview();
  });
})();
`;

/** Accent colour per help category, used by the card tile and the preview embed. */
const CATEGORY_COLOR = {
  economy: '#f5b942',
  shop: '#f472b6',
  levels: '#fbbf24',
  fun: '#a855f7',
  automation: '#22d3ee',
  server: '#60a5fa',
  staff: '#fb7185',
  booster: '#34d399',
  owner: '#94a3b8',
};

function categoryColor(key) {
  return CATEGORY_COLOR[key] || '#818cf8';
}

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

/** The mock Discord message a command "would" post. Static — nothing is executed. */
function previewTemplate(row) {
  const subcommands = row.subcommands.length
    ? `<div class="dc-field"><b>Subcommands</b>${row.subcommands
        .map((sub) => `<code>/${e(row.name)} ${e(sub)}</code>`)
        .join(' ')}</div>`
    : '<div class="dc-field"><b>Subcommands</b>None — run it on its own.</div>';
  return `<template data-preview-template>
    <div class="dc">
      <span class="dc-avatar" aria-hidden="true">∿</span>
      <div class="dc-body">
        <div class="dc-name">SyntaxBot <span class="dc-app">APP</span></div>
        <div class="dc-embed">
          <h4>/${e(row.name)}</h4>
          <p>${e(row.description || 'No description provided.')}</p>
          <div class="dc-field"><b>Usage</b><code>${e(row.usage)}</code></div>
          ${subcommands}
          <div class="dc-foot">${e(row.category.emoji)} ${e(row.category.label)} · preview only</div>
        </div>
      </div>
    </div>
  </template>`;
}

/** Public catalogue: no sign-in required, copy a command or preview its embed. */
export function commandsPage({ user, loginUrl, catalog, categories, flash }) {
  const total = catalog.length;
  const cards = catalog
    .map((row, index) => {
      const search = [row.name, row.canonical, row.description, row.category.label, ...row.subcommands, row.ownerOnly ? 'owner only' : '']
        .join(' ')
        .toLowerCase();
      const badges = [
        row.ownerOnly ? '<span class="badge warn">Owner only</span>' : '',
        row.renamed ? `<span class="badge">was /${e(row.canonical)}</span>` : '',
        row.enabled ? '' : '<span class="badge off">Off</span>',
      ]
        .filter(Boolean)
        .join('');
      return `<article class="command" data-command-card data-category="${e(row.category.key)}" data-search="${e(search)}" style="--i:${index % 24};--cat:${categoryColor(row.category.key)}">
        <div class="command-title">
          <span class="cat-tile" aria-hidden="true">${e(row.category.emoji)}</span>
          <div style="min-width:0">
            <div class="command-name">/${e(row.name)}</div>
            <small class="muted" style="font-size:11.5px">${e(row.category.label)}</small>
          </div>
          ${badges ? `<div class="command-head" style="margin-left:auto;justify-content:flex-end">${badges}</div>` : ''}
        </div>
        <p>${e(row.description || 'No description provided.')}</p>
        ${row.subcommands.length ? '<small class="muted" style="font-size:11px;letter-spacing:.08em;text-transform:uppercase">Subcommands</small>' : ''}
        <div class="command-actions">${chips(row)}</div>
        <div class="command-foot">
          <button class="preview-btn" type="button" data-preview>Preview embed</button>
          <div class="copy-status" aria-live="polite"></div>
        </div>
        ${previewTemplate(row)}
      </article>`;
    })
    .join('');

  const body = `<main class="greed-lp">
  ${flashBlock(flash)}
  <div class="greed-stripes" aria-hidden="true"></div>
  <nav class="greed-nav">
    <a class="greed-pill" href="/"><span class="greed-ribbon" aria-hidden="true">★</span> New bot</a>
    <div class="greed-menu-wrap">
      <button class="greed-burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="greed-cmd-menu"><span></span><span></span><span></span></button>
      <div class="greed-menu" id="greed-cmd-menu" hidden>
        <a href="/">Home</a>
        <a href="/commands">Commands</a>
        <a href="/shop">Shop</a>
        <a href="/dashboard">Dashboard</a>
      </div>
    </div>
    <a class="greed-addlure" href="/commands">Commands <span aria-hidden="true">-&gt;</span></a>
  </nav>
  <section class="page-hero">
    <span class="eyebrow">Command library</span>
    <h1>Every command, one place.</h1>
    <p class="lead">Browse every slash command this bot registers, grouped the same way as the in-Discord <code>/help</code> menu. Copy one to paste into Discord, or open a static preview of the embed it posts.</p>
    <div class="hero-stats">
      <span><b>${total}</b> commands</span>
      <span><b>${categories.length}</b> categories</span>
      <span>Slash &amp; prefix ready</span>
    </div>
  </section>
  <div class="toolbar">
    <div class="searchfield">
      <span aria-hidden="true">⌕</span>
      <input id="command-search" type="search" placeholder="Search commands, subcommands or descriptions" autocomplete="off" aria-label="Search commands">
    </div>
  </div>
  ${categoryFilters(categories, total)}
  <section aria-labelledby="all-commands">
    <h2 id="all-commands">All commands <span class="muted" style="font-weight:500">(<b id="command-count">${total}</b>)</span></h2>
    <div class="command-grid">${cards}</div>
    <div id="command-empty" class="card no-results">No commands match that search. <b><span id="command-empty-list">0</span></b> shown.</div>
  </section>
  <div class="preview-modal" id="command-preview" data-open="false" role="dialog" aria-modal="true" aria-labelledby="preview-title">
    <div class="preview-panel">
      <div class="preview-panel-head">
        <h3 id="preview-title">Command preview</h3>
        <button class="preview-close" type="button" data-preview-close aria-label="Close preview">✕</button>
      </div>
      <div data-preview-body></div>
      <p class="preview-note">Static preview — nothing is sent to Discord.</p>
    </div>
  </div>
  <script src="/commands.js" defer></script>
  <script>
  (() => {
    const burger = document.querySelector('.greed-burger');
    const menu = document.querySelector('#greed-cmd-menu');
    if (!burger || !menu) return;
    burger.addEventListener('click', () => {
      const open = menu.hasAttribute('hidden');
      if (open) menu.removeAttribute('hidden'); else menu.setAttribute('hidden', '');
      burger.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (ev) => {
      if (!menu.contains(ev.target) && !burger.contains(ev.target)) {
        menu.setAttribute('hidden', ''); burger.setAttribute('aria-expanded', 'false');
      }
    });
  })();
  </script>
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
    <div class="searchfield">
      <span aria-hidden="true">⌕</span>
      <input id="command-search" type="search" placeholder="Search commands, subcommands or descriptions" autocomplete="off" aria-label="Search commands">
    </div>
  </div>
  ${categoryFilters(categories, catalog.length)}
  <div class="card" style="padding:8px 14px">
    <div class="table-scroll">
    <table>
      <thead><tr><th>Command <span class="muted">(<b id="command-count">${catalog.length}</b>)</span></th><th>Description</th><th>Name</th><th style="text-align:right">Available</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
    <div id="command-empty" class="no-results">No commands match that search.</div>
  </div>
  <script src="/commands.js" defer></script>
</main>`;
  return layout({ title: `Commands · ${guild.name}`, user, loginUrl, body });
}

export function shopPreviewPage({ user, loginUrl, flash }) {
  const sections = SHOP_CATEGORIES.map((category) => {
    const items = shopItems(category.key);
    const rows = items.map((item) => `
      <tr>
        <td>${e(item.name)}</td>
        <td>${e(item.rarity || '')}</td>
        <td>${e(String(item.price))}</td>
        <td>${e(item.description || '')}</td>
      </tr>`).join('');
    return `
      <section class="card">
        <h2>${e(category.emoji)} ${e(category.label)}</h2>
        <p class="muted">${e(category.blurb)}</p>
        <table class="data-table">
          <thead><tr><th>Item</th><th>Rarity</th><th>Price (Shards)</th><th>Description</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4" class="muted">No items</td></tr>'}</tbody>
        </table>
      </section>`;
  }).join('');
  return layout({
    title: 'Shop preview',
    user,
    loginUrl,
    active: 'shop',
    flash,
    body: `
      <div class="page-head">
        <h1>🛍️ Shop preview</h1>
        <p class="muted">All shop categories and items with their current Titan Shards prices.</p>
      </div>
      ${sections}
    `,
  });
}
