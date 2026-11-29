/**
 * AOTR Trading Value Database — the complete supplied PDF snapshot.
 *
 * Transcribed from "Value list file compresssed.pdf": every one of the 291
 * records across all 11 categories. Nothing here is fetched from a website and
 * nothing is estimated: every field keeps the PDF's own notation ("2.4K",
 * "1.2m", "O/C", "N/A", ranges and dashes included). Fields the PDF does not
 * list are stored as null and rendered as "Not listed".
 *
 * `extra` keeps the trailing column the PDF prints after tax — perk levels
 * ("Perk +10") and leaderboard generations ("2nd Generation", "Exclusive").
 * `image` points at artwork under assets/values; families have their own
 * artwork and every other record falls back to its category artwork.
 */

export const VALUE_SOURCE = {
  file: 'Value list file compresssed.pdf',
  snapshot: 'PDF snapshot',
  pages: '116-page PDF',
  note: 'Transcribed from the supplied PDF. Missing fields are shown as “Not listed”.',
};

/** Rarity palette shared by the menus and the item cards. */
export const VALUE_RARITY_COLORS = {
  Common: 0x9aa0a6,
  Uncommon: 0x4caf50,
  Rare: 0x3b82f6,
  Epic: 0xa855f7,
  Legendary: 0xf59e0b,
  Mythic: 0xef4444,
  Divine: 0x22d3ee,
  Events: 0xec4899,
};

export const VALUE_CATEGORIES = [
  {
    key: 'families',
    label: 'Families',
    emoji: '🧬',
    color: 0x8b5cf6,
    blurb: 'Rollable lineages. 13 records in the PDF.',
  },
  {
    key: 'perks',
    label: 'Perks',
    emoji: '✨',
    color: 0xf59e0b,
    blurb: 'Slotted passives and levels. 38 records in the PDF.',
  },
  {
    key: 'vessels',
    label: 'Vessels',
    emoji: '🗡️',
    color: 0xef4444,
    blurb: 'Combat vessels. 11 records in the PDF.',
  },
  {
    key: 'fragments',
    label: 'Fragments',
    emoji: '🧩',
    color: 0x06b6d4,
    blurb: 'Body, offense, defense and support. 4 records in the PDF.',
  },
  {
    key: 'shards',
    label: 'Shards',
    emoji: '💠',
    color: 0x3b82f6,
    blurb: 'Titan shards. 5 records in the PDF.',
  },
  {
    key: 'serums',
    label: 'Serums',
    emoji: '🧪',
    color: 0x22c55e,
    blurb: 'Titan serums. 5 records in the PDF.',
  },
  {
    key: 'potions',
    label: 'Potions',
    emoji: '⚗️',
    color: 0xec4899,
    blurb: 'Timed XP, gold and luck boosts. 9 records in the PDF.',
  },
  {
    key: 'accessories',
    label: 'Accessories',
    emoji: '🎩',
    color: 0xf97316,
    blurb: 'Cosmetics, masks, cloaks and event wear. 106 records in the PDF.',
  },
  {
    key: 'gamepasses',
    label: 'Gamepasses',
    emoji: '🎮',
    color: 0x6366f1,
    blurb: 'Permanent account upgrades. 12 records in the PDF.',
  },
  {
    key: 'other',
    label: 'Other',
    emoji: '📦',
    color: 0x64748b,
    blurb: 'Keys, dice, blades, crates and event gear. 73 records in the PDF.',
  },
  {
    key: 'leaderboards',
    label: 'Leaderboards',
    emoji: '🏆',
    color: 0x06b6d4,
    blurb: 'Generation-locked leaderboard rewards. 15 records in the PDF.',
  },
];

export const VALUE_CATEGORY_KEYS = VALUE_CATEGORIES.map((category) => category.key);

const NOT_LISTED = 'Not listed';

/* ------------------------------------------------------------------ */
/* FAMILIES · 13 records (PDF pages 3–5)                              */
/* ------------------------------------------------------------------ */

const FAMILY_ROWS = [
  ['Reiss', 'Legendary', '30', 'Stable', '4/10', '12k'],
  ['Leonhart', 'Epic', '10', 'Stable', '7/10', '2,000'],
  ['Arlert', 'Epic', '10', 'Stable', null, null],
  ['Zoe', 'Epic', '5', 'Stable', null, null],
  ['Tybur', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Ksaver', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Braun', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Finger', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Galliard', 'Epic', '5', 'Stable', '1/10', '2,000'],
  ['Helos', 'Mythic', '2.4K', 'Stable', '5/10', '40k'],
  ['Fritz', 'Mythic', '2K', 'Stable', '6/10', '40k'],
  ['Ackerman', 'Legendary', '135', 'Stable', null, null],
  ['Yeager', 'Legendary', '45', 'Stable', null, null],
];

/* ------------------------------------------------------------------ */
/* PERKS · 38 records (PDF pages 6–12)                                */
/* ------------------------------------------------------------------ */

