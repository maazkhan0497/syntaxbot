/**
 * Attack on Titan: Revolution — game reference data.
 *
 * Everything here is static reference material for the help desk and the
 * `/aotr` commands. Trading values are community estimates in Emperor's Keys
 * from the lists that were current in November 2026; the game changes every
 * update, so treat every number as a snapshot, not a guarantee.
 */

export const AOTR_META = {
  game: 'Attack on Titan: Revolution',
  short: 'AOTR',
  placeId: '13379208636',
  robloxUrl: 'https://www.roblox.com/games/13379208636/Attack-on-Titan-Revolution',
  valuesUpdated: 'November 2026',
  valuesNote:
    'Values are community estimates in Emperor’s Keys and move with every update. Always check the live value list and the trade window tax before you confirm a trade.',
  helpBlurb:
    'Values, trading, families, perks, artifacts, serums, missions, raids, waves, prestige, currencies and gamepasses — ask and I’ll pull it up.',
};

export const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Divine'];

export const RARITY_EMOJI = {
  Common: '⚪',
  Uncommon: '🟢',
  Rare: '🔵',
  Epic: '🟣',
  Legendary: '🟠',
  Mythic: '🔴',
  Divine: '🌟',
};

/** Trade-list shorthand units. */
export const VALUE_UNITS = [
  { name: 'Emperor’s Key', short: 'key', note: 'The base unit every trade list uses.' },
  { name: 'Memory Scroll', short: 'scroll', keys: 3, note: '≈ 3 keys on the comparison scale.' },
  { name: 'Vizard’s Mask', short: 'vizard', keys: 900, note: '≈ 900 keys on the comparison scale.' },
];

/* ------------------------------------------------------------------ */
/* Families                                                            */
/* ------------------------------------------------------------------ */

export const FAMILIES = [
  {
    name: 'Helos',
    rarity: 'Mythic',
    value: 3330,
    demand: 8,
    tier: 'A',
    effect:
      'Top of the ladder. ODM-focused family with Kingslayer and ORDER: Revolution family skills, plus the strongest passive rolls in the game.',
  },
  {
    name: 'Fritz',
    rarity: 'Mythic',
    value: 2430,
    demand: 8,
    tier: 'A',
    effect:
      'Founding Titan lineage. Founder’s Will / Founder’s Vengeance skills and a revive passive; pairs with Attack Titan shifting.',
  },
  {
    name: 'Ackerman',
    rarity: 'Legendary',
    value: 135,
    demand: 7,
    tier: 'B',
    effect:
      'Cannot become a Titan Shifter. +20% damage, +15% crit chance, +15% crit damage, +10% ODM gas/range/control, double jump, +1 boost dash, an extra offensive perk slot, Rage Mode, and the Let it RIP / Swift Strikes family skills.',
  },
  {
    name: 'Yeager',
    rarity: 'Legendary',
    value: 45,
    demand: 4,
    tier: 'C',
    effect:
      '+20% Attack Titan stats, +15% crit chance, −10% Titan shifting cooldown, Invigorate, and a revive passive while shifted.',
  },
  {
    name: 'Reiss',
    rarity: 'Legendary',
    value: 30,
    demand: 4,
    tier: 'C',
    effect: 'Founding-lineage buffs with strong Titan utility rolls. Check the in-game family page for the current roll range.',
  },
  {
    name: 'Leonhart',
    rarity: 'Epic',
    value: 10,
    demand: 7,
    tier: 'C',
    effect: 'Female Titan synergy; unlocks Crimson Bloom and Shifter Regen support skills.',
  },
  {
    name: 'Arlert',
    rarity: 'Epic',
    value: 10,
    demand: 7,
    tier: 'C',
    effect: 'Colossal Titan synergy with Shifter Regen and support-oriented rolls.',
  },
  {
    name: 'Zoe',
    rarity: 'Epic',
    value: 5,
    demand: 3,
    tier: 'D',
    effect: 'Unlocks Last Stand. Cheap entry family with no Titan shifting restrictions.',
  },
  {
    name: 'Tybur',
    rarity: 'Epic',
    value: 5,
    demand: 1,
    tier: 'D',
    effect: 'Warhammer Titan lineage with Shifter Regen.',
  },
  {
    name: 'Braun',
    rarity: 'Epic',
    value: 5,
    demand: 1,
    tier: 'D',
    effect: 'Armored Titan lineage with Shifter Regen.',
  },
  {
    name: 'Ksaver',
    rarity: 'Epic',
    value: 5,
    demand: 1,
    tier: 'D',
    effect: 'Beast Titan lineage with Shifter Regen.',
  },
  {
    name: 'Finger',
    rarity: 'Epic',
    value: 5,
    demand: 1,
    tier: 'D',
    effect: 'Cart Titan lineage with Shifter Regen.',
  },
  {
    name: 'Galliard',
    rarity: 'Epic',
    value: 5,
    demand: 1,
    tier: 'D',
    effect: 'Jaw Titan lineage with Shifter Regen.',
  },
];

/* ------------------------------------------------------------------ */
/* Perks                                                               */
/* ------------------------------------------------------------------ */

