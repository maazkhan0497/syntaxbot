/**
 * Static design data for the Titan RPG expansion.
 *
 * Everything here is plain game design: professions, missions, zones, dungeons,
 * world bosses, titans, raids, pets, titles, recipes and quest tiers. The state
 * lives in SQLite (see db.js v26) and the rules live in rpg-expansion.js.
 */

export const PROFESSIONS = {
  blacksmith: { label: 'Blacksmith', emoji: '🔨', pay: 240, bonus: '+10% salvage value', bonusKey: 'salvage' },
  scout: { label: 'Scout', emoji: '🧭', pay: 210, bonus: '+10% expedition rewards', bonusKey: 'expedition' },
  miner: { label: 'Miner', emoji: '⛏️', pay: 230, bonus: '+10% mining rewards', bonusKey: 'mine' },
  fisher: { label: 'Fisher', emoji: '🎣', pay: 200, bonus: '+10% fishing rewards', bonusKey: 'fish' },
  merchant: { label: 'Merchant', emoji: '⚖️', pay: 260, bonus: '-25% auction fee', bonusKey: 'auction' },
  hunter: { label: 'Hunter', emoji: '🏹', pay: 250, bonus: '+10% boss damage', bonusKey: 'boss' },
  engineer: { label: 'Engineer', emoji: '⚙️', pay: 255, bonus: '+1 dungeon stage per run', bonusKey: 'dungeon' },
  medic: { label: 'Medic', emoji: '🩺', pay: 220, bonus: '+15% pet training XP', bonusKey: 'pet' },
  explorer: { label: 'Explorer', emoji: '🗺️', pay: 215, bonus: '+10% titan discovery chance', bonusKey: 'titan' },
};

export const QUEST_TIERS = {
  daily: { key: 'daily', label: 'Daily quest', target: 3, reward: 250, hours: 24, emoji: '📅' },
  weekly: { key: 'weekly', label: 'Weekly quest', target: 20, reward: 1500, hours: 168, emoji: '🗓️' },
  special: { key: 'special', label: 'Special quest', target: 60, reward: 6000, hours: 720, emoji: '🌟' },
};

export const MISSIONS = {
  patrol: { key: 'patrol', label: 'Wall patrol', target: 5, reward: 400, emoji: '🧱' },
  supply_run: { key: 'supply_run', label: 'Supply run', target: 8, reward: 650, emoji: '📦' },
  titan_hunt: { key: 'titan_hunt', label: 'Titan hunt', target: 15, reward: 1200, emoji: '🩸' },
  deep_scout: { key: 'deep_scout', label: 'Deep scout', target: 25, reward: 2200, emoji: '🌫️' },
};

export const ZONES = {
  wall: { key: 'wall', label: 'Wall perimeter', minutes: 30, min: 180, max: 320, emoji: '🧱' },
  forest: { key: 'forest', label: 'Giant Forest', minutes: 60, min: 380, max: 620, emoji: '🌲' },
  underground: { key: 'underground', label: 'Underground chapel', minutes: 90, min: 600, max: 950, emoji: '🕯️' },
  coast: { key: 'coast', label: 'Southern coast', minutes: 120, min: 900, max: 1400, emoji: '🌊' },
};

export const DUNGEONS = {
  catacombs: { key: 'catacombs', label: 'Catacombs', stages: 3, cost: 300, reward: 900, emoji: '🕳️' },
  fortress: { key: 'fortress', label: 'Ruined fortress', stages: 5, cost: 750, reward: 2400, emoji: '🏰' },
  paths: { key: 'paths', label: 'The Paths', stages: 7, cost: 1500, reward: 6000, emoji: '✨' },
};

export const BOSSES = {
  colossus: { key: 'colossus', label: 'Wall Colossus', hp: 12000, reward: 2500, emoji: '🗿' },
  armored: { key: 'armored', label: 'Armored Titan', hp: 20000, reward: 4200, emoji: '🛡️' },
  warhammer: { key: 'warhammer', label: 'War Hammer Titan', hp: 32000, reward: 7000, emoji: '🔨' },
};

export const TITANS = {
  female: { key: 'female', label: 'Female Titan', relic: 'relics:female', emoji: '🩸' },
  armored: { key: 'armored', label: 'Armored Titan', relic: 'relics:armored', emoji: '🛡️' },
  colossal: { key: 'colossal', label: 'Colossal Titan', relic: 'relics:colossal', emoji: '🔥' },
  beast: { key: 'beast', label: 'Beast Titan', relic: 'relics:beast', emoji: '🐒' },
  warhammer: { key: 'warhammer', label: 'War Hammer Titan', relic: 'relics:warhammer', emoji: '⚒️' },
};

export const RAIDS = {
  wall_defense: { key: 'wall_defense', label: 'Wall defense', target: 9000, reward: 3000, minutes: 60, emoji: '🧱' },
  titan_swarm: { key: 'titan_swarm', label: 'Titan swarm', target: 15000, reward: 5200, minutes: 120, emoji: '🌊' },
};

export const PETS = {
  falcon: { key: 'falcon', label: 'Scout Falcon', cost: 1000, emoji: '🦅', evolvesTo: 'warhawk', atLevel: 10 },
  wolf: { key: 'wolf', label: 'Wall Wolf', cost: 1200, emoji: '🐺', evolvesTo: 'direwolf', atLevel: 10 },
  warhawk: { key: 'warhawk', label: 'War Hawk', cost: 0, emoji: '🦅', evolvesTo: null, atLevel: 0 },
  direwolf: { key: 'direwolf', label: 'Dire Wolf', cost: 0, emoji: '🐺', evolvesTo: null, atLevel: 0 },
};