const PERK_ROWS = [
  ['Avatar of Ymir', 'Divine', '450', 'Not listed', '10/10', '1.2m', 'Perk +0'],
  ['15th Commander', 'Divine', '360', 'Not listed', '8/10', '1.2m', 'Perk +0'],
  ['Godforged', 'Divine', '315', 'Stable', '10/10', '1.2m', 'Perk +0'],
  ['Stormwrath', 'Divine', '315', 'Stable', '10/10', '1.2m', 'Perk +0'],
  ['Wings of Freedom', 'Divine', '135', 'Stable', '5/10', '1.2m', 'Perk +0'],
  ['Branching Paths', 'Divine', '135', 'Stable', '6/10', '1.2m', 'Perk +0'],
  ['Eternal', 'Divine', '135', 'Stable', '6/10', '1.2m', 'Perk +0'],
  ['Foresight', 'Divine', '135', 'Stable', '5/10', '1.2m', 'Perk +0'],
  ["Mankind's Strongest", 'Divine', '270', 'Stable', '8/10', '1.2m', 'Perk +0'],
  ['Sanguine Destroyer', 'Divine', '270', 'Stable', '8/10', '1.2m', 'Perk +0'],
  ['Maximum Firepower', 'Mythic', '30', 'Stable', '7/10', '768k', 'Perk +10'],
  ['Immortal', 'Mythic', '30', 'Stable', '9/10', '768k', 'Perk +10'],
  ['Soulfeed', 'Mythic', '25', 'Stable', '8/10', '768k', 'Perk +10'],
  ['Font of Inspiration', 'Mythic', '35', 'Stable', '9/10', '768k', 'Perk +10'],
  ['Unwavering Belief', 'Mythic', '35', 'Stable', '5/10', '768k', 'Perk +10'],
  ["Founder's Blessing", 'Mythic', '35', 'Stable', '9/10', '768k', 'Perk +10'],
  ['Kengo', 'Mythic', '35', 'Stable', '9/10', '768k', 'Perk +10'],
  ['Art of War', 'Mythic', '35', 'Stable', '9/10', '768k', 'Perk +10'],
  ['Black Flash', 'Mythic', '35', 'Stable', '8/10', '768k', 'Perk +10'],
  ['Adaptation', 'Mythic', '35', 'Stable', '8/10', '768k', 'Perk +10'],
  ['Blitzkrieg', 'Mythic', '25', 'Stable', '4/10', '384k', 'Perk +0'],
  ['Everlasting Flame', 'Mythic', '20', 'Stable', '6/10', '768k', 'Perk +10'],
  ['Explosive Fortune', 'Mythic', '10', 'Stable', '2/10', '384k', 'Perk +0'],
  ['Tatsujin', 'Mythic', '10', 'Stable', '5/10', '384k', 'Perk +0'],
  ["Founder's Blessing", 'Mythic', '20', 'Stable', '8/10', '384k', 'Perk +0'],
  ['Kengo', 'Mythic', '20', 'Stable', '9/10', '384k', 'Perk +0'],
  ['Unwavering Belief', 'Mythic', '20', 'Stable', '5/10', '384k', 'Perk +0'],
  ['Heavenly Restriction', 'Mythic', '15', 'Stable', '2/10', '768k', 'Perk +10'],
  ['Black Flash', 'Mythic', '20', 'Stable', '8/10', '384k', 'Perk +0'],
  ['Art of War', 'Mythic', '20', 'Stable', '9/10', '384k', 'Perk +0'],
  ['Adaptation', 'Mythic', '20', 'Stable', '8/10', '384k', 'Perk +0'],
  ['Font of Inspiration', 'Mythic', '20', 'Stable', '9/10', '384k', 'Perk +0'],
  ['Bombardier', 'Legendary', '3', 'Stable', '2/10', '140k', 'Perk +0'],
  ['Other Legendary Perks', 'Legendary', '2', 'Stable', '2/10', '112k', 'Perk +0'],
  ['Peerless Commander', 'Legendary', '8', 'Stable', '7/10', '224k', 'Perk +10'],
  ['Unparalleled Strength', 'Legendary', '7', 'Stable', '4/10', '224k', 'Perk +10'],
  ['Eviscerate', 'Legendary', '3', 'Stable', '3/10', '140k', 'Perk +0'],
  ['Perfect Form', 'Legendary', '7', 'Stable', '4/10', '224k', 'Perk +10'],
];

/* ------------------------------------------------------------------ */
/* VESSELS · 11 records (PDF pages 13–14)                             */
/* ------------------------------------------------------------------ */

const VESSEL_ROWS = [
  ['Counter Guard', 'Mythic', '90', 'Stable', '5/10', '4.8m'],
  ['Noxious Blood', 'Mythic', '90', 'Stable', '5/10', '4.8m'],
  ['Pugilist', 'Mythic', '90', 'Stable', '5/10', '4.8m'],
  ['Thunderous Attunement', 'Mythic', '90', 'Stable', '6/10', '4.8m'],
  ['Primordial Devil', 'Divine', '225', 'Stable', null, null],
  ['Scarlet Blossom', 'Divine', '225', 'Stable', '7/10', '12m'],
  ['Brute Force', 'Mythic', '90', 'Stable', null, null],
  ["Void's Call", 'Mythic', '90', 'Stable', '5/10', '4.8m'],
  ['Atomic Armageddon', 'Divine', '900', 'Not listed', '10/10', '12m'],
  ['Impure Savior', 'Divine', null, 'Not listed', null, null],
  ['Impenetrable Shield', 'Divine', null, 'Not listed', null, null],
];