export const PERKS = [
  // Core
  { name: 'Enhanced Metabolism', slot: 'Core', rarity: 'Common', effect: 'Regenerates 2%–3% of missing HP every 5 seconds.' },
  { name: 'Critical Hunter', slot: 'Core', rarity: 'Rare', effect: 'Blade durability +7.5%–15%; blade conservation chance +3.75%–7.5%.' },
  { name: 'Resilient', slot: 'Core', rarity: 'Epic', effect: 'Shift up to 1–2 times in a row; Awakening bar fills 5%–10% faster.' },
  { name: 'Solo', slot: 'Core', rarity: 'Epic', effect: 'All ODM and Titan Shifter stats +5%–7.5%.' },
  { name: 'Indefatigable', slot: 'Core', rarity: 'Legendary', effect: 'Shift up to 2–3 times in a row; Awakening bar fills 15%–25% faster.' },
  { name: 'Perfect Soul', slot: 'Core', rarity: 'Legendary', effect: 'All ODM and Titan Shifter stats +7.5%–10%.' },
  { name: 'Perfect Form', slot: 'Core', rarity: 'Legendary', effect: 'ODM/TS damage +7.5%–10%; always deal maximum damage while above 70%–50% speed.' },
  { name: 'Flame Rhapsody', slot: 'Core', rarity: 'Legendary', value: 29, effect: 'Critical damage ×2–2.3, but critical chance is capped at 5%–12.5%.' },
  { name: 'Wind Rhapsody', slot: 'Core', rarity: 'Mythic', effect: 'Critical chance ×2–2.4, but critical damage is halved (×0.5–0.6).' },
  { name: 'Tyrant’s Stare', slot: 'Core', rarity: 'Mythic', effect: 'Critical chance capped at 0%–10%; 15%–25% of critical damage is converted into ODM/TS damage.' },
  {
    name: 'Maximum Firepower',
    slot: 'Core',
    rarity: 'Mythic',
    value: 23,
    effect: 'Thunder Spear count +2–4, spear speed +20%–40%, Thunder Spear stats +5%–7.5%, and no firing recoil.',
  },
  {
    name: 'Heavenly Restriction',
    slot: 'Core',
    rarity: 'Mythic',
    value: 11,
    effect: 'Large ODM/TS stat bonuses plus damage resistance and a chance to instantly kill a Titan.',
  },
  { name: 'Founder’s Blessing', slot: 'Core', rarity: 'Mythic', value: 29, effect: 'Founder-lineage core perk with strong Titan and ODM rolls. Exact roll range shows on the perk card.' },
  {
    name: 'Mankind’s Strongest',
    slot: 'Body',
    rarity: 'Divine',
    value: 520,
    effect: 'Hook speed +30%–40%, all ODM stats +20%+, blade recovery, and Bleed on hits. Update 5 Divine Body perk.',
  },
  {
    name: 'Avatar of Ymir',
    slot: 'Body',
    rarity: 'Divine',
    effect:
      'Shift at 60% Awakening, +4–7 Titan transformations, Awakening gain +35%–55%, aggro range +175m–250m, all Titan stats +20%–35%, movement attacks +30%–55% damage, and Fear every 3 attacks while shifted.',
  },

  // Offense
  { name: 'Mighty', slot: 'Offense', rarity: 'Common', effect: 'ODM/TS damage +5%–10%.' },
  { name: 'Cripple', slot: 'Offense', rarity: 'Common', effect: 'Critical damage +5%–10%.' },
  { name: 'Lucky', slot: 'Offense', rarity: 'Common', effect: 'Critical hit chance +2.5%–5%.' },
  { name: 'Hollow', slot: 'Offense', rarity: 'Common', effect: 'ODM swing duration / TS explosion radius +2.5%–5%.' },
  { name: 'Forceful', slot: 'Offense', rarity: 'Rare', effect: 'ODM/TS damage +7.5%–15%.' },
  { name: 'Mangle', slot: 'Offense', rarity: 'Rare', effect: 'Critical damage +10%–20%.' },
  { name: 'Blessed', slot: 'Offense', rarity: 'Rare', effect: 'Critical hit chance +5%–10%.' },
  { name: 'Lightweight', slot: 'Offense', rarity: 'Rare', effect: 'ODM swing duration / TS explosion radius +5%–10%.' },
  { name: 'Reckless Abandon', slot: 'Offense', rarity: 'Epic', effect: 'Critical damage +20%–30%; critical chance −10% to −7.5%.' },
  { name: 'Flawed Release', slot: 'Offense', rarity: 'Epic', effect: 'Critical chance +10%–20%; critical damage −30% to −25%.' },
  { name: 'Focus', slot: 'Offense', rarity: 'Epic', effect: 'Critical chance +3%–5%; critical damage +10%–15%.' },
  { name: 'Peerless Strength', slot: 'Offense', rarity: 'Epic', effect: 'ODM/TS damage +10%–20%.' },
  { name: 'Mutilate', slot: 'Offense', rarity: 'Epic', effect: 'Critical damage +20%–35%.' },
  { name: 'Luminous', slot: 'Offense', rarity: 'Epic', effect: 'Critical chance +10%–15%.' },
  { name: 'Speedy', slot: 'Offense', rarity: 'Epic', effect: 'ODM swing duration reduced by 10%–15%.' },
  { name: 'Butcher', slot: 'Offense', rarity: 'Epic', effect: 'Blade hits can strike 2–3 more limbs.' },
  { name: 'Eviscerate', slot: 'Offense', rarity: 'Legendary', effect: 'Critical damage +30%–50%.' },
  { name: 'Peerless Focus', slot: 'Offense', rarity: 'Legendary', effect: 'Critical damage +20%–30%; critical chance +7.5%–10%.' },
  { name: 'Sanctified', slot: 'Offense', rarity: 'Legendary', effect: 'Offense-oriented damage rolls; check the perk card for the current range.' },
  { name: 'Kengo', slot: 'Offense', rarity: 'Mythic', value: 29, effect: 'Heavy damage bonuses plus additional limb strikes.' },
  { name: 'Art of War', slot: 'Offense', rarity: 'Mythic', value: 29, effect: 'Shifter speed +7.5%–10%; Shifter damage +30%–40%.' },
  {
    name: 'Black Flash',
    slot: 'Offense',
    rarity: 'Mythic',
    value: 29,
    effect: 'Critical damage +0.3%–0.6% per 1% speed, dash speed +10%, phase through Titans, and criticals always deal maximum damage.',
  },
  { name: 'Everlasting Flame', slot: 'Offense', rarity: 'Mythic', effect: 'Blast radius +15%–30%; burn damage +10%–30%.' },

  // Defense
  { name: 'Heightened Vitality', slot: 'Defense', rarity: 'Rare', effect: 'Increases maximum health.' },
  { name: 'Unbreakable', slot: 'Defense', rarity: 'Epic', effect: 'Damage reduction roll.' },
  { name: 'Stalwart Durability', slot: 'Defense', rarity: 'Epic', effect: 'Blade durability roll, keeping you in the fight longer.' },
  { name: 'Font of Vitality', slot: 'Defense', rarity: 'Legendary', effect: 'Maximum health +125 HP.' },
  { name: 'Aegis', slot: 'Defense', rarity: 'Legendary', effect: 'Strong damage reduction roll.' },
  { name: 'Peerless Constitution', slot: 'Defense', rarity: 'Legendary', effect: 'Damage reduction plus reduced injury chance.' },
  { name: 'Immortal', slot: 'Defense', rarity: 'Mythic', value: 24, effect: 'Extra health, damage reduction and injury resistance in one perk.' },
  {
    name: 'Adaptation',
    slot: 'Defense',
    rarity: 'Mythic',
    value: 29,
    effect:
      'ODM damage +5%–8% per equipped skill, kill chance +10%–20% after injury, damage reduction +15%–25%, but all equipped skills are disabled.',
  },
  { name: 'Robust', slot: 'Defense', rarity: 'Mythic', effect: 'Large damage reduction roll.' },

  // Support
  { name: 'Experimental Shells', slot: 'Support', rarity: 'Rare', effect: 'Thunder Spear / shell support roll.' },
  { name: 'Gear Expert', slot: 'Support', rarity: 'Epic', effect: 'ODM gear support roll (speed / control).' },
  { name: 'Trauma Battery', slot: 'Support', rarity: 'Epic', effect: 'Awakening / support roll for Titan builds.' },
  { name: 'Gear Master', slot: 'Support', rarity: 'Legendary', effect: 'ODM speed +10%–12.5%; ODM control +12.5%–15%.' },
  { name: 'Sixth Sense', slot: 'Support', rarity: 'Legendary', effect: 'ODM range +7.5%–10%.' },
  { name: 'Font of Inspiration', slot: 'Support', rarity: 'Mythic', value: 29, effect: 'Support-oriented ODM/TS buff package.' },
  { name: 'Soulfeed', slot: 'Support', rarity: 'Mythic', value: 26, effect: 'Sustain support roll; check the perk card for the current numbers.' },
  { name: 'Explosive Fortune', slot: 'Support', rarity: 'Mythic', effect: 'Thunder Spear / explosion support roll.' },
  { name: 'Tatsujin', slot: 'Support', rarity: 'Mythic', effect: 'High-end ODM control and speed support roll.' },
  { name: 'Unwavering Belief', slot: 'Support', rarity: 'Mythic', value: 29, effect: 'Support roll with value tracked on the trade lists.' },
];

