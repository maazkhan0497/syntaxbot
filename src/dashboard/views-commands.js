/** Public command catalogue with copy-to-clipboard controls. */
import { escapeHtml as e } from './html.js';
import { layout } from './views.js';

export const COMMANDS_JS = `
(() => {
  const search = document.querySelector('#command-search');
  const cards = [...document.querySelectorAll('[data-command-card]')];
  const empty = document.querySelector('#command-empty');
  const count = document.querySelector('#command-count');
  const visible = () => cards.filter((card) => !card.hidden).length;

  if (search) {
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      for (const card of cards) {
        card.hidden = Boolean(query) && !card.dataset.search.includes(query);
      }
      if (empty) empty.style.display = visible() ? 'none' : 'block';
      if (count) count.textContent = String(visible());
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
    const card = button.closest('[data-command-card]');
    copy(button.dataset.copy, card?.querySelector('.copy-status'));
  });
})();
`;

function optionLabel(option) {
  const name = option.name || 'option';
  return option.required ? `<${name}>` : `[${name}]`;
}

function subcommands(payload) {
  const names = [];
  for (const option of payload.options || []) {
    if (option.type === 1) names.push(option.name);
    if (option.type === 2) {
      for (const sub of option.options || []) {
        if (sub.type === 1) names.push(`${option.name} ${sub.name}`);
      }
    }
  }
  return names;
}

function usage(payload) {
  const options = (payload.options || []).filter((option) => option.type !== 1 && option.type !== 2);
  return `/${payload.name}${options.length ? ` ${options.map(optionLabel).join(' ')}` : ''}`;
}

function renderCards(commands, ownerSet) {
  return commands
    .map((payload) => {
      const subs = subcommands(payload);
      const search = [payload.name, payload.description, ...subs, ownerSet.has(payload.name) ? 'owner only' : '']
        .join(' ')
        .toLowerCase();
      const chips = subs.length
        ? subs.map((sub) => `<button class="chip" data-copy="/${e(payload.name)} ${e(sub)}">${e(sub)}</button>`).join('')
        : `<button class="chip" data-copy="${e(usage(payload))}">${e(usage(payload))}</button>`;
      return `<article class="command" data-command-card data-search="${e(search)}">
        <div class="command-head">
          <code>/${e(payload.name)}</code>
          ${ownerSet.has(payload.name) ? '<span class="badge warn">Owner only</span>' : ''}
        </div>
        <p>${e(payload.description || 'No description provided.')}</p>
        ${subs.length ? `<small class="muted">Subcommands</small>` : ''}
        <div class="command-actions">${chips}</div>
        <div class="copy-status" aria-live="polite"></div>
      </article>`;
    })
    .join('');
}

// The command grid is identical for every visitor, so build it once per command
// set instead of rebuilding ~100 cards on every request.
let cardCache = { key: '', html: '' };

function commandCards(commands, ownerSet) {
  const key = `${commands.length}:${commands.map((payload) => payload.name).join(',')}:${[...ownerSet].join(',')}`;
  if (cardCache.key !== key) cardCache = { key, html: renderCards(commands, ownerSet) };
  return cardCache.html;
}

export function commandsPage({ user, loginUrl, commands, ownerOnly, flash }) {
  const ownerSet = new Set(ownerOnly);
  const cards = commandCards(commands, ownerSet);

  const body = `<main>
  ${flashBlock(flash)}
  <h1>All commands</h1>
  <p class="lead">Every slash command currently registered. Copy a command, then paste it into Discord in a channel where SyntaxBot is present. <b id="command-count">${commands.length}</b> commands available.</p>
  <div class="command-tools">
    <input id="command-search" type="text" placeholder="Search commands, subcommands or descriptions" autocomplete="off">
  </div>
  <section class="command-grid">${cards}</section>
  <div id="command-empty" class="card no-results">No commands match that search.</div>
  <script src="/commands.js" defer></script>
</main>`;
  return layout({ title: 'Commands', user, loginUrl, body, active: 'commands' });
}

function flashBlock(flash) {
  if (!flash) return '';
  return `<div class="flash ${flash.type === 'error' ? 'error' : 'ok'}">${e(flash.message)}</div>`;
}