/* ------------------------------------------------------------------ */
/* FRAGMENTS · 4 records (PDF page 15)                                */
/* ------------------------------------------------------------------ */

const FRAGMENT_ROWS = [
  ['Defense Fragment', 'Divine', '30', 'Stable', '5/10', null],
  ['Support Fragment', 'Divine', '45', 'Stable', '6/10', null],
  ['Body Fragment', 'Divine', '75', 'Stable', '8/10', null],
  ['Offense Fragment', 'Divine', '75', 'Stable', '8/10', null],
];

/* ------------------------------------------------------------------ */
/* SHARDS · 5 records (PDF page 16)                                   */
/* ------------------------------------------------------------------ */

const SHARD_ROWS = [
  ['Beast Shard', 'Legendary', '45', 'Stable', '6/10', '46k'],
  ['Colossal Shard', 'Legendary', '9', 'Stable', '8/10', '46k'],
  ['Armored Shard', 'Legendary', '6', 'Stable', '8/10', '46k'],
  ['Female Shard', 'Legendary', '3', 'Stable', '8/10', '46k'],
  ['Attack Shard', 'Legendary', '3', 'Stable', '8/10', '46k'],
];

/* ------------------------------------------------------------------ */
/* SERUMS · 5 records (PDF page 17)                                   */
/* ------------------------------------------------------------------ */

const SERUM_ROWS = [
  ['Beast Serum', 'Mythic', '270', 'Stable', '8/10', '4,000'],
  ['Female Serum', 'Mythic', '30', 'Stable', '7/10', '4,000'],
  ['Armored Serum', 'Mythic', '25', 'Stable', '4/10', '4,000'],
  ['Colossal Serum', 'Mythic', '450', 'Not listed', '10/10', '4k'],
  ['Attack Serum', 'Mythic', '20', 'Stable', '2/10', '4,000'],
];

/* ------------------------------------------------------------------ */
/* POTIONS · 9 records (PDF pages 18–19)                              */
/* ------------------------------------------------------------------ */

const POTION_ROWS = [
  ['2x Luck Boost [1h]', 'Epic', '10', 'Stable', '6/10', '24k'],
  ['2x Gold Boost [1h]', 'Epic', '10', 'Stable', '6/10', '24k'],
  ['2x XP Boost [1h]', 'Epic', '5', 'Stable', '2/10', '24k'],
  ['2x Luck Boost [30m]', 'Rare', '5', 'Stable', '5/10', '10.4k'],
  ['2x Luck Boost [2h]', 'Legendary', '20', 'Stable', '9/10', '46.4k'],
  ['2x Gold Boost [2h]', 'Legendary', '20', 'Stable', 'Not listed', '46.4k'],
  ['2x XP Boost [2h]', 'Legendary', '10', 'Stable', 'Not listed', '46.4k'],
  ['2x Gold Boost [30m]', 'Rare', '5', 'Stable', '4/10', '10.4k'],
  ['2x XP Boost [30m]', 'Rare', '3', 'Stable', '2/10', '10.4k'],
];

/* ------------------------------------------------------------------ */
/* ACCESSORIES · 106 records (PDF pages 20–37)                        */
/* ------------------------------------------------------------------ */