/* ------------------------------------------------------------------ */
/* Artifacts                                                           */
/* ------------------------------------------------------------------ */

export const ARTIFACTS = [
  { name: 'Glasses', rarity: 'Rare', slot: 'Face', value: null, demand: null, effect: 'All injury chances reduced by 1.5×.' },
  { name: 'Goggles', rarity: 'Rare', slot: 'Hat/Face', value: null, demand: null, effect: '+5% XP gain.' },
  { name: 'Journal', rarity: 'Rare', slot: 'Neck/Cape', value: null, demand: null, effect: 'No unique effect — only its rolled substats.' },
  { name: 'Backpack', rarity: 'Epic', slot: 'Neck/Cape', value: null, demand: null, effect: '+1 Supply Station reload (+3 in Raids).' },
  { name: 'Handkerchief', rarity: 'Epic', slot: 'Neck/Cape', value: null, demand: null, effect: '+7.5% XP gain.' },
  { name: 'Key', rarity: 'Epic', slot: 'Neck/Cape', value: null, demand: null, effect: '+7.5% Gold gain.' },
  { name: 'Lantern', rarity: 'Epic', slot: 'Neck/Cape', value: null, demand: null, effect: 'Provides light and +10% ODM damage.' },
  { name: 'Ring', rarity: 'Epic', slot: 'Neck/Cape', value: null, demand: null, effect: '+7.5% Female Titan damage.' },
  { name: 'Sleeping Mask', rarity: 'Epic', slot: 'Hat/Face', value: null, demand: null, effect: '+2.5 flat health regen.' },
  { name: 'Cloak', rarity: 'Legendary', slot: 'Neck/Cape', value: 2, demand: 1, effect: '+175m aggro range; +1 maximum Shift.' },
  { name: 'Crown', rarity: 'Legendary', slot: 'Hat/Face', value: 6, demand: 2, effect: '+7.5% Luck.' },
  { name: 'Hoodie', rarity: 'Legendary', slot: 'Neck/Cape', value: 3, demand: 6, effect: '+12.5% ODM/TS damage; +7.5% ODM/TS speed.' },
  { name: 'Rifle', rarity: 'Legendary', slot: 'Neck/Cape', value: 3, demand: 3, effect: '+1 Supply Station reload; +10% skill cooldown reduction.' },
  { name: 'Sweater', rarity: 'Legendary', slot: 'Neck/Cape', value: 3, demand: 3, effect: '+10% ODM/TS range; +10% ODM/TS control.' },
  { name: 'Scarf', rarity: 'Mythic', slot: 'Neck/Cape', value: 6, demand: 3, effect: '+40% hook speed; −20% dash cooldown; −25% Rage Mode bar usage.' },
  { name: 'Attack Scars', rarity: 'Mythic', slot: 'Neck/Cape', value: 5, demand: 3, effect: '+15% Attack Titan stats; +1 maximum Shift; −20% Awakening bar drain.' },
  { name: 'Armored Scars', rarity: 'Mythic', slot: 'Neck/Cape', value: 30, demand: 4, effect: '+15% Armored Titan stats; +1 maximum Shift; −20% Awakening bar drain.' },
  { name: 'Female Scars', rarity: 'Mythic', slot: 'Neck/Cape', value: 30, demand: 6, effect: '+15% Female Titan stats; +1 maximum Shift; −20% Awakening bar drain.' },
  { name: 'Colossal Scars', rarity: 'Mythic', slot: 'Neck/Cape', value: 30, demand: 8, effect: '+15% Colossal Titan stats; +1 maximum Shift; −20% Awakening bar drain.' },
  { name: "Warrior’s Armband", rarity: 'Mythic', slot: 'Neck/Cape', value: 15, demand: 1, effect: '+15% damage reduction; +5% damage resistance; +50 health.' },
  { name: 'Crystal Necklace', rarity: 'Mythic', slot: 'Neck/Cape', value: 30, demand: 7, effect: '+10% damage; +10% punching speed; +5% critical damage effectiveness.' },
  { name: 'Scorched Cloak', rarity: 'Mythic', slot: 'Neck/Cape', value: 20, demand: 5, effect: '+5% burn damage on all attacks.' },
  { name: 'Feathered Bicorn', rarity: 'Mythic', slot: 'Hat/Face', value: 90, demand: 9, effect: '+10% all ODM stats; +15% dash cooldown reduction; 1.1× Order effects.' },
];

