/**
 * Builds the flat command catalogue the dashboard renders, joining the
 * registration payload with renames, per-command overrides, the help-menu
 * categories and the owner-only list. Pure: everything it needs is passed in,
 * so the dashboard can render even if the command registry failed to load.
 */

const SUBCOMMAND = 1;
const SUBCOMMAND_GROUP = 2;

/**
 * Where each command is configured on the dashboard. Rows link there so the
 * command list is also a map of the panel, not just a reference page.
 */
const PAGE_FOR = {
  setupstaffroles: 'staff',
  setupchannels: 'channels',
  setuppermissions: 'channels',
  welcome: 'welcome',
  level: 'leveling',
  rank: 'leveling',
  levelrewards: 'leveling',
  xp: 'leveling',
  xpinfo: 'leveling',
  xpboost: 'leveling',
  xpleaderboard: 'leaderboards',
  leaderboard: 'leaderboards',
  vouch: 'vouches',
  vouches: 'vouches',
  vouchconfig: 'vouches',
  vouchremove: 'vouches',
  filters: 'filters',
  autogen: 'automation',
  interval: 'automation',
  randominterval: 'automation',
  autoreacter: 'automation',
  autoresponder: 'automation',
  booster: 'boosters',
  boostmessage: 'boosters',
  modstats: 'moderation',
  ticket: 'moderation',
  config: 'settings',
  prefix: 'settings',
  language: 'settings',
  togglementions: 'settings',
  togglelinks: 'settings',
  verify: 'settings',
  premium: 'premium',
  requestdata: 'data',
};

const PAGE_LABELS = {
  staff: 'Staff',
  channels: 'Channels',
  welcome: 'Welcome',
  leveling: 'Leveling',
  leaderboards: 'Leaderboards',
  vouches: 'Vouches',
  filters: 'Filters',
  automation: 'Automation',
  boosters: 'Boosters',
  moderation: 'Moderation',
  settings: 'Settings',
  data: 'Data',
  premium: 'Premium',
};

function optionLabel(option) {
  const name = option?.name || 'option';
  return option?.required ? `<${name}>` : `[${name}]`;
}

/** `/name <required> [optional]` for the command itself. */
export function usageOf(payload) {
  const options = (payload?.options || []).filter(
    (option) => option.type !== SUBCOMMAND && option.type !== SUBCOMMAND_GROUP,
  );
  return `/${payload?.name || 'command'}${options.length ? ` ${options.map(optionLabel).join(' ')}` : ''}`;
}

/** Every subcommand and subcommand group flattened into `group sub`. */
export function subcommandsOf(payload) {
  const names = [];
  for (const option of payload?.options || []) {
    if (option.type === SUBCOMMAND) names.push(option.name);
    if (option.type === SUBCOMMAND_GROUP) {
      for (const sub of option.options || []) {
        if (sub.type === SUBCOMMAND) names.push(`${option.name} ${sub.name}`);
      }
    }
  }
  return names;
}

/**
 * @param {object} options
 * @param {Array} options.payloads canonical payloads (before renames)
 * @param {Array} options.visiblePayloads payloads as currently registered
 * @param {object} options.renames canonical -> registered name
 * @param {object} options.overrides canonical -> { description?, enabled? }
 * @param {Set<string>} options.ownerOnly canonical names that require a bot owner
 * @param {Array} options.categories HELP_CATEGORIES
 */
export function buildCatalog({ payloads, renames, overrides, ownerOnly, categories }) {
  const categoryOf = new Map();
  for (const category of categories || []) {
    for (const [command] of category.entries || []) {
      if (!categoryOf.has(command)) categoryOf.set(command, category);
    }
  }
  const registered = new Set((payloads || []).map((payload) => renames?.[payload.name] || payload.name));

  return (payloads || [])
    .map((payload) => {
      const canonical = payload.name;
      const override = overrides?.[canonical] || {};
      const name = renames?.[canonical] || canonical;
      const category = categoryOf.get(canonical) || null;
      return {
        canonical,
        name,
        renamed: name !== canonical,
        description: override.description || payload.description || '',
        baseDescription: payload.description || '',
        customDescription: Boolean(override.description),
        enabled: override.enabled !== false,
        registered: registered.has(name),
        ownerOnly: ownerOnly ? ownerOnly.has(canonical) : false,
        category: category ? { key: category.key, label: category.label, emoji: category.emoji } : { key: 'other', label: 'Other', emoji: '•' },
        usage: usageOf({ ...payload, name }),
        subcommands: subcommandsOf(payload),
        optionCount: (payload.options || []).length,
        page: PAGE_FOR[canonical] ? { key: PAGE_FOR[canonical], label: PAGE_LABELS[PAGE_FOR[canonical]] } : null,
      };
    })
    .sort((a, b) => a.category.label.localeCompare(b.category.label) || a.name.localeCompare(b.name));
}

/** Category totals for the filter bar, in help-menu order. */
export function categoryCounts(catalog, categories) {
  const counts = new Map();
  for (const row of catalog) counts.set(row.category.key, (counts.get(row.category.key) || 0) + 1);
  return (categories || [])
    .map((category) => ({ key: category.key, label: category.label, emoji: category.emoji, count: counts.get(category.key) || 0 }))
    .filter((category) => category.count > 0);
}