const ACCESSORY_ROWS = [
  ["Shogun's Helm", 'Legendary', '2', 'Stable', '1/10', '46.4k'],
  ["Warrior's Medallion", 'Legendary', '2', 'Stable', '1/10', '46.4k'],
  ['Hardened Shield', 'Legendary', '2', 'Stable', '1/10', '46.4k'],
  ['Regiment Cloak (Black)', 'Legendary', '2', 'Stable', '1/10', '46.4k'],
  ["Vizard's Mask", 'Mythic', '900', 'Stable', '10/10', '160k'],
  ['Slime Pal', 'Mythic', '60', 'Stable', '4/10', '160k'],
  ['Radiant Headband', 'Mythic', '20', 'Stable', '2/10', '160k'],
  ["Angel's Halo", 'Mythic', '20', 'Stable', '1/10', '160k'],
  ["Grimmjow's Mask", 'Legendary', '2', 'Stable', '2/10', '46.4k'],
  ['Kitsune Mask', 'Legendary', '2', 'Stable', '1/10', '46.4k'],
  ['Regiment Cloak (Green)', 'Epic', '1', 'Stable', '1/10', '24k'],
  ['Blood Vial', 'Epic', '1', 'Stable', '1/10', '24k'],
  ['Kitsune Ribbon', 'Epic', '1', 'Stable', '1/10', '24k'],
  ['Mushroom Hat', 'Epic', '1', 'Stable', '1/10', '24k'],
  ['Three Tailed Beast', 'Epic', '90', 'Stable', '6/10', null],
  ["Yhwach's Cloak", 'Epic', '90', 'Stable', '6/10', null],
  ['Bowler Hat (White)', 'Epic', '1', 'Stable', '1/10', '24k'],
  ['Midnight Mask', 'Rare', '1', 'Stable', '1/10', '10.4k'],
  ['Wizard Hat', 'Rare', '1', 'Stable', '1/10', '10.4k'],
  ['Recon Visor', 'Rare', '1', 'Stable', '1/10', '10.4k'],
  ['Bowler Hat (Black)', 'Rare', '1', 'Stable', '1/10', '10.4k'],
  ['Altar Chains', 'Rare', '1', 'Stable', '1/10', '10.4k'],
  ["Nine Tail's Attire", 'Legendary', '360', 'Stable', '8/10', null],
  ["Delta's Tail", 'Legendary', '360', 'Stable', '7/10', null],
  ['Feathered Bicorn', 'Mythic', '90', 'Stable', '9/10', '480k–960k'],
  ["Sukuna's Attire", 'Epic', '90', 'Stable', 'Not listed', null],
  ["Zero Two's Attire", 'Rare', '45', 'Stable', '5/10', null],
  ["Muzan's Fedora", 'Rare', '30', 'Stable', '6/10', null],
  ["Delta's Attire", 'Epic', '90', 'Stable', '6/10', null],
  ["Ichigo's Attire", 'Rare', '45', 'Stable', 'Not listed', null],
  ["Kokushibo's Attire", 'Rare', null, 'Not listed', null, null],
  ["Asuna's Attire", 'Legendary', 'N/A', 'Stable', 'N/A', null],
  ["Kirito's Attire", 'Legendary', 'N/A', 'Stable', 'N/A', null],
  ["Saber [Alter]'s Attire", 'Mythic', 'N/A', 'Stable', 'N/A', null],
  ['Armored Scars', 'Mythic', '30', 'Stable', '4/10', '384k–768k'],
  ['Female Scars', 'Mythic', '30', 'Stable', '6/10', '384k–768k'],
  ['Crystal Necklace', 'Mythic', '30', 'Stable', '7/10', '384k–768k'],
  ['Colossal Scars', 'Mythic', '30', 'Stable', '8/10', '384k–768k'],
  ['Scorched Cloak', 'Mythic', '20', 'Stable', '5/10', '384k–768k'],
  ["Nel's Broken Horn", 'Common', '8', 'Stable', '1/10', null],
  ['Power Scouter', 'Common', '8', 'Stable', '1/10', null],
  ["Warrior's Armband", 'Mythic', '15', 'Stable', '1/10', '384k–768k'],
  ['Crown', 'Legendary', '6', 'Stable', '2/10', '140k–280k'],
  ['Scarf', 'Mythic', '6', 'Stable', 'Not listed', null],
  ['Handkerchief', 'Epic', '1', 'Stable', '1/10', '72k'],
  ['Lantern', 'Epic', '1', 'Stable', 'Not listed', null],
  ['Backpack', 'Epic', '1', 'Stable', 'Not listed', null],
  ['Ring', 'Epic', '1', 'Stable', '2/10', '58k'],
  ['Sleeping Mask', 'Epic', '1', 'Stable', '1/10', '58k'],
  ['Goggles', 'Rare', '0.1', 'Stable', '1/10', '32k'],
  ['Glasses', 'Rare', '0.1', 'Stable', '1/10', '32k'],
  ['Rifle', 'Legendary', '3', 'Stable', '3/10', '112k–224k'],
  ['Hoodie', 'Legendary', '3', 'Stable', '6/10', '112k–224k'],
  ['Cloak', 'Legendary', '2', 'Stable', 'Not listed', null],
  ['Sweater', 'Legendary', '2', 'Stable', 'Not listed', null],
  ["Detective's Attire", 'Uncommon', '10', 'Stable', '1/10', '96'],
  ["Jolly Mascot's Attire", 'Uncommon', '10', 'Stable', '1/10', '96'],
  ['Cleaning Mask', 'Common', '5', 'Stable', '1/10', '96'],
  ["Berserker's Mane", 'Legendary', '90', 'Stable', '2/10', '3,600'],
  ["Shogun's Attire", 'Legendary', '90', 'Stable', 'Not listed', null],
  ["Bunny Girl's Ears", 'Legendary', '90', 'Stable', '3/10', '3,600'],
  ['Pajama Hat', 'Rare', '60', 'Stable', 'Not listed', null],
  ["Plague Doctor's Mask", 'Epic', '15', 'Stable', '1/10', '960'],
  ["Steampunker's Attire", 'Epic', '15', 'Stable', '1/10', '960'],
  ["Maiden's Attire", 'Epic', '45', 'Stable', '4/10', '3,600'],
  ["Maiden's Hat", null, null, 'Not listed', null, null],
  ["Kenny's Hat", null, null, 'Not listed', null, null],
  ['Witch Hat', 'Events', '630', 'Stable', '2/10', '80k'],
  ["Pirate's Hat", 'Rare', '3', 'Stable', '1/10', '192'],
  ["Banana's Attire", 'Uncommon', '2', 'Stable', 'Not listed', null],
  ["Steampunker's Hat", 'Rare', '3', 'Stable', '1/10', '192'],
  ["Chef's Attire", 'Uncommon', '2', 'Stable', 'Not listed', null],
  ["Citizen's Attire", 'Common', '0.2', 'Stable', '1/10', '24'],
  ['Baseball Cap', 'Common', '0.2', 'Stable', 'Not listed', '24'],
  ["Ninja's Attire", 'Uncommon', '15', 'Stable', 'Not listed', null],
  ["Pirate's Attire", 'Epic', '15', 'Stable', 'Not listed', null],
  ["Chef's Toque Blanche", 'Uncommon', '2', 'Stable', '1/10', '96'],
  ['Mask of the Devil', 'Uncommon', '2', 'Stable', '1/10', '96'],
  ["White Skeleton's Attire", 'Events', '270', 'Stable', '5/10', '80k'],
  ["Jack 'o Lantern", 'Events', '450', 'Stable', '1/10', '80k'],
  ['Santa Hat', 'Events', '360', 'Stable', '2/10', '80k'],
  ['Green Aura with Flies', 'Events', '135', 'Stable', '2/10', '100k'],
  ['Chainsaw Puppy', 'Mythic', '135', 'Stable', 'Not listed', null],
  ["Green Skeleton's Attire", 'Events', '135', 'Stable', '4/10', '100k'],
  ['Bunny Ears', 'Events', '90', 'Stable', 'Not listed', null],
  ["Easter Bunny's Attire", 'Events', '90', 'Stable', '2/10', '100k'],
  ['Farmer Hat', 'Events', '90', 'Stable', 'Not listed', null],
  ["Farmer's Attire", 'Events', '90', 'Stable', 'Not listed', null],
  ['Ski Mask', 'Events', '180', 'Stable', '2/10', '80k'],
  ['Moai', 'Events', '180', 'Stable', '1/10', '100k'],
  ['Chicken', 'Events', '60', 'Stable', 'Not listed', '100k'],
  ['Rabbit Foot Necklace', 'Events', '60', 'Stable', 'Not listed', '100k'],
  ['Frankenstein', 'Events', '45', 'Stable', 'Not listed', null],
  ['Wreath Halo', 'Events', '15', 'Stable', '1/10', '100k'],
  ['Green Goblin', 'Events', '45', 'Stable', '4/10', '80k'],
  ['Krampus', 'Events', '30', 'Stable', 'Not listed', '100k'],
  ['Rudolph Headband', 'Events', '15', 'Stable', '1/10', '100k'],
  ["Cap 'n' Bells", 'Events', '9', 'Stable', 'Not listed', null],
  ['Conical Hat', 'Events', '9', 'Stable', 'Not listed', null],
  ['Vampiric Wings', 'Events', '9', 'Stable', 'Not listed', null],
  ['Phantasmal', 'Events', '9', 'Stable', '4/10', null],
  ["Wizard's Attire", 'Events', '9', 'Stable', 'Not listed', null],
  ["Green Skelosaur's ...", 'Events', '9', 'Stable', '4/10', null],
  ['Hallowed Horror', 'Events', '9', 'Stable', 'Not listed', null],
  ["White Skelosaur's ...", 'Events', '9', 'Stable', '4/10', null],
  ["Jester's Attire", 'Events', '9', 'Stable', 'Not listed', null],
];