/* ------------------------------------------------------------------ */
/* Serums                                                              */
/* ------------------------------------------------------------------ */

export const SERUMS = [
  {
    name: 'Attack Serum',
    rarity: 'Mythic',
    value: 19,
    demand: 2,
    effect: 'Unlocks the Attack Titan transformation and its kit.',
    drop: 'Attack Titan Raid · Aberrant missions',
  },
  {
    name: 'Armored Serum',
    rarity: 'Mythic',
    value: 26,
    demand: 4,
    effect: 'Unlocks the Armored Titan transformation and its kit. Does not work with Zoe, Ackerman or Helos.',
    drop: 'Armored Titan Raid · Aberrant missions',
  },
  {
    name: 'Female Serum',
    rarity: 'Mythic',
    value: 31,
    demand: 7,
    effect: 'Unlocks the Female Titan transformation and its kit. Does not work with Zoe, Ackerman or Helos.',
    drop: 'Female Titan Raid · Aberrant missions',
  },
  {
    name: 'Colossal Serum',
    rarity: 'Mythic',
    value: 285,
    demand: 10,
    effect: 'Unlocks the Colossal Titan transformation — the rarest and most expensive serum.',
    drop: 'Colossal Titan Raid · Aberrant missions',
  },
  {
    name: 'Beast Serum',
    rarity: 'Mythic',
    value: null,
    demand: 10,
    effect: 'Unlocks the Beast Titan transformation. Update 5 addition; quotes are still volatile (recent listings ranged from ~300 to ~2,400 keys).',
    drop: 'Beast Titan Raid (Update 5)',
  },
  {
    name: 'Warhammer Serum',
    rarity: 'Mythic',
    value: null,
    demand: null,
    effect: 'Confirmed future serum — not released yet, so it has no trade value.',
    drop: 'Not obtainable yet',
  },
];

