/**
 * The single AOTR item card.
 *
 * One card = one item: its artwork as the large image, the value exactly as
 * the supplied PDF prints it, demand, trend, tax and its buffs. `/values`,
 * `/aotr value` and the help desk all render through this module, so a price
 * can only ever come from `aotr-value-db.js`.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { AttachmentBuilder, EmbedBuilder } from 'discord.js';
import { buffText } from './aotr-buffs.js';
import {
  VALUE_SOURCE,
  categoryByKey,
  displayDemand,
  displayExtra,
  displayTax,
  displayTrend,
  displayValue,
  itemsOf,
  rarityColor,
} from './aotr-value-db.js';

const IMAGE_ROOT = path.resolve(process.cwd(), 'assets', 'values');

const RARITY_EMOJI = {
  Common: '⚪',
  Uncommon: '🟢',
  Rare: '🔵',
  Epic: '🟣',
  Legendary: '🟠',
  Mythic: '🔴',
  Divine: '🌟',
  Events: '🎉',
};

function clip(text, limit) {
  const value = String(text ?? '');
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

export function rarityIcon(rarity) {
  return RARITY_EMOJI[rarity] || '▫️';
}

/** The attached artwork file for an item, or null when it is missing on disk. */
export function itemArtwork(item) {
  if (!item?.image) return null;
  const full = path.resolve(IMAGE_ROOT, item.image);
  if (!existsSync(full)) return null;
  return new AttachmentBuilder(full, { name: path.basename(full) });
}

/** "Perk level" for perks, "Generation" for leaderboards, otherwise generic. */
function extraLabel(categoryKey) {
  if (categoryKey === 'perks') return 'Perk level';
  if (categoryKey === 'leaderboards') return 'Generation';
  return 'Level / generation';
}

export function itemCard(item) {
  const category = categoryByKey(item.categoryKey);
  const file = itemArtwork(item);
  const total = itemsOf(item.categoryKey).length;

  const fields = [
    { name: 'Trend', value: clip(displayTrend(item.trend), 1024), inline: true },
    { name: 'Tax', value: clip(displayTax(item.tax), 1024), inline: true },
  ];
  if (item.extra) {
    fields.push({ name: extraLabel(item.categoryKey), value: clip(displayExtra(item.extra), 1024), inline: true });
  }
  fields.push({
    name: 'Buffs',
    value: clip(buffText(item.name) || 'No buffs listed for this item in the guide.', 1024),
    inline: false,
  });

  const embed = new EmbedBuilder()
    .setColor(rarityColor(item.rarity))
    .setTitle(clip(`${category?.emoji || '📦'} ${item.name}`, 256))
    .setDescription(
      [
        `**${item.category}** · ${rarityIcon(item.rarity)} **${item.rarity || 'Not listed'}**`,
        '',
        // PDF notation wins; numeric fields only exist for trade maths.
        `**Value:** ${displayValue(item.quoted ?? item.value)}`,
        `**Demand:** ${displayDemand(item.demandQuote ?? item.demand)}`,
      ].join('\n'),
    )
    .addFields(...fields)
    .setFooter({ text: `${item.category} ${item.entry}/${total} · AOTR Value Database · ${VALUE_SOURCE.snapshot}` });

  // The artwork is the card's main image, so one page shows one item with it.
  if (file) embed.setImage(`attachment://${file.name}`);
  return { embed, file };
}

/** Ready-to-send payload for one item, artwork included. */
export function itemCardPayload(item) {
  if (!item) return null;
  const { embed, file } = itemCard(item);
  return {
    embeds: [embed],
    ...(file ? { files: [file] } : {}),
    allowedMentions: { parse: [] },
  };
}