/* ------------------------------------------------------------------ */
/* GAMEPASSES · 12 records (PDF pages 38–39)                          */
/* ------------------------------------------------------------------ */

const GAMEPASS_ROWS = [
  ['Loadouts', 'Mythic', '180', 'Stable', '2/10', '2,000'],
  ['Dual Cosmetic', 'Mythic', '135', 'Stable', '1/10', '2,000'],
  ['Skip Roll', 'Mythic', '90', 'Stable', '4/10', '500'],
  ['Auto Sell', 'Mythic', '60', 'Stable', '2/10', '500'],
  ["Ymir's Blessing", 'Mythic', '1.8K', 'Stable', '4/10', '21,750'],
  ['Family Bag', 'Mythic', '450', 'Stable', '2/10', '14k'],
  ['VIP Server', 'Mythic', '315', 'Stable', '3/10', '4,800'],
  ['Memory Bag', 'Mythic', '270', 'Stable', '5/10', '3,000'],
  ['Advanced Customization', 'Mythic', '225', 'Stable', '3/10', '1,600'],
  ['Serum Bag', 'Mythic', '180', 'Stable', '1/10', '3,800'],
  ['+1 Drop', 'Mythic', '225', 'Stable', '2/10', '3,800'],
  ['Grapple Pack [1]', 'Common', '10', 'Stable', '1/10', '3k'],
];

/* ------------------------------------------------------------------ */
/* OTHER · 73 records (PDF pages 40–52)                               */
/* ------------------------------------------------------------------ */