export const SERUM_RULES = {
  raidDropRates: [
    { difficulty: 'Hard (C-)', chest: '0.03%', trove: '0.06%' },
    { difficulty: 'Severe (B)', chest: '0.09%', trove: '0.18%' },
    { difficulty: 'Aberrant (A)', chest: '0.20%', trove: '0.40%' },
  ],
  missionRates: [
    { map: 'Shiganshina', chance: '0.02%' },
    { map: 'Trost', chance: '0.02%' },
    { map: 'Outskirts', chance: '0.02%' },
    { map: 'Giant Forest', chance: '0.0233%' },
    { map: 'Utgard', chance: '0.0167%' },
    { map: 'Loading Docks', chance: '0.02%' },
    { map: 'Stohess', chance: '0.02%' },
  ],
  capacity: 'Serum capacity is 1 at Prestige 0 and grows by +1 per prestige (P5 = 6). The Serum Bag gamepass adds +5.',
  trading: 'Serums can only be received in a trade once you are Prestige 3 (some older tables say Prestige 2). Each serum carries a 5,000 gem trade tax.',
  notes: [
    'Raid chests roll 3 drops, or 4 with the +1 Drop gamepass, so multiply the per-drop chance.',
    'Luck increases serum drop odds.',
    'Aberrant missions can only drop a serum — they are the best non-raid source.',
  ],
};

/* ------------------------------------------------------------------ */
/* Cosmetics / crates / market items (value list)                      */
/* ------------------------------------------------------------------ */

