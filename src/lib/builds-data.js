/**
 * AOTR build database.
 *
 * Only verified information supplied by the server owner is stored here. Any
 * field that was not provided is deliberately `null` and renders as
 * "Not provided" — never as an invented stat, effect or damage number.
 *
 * Add new builds by appending to BUILDS with a unique id, number and family.
 */

export const BUILD_DATA_STATUS = 'Not provided';

function skill(name) {
  return { name, effect: null };
}

function perk(name) {
  return { name, level10: null, explanation: null };
}

function scroll(name) {
  return { name, buffs: null };
}

function artifact(name, stat) {
  return { name, stat, roll: null };
}

function build(entry) {
  return {
    serum: { name: null, skills: null, effects: null },
    familyEffects: null,
    damage: {
      normal: null,
      critical: null,
      superCritical: null,
      burst: null,
      sustained: null,
      other: null,
    },
    ...entry,
    skillTree: {
      support: entry.skillTree.support || null,
      offense: entry.skillTree.offense || null,
      defense: entry.skillTree.defense || null,
    },
  };
}

export const BUILDS = [
  build({
    id: '001',
    number: '001',
    name: 'General Raids',
    family: 'Helos',
    weapon: 'ODM',
    purpose: 'General Raids',
    skills: [
      skill('Avenging Execution'),
      skill('Order: Revolution'),
      skill('Black Flare'),
      skill('Order: Rage'),
      skill('Kingslayer'),
    ],
    perks: [
      perk('Black Flash'),
      perk('Kengo'),
      perk('Perfect Form'),
      perk('Immortal'),
      perk('Font of Inspiration'),
      perk('Courage Catalyst'),
    ],
    scrolls: [
      scroll('Quakestrike'),
      scroll('Afterimages'),
      scroll('Tactician'),
      scroll('Gambler'),
    ],
    artifacts: [
      artifact('Scars', 'ODM Damage'),
      artifact('Hoodie', 'ODM Damage'),
    ],
    skillTree: { support: 'Right', offense: 'Left', defense: 'Right' },
  }),
  build({
    id: '002',
    number: '002',
    name: 'Female Raid',
    family: 'Helos',
    weapon: 'ODM',
    purpose: 'Female Raid',
    skills: [
      skill('Avenging Execution'),
      skill('Order: Revolution'),
      skill('Black Flare'),
      skill('Order: Rage'),
      skill('Kingslayer'),
    ],
    perks: [
      perk('Black Flash'),
      perk('Kengo'),
      perk('Unparalleled Strength'),
      perk('Immortal'),
      perk('Font of Inspiration'),
      perk('Courage Catalyst'),
    ],
    scrolls: [
      scroll('Crescendo'),
      scroll('Flashstep'),
      scroll('Tactician'),
      scroll('Gambler'),
    ],
    artifacts: [
      artifact('Scars', 'ODM Damage'),
      artifact('Scarf', 'ODM Damage'),
    ],
    skillTree: { support: 'Right', offense: 'Right', defense: 'Left' },
  }),
  build({
    id: '003',
    number: '003',
    name: 'Missions',
    family: 'Helos',
    weapon: 'ODM',
    purpose: 'Missions',
    skills: [
      skill('Order: Advance'),
      skill('Order: Revolution'),
      skill('Black Flare'),
      skill('Lethal Tempo'),
      skill('Kingslayer'),
    ],
    perks: [
      perk('Tatsujin'),
      perk('Kengo'),
      perk('Black Flash'),
      perk('Adaptation'),
      perk('Font of Inspiration'),
      perk('Soulfeed'),
    ],
    scrolls: [
      scroll('Gem Fiend'),
      scroll('Aegisurge'),
      scroll('Flashstep'),
      scroll('Life Feed'),
    ],
    artifacts: [
      artifact('Scars', 'ODM Speed'),
      artifact('Scarf', 'ODM Speed'),
    ],
    skillTree: { support: 'Right', offense: 'Left', defense: 'Right' },
  }),
];

export const BUILD_FAMILIES = [...new Set(BUILDS.map((entry) => entry.family))].map((name) => ({
  key: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  name,
  builds: BUILDS.filter((entry) => entry.family === name),
}));

export function familyByKey(key) {
  return BUILD_FAMILIES.find((family) => family.key === key) || null;
}

export function buildById(id) {
  return BUILDS.find((entry) => entry.id === String(id)) || null;
}

export function buildsOfFamily(familyKey) {
  return familyByKey(familyKey)?.builds || [];
}

export function display(value) {
  if (value === null || value === undefined) return BUILD_DATA_STATUS;
  const text = String(value).trim();
  return text || BUILD_DATA_STATUS;
}