export const TITLES = {
  recruit: { key: 'recruit', label: 'Recruit', requirement: 'Reach level 2', check: (s) => s.actions >= 1 },
  scout: { key: 'scout', label: 'Scout', requirement: 'Complete 10 RPG actions', check: (s) => s.actions >= 10 },
  veteran: { key: 'veteran', label: 'Veteran', requirement: 'Complete 50 RPG actions', check: (s) => s.actions >= 50 },
  elite: { key: 'elite', label: 'Elite', requirement: 'Reach level 10', check: (s) => s.level >= 10 },
  captain: { key: 'captain', label: 'Captain', requirement: 'Reach level 25', check: (s) => s.level >= 25 },
  beast_slayer: { key: 'beast_slayer', label: 'Beast Slayer', requirement: 'Defeat a world boss', check: (s) => s.bosses >= 1 },
  titan_scholar: { key: 'titan_scholar', label: 'Titan Scholar', requirement: 'Discover 3 titans', check: (s) => s.titans >= 3 },
  beast_master: { key: 'beast_master', label: 'Beast Master', requirement: 'Own a pet', check: (s) => s.pets >= 1 },
  clan_leader: { key: 'clan_leader', label: 'Clan Leader', requirement: 'Lead a clan', check: (s) => s.clanLeader },
  reborn: { key: 'reborn', label: 'Reborn', requirement: 'Prestige once', check: (s) => s.prestige >= 1 },
};

export const RECIPES = {
  'cigarettes:zippo': { key: 'cigarettes:zippo', materials: { 'cigarettes:marlboro': 2, 'cigarettes:lucky': 1 }, cost: 250 },
  'cigarettes:brass': { key: 'cigarettes:brass', materials: { 'cigarettes:camel': 2, 'cigarettes:zippo': 1 }, cost: 600 },
  'cards:silver': { key: 'cards:silver', materials: { 'cards:bronze': 3 }, cost: 400 },
  'cards:gold': { key: 'cards:gold', materials: { 'cards:silver': 3 }, cost: 1200 },
};

export const PROPERTY_CATEGORIES = ['apartments', 'buildings', 'jets', 'yachts', 'infrastructure'];

/** Suggested companies a founder can name their company after. */
export const COMPANY_TEMPLATES = [
  { key: 'paradis', name: 'Paradis Trading Co.', emoji: '🏪', perk: '+5% contract pay' },
  { key: 'survey', name: 'Survey Corps Logistics', emoji: '🚚', perk: '+5% expedition rewards' },
  { key: 'rose', name: 'Wall Rose Industries', emoji: '🏭', perk: '+5% mining rewards' },
  { key: 'marley', name: 'Marley Arms', emoji: '⚔️', perk: '+5% boss damage' },
  { key: 'eldia', name: 'Eldian Mining Guild', emoji: '⛏️', perk: '+5% crafting value' },
];
export const COMPANY_POSITIONS = {
  intern: { key: 'intern', label: 'Intern', emoji: '📎' },
  worker: { key: 'worker', label: 'Worker', emoji: '🧑‍🏭' },
  supervisor: { key: 'supervisor', label: 'Supervisor', emoji: '📋' },
  manager: { key: 'manager', label: 'Manager', emoji: '💼' },
  director: { key: 'director', label: 'Director', emoji: '🎩' },
  executive: { key: 'executive', label: 'Executive', emoji: '🏛️' },
};
export const COMPANY_CREATE_COST = 5000;
export const COMPANY_MAX_EMPLOYEES = 25;
export const COMPANY_DEFAULT_SALARY = 100;
export const COMPANY_MAX_SALARY = 1_000_000;

const BOOST_PERCENTS = [10, 40, 100, 400];
const BOOST_DURATIONS = [
  { key: '30m', seconds: 1800 },
  { key: '1h', seconds: 3600 },
  { key: '1d', seconds: 86400 },
];
for (const type of ['xp', 'gold']) {
  for (const percent of BOOST_PERCENTS) {
    for (const duration of BOOST_DURATIONS) {
      const key = `boosts:${type}_${percent}_${duration.key}`;
      const price = Math.max(100, Math.round(100 * (percent / 10) * (duration.seconds / 1800) * (type === 'gold' ? 1.2 : 1)));
      RECIPES[key] = { key, materials: {}, cost: Math.max(80, Math.round(price * 0.8)) };
    }
  }
}

export const EXPANSION_ACHIEVEMENTS = {
  first_job: { key: 'first_job', label: 'First shift', requirement: 'Apply for a profession', reward: 200 },
  first_quest: { key: 'first_quest', label: 'Quest taker', requirement: 'Claim a quest', reward: 300 },
  first_craft: { key: 'first_craft', label: 'Craftsman', requirement: 'Craft an item', reward: 300 },
  first_pet: { key: 'first_pet', label: 'Pet owner', requirement: 'Adopt a pet', reward: 400 },
  clan_member: { key: 'clan_member', label: 'Clan member', requirement: 'Join a clan', reward: 400 },
  first_boss: { key: 'first_boss', label: 'Titan slayer', requirement: 'Help defeat a world boss', reward: 800 },
  first_expedition: { key: 'first_expedition', label: 'Beyond the wall', requirement: 'Claim an expedition', reward: 300 },
  first_dungeon: { key: 'first_dungeon', label: 'Dungeon diver', requirement: 'Clear a dungeon', reward: 800 },
  first_titan: { key: 'first_titan', label: 'Titan witness', requirement: 'Discover a titan', reward: 500 },
  property_owner: { key: 'property_owner', label: 'Landowner', requirement: 'Buy a property', reward: 500 },
};