const OTHER_ROWS = [
  ['Memory Scroll', 'Rare', '3', 'Stable', null, null],
  ['Ascendant Ticket', 'Legendary', '30', 'Stable', '4/10', '58k'],
  ['Amethyst Ticket', 'Legendary', '20', 'Stable', 'Not listed', '58k'],
  ['Ascendant Dice', 'Legendary', '45', 'Stable', '7/10', '58k'],
  ['Lazurite Ticket', 'Epic', '10', 'Stable', '1/10', '30k'],
  ['Astral Dice', 'Epic', '10', 'Stable', '3/10', null],
  ['Crimson Key', 'Mythic', '10', 'Stable', 'Not listed', '200k'],
  ['Game Master', 'Mythic', 'N/A', 'Stable', 'N/A', null],
  ['Dual Wield', 'Mythic', 'N/A', 'Stable', 'N/A', null],
  ['Command Key', 'Epic', '0.7', 'Stable', '1/10', '30k'],
  ['Wallsteel Key', 'Rare', '0.3', 'Stable', '1/10', '13k'],
  ['Worn Key', 'Common', '0.1', 'Stable', '1/10', '3k'],
  ['Divine General', 'Mythic', 'N/A', 'Stable', 'N/A', null],
  ['Inventory Curse', 'Mythic', 'N/A', 'Stable', 'N/A', null],
  ['Gilded Dice', 'Rare', '5', 'Stable', '1/10', '13k'],
  ['Key', 'Epic', '1', 'Stable', '1/10', '58k'],
  ['Journal', 'Rare', '0.1', 'Stable', '1/10', '26k'],
  ['Elderflame Blade', 'Legendary', '360', 'Stable', '4/10', '58k'],
  ['Aincrad Blade', 'Epic', '270', 'Stable', 'Not listed', null],
  ['Deus Ex Machina', 'Mythic', '270', 'Stable', '4/10', '200k'],
  ['Elderflame Gear', 'Legendary', '270', 'Stable', 'Not listed', null],
  ['Jötunn', 'Mythic', '1.1K', 'Stable', '5/10', '200k'],
  ['Aincrad Sheath', 'Epic', '720', 'Stable', '5/10', '30k'],
  ['Icarus Equipment', 'Legendary', '900', 'Stable', '6/10', '58k'],
  ['Elderflame Sheath', 'Legendary', '630', 'Stable', 'Not listed', null],
  ['Onikiri', 'Mythic', '1.8K', 'Stable', '2/10', '200k'],
  ['Icarus Gear', 'Legendary', '1.1K', 'Stable', '6/10', '58k'],
  ['Sunforge Spear Gear', 'Epic', '40', 'Stable', '1/10', '30k'],
  ['Phoenix Spear Equipment', 'Legendary', '35', 'Stable', 'Not listed', null],
  ['Pulsar Gear', 'Legendary', '35', 'Stable', '2/10', '58k'],
  ['Cthulhu', 'Mythic', '270', 'Stable', '4/10', null],
  ['Wendigo', 'Mythic', '180', 'Stable', '6/10', null],
  ['Pulsar Sheath', 'Legendary', '60', 'Stable', '2/10', '58k'],
  ['Sunforge Sheath', 'Epic', '50', 'Stable', 'Not listed', null],
  ['Pulsar Blade', 'Legendary', '40', 'Stable', 'Not listed', null],
  ['Aincrad Gear', 'Epic', '90', 'Stable', '4/10', '30k'],
  ['Spirit Sheath', 'Rare', '90', 'Stable', 'Not listed', null],
  ['Spirit Gear', 'Rare', '90', 'Stable', '2/10', '13k'],
  ['Spirit Blade', 'Rare', '90', 'Stable', 'Not listed', null],
  ['Pulsar Spear Equipment', 'Legendary', '75', 'Stable', '2/10', '58k'],
  ['Pulsar Spear Gear', 'Legendary', '60', 'Stable', '2/10', '58k'],
  ['Sunforge Blade', 'Epic', '20', 'Stable', '1/10', '30k'],
  ['Kitsune Spear Equipment', 'Epic', '20', 'Stable', 'Not listed', null],
  ['Kitsune Spear Gear', 'Epic', '20', 'Stable', 'Not listed', null],
  ['Kitsune Blade', 'Epic', '15', 'Stable', 'Not listed', null],
  ['Scout Fashion [1] Crate', 'Common', null, 'Not listed', '1/10', '2.4k'],
  ['Forsaken', 'Events', '450', 'Stable', 'Not listed', null],
  ['Candy Cane Blades', 'Events', '540', 'Stable', '5/10', '80k'],
  ['Butcher Blade', 'Events', '450', 'Stable', 'Not listed', null],
  ['Scout Fashion [2] Crate', 'Common', '2', 'Stable', '1/10', '2.4k'],
  ['Pointy Candy Cane Blades', 'Events', '450', 'Stable', '4/10', '80k'],
  ['Easter Spear Gear', 'Events', '90', 'Stable', '1/10', '100k'],
  ['Christmas Gear', 'Events', '180', 'Stable', '2/10', '80k'],
  ['Carrot', 'Events', '60', 'Stable', 'Not listed', '100k'],
  ['Easter Crate', 'Events', '180', 'Stable', '3/10', '100k'],
  ['Axe Head', 'Events', '135', 'Stable', 'Not listed', null],
  ['Cracked Shell', 'Events', '60', 'Stable', 'Not listed', '100k'],
  ['Winter Crate', 'Events', '15', 'Stable', '1/10', '100k'],
  ['Candy Canes', 'Events', '15', 'Stable', 'Not listed', null],
  ['Christmas Constellation', 'Events', '15', 'Stable', 'Not listed', null],
  ['Snow Globe', 'Events', '15', 'Stable', 'Not listed', null],
  ['Festive Gear', 'Events', '15', 'Stable', '1/10', '100k'],
  ['Festive Spear Equipment', 'Events', '15', 'Stable', 'Not listed', null],
  ['Festive Sheath', 'Events', '15', 'Stable', 'Not listed', null],
  ['Festive Spear Gear', 'Events', '15', 'Stable', 'Not listed', null],
  ['Deathbound Spear', 'Events', '9', 'Stable', 'Not listed', null],
  ['Festive Blade', 'Events', '15', 'Stable', '1/10', '100k'],
  ['Spooky Crate', 'Events', '10', 'Stable', '5/10', null],
  ["Jester's Mallet", 'Events', '9', 'Stable', '4/10', null],
  ['Coulrophobic Blade', 'Events', '9', 'Stable', '4/10', null],
  ['Coulrophobic Gear', 'Events', '9', 'Stable', 'Not listed', null],
  ['Coulrophobic Sheath', 'Events', '9', 'Stable', '4/10', null],
  ['Dread and Doom', 'Events', '9', 'Stable', 'Not listed', null],
];