export const COSMETICS = [
  { name: 'Third Eye', category: 'Cosmetic', rarity: 'Divine', value: 1200000, demand: 7 },
  { name: "Vulcan’s Grace", category: 'Cosmetic', rarity: 'Divine', value: 505000, demand: 6 },
  { name: 'Harugon', category: 'Cosmetic', rarity: 'Divine', value: 480000, demand: 6 },
  { name: 'Eclipse', category: 'Cosmetic', rarity: 'Mythic', value: 435000, demand: 6 },
  { name: 'Bearer of Worlds', category: 'Cosmetic', rarity: 'Mythic', value: 200000, demand: 8 },
  { name: 'Ad Astra', category: 'Cosmetic', rarity: 'Mythic', value: 190000, demand: 8 },
  { name: 'Ultra Instinct', category: 'Cosmetic', rarity: 'Legendary', value: 104000, demand: 7 },
  { name: 'Seraphic', category: 'Cosmetic', rarity: 'Legendary', value: 96500, demand: 5 },
  { name: 'Matrix', category: 'Cosmetic', rarity: 'Mythic', value: 60750, demand: 4 },
  { name: 'Toji’s Attire', category: 'Cosmetic', rarity: 'Mythic', value: 45000, demand: 6 },
  { name: 'Ulquiorra’s Wings', category: 'Cosmetic', rarity: 'Mythic', value: 40000, demand: 6 },
  { name: 'Bambietta’s Wings', category: 'Cosmetic', rarity: 'Mythic', value: 37000, demand: 5 },
  { name: 'Zangetsu', category: 'Cosmetic', rarity: 'Mythic', value: 23000, demand: 6 },
  { name: 'Primera’s Attire', category: 'Cosmetic', rarity: 'Mythic', value: 15500, demand: 5 },
  { name: 'Black Flash Aura', category: 'Cosmetic', rarity: 'Legendary', value: 12500, demand: 6 },
  { name: 'Mahoraga’s Wheel', category: 'Cosmetic', rarity: 'Mythic', value: 7600, demand: 5 },
  { name: 'Cursed Markings', category: 'Cosmetic', rarity: 'Mythic', value: 7350, demand: 4 },
  { name: 'Black Flash', category: 'Cosmetic', rarity: 'Legendary', value: 3700, demand: 5 },
  { name: 'Split Soul Katana', category: 'Cosmetic', rarity: 'Legendary', value: 3300, demand: 4 },
  { name: 'Captain’s Attire', category: 'Cosmetic', rarity: 'Legendary', value: 3100, demand: 6 },
  { name: 'Katen Kyokotsu', category: 'Cosmetic', rarity: 'Mythic', value: 2200, demand: 4 },
  { name: 'Icarus TS Set', category: 'Cosmetic', rarity: 'Legendary', value: 2100, demand: 4 },
  { name: 'Onikiri', category: 'Cosmetic', rarity: 'Legendary', value: 1750, demand: 5 },
  { name: 'Kazeshini', category: 'Cosmetic', rarity: 'Legendary', value: 1400, demand: 4 },
  { name: 'Icarus Gear', category: 'Cosmetic', rarity: 'Legendary', value: 1200, demand: 4 },
  { name: 'Elderflame ODM Set', category: 'Cosmetic', rarity: 'Legendary', value: 1150, demand: 5 },
  { name: 'Jötunn', category: 'Cosmetic', rarity: 'Legendary', value: 1050, demand: 4 },
  { name: 'Atomic Armageddon', category: 'Cosmetic', rarity: 'Legendary', value: 945, demand: 4 },
  { name: 'Icarus Equipment', category: 'Cosmetic', rarity: 'Legendary', value: 920, demand: 4 },
  { name: 'Aincrad ODM Set', category: 'Cosmetic', rarity: 'Legendary', value: 880, demand: 4 },
  { name: 'Quincy’s Attire', category: 'Cosmetic', rarity: 'Legendary', value: 880, demand: 4 },
  { name: 'Azure Flames', category: 'Cosmetic', rarity: 'Legendary', value: 825, demand: 5 },
  { name: 'Geto’s Attire', category: 'Cosmetic', rarity: 'Legendary', value: 780, demand: 4 },
  { name: 'Ulquiorra’s Attire', category: 'Cosmetic', rarity: 'Legendary', value: 735, demand: 4 },
  { name: 'Aincrad Sheath', category: 'Cosmetic', rarity: 'Legendary', value: 705, demand: 4 },
  { name: 'Ignited', category: 'Cosmetic', rarity: 'Legendary', value: 650, demand: 4 },
  { name: 'Explosion Art', category: 'Cosmetic', rarity: 'Legendary', value: 645, demand: 4 },
  { name: 'Cosmic Nova', category: 'Cosmetic', rarity: 'Legendary', value: 625, demand: 4 },
  { name: 'Elderflame Sheath', category: 'Cosmetic', rarity: 'Legendary', value: 610, demand: 4 },
  { name: 'Witch Hat', category: 'Cosmetic', rarity: 'Epic', value: 605, demand: 4 },
  { name: 'Soul Reaper’s Attire', category: 'Cosmetic', rarity: 'Legendary', value: 565, demand: 4 },
  { name: 'Titanstrike', category: 'Cosmetic', rarity: 'Legendary', value: 555, demand: 4 },
  { name: 'Candy Cane Blades', category: 'Cosmetic', rarity: 'Epic', value: 550, demand: 6 },
  { name: 'Impenetrable Shield', category: 'Cosmetic', rarity: 'Legendary', value: 550, demand: 8 },
  { name: 'Pointy Candy Cane Blades', category: 'Cosmetic', rarity: 'Epic', value: 445, demand: 4 },
  { name: 'Equinox Moon', category: 'Cosmetic', rarity: 'Epic', value: 435, demand: 5 },
  { name: 'Butcher Blade', category: 'Cosmetic', rarity: 'Epic', value: 430, demand: 4 },
  { name: 'Elf Hat', category: 'Cosmetic', rarity: 'Epic', value: 430, demand: 4 },
  { name: 'Nightfall Aura', category: 'Cosmetic', rarity: 'Mythic', value: 30, demand: 5 },
  { name: 'Vizard’s Mask', category: 'Market', rarity: 'Legendary', value: 945, demand: 6 },
  { name: 'Family Bag', category: 'Crate', rarity: 'Mythic', value: 430, demand: 5 },
  { name: 'Christmas Crate', category: 'Crate', rarity: 'Legendary', value: 430, demand: 4 },
  { name: 'Halloween Crate', category: 'Crate', rarity: 'Legendary', value: 430, demand: 4 },
  { name: 'Anime All-Stars [1] Crate', category: 'Crate', rarity: 'Mythic', value: 1750, demand: 5 },
  { name: 'Anime All-Stars [2] Crate', category: 'Crate', rarity: 'Mythic', value: 1300, demand: 5 },
  { name: 'Anime All-Stars [3] Crate', category: 'Crate', rarity: 'Mythic', value: null, demand: null },
  { name: 'Anime All-Stars [4] Crate', category: 'Crate', rarity: 'Mythic', value: null, demand: null },
  { name: 'Anime All-Stars [5] Crate', category: 'Crate', rarity: 'Mythic', value: null, demand: null },
  { name: 'Anime All-Stars [6] Crate', category: 'Crate', rarity: 'Mythic', value: null, demand: null },
  { name: 'Memory Scroll', category: 'Market', rarity: 'Rare', value: 3, demand: 7 },
  { name: 'Emperor’s Key', category: 'Market', rarity: 'Legendary', value: 1, demand: 8 },
];

export const MARKET_INFO = [
  { name: 'Emperor’s Key', cost: '2,999 Gems (Market, Progression tab) or drops from Raider’s Chest / daily missions', use: 'Opens Emperor’s Crates after a raid boss.' },
  { name: 'Memory Scroll', cost: 'Market and events', use: 'Rerolls a Memory after prestige. Trades at roughly 3 keys.' },
  { name: 'Vizard’s Mask', cost: 'Anime All-Stars crates', use: 'Premium cosmetic trade unit — about 900 keys.' },
  { name: 'Resonance Shards', cost: 'Market', use: 'Perk / resonance progression.' },
  { name: 'Emperor’s Trove', cost: 'Boss chest', use: 'Double serum odds versus the free raid chest.' },
];

/* ------------------------------------------------------------------ */
/* Missions, raids, waves                                              */
/* ------------------------------------------------------------------ */

