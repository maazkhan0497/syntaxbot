/**
 * Registry of the NEW RPG features added in this upgrade.
 *
 * These are intentionally kept separate from the legacy RPG command set
 * (daily, balance, fish, mine, hunt, explore, shop, roll, inventory, …) so the
 * existing behaviour is never touched. Every new feature is driven by ordinary,
 * prefix-free Discord messages and is fully configurable from the dashboard.
 */
export const RPG_NEW_FEATURE_KEYS = [
  'quests',
  'achievements',
  'profile',
  'craft',
  'clan',
  'duel',
  'auction',
  'season',
  'prestige',
];

export const RPG_NEW_FEATURE_DEFAULTS = {
  quests: {
    label: 'Quests',
    trigger: 'quests',
    aliases: ['quest', 'q'],
    cooldownSeconds: 5,
    enabled: true,
    rewardAmount: 250,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { maxActive: 3, resetHours: 24 },
  },
  achievements: {
    label: 'Achievements',
    trigger: 'achievements',
    aliases: ['achievement', 'ach', 'badges'],
    cooldownSeconds: 5,
    enabled: true,
    rewardAmount: 500,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { trackLifetime: true },
  },
  profile: {
    label: 'Profile',
    trigger: 'profile',
    aliases: ['me', 'stats', 'player'],
    cooldownSeconds: 3,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: {},
  },
  craft: {
    label: 'Craft',
    trigger: 'craft',
    aliases: ['make', 'create'],
    cooldownSeconds: 10,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { recipes: [] },
  },
  clan: {
    label: 'Clan',
    trigger: 'clan',
    aliases: ['guild', 'team'],
    cooldownSeconds: 5,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 500,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { maxMembers: 20, createCost: 5000 },
  },
  duel: {
    label: 'Duel',
    trigger: 'duel',
    aliases: ['fight', 'battle'],
    cooldownSeconds: 30,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { wagerMax: 5000, timeoutSeconds: 60 },
  },
  auction: {
    label: 'Auction',
    trigger: 'auction',
    aliases: ['bid', 'auc'],
    cooldownSeconds: 5,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { durationMinutes: 60, minBid: 10 },
  },
  season: {
    label: 'Season',
    trigger: 'season',
    aliases: ['ranked', 'ladder'],
    cooldownSeconds: 5,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { name: 'Season 1', lengthDays: 30, resetOnEnd: true },
  },
  prestige: {
    label: 'Prestige',
    trigger: 'prestige',
    aliases: ['rebirth', 'ascend'],
    cooldownSeconds: 60,
    enabled: true,
    rewardAmount: 0,
    rewardItem: null,
    cost: 0,
    itemRequirement: null,
    allowedChannels: [],
    allowedRoles: [],
    permissions: { use: true, admin: false },
    settings: { requiredLevel: 50, bonusPercent: 10 },
  },
};

export function isRpgNewFeature(key) {
  return RPG_NEW_FEATURE_KEYS.includes(String(key));
}

export function defaultFeatureConfig(key) {
  const d = RPG_NEW_FEATURE_DEFAULTS[key];
  if (!d) return null;
  return {
    enabled: d.enabled ? 1 : 0,
    trigger: d.trigger,
    aliases: [...d.aliases],
    cooldownSeconds: d.cooldownSeconds,
    rewardAmount: d.rewardAmount,
    rewardItem: d.rewardItem,
    cost: d.cost,
    itemRequirement: d.itemRequirement,
    allowedChannels: [...d.allowedChannels],
    allowedRoles: [...d.allowedRoles],
    permissions: { ...d.permissions },
    settings: { ...d.settings },
  };
}

export function allTriggersFor(key, cfg) {
  const c = cfg || defaultFeatureConfig(key);
  const triggers = new Set();
  if (c?.trigger) triggers.add(String(c.trigger).toLowerCase());
  for (const a of c?.aliases || []) triggers.add(String(a).toLowerCase());
  return triggers;
}