/* ------------------------------------------------------------------ */
/* LEADERBOARDS · 15 records (PDF pages 53–55)                        */
/* ------------------------------------------------------------------ */

const LEADERBOARD_ROWS = [
  ['Matrix', 'Legendary', '60.8K', 'Stable', '4/10', '80k', '2nd Generation'],
  ['Collapse', 'Divine', 'O/C', 'Stable', null, null, 'Exclusive'],
  ['Third Eye', 'Divine', 'O/C', 'Stable', '7/10', '80k', '1st Generation'],
  ["Vulcan's Grace", 'Divine', 'O/C', 'Stable', '6/10', '80k', '1st Generation'],
  ["Monarch's Aura", 'Divine', 'O/C', 'Stable', 'N/A', '80k', '2nd Generation'],
  ["Kamish's Wrath [L]", 'Mythic', 'O/C', 'Stable', 'N/A', null, 'Generation 0'],
  ["Kamish's Wrath [R]", 'Mythic', 'O/C', 'Stable', 'N/A', '80k', 'Generation 0'],
  ["Sung Dripwoo's Attire", 'Mythic', 'O/C', 'Stable', 'N/A', null, 'Generation 0'],
  ['Harugon', 'Divine', '473K', 'Stable', '6/10', '80k', '3rd Generation'],
  ['Bearer of Worlds', 'Mythic', '189K', 'Not listed', null, '80k', '3rd Generation'],
  ['Eclipse', 'Mythic', '428K', 'Stable', '6/10', '80k', '3rd Generation'],
  ['Ad Astra', 'Mythic', '180K', 'Stable', '8/10', '80k', '1st Generation'],
  ['Excalibur Morgan', 'Divine', 'O/C', 'Stable', 'N/A', null, 'Exclusive'],
  ['Ultra Instinct', 'Legendary', '104K', 'Stable', null, null, '3rd Generation'],
  ['Seraphic', 'Legendary', '94.5K', 'Stable', '5/10', '80k', '1st Generation'],
];

const FAMILY_IMAGES = {
  Reiss: 'families/reiss.webp',
  Leonhart: 'families/leonhart.webp',
  Arlert: 'families/arlert.webp',
  Zoe: 'families/zoe.webp',
  Tybur: 'families/tybur.webp',
  Ksaver: 'families/ksaver.webp',
  Braun: 'families/braun.webp',
  Finger: 'families/finger.webp',
  Galliard: 'families/galliard.webp',
  Helos: 'families/helos.webp',
  Fritz: 'families/fritz.webp',
  Ackerman: 'families/ackerman.webp',
  Yeager: 'families/yeager.webp',
};