export const MISSION_DIFFICULTIES = [
  { difficulty: 'Easy', grade: 'E-', gold: '884 – 1,149', titanHp: '60', notes: 'Tutorial-level waves.' },
  { difficulty: 'Normal', grade: 'E+', gold: '2,635 – 3,425', titanHp: '500', notes: 'First real gear check.' },
  { difficulty: 'Hard', grade: 'D+', gold: '6,909 – 8,981', titanHp: '2,000', notes: 'Kill-streak gems start here (10 → 25).' },
  { difficulty: 'Severe', grade: 'B-', gold: '16,608 – 21,590', titanHp: '10,000', notes: 'Kill-streak gems 20 → 50.' },
  { difficulty: 'Aberrant', grade: 'A-', gold: '38,615 – 50,200', titanHp: '50,000', notes: 'Only mission tier that can drop serums.' },
  { difficulty: 'Freedom', grade: 'A+ (Update 5)', gold: 'Above Aberrant', titanHp: 'Higher than Aberrant', notes: 'Update 5 tier above Aberrant.' },
];

export const RAID_DIFFICULTIES = [
  { difficulty: 'Hard', grade: 'C-', serumChest: '0.03%', serumTrove: '0.06%' },
  { difficulty: 'Severe', grade: 'B', serumChest: '0.09%', serumTrove: '0.18%' },
  { difficulty: 'Aberrant', grade: 'A', serumChest: '0.20%', serumTrove: '0.40%' },
];

export const RAIDS = [
  { name: 'Attack Titan Raid', boss: 'Attack Titan', drops: 'Attack Serum, Key artifact, Cloak artifact, Attack Scars' },
  { name: 'Armored Titan Raid', boss: 'Armored Titan', drops: 'Armored Serum, Backpack, Rifle, Armored Scars' },
  { name: 'Female Titan Raid', boss: 'Female Titan', drops: 'Female Serum, Ring, Hoodie, Female Scars' },
  { name: 'Colossal Titan Raid', boss: 'Colossal Titan', drops: 'Colossal Serum, Sleeping Mask, Sweater, Colossal Scars' },
  { name: 'Beast Titan Raid', boss: 'Beast Titan (Update 5)', drops: 'Beast Serum' },
];

export const MISSION_TYPES = [
  { name: 'Skirmish', detail: 'Fight waves of Titans until the objective is complete.' },
  { name: 'Randomizer', detail: 'A random objective is rolled for the run.' },
  { name: 'Special Objective', detail: 'Map-specific objective — escort wagons in Outskirts, defend Utgard Castle, and so on.' },
];

export const MAPS = [
  'Shiganshina',
  'Trost',
  'Outskirts',
  'Giant Forest',
  'Utgard',
  'Loading Docks',
  'Stohess',
  'Training Grounds',
  'Freedom (Update 5)',
];

export const MODIFIERS = [
  { name: 'Fog', effect: '+7.5% Gold and XP, reduced visibility.' },
  { name: 'Nightmare', effect: '+20% Gold and XP, tougher Titans.' },
  { name: 'Glass Cannon', effect: '+25% rewards, but you have a single point of health.' },
  { name: 'Boring', effect: 'Easier run, −10% rewards.' },
  { name: 'Simple', effect: 'Easier run, −10% rewards.' },
];

export const WAVES_INFO = {
  summary:
    'Waves is the endless mode (kept from Update 4). You start with no skills and clear Titan waves to earn Gold, Shards and skill crates, then defend the Trost HQ.',
  points: [
    'Clear a Titan Wave to drop a random skill crate; turning it in at the HQ gives an active skill or a passive stat boost.',
    'Gold is earned per wave and spent at the rotating Waves Market on Perk Crates, Artifacts, Memories, Serums and Titan Shards.',
    'The Market selection changes every wave; you can pay Gold to lock it for five waves.',
    'Turning in 20,000 Gold gives one Shard; Shards buy Tickets, Dice, Artifacts and progression consumables.',
    'HQ upgrades fortify Trost HQ and improve your odds of surviving the next invasion.',
  ],
};

/* ------------------------------------------------------------------ */
/* Progression, currencies, trading, gamepasses                        */
/* ------------------------------------------------------------------ */

export const CURRENCIES = [
  { name: 'Emperor’s Keys', use: 'The trading unit. Also opens Emperor’s Crates.', obtain: 'Daily missions, Raider’s Chest, Market (2,999 Gems), events.' },
  { name: 'Gems', use: 'Premium currency: Market crates, cosmetics, trade tax.', obtain: 'Kill-streak rewards, missions, Robux.' },
  { name: 'Gold', use: 'Gear upgrades, skill unlocks, artifact rerolls, trade tax on artifacts.', obtain: 'Missions and Waves.' },
  { name: 'Memory Scrolls', use: 'Reroll a Memory after prestige. ~3 keys each.', obtain: 'Market, events, prestige.' },
  { name: 'Vizard’s Masks', use: 'Premium cosmetic/trade unit. ~900 keys each.', obtain: 'Anime All-Stars crates.' },
  { name: 'Shards', use: 'Waves-mode currency for Tickets, Dice and Artifacts.', obtain: 'Turn in 20,000 Gold in Waves.' },
  { name: 'Spins', use: 'Roll a family at the family altar.', obtain: 'Codes, events, daily login.' },
  { name: 'Resonance Shards', use: 'Perk resonance progression.', obtain: 'Market, events.' },
];

