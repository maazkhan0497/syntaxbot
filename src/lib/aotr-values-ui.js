/**
 * Interactive AOTR value browser: category menu → item list (paginated) →
 * individual item card, with Back and Main Menu buttons. Item cards attach
 * their artwork from assets/values (each family has its own image, and every
 * other record uses its category's artwork).
 *
 * Every component id carries its owner's id, the message's issue time and the
 * current category/page, so:
 *   - another member cannot drive someone else's menu,
 *   - a stale menu (older than MENU_TTL_MS) answers "expired" instead of
 *     editing a message whose state no longer matches,
 *   - the bot can always rebuild the previous view from the id alone.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from 'discord.js';
import {
  VALUE_CATEGORIES,
  VALUE_SOURCE,
  categoryByKey,
  categoryColor,
  displayDemand,
  displayExtra,
  displayTax,
  displayTrend,
  displayValue,
  itemsOf,
  rarityColor,
  sortedItems,
  valueDbCounts,
} from './aotr-value-db.js';

export const VALUE_MENU_TTL_MS = 15 * 60 * 1000;
export const VALUE_PAGE_SIZE = 10;

const VALUE_IMAGE_ROOT = path.resolve(process.cwd(), 'assets', 'values');

/** The local artwork file for an item/category, or null when it is missing. */
function artwork(relativePath) {
  if (!relativePath) return null;
  const full = path.resolve(VALUE_IMAGE_ROOT, relativePath);
  return existsSync(full) ? full : null;
}

function artworkAttachment(relativePath) {
  const full = artwork(relativePath);
  if (!full) return null;
  return new AttachmentBuilder(full, { name: path.basename(full) });
}

function itemArtwork(item) {
  return artworkAttachment(item?.image);
}

function categoryArtwork(categoryKey) {
  const item = itemsOf(categoryKey)[0];
  return itemArtwork(item);
}

const ID_PREFIX = 'vdb';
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
const RARITY_ORDER = ['Divine', 'Mythic', 'Legendary', 'Epic', 'Rare', 'Uncommon', 'Common', 'Events'];

function rarityIcon(rarity) {
  return RARITY_EMOJI[rarity] || '▫️';
}

function clip(text, limit) {
  const value = String(text ?? '');
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

function encodeId(parts) {
  return [ID_PREFIX, ...parts].join(':');
}

function parseId(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== ID_PREFIX) return null;
  const userId = parts[2];
  const issuedAt = Number(parts[3]);
  // A truncated or hand-made id has no owner/timestamp: it is not ours to run.
  if (!userId || !Number.isFinite(issuedAt)) return null;
  return {
    action: parts[1],
    userId,
    issuedAt,
    category: parts[4] || null,
    page: Number(parts[5] || 0),
  };
}

function isExpired(issuedAt, now = Date.now()) {
  return !Number.isFinite(issuedAt) || now - issuedAt > VALUE_MENU_TTL_MS;
}

function pageCount(categoryKey) {
  return Math.max(1, Math.ceil(itemsOf(categoryKey).length / VALUE_PAGE_SIZE));
}

function clampPage(categoryKey, page) {
  const last = pageCount(categoryKey) - 1;
  if (!Number.isFinite(page) || page < 0) return 0;
  return Math.min(page, last);
}

/* ------------------------------------------------------------------ */
/* Embeds                                                              */
/* ------------------------------------------------------------------ */

export function mainMenuEmbed() {
  const counts = valueDbCounts();
  const embed = new EmbedBuilder()
    .setColor(0xb93a2f)
    .setTitle('📚 AOTR Value Database')
    .setDescription(
      [
        'Pick a category below, then tap an item to open its card.',
        '',
        ...VALUE_CATEGORIES.map(
          (category) =>
            `${category.emoji} **${category.label}** — ${itemsOf(category.key).length} items · ${category.blurb}`,
        ),
        '',
        `-# Source: ${VALUE_SOURCE.file}. All 11 categories and ${counts.total} records are included.`,
        `-# Family cards use their own artwork; every other card uses its category artwork.`,
      ].join('\n'),
    )
    .setFooter({ text: 'Values transcribed from the supplied PDF · never edited or estimated' });
  return embed;
}

