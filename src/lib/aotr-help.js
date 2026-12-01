/**
 * AOTR help desk: the menu the bot posts when it is pinged, and the reference
 * embeds behind every menu option.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from 'discord.js';
import {
  AOTR_META,
  ARTIFACTS,
  BEGINNER_STEPS,
  CONTROLS,
  CURRENCIES,
  FAMILIES,
  GAME_INFO,
  GAMEPASSES,
  MAPS,
  MARKET_INFO,
  MISSION_DIFFICULTIES,
  MISSION_TYPES,
  MODIFIERS,
  PERKS,
  PRESTIGE_INFO,
  RAIDS,
  RAID_DIFFICULTIES,
  SERUMS,
  SERUM_RULES,
  TRADE_RULES,
  VALUE_UNITS,
  WAVES_INFO,
} from './aotr-data.js';
import { formatKeys, rarityIcon, topItems } from './aotr.js';
import { displayValue, findValueItem, valueToNumber } from './aotr-value-db.js';

/** The one quoted value for a name: the PDF's own notation, or null. */
function quotedValue(name) {
  const item = findValueItem(name);
  return item ? displayValue(item.value) : null;
}

function quotedDemand(name) {
  const item = findValueItem(name);
  return item ? displayValue(item.demand) : null;
}

export const AOTR_MENU_ID = 'aotr:topic';
export const AOTR_BACK_ID = 'aotr:back';
export const AOTR_COLOR = 0xb93a2f;

export const AOTR_TOPICS = [
  { id: 'values', label: 'Item values & price check', emoji: '💰', description: 'Keys value for any item' },
  { id: 'trade', label: 'Trade check & tax', emoji: '🤝', description: 'Calculator, units, tax, scam rules' },
  { id: 'families', label: 'Families & tier list', emoji: '🧬', description: 'All 13 families, values, buffs' },
  { id: 'perks', label: 'Perks', emoji: '✨', description: 'Every perk by slot, rarity and effect' },
  { id: 'artifacts', label: 'Artifacts', emoji: '🏺', description: 'All 23 artifacts, slots, stats' },
  { id: 'serums', label: 'Serums & Titan shifting', emoji: '💉', description: 'Drop rates, values, trade rules' },
  { id: 'missions', label: 'Missions & difficulty', emoji: '🗺️', description: 'Gold, gear grade, Titan HP, modifiers' },
  { id: 'raids', label: 'Raids & boss drops', emoji: '⚔️', description: 'Bosses, serum odds, loot table' },
  { id: 'waves', label: 'Waves mode', emoji: '🌊', description: 'Endless mode, Shards, HQ upgrades' },
  { id: 'prestige', label: 'Prestige & memories', emoji: '🔄', description: 'What resets, what stays' },
  { id: 'currencies', label: 'Currencies & market', emoji: '🪙', description: 'Keys, gems, gold, scrolls, shards' },
  { id: 'gamepasses', label: 'Gamepasses', emoji: '🎮', description: 'Prices and what each one does' },
  { id: 'beginner', label: 'Beginner guide & controls', emoji: '📘', description: 'First steps, gear, keybinds' },
];

const TOPIC_IDS = new Set(AOTR_TOPICS.map((topic) => topic.id));

export function isAotrTopic(value) {
  return TOPIC_IDS.has(String(value || ''));
}