export const PRESTIGE_INFO = {
  summary:
    'Once you hit the level cap, prestige resets your level, Gold and standard skill tree (plus ODM and Thunder Spear gear grades) in exchange for a permanent bonus and a Memory.',
  keeps: ['Family', 'Perks', 'Memories', 'Serums', 'Cosmetics and artifacts'],
  resets: ['Level', 'Gold', 'Standard skill tree', 'ODM gear grade', 'Thunder Spear gear grade'],
  rewards: [
    'Choose one permanent bonus at the prestige screen.',
    'Serum capacity +1 per prestige (P0 = 1 … P5 = 6).',
    'Prestige 3 unlocks receiving serums in trades.',
    'Each prestige awards a Memory that can be rerolled with Memory Scrolls.',
  ],
};

export const TRADE_RULES = [
  'Trades happen in the Trade Central lobby. Both sides must own the items before the window locks.',
  'Keys are the base unit. Memory Scrolls ≈ 3 keys, Vizard’s Masks ≈ 900 keys.',
  'Tax is charged in the trade window and is not part of the item’s value — leave room for it on big trades.',
  'Serums: 5,000 gem tax each and the receiver must be Prestige 3.',
  'Families: roughly 15,000 gems tax for Legendary, 50,000 for Mythic (older lists vary).',
  'Artifacts: 140,000–280,000 Gold for Legendary, 480,000–960,000 Gold for Mythic.',
  'Cosmetic / aura trades commonly carry a 80,000–100,000 gem tax on high-end items.',
  'Never trade first outside the in-game trade window. Screenshots and “trust trades” are how people get scammed.',
  'Values move after every update — a stable list entry can still be a bad trade if demand is 1/10.',
];

export const GAMEPASSES = [
  { name: 'VIP Server', price: '279 R$', effect: 'Private lobby; everyone inside gets +5% Luck, XP and Gold, and +2 party slots for missions and raids.' },
  { name: 'Serum Bag', price: '199 R$', effect: 'Serum capacity +5.' },
  { name: '+1 Drop', price: 'Robux (store)', effect: 'Adds a fourth roll to raid chests, which also rolls for serums.' },
  { name: 'Skip Roll', price: '79 R$', effect: 'Skip a family roll.' },
  { name: 'Loadouts', price: '119 R$', effect: 'Save and swap gear/skill loadouts.' },
  { name: 'Auto Sell', price: '35 R$', effect: 'Automatically sells unwanted drops.' },
  { name: 'Advanced Customization', price: '99 R$', effect: 'Extra character customization options.' },
  { name: 'Dual Cosmetic', price: '119 R$', effect: 'Wear two cosmetics at once.' },
  { name: 'Animation Packs', price: '79–229 R$', effect: 'Cosmetic animation sets.' },
];

export const BEGINNER_STEPS = [
  'Finish the movement practice in Training Grounds — grapples, boost, reload and the slash timing are the whole game.',
  'Join the AoTR group for the stated +5% XP and +5% Gold bonus, then redeem active codes before spending Spins.',
  'Upgrade Damage, Speed and Control first; gear grade gates every difficulty tier.',
  'Run Normal missions until you reach D+ gear, then Hard for kill-streak gems (10 → 25 per 50 streak).',
  'Roll a family early. Ackerman is the best budget ODM family; Yeager and Colossal-lineage families suit shifters.',
  'Unlock Titan Shifting through Raids — serums are a 0.03%–0.20% chest drop, doubled with Emperor’s Trove.',
  'Save Emperor’s Keys for the Emperor’s Crate of the boss whose loot you actually want.',
  'Prestige at the level cap. You keep family, perks, memories and serums, and gain a permanent bonus plus +1 serum slot.',
  'Trade only inside the trade window, check the tax, and compare against a live value list before accepting.',
];

export const CONTROLS = [
  { key: 'Space', action: 'Grapple / boost movement' },
  { key: 'LMB', action: 'Slash (hold, release at the right moment)' },
  { key: 'R', action: 'Reload blades' },
  { key: 'Q / E', action: 'Thunder Spear and skill binds' },
  { key: 'Z / X', action: 'Family skill binds (Ackerman: Let it RIP / Swift Strikes)' },
];

export const GAME_INFO = {
  genre: 'Action RPG on Roblox — ODM gear combat, Titan shifting, trading.',
  coreLoop:
    'Clear missions → earn XP, Gold and Gems → upgrade gear and skills → unlock harder difficulties → farm raids for serums and artifacts → prestige and trade.',
  systems: [
    'Skills: Support / Offense / Defense trees plus family skills and Titan skills. Five equipped abilities.',
    'Families: rollable lineages with passive buffs and family skills. Rarer families roll better buffs.',
    'Perks: slotted passives (Core / Offense / Defense / Support / Body) that can be enhanced up to level 10.',
    'Artifacts: wearable gear with random substats that can be rerolled with Gold; individual stats can be locked.',
    'Serums: permanent Titan Shifter unlocks dropped by raids and Aberrant missions.',
    'Memories: prestige rewards, rerollable with Memory Scrolls.',
    'Waves: endless HQ-defense mode with its own Gold, Shards and rotating market.',
  ],
};