export function categoryEmbed(categoryKey, page = 0) {
  const category = categoryByKey(categoryKey);
  if (!category) return null;
  const all = sortedItems(categoryKey);
  const safePage = clampPage(categoryKey, page);
  const slice = all.slice(safePage * VALUE_PAGE_SIZE, (safePage + 1) * VALUE_PAGE_SIZE);
  const total = pageCount(categoryKey);

  const lines = slice.map(
    (item, index) =>
      `**${safePage * VALUE_PAGE_SIZE + index + 1}.** ${rarityIcon(item.rarity)} ${item.name} — **${displayValue(item.value)}** · demand ${displayDemand(item.demand)}`,
  );

  const embed = new EmbedBuilder()
    .setColor(categoryColor(categoryKey))
    .setTitle(`${category.emoji} ${category.label} · page ${safePage + 1}/${total}`)
    .setDescription(
      [
        `**${all.length}** records from the PDF. Pick one from the menu to open its card.`,
        '',
        ...(lines.length ? lines : ['No records in this category.']),
      ].join('\n'),
    )
    .setFooter({
      text: `Page ${safePage + 1} of ${total} · values copied from the PDF snapshot`,
    });
  const file = categoryArtwork(categoryKey);
  if (file) embed.setThumbnail(`attachment://${file.name}`);
  return embed;
}

export function itemEmbed(item) {
  if (!item) return null;
  const category = categoryByKey(item.categoryKey);
  const file = itemArtwork(item);
  const fields = [
    { name: 'Trend', value: displayTrend(item.trend), inline: true },
    { name: 'Tax', value: displayTax(item.tax), inline: true },
  ];
  if (item.extra) fields.push({ name: 'Level / generation', value: displayExtra(item.extra), inline: true });
  fields.push({
    name: 'Image',
    value: file ? (item.categoryKey === 'families' ? 'Family artwork attached' : 'Category artwork attached') : 'Not available',
    inline: true,
  });

  const embed = new EmbedBuilder()
    .setColor(rarityColor(item.rarity))
    .setTitle(`${category?.emoji || '📦'} ${clip(item.name, 250)}`)
    .setDescription(
      [
        `**${item.category}** · ${rarityIcon(item.rarity)} **${item.rarity || 'Not listed'}**`,
        '',
        `**Value:** ${displayValue(item.value)}`,
        `**Demand:** ${displayDemand(item.demand)}`,
      ].join('\n'),
    )
    .addFields(...fields)
    .setFooter({
      text: `${item.category} ${item.entry}/${itemsOf(item.categoryKey).length} · AOTR Value Database · ${VALUE_SOURCE.snapshot}`,
    });
  if (file) embed.setThumbnail(`attachment://${file.name}`);
  return embed;
}

/** Payload for a category page, including its artwork file. */
function categoryPayload(userId, issuedAt, categoryKey, page) {
  const file = categoryArtwork(categoryKey);
  return {
    embeds: [categoryEmbed(categoryKey, page)],
    components: categoryRow(userId, issuedAt, categoryKey, page),
    ...(file ? { files: [file] } : {}),
  };
}

/** Payload for one item card, including the family/category artwork file. */
function itemPayload(userId, issuedAt, item, categoryKey, page) {
  const file = itemArtwork(item);
  return {
    embeds: [itemEmbed(item)],
    components: [itemRow(userId, issuedAt, categoryKey, page)],
    ...(file ? { files: [file] } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Components                                                          */
/* ------------------------------------------------------------------ */

function mainRow(userId, issuedAt) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(encodeId(['cat', userId, issuedAt]))
      .setPlaceholder('Choose a category…')
      .addOptions(
        VALUE_CATEGORIES.map((category) => ({
          label: category.label,
          description: clip(`${itemsOf(category.key).length} items`, 100),
          value: category.key,
          emoji: category.emoji,
        })),
      ),
  );
}

function categoryRow(userId, issuedAt, categoryKey, page) {
  const all = sortedItems(categoryKey);
  const safePage = clampPage(categoryKey, page);
  const slice = all.slice(safePage * VALUE_PAGE_SIZE, (safePage + 1) * VALUE_PAGE_SIZE);

  const select = new StringSelectMenuBuilder()
    .setCustomId(encodeId(['item', userId, issuedAt, categoryKey, safePage]))
    .setPlaceholder('Choose an item…')
    .addOptions(
      slice.map((item) => ({
        label: clip(`${item.name} — ${displayValue(item.value)}`, 100),
        description: clip(`${item.rarity || 'Not listed'} · demand ${displayDemand(item.demand)}`, 100),
        value: item.id,
      })),
    );

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encodeId(['p', userId, issuedAt, categoryKey, safePage]))
      .setLabel('◀ Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 0),
    new ButtonBuilder()
      .setCustomId(encodeId(['n', userId, issuedAt, categoryKey, safePage]))
      .setLabel('Next ▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= pageCount(categoryKey) - 1),
    new ButtonBuilder()
      .setCustomId(encodeId(['h', userId, issuedAt]))
      .setLabel('🏠 Main Menu')
      .setStyle(ButtonStyle.Primary),
  );

  return [new ActionRowBuilder().addComponents(select), buttons];
}

function itemRow(userId, issuedAt, categoryKey, page) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encodeId(['b', userId, issuedAt, categoryKey, page]))
      .setLabel('◀ Back to list')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(encodeId(['h', userId, issuedAt]))
      .setLabel('🏠 Main Menu')
      .setStyle(ButtonStyle.Primary),
  );
}