/** Split long lines into embed-field sized chunks. */
function chunkLines(lines, max = 1000) {
  const chunks = [];
  let current = '';
  for (const line of lines) {
    const next = current ? `${current}\n${line}` : line;
    if (next.length > max && current) {
      chunks.push(current);
      current = line;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function baseEmbed(title, description) {
  return new EmbedBuilder()
    .setColor(AOTR_COLOR)
    .setTitle(title.slice(0, 256))
    .setDescription(description.slice(0, 4096));
}

function fieldsFromChunks(prefix, lines) {
  const chunks = chunkLines(lines);
  return chunks.slice(0, 8).map((value, index) => ({
    name: index === 0 ? prefix : `${prefix} (cont.)`,
    value,
    inline: false,
  }));
}

function valuesEmbed() {
  const top = topItems(15);
  const lines = top.map(
    (item, index) =>
      `**${index + 1}.** ${rarityIcon(item.rarity)} ${item.name} — **${item.quoted}**`,
  );
  const embed = baseEmbed(
    '💰 AOTR values',
    [
      `Community values in **Emperor’s Keys** — snapshot ${AOTR_META.valuesUpdated}.`,
      ...lines,
      '',
      'Open **Item values & price check** for any item’s card, or just ask me with the item name.',
      `_${AOTR_META.valuesNote}_`,
    ].join('\n'),
  );
  embed.addFields(
    { name: 'Trade units', value: VALUE_UNITS.map((unit) => `**${unit.name}** — ${unit.note}`).join('\n'), inline: false },
    {
      name: 'Categories covered',
      value: 'Families · Perks · Artifacts · Serums · Cosmetics · Crates · Market items · Gamepasses',
      inline: false,
    },
  );
  return embed;
}

function tradeEmbed() {
  return baseEmbed(
    '🤝 Trade check',
    [
      '**Check a trade:** name both sides and I’ll total them in keys — for example “Third Eye for Helos x3 and a Colossal Serum”.',
      '',
      'The calculator totals both sides in keys, shows a win / fair / loss verdict and reminds you about tax. Quantity works as `2 Helos`, `Helos x2` or `Helos 2`, and items can be separated with commas or `+`.',
      '',
      '**Trade units**',
      ...VALUE_UNITS.map((unit) => `• **${unit.name}** — ${unit.note}`),
      '',
      '**Rules that save you from scams**',
      ...TRADE_RULES.map((rule) => `• ${rule}`),
    ].join('\n'),
  ).setFooter({ text: `${AOTR_META.game} · values ${AOTR_META.valuesUpdated}` });
}

function familiesEmbed() {
  const priced = FAMILIES.map((family) => ({
    family,
    value: valueToNumber(findValueItem(family.name)?.value) || 0,
  }));
  const sorted = priced.sort((a, b) => b.value - a.value).map((entry) => entry.family);
  const lines = sorted.map(
    (family) =>
      `${rarityIcon(family.rarity)} **${family.name}** — ${family.rarity} · tier ${family.tier} · **${quotedValue(family.name) || 'Not listed'}** · demand ${quotedDemand(family.name) || 'Not listed'}`,
  );
  const embed = baseEmbed(
    '🧬 Families',
    [
      'Families are rollable lineages that give permanent passive buffs and family skills. Rarer families roll stronger buffs and carry much higher trade value.',
      '',
      ...lines,
      '',
      '**Buff notes**',
      ...sorted.slice(0, 4).map((family) => `• **${family.name}:** ${family.effect}`),
    ].join('\n'),
  );
  embed.addFields({
    name: 'Which family should you use?',
    value:
      'Ackerman is the best budget ODM family and cannot Titan shift. Yeager, Reiss, Fritz and Helos are shifter-oriented. Epic families are cheap entry rolls — use them until you can afford a Legendary.',
    inline: false,
  });
  return embed;
}

function perksEmbed() {
  const embed = baseEmbed(
    '✨ Perks',
    'Perks are slotted passives: **Core / Offense / Defense / Support / Body**. Effects below are the level 0 → level 10 range. Open **Item values & price check** for its trade price.',
  );
  const slots = ['Core', 'Body', 'Offense', 'Defense', 'Support'];
  for (const slot of slots) {
    const lines = PERKS.filter((perk) => perk.slot === slot).map(
      (perk) =>
        `${rarityIcon(perk.rarity)} **${perk.name}** (${perk.rarity}) — ${perk.effect}`,
    );
    for (const [index, field] of fieldsFromChunks(slot, lines).entries()) {
      embed.addFields({
        name: `${slot}${field.name.includes('cont') ? ` (${index + 1})` : ''}`,
        value: field.value,
        inline: false,
      });
    }
  }
  return embed;
}

function artifactsEmbed() {
  const embed = baseEmbed(
    '🏺 Artifacts',
    'Artifacts are wearable gear with random substats (rerollable with Gold, individual stats lockable). 23 exist: 3 Rare, 6 Epic, 5 Legendary, 9 Mythic. Values below are community key prices.',
  );
  const rarities = ['Rare', 'Epic', 'Legendary', 'Mythic'];
  for (const rarity of rarities) {
    const lines = ARTIFACTS.filter((artifact) => artifact.rarity === rarity).map(
      (artifact) =>
        `**${artifact.name}** (${artifact.slot}) — ${artifact.effect}${quotedValue(artifact.name) ? ` · **${quotedValue(artifact.name)}**` : ''}`,
    );
    for (const field of fieldsFromChunks(`${rarity} artifacts`, lines)) {
      embed.addFields(field);
    }
  }
  return embed;
}

function serumsEmbed() {
  const embed = baseEmbed(
    '💉 Serums & Titan shifting',
    [
      'A serum permanently unlocks its Titan transformation. They drop from raids and Aberrant missions only.',
      '',
      ...SERUMS.map(
        (serum) =>
          `**${serum.name}** — ${quotedValue(serum.name) || 'volatile / no quote'} · ${serum.drop}`,
      ),
      '',
      `**Trading:** ${SERUM_RULES.trading}`,
      `**Capacity:** ${SERUM_RULES.capacity}`,
    ].join('\n'),
  );
  embed.addFields(
    {
      name: 'Raid chest odds (per drop)',
      value: [
        '```',
        'Difficulty     Chest     Trove',
        ...SERUM_RULES.raidDropRates.map(
          (row) => `${row.difficulty.padEnd(14)} ${row.chest.padEnd(9)} ${row.trove}`,
        ),
        '```',
      ].join('\n'),
      inline: false,
    },
    {
      name: 'Aberrant mission odds (per map)',
      value: SERUM_RULES.missionRates.map((row) => `**${row.map}** — ${row.chance}`).join(' · '),
      inline: false,
    },
    { name: 'Good to know', value: SERUM_RULES.notes.map((note) => `• ${note}`).join('\n'), inline: false },
  );
  return embed;
}

function missionsEmbed() {
  const embed = baseEmbed(
    '🗺️ Missions & difficulty',
    [
      'Gear grade gates every difficulty. Gold is the base reward before modifiers and bonuses.',
      '',
      '```',
      'Difficulty   Grade   Gold per run        Titan HP',
      ...MISSION_DIFFICULTIES.map(
        (row) => `${row.difficulty.padEnd(12)} ${row.grade.padEnd(7)} ${row.gold.padEnd(19)} ${row.titanHp}`,
      ),
      '```',
    ].join('\n'),
  );
  embed.addFields(
    { name: 'Mission types', value: MISSION_TYPES.map((type) => `• **${type.name}** — ${type.detail}`).join('\n'), inline: false },
    { name: 'Maps', value: MAPS.join(' · '), inline: false },
    { name: 'Modifiers', value: MODIFIERS.map((mod) => `• **${mod.name}** — ${mod.effect}`).join('\n'), inline: false },
    {
      name: 'Kill-streak gems',
      value: 'Hard: 10 → 25 gems, Severe: 20 → 50, Aberrant: 30 → 75, every 50 Titans without dying. Streaks do not count in raids.',
      inline: false,
    },
  );
  return embed;
}

function raidsEmbed() {
  const embed = baseEmbed(
    '⚔️ Raids & boss drops',
    'Raids are group fights against Titan Shifters. Each boss has its own serum and a matching Mythic artifact drop.',
  );
  embed.addFields(
    ...RAIDS.map((raid) => ({
      name: raid.name,
      value: `**Boss:** ${raid.boss}\n**Drops:** ${raid.drops}`,
      inline: false,
    })),
    {
      name: 'Serum chance per chest drop',
      value: RAID_DIFFICULTIES.map(
        (row) => `**${row.difficulty} (${row.grade})** — ${row.serumChest} free chest · ${row.serumTrove} Emperor’s Trove`,
      ).join('\n'),
      inline: false,
    },
    {
      name: 'How to farm a serum',
      value: [
        '• Raid chests roll 3 drops (4 with the +1 Drop gamepass) — multiply the per-drop chance.',
        '• The Emperor’s Trove doubles the serum chance, so save keys for the boss you want.',
        '• Aberrant missions are the other source (~0.02% per mission).',
        '• Luck raises the odds.',
      ].join('\n'),
      inline: false,
    },
  );
  return embed;
}

function wavesEmbed() {
  return baseEmbed('🌊 Waves mode', WAVES_INFO.summary).addFields({
    name: 'How the mode works',
    value: WAVES_INFO.points.map((point) => `• ${point}`).join('\n'),
    inline: false,
  });
}

function prestigeEmbed() {
  return baseEmbed(
    '🔄 Prestige & memories',
    PRESTIGE_INFO.summary,
  ).addFields(
    { name: 'What you keep', value: PRESTIGE_INFO.keeps.join(' · '), inline: true },
    { name: 'What resets', value: PRESTIGE_INFO.resets.join(' · '), inline: true },
    { name: 'Rewards', value: PRESTIGE_INFO.rewards.map((reward) => `• ${reward}`).join('\n'), inline: false },
  );
}

function currenciesEmbed() {
  return baseEmbed(
    '🪙 Currencies & market',
    CURRENCIES.map((currency) => `• **${currency.name}** — ${currency.use}`).join('\n'),
  ).addFields(
    {
      name: 'Where to get them',
      value: CURRENCIES.map((currency) => `• **${currency.name}:** ${currency.obtain}`).join('\n'),
      inline: false,
    },
    {
      name: 'Market notes',
      value: MARKET_INFO.map((item) => `• **${item.name}** — ${item.cost}. ${item.use}`).join('\n'),
      inline: false,
    },
  );
}

function gamepassesEmbed() {
  return baseEmbed(
    '🎮 Gamepasses',
    'Optional Robux purchases. No gamepass gives an exclusive gameplay advantage, and gamepasses can also be traded for with keys.',
  ).addFields({
    name: 'All gamepasses',
    value: GAMEPASSES.map((pass) => `• **${pass.name}** — ${pass.price} · ${pass.effect}`).join('\n'),
    inline: false,
  });
}

function beginnerEmbed() {
  return baseEmbed(
    '📘 Beginner guide',
    [GAME_INFO.genre, '', GAME_INFO.coreLoop].join('\n'),
  ).addFields(
    { name: 'First steps', value: BEGINNER_STEPS.map((step, index) => `**${index + 1}.** ${step}`).join('\n'), inline: false },
    { name: 'Game systems', value: GAME_INFO.systems.map((system) => `• ${system}`).join('\n'), inline: false },
    { name: 'Controls', value: CONTROLS.map((control) => `• \`${control.key}\` — ${control.action}`).join('\n'), inline: false },
  );
}

const BUILDERS = {
  values: valuesEmbed,
  trade: tradeEmbed,
  families: familiesEmbed,
  perks: perksEmbed,
  artifacts: artifactsEmbed,
  serums: serumsEmbed,
  missions: missionsEmbed,
  raids: raidsEmbed,
  waves: wavesEmbed,
  prestige: prestigeEmbed,
  currencies: currenciesEmbed,
  gamepasses: gamepassesEmbed,
  beginner: beginnerEmbed,
};

export function topicEmbed(topic) {
  const build = BUILDERS[topic];
  if (!build) return undefined;
  return build().setFooter({ text: `${AOTR_META.game} · values snapshot ${AOTR_META.valuesUpdated}` });
}

export function helpMenuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(AOTR_MENU_ID)
      .setPlaceholder('What kind of AOTR help do you need?')
      .addOptions(
        AOTR_TOPICS.map((topic) => ({
          label: topic.label,
          description: topic.description,
          value: topic.id,
          emoji: topic.emoji,
        })),
      ),
  );
}

export function helpEmbed() {
  const embed = new EmbedBuilder()
    .setColor(AOTR_COLOR)
    .setTitle('⚔️ Attack on Titan: Revolution — help desk')
    .setDescription(
      [
        'Pick what you need from the menu below and I’ll post the full reference.',
        '',
        '**I can help with**',
        AOTR_TOPICS.map((topic) => `${topic.emoji} ${topic.label}`).join('\n'),
        '',
        'You can also just type an item name, or describe a trade, and I’ll price it.',
        '',
        `_${AOTR_META.valuesNote}_`,
      ].join('\n'),
    );
  return embed;
}

export function helpPayload() {
  return {
    embeds: [helpEmbed()],
    components: [helpMenuRow()],
    allowedMentions: { parse: [] },
  };
}

export function aotrBackRow(disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(AOTR_BACK_ID)
      .setLabel('◀ Back to topics')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled),
  );
}

/** Returns true when the interaction was one of ours. */
export async function handleAotrComponent(interaction) {
  if (interaction.isStringSelectMenu() && interaction.customId === AOTR_MENU_ID) {
    const topic = interaction.values?.[0];
    const embed = topicEmbed(topic);
    if (!embed) {
      await interaction.reply({ content: 'That topic is not available.', ephemeral: true }).catch(() => {});
      return true;
    }
    try {
      await interaction.update({ embeds: [embed], components: [aotrBackRow()], allowedMentions: { parse: [] } });
    } catch {
      await interaction.reply({ embeds: [embed], components: [aotrBackRow()], ephemeral: true, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return true;
  }
  if (interaction.isButton() && interaction.customId === AOTR_BACK_ID) {
    try {
      await interaction.update(helpPayload()).catch(() => {});
    } catch {
      await interaction.reply(helpPayload()).catch(() => {});
    }
    return true;
  }
  return false;
}