function slug(text) {
  return String(text)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const CATEGORY_IMAGE_EXTENSION = { fragments: 'png', shards: 'png', serums: 'png', potions: 'png' };

function buildRows(rows, { key, label, prefix }) {
  const seen = new Map();
  return rows.map(([name, rarity, value, trend, demand, tax, extra], index) => {
    const base = `${prefix}-${slug(name) || 'item'}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return {
      id: count > 1 ? `${base}-${count}` : base,
      entry: index + 1,
      name,
      category: label,
      categoryKey: key,
      rarity: rarity || null,
      value: value ?? null,
      trend: trend ?? null,
      demand: demand ?? null,
      tax: tax ?? null,
      extra: extra ?? null,
      image: FAMILY_IMAGES[name] || `categories/${key}.${CATEGORY_IMAGE_EXTENSION[key] || 'webp'}`,
    };
  });
}

export const VALUE_ITEMS = {
  families: buildRows(FAMILY_ROWS, { key: 'families', label: 'Families', prefix: 'family' }),
  perks: buildRows(PERK_ROWS, { key: 'perks', label: 'Perks', prefix: 'perk' }),
  vessels: buildRows(VESSEL_ROWS, { key: 'vessels', label: 'Vessels', prefix: 'vessel' }),
  fragments: buildRows(FRAGMENT_ROWS, { key: 'fragments', label: 'Fragments', prefix: 'fragment' }),
  shards: buildRows(SHARD_ROWS, { key: 'shards', label: 'Shards', prefix: 'shard' }),
  serums: buildRows(SERUM_ROWS, { key: 'serums', label: 'Serums', prefix: 'serum' }),
  potions: buildRows(POTION_ROWS, { key: 'potions', label: 'Potions', prefix: 'potion' }),
  accessories: buildRows(ACCESSORY_ROWS, { key: 'accessories', label: 'Accessories', prefix: 'accessory' }),
  gamepasses: buildRows(GAMEPASS_ROWS, { key: 'gamepasses', label: 'Gamepasses', prefix: 'gamepass' }),
  other: buildRows(OTHER_ROWS, { key: 'other', label: 'Other', prefix: 'other' }),
  leaderboards: buildRows(LEADERBOARD_ROWS, { key: 'leaderboards', label: 'Leaderboards', prefix: 'leaderboard' }),
};

export const VALUE_ITEM_INDEX = VALUE_CATEGORIES.flatMap((category) => VALUE_ITEMS[category.key]);

export function categoryByKey(key) {
  return VALUE_CATEGORIES.find((category) => category.key === key) || null;
}

export function itemsOf(key) {
  return VALUE_ITEMS[key] || [];
}

/** PDF notation kept for display; this only orders the browser. */
export function valueToNumber(value) {
  if (!value) return null;
  const match = String(value).replace(/,/g, '').match(/^([\d.]+)\s*([km])?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  const unit = (match[2] || '').toLowerCase();
  if (unit === 'k') return number * 1_000;
  if (unit === 'm') return number * 1_000_000;
  return number;
}

export function displayValue(value) {
  return value === null || value === undefined || value === '' ? NOT_LISTED : String(value);
}

export function displayTrend(trend) {
  if (!trend) return NOT_LISTED;
  const text = String(trend).trim();
  if (/^not listed$/i.test(text)) return NOT_LISTED;
  if (/^stable$/i.test(text)) return 'Stable';
  return text;
}

export function displayDemand(demand) {
  return demand === null || demand === undefined || demand === '' ? NOT_LISTED : String(demand);
}

export function displayTax(tax) {
  return tax === null || tax === undefined || tax === '' ? NOT_LISTED : String(tax);
}

export function displayExtra(extra) {
  return extra === null || extra === undefined || extra === '' ? NOT_LISTED : String(extra);
}

export function displayImage(item) {
  return item?.image ? String(item.image) : NOT_LISTED;
}

export function categoryColor(key) {
  return categoryByKey(key)?.color || 0xb93a2f;
}

export function rarityColor(rarity) {
  return VALUE_RARITY_COLORS[rarity] || 0x6b7280;
}

/** Sorted high → low for the browser; unpriced rows stay at the end. */
export function sortedItems(key) {
  return [...itemsOf(key)].sort((a, b) => {
    const left = valueToNumber(a.value);
    const right = valueToNumber(b.value);
    if (left === null && right === null) return a.entry - b.entry;
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left || a.entry - b.entry;
  });
}

export function findValueItemById(id) {
  return VALUE_ITEM_INDEX.find((item) => item.id === id) || null;
}

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(['the', 'and', 'of', 'a', 'an', 'for', 'to', 'in', 'on', 'with', 'is', 'it']);

function matchScore(item, needle) {
  const name = normalize(item.name);
  if (name === needle) return 100;
  if (STOP_WORDS.has(needle)) return 0;
  if (needle.length >= 3 && name.startsWith(needle)) return 80;
  const words = needle.split(' ').filter((word) => word.length >= 2 && !STOP_WORDS.has(word));
  if (!words.length) return 0;
  const nameWords = name.split(' ');
  const hits = words.filter((word) => nameWords.includes(word)).length;
  if (hits === words.length) return 60;
  return hits > 0 ? 20 + hits : 0;
}

/** Strict lookup used for answers — never quotes the wrong item. */
export function findValueItem(query) {
  const needle = normalize(query);
  if (!needle) return null;
  const best = VALUE_ITEM_INDEX
    .map((item) => ({ item, points: matchScore(item, needle) }))
    .filter((entry) => entry.points >= 60)
    .sort((a, b) => b.points - a.points)[0];
  return best ? best.item : null;
}

/** Looser lookup used to suggest near matches. */
export function searchValueItems(query, limit = 8) {
  const needle = normalize(query);
  if (!needle) return [];
  return VALUE_ITEM_INDEX
    .map((item) => ({ item, points: matchScore(item, needle) }))
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map((entry) => entry.item);
}

export function valueDbCounts() {
  const counts = Object.fromEntries(VALUE_CATEGORIES.map((category) => [category.key, itemsOf(category.key).length]));
  return { ...counts, total: VALUE_ITEM_INDEX.length };
}