/* ------------------------------------------------------------------ */
/* Public payloads                                                     */
/* ------------------------------------------------------------------ */

/** What `/values` posts. */
export function valueBrowserPayload(interaction) {
  const userId = interaction.user?.id || '0';
  const issuedAt = Date.now();
  return {
    embeds: [mainMenuEmbed()],
    components: [mainRow(userId, issuedAt)],
    allowedMentions: { parse: [] },
  };
}

/* ------------------------------------------------------------------ */
/* Interaction handling                                                */
/* ------------------------------------------------------------------ */

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  } catch {
    /* interaction already closed — nothing else to do */
  }
}

async function updateMessage(interaction, payload) {
  try {
    await interaction.update(payload);
    return true;
  } catch (error) {
    // A select/button on a message that was deleted or an interaction that
    // passed Discord's 3-second window must not crash the gateway handler.
    const code = error?.code;
    if (code === 10062 || code === 40060 || code === 10008) {
      await replyEphemeral(interaction, 'That menu is no longer active. Run `/values` to open a fresh one.');
      return true;
    }
    throw error;
  }
}

/**
 * Handles every `vdb:*` component. Returns true when the interaction belonged
 * to the value browser (whether or not it succeeded), false otherwise.
 */
export async function handleValueComponent(interaction) {
  if (!interaction?.isStringSelectMenu?.() && !interaction?.isButton?.()) return false;
  const parsed = parseId(interaction.customId);
  if (!parsed) return false;

  if (parsed.userId !== interaction.user?.id) {
    await replyEphemeral(
      interaction,
      `This browser belongs to <@${parsed.userId}>. Run \`/values\` to open your own.`,
    );
    return true;
  }

  if (isExpired(parsed.issuedAt)) {
    await replyEphemeral(interaction, 'This value browser expired. Run `/values` for a fresh one.');
    return true;
  }

  const userId = parsed.userId;
  const issuedAt = parsed.issuedAt;

  try {
    if (parsed.action === 'cat' && interaction.isStringSelectMenu()) {
      const categoryKey = interaction.values?.[0];
      const embed = categoryEmbed(categoryKey, 0);
      if (!embed) {
        await replyEphemeral(interaction, 'That category is not available.');
        return true;
      }
      await updateMessage(interaction, categoryPayload(userId, issuedAt, categoryKey, 0));
      return true;
    }

    if (parsed.action === 'item' && interaction.isStringSelectMenu()) {
      const categoryKey = parsed.category;
      const item = itemsOf(categoryKey).find((entry) => entry.id === interaction.values?.[0]);
      const embed = itemEmbed(item);
      if (!embed) {
        await replyEphemeral(interaction, 'That item is no longer in the database.');
        return true;
      }
      await updateMessage(interaction, itemPayload(userId, issuedAt, item, categoryKey, parsed.page));
      return true;
    }

    if (interaction.isButton()) {
      if (parsed.action === 'h') {
        await updateMessage(interaction, { embeds: [mainMenuEmbed()], components: [mainRow(userId, issuedAt)] });
        return true;
      }

      const categoryKey = parsed.category;
      if (!categoryByKey(categoryKey)) {
        await replyEphemeral(interaction, 'That category is no longer available.');
        return true;
      }

      if (parsed.action === 'b') {
        const page = clampPage(categoryKey, parsed.page);
        await updateMessage(interaction, categoryPayload(userId, issuedAt, categoryKey, page));
        return true;
      }

      if (parsed.action === 'p' || parsed.action === 'n') {
        const delta = parsed.action === 'p' ? -1 : 1;
        const page = clampPage(categoryKey, parsed.page + delta);
        await updateMessage(interaction, categoryPayload(userId, issuedAt, categoryKey, page));
        return true;
      }
    }
  } catch (error) {
    await replyEphemeral(
      interaction,
      'Something went wrong opening that view. Run `/values` to start again.',
    );
    return true;
  }

  await replyEphemeral(interaction, 'That control is not valid here. Run `/values` to start again.');
  return true;
}
