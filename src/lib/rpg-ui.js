/**
 * Shop and bracket browser components.
 *
 * Item keys contain colons (`role:cadet`), so they are base64url-encoded
 * inside custom ids. Every id also carries the owner and issue time.
 */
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
  RARITIES,
  RARITY_ORDER,
  SHOP_CATEGORIES,
  itemName,
  resolveItem,
  shopItems,
} from './rpg-catalog.js';
import { RPG, formatShards } from './rpg-config.js';
import {
  bracketQuote,
  buyMarketListing,
  cancelMarketListing,
  netWorth,
  purchaseCatalogItem,
  sellToBot,
} from './rpg-db.js';
import { grantCardRole } from './rpg-roles.js';
import { itemRank } from './rpg-ranks.js';
import { rankCardByKey } from './rank-cards.js';
import { renderRankThemeCard } from './xp-card.js';
import { getXPBalance, getXPRank, xpProgress } from './xp.js';
import { voiceMinutes } from './voice.js';
import { countVouches } from './vouches.js';

/** Bought troll items map to the /troll subcommand that applies them. */
const TROLL_ITEM_COMMANDS = {
  'troll:uwu': 'uwulock',
  'troll:lisp': 'lisplock',
  'troll:shake': 'shakelock',
};

export const RPG_MENU_TTL_MS = 15 * 60 * 1000;
export const SHOP_PAGE_SIZE = 8;
/** Largest quantity one shop purchase may buy at a time. */
export const MAX_SHOP_QUANTITY = 100;
const PREFIX = 'rpg';

/** Clamp a requested quantity to a whole number from 1 to MAX_SHOP_QUANTITY. */
export function shopQuantity(value) {
  const amount = Math.trunc(Number(value) || 1);
  if (!Number.isFinite(amount) || amount < 1) return 1;
  return Math.min(amount, MAX_SHOP_QUANTITY);
}

/**
 * Role cards, rank cards and unique items can only be owned once, so they are
 * always bought one at a time.
 */
export function shopUnitOnly(item) {
  if (!item) return false;
  return item.type === 'rankcard' || item.type === 'role' || Boolean(item.unique);
}

function purchaseQuantity(item, quantity) {
  return shopUnitOnly(item) ? 1 : shopQuantity(quantity);
}

function clip(text, limit = 1024) {
  const value = String(text ?? '');
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

function encodeKey(key) {
  return Buffer.from(String(key), 'utf8').toString('base64url');
}

function decodeKey(value) {
  try {
    return Buffer.from(String(value), 'base64url').toString('utf8');
  } catch {
    return '';
  }
}

function id(parts) {
  return [PREFIX, ...parts].join(':');
}

function parse(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== PREFIX) return null;
  const userId = parts[2];
  const issuedAt = Number(parts[3]);
  if (!userId || !Number.isFinite(issuedAt)) return null;
  return { action: parts[1], userId, issuedAt, parts };
}

function expired(issuedAt, now = Date.now()) {
  return !Number.isFinite(issuedAt) || now - issuedAt > RPG_MENU_TTL_MS;
}

function categoryMeta(key) {
  return SHOP_CATEGORIES.find((category) => category.key === key) || null;
}

function pageCount(category) {
  return Math.max(1, Math.ceil(sortedShopItems(category).length / SHOP_PAGE_SIZE));
}

function clampPage(category, page) {
  return Math.max(0, Math.min(Number(page) || 0, pageCount(category) - 1));
}

function rarityLine(key) {
  const rarity = RARITIES[resolveItem(key)?.rarity] || RARITIES.common;
  return `${rarity.emoji} ${rarity.label}`;
}

/**
 * Shop items with the rarest first. Items of the same rarity are grouped
 * together and go from cheapest to most expensive.
 */
function sortedShopItems(category) {
  const rank = (item) => {
    const index = RARITY_ORDER.indexOf(item.rarity);
    return index < 0 ? -1 : index;
  };
  return [...shopItems(category)].sort((a, b) => rank(b) - rank(a) || a.price - b.price);
}

/* ------------------------------------------------------------------- shop */

export function shopEmbed(category, page = 0, quantity = 1) {
  const meta = categoryMeta(category);
  if (!meta) return null;
  const items = sortedShopItems(category);
  const safePage = clampPage(category, page);
  const slice = items.slice(safePage * SHOP_PAGE_SIZE, (safePage + 1) * SHOP_PAGE_SIZE);
  return new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle(`${meta.emoji} ${meta.label}`)
    .setDescription(
      [
        meta.blurb,
        '',
        ...slice.map((item) => {
          const rank = itemRank(item);
          return (
            `${rank ? `#${rank.position} ` : ''}${item.emoji || '📦'} **${item.name}** — ${rarityLine(item.key)} · ${formatShards(item.price)}\n` +
            `-# ${clip(item.description, 90)}`
          );
        }),
        '',
        `-# Page ${safePage + 1}/${pageCount(category)} · sorted by rarity · choose an item below to inspect it.`,
      ].join('\n'),
    )
    .setFooter({ text: `${items.length} items · sorted by rarity · buying ${shopQuantity(quantity)} at a time · prices in ${RPG.currency.emoji} Titan Shards · purchases are confirmed` });
}

function shopComponents(userId, issuedAt, category, page, quantity = 1) {
  const items = sortedShopItems(category);
  const safePage = clampPage(category, page);
  const qty = shopQuantity(quantity);
  const slice = items.slice(safePage * SHOP_PAGE_SIZE, (safePage + 1) * SHOP_PAGE_SIZE);
  const select = new StringSelectMenuBuilder()
    .setCustomId(id(['pick', userId, issuedAt, category, safePage, qty]))
    .setPlaceholder('Choose an item…')
    .addOptions(
      slice.map((item) => ({
        label: `${item.name} — ${item.price}`.slice(0, 100),
        description: `${(RARITIES[item.rarity]?.label || 'Common')} · ${RPG.currency.emoji} ${item.price} Titan Shards`.slice(0, 100),
        value: item.key,
        emoji: item.emoji || RARITIES[item.rarity]?.emoji || '▫️',
      })),
    );
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(id(['page', userId, issuedAt, category, safePage - 1, qty]))
      .setLabel('◀ Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 0),
    new ButtonBuilder()
      .setCustomId(id(['page', userId, issuedAt, category, safePage + 1, qty]))
      .setLabel('Next ▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= pageCount(category) - 1),
    new ButtonBuilder()
      .setCustomId(id(['home', userId, issuedAt, qty]))
      .setLabel('🏠 Categories')
      .setStyle(ButtonStyle.Secondary),
  );
  return [new ActionRowBuilder().addComponents(select), buttons];
}

export function shopPayload(interaction, category, page = 0, quantity = 1) {
  const userId = interaction.user?.id || '0';
  const issuedAt = Date.now();
  const qty = shopQuantity(quantity);
  const embed = shopEmbed(category, page, qty);
  if (!embed) return null;
  return {
    embeds: [embed],
    components: shopComponents(userId, issuedAt, category, clampPage(category, page), qty),
    allowedMentions: { parse: [] },
  };
}

/**
 * Renders the rank card with the buyer's own stats so the shop shows exactly
 * what the card will look like before any shards are spent.
 */
async function rankCardPreview(interaction, item) {
  const theme = rankCardByKey(item.cardKey);
  if (!theme || !interaction.guildId) return null;
  const userId = interaction.user.id;
  const worth = netWorth(interaction.guildId, userId);
  const progress = xpProgress(getXPBalance(interaction.guildId, userId));
  const png = await renderRankThemeCard({
    theme,
    guildName: interaction.guild?.name || 'Server',
    username: interaction.user.username || 'member',
    cash: worth.balance,
    shards: worth.total,
    rank: getXPRank(interaction.guildId, userId),
    totalMembers: interaction.guild?.memberCount ?? null,
    level: progress.level,
    voiceMinutes: voiceMinutes(interaction.guildId, userId),
    reputation: countVouches(interaction.guildId, userId),
    aura: worth.level,
  });
  return new AttachmentBuilder(png, { name: `preview-${theme.key}.png` });
}

function itemDetailEmbed(item, quantity = 1) {
  const rank = itemRank(item);
  const requested = shopQuantity(quantity);
  const qty = purchaseQuantity(item, requested);
  return new EmbedBuilder()
    .setColor(RARITIES[item.rarity]?.color || 0x5865f2)
    .setTitle(`${item.emoji || RARITIES[item.rarity]?.emoji || '▫️'} ${item.name}`)
    .setDescription(item.description || 'No further description.')
    .addFields(
      { name: 'Price', value: `${formatShards(item.price)} each`, inline: true },
      { name: 'Quantity', value: shopUnitOnly(item) ? '×1 (only one can be owned)' : `×${qty}`, inline: true },
      { name: 'Total', value: formatShards(item.price * qty), inline: true },
      { name: 'Rarity', value: RARITIES[item.rarity]?.label || 'Common', inline: true },
      ...(rank
        ? [{ name: 'Shop rank', value: `#${rank.position} of ${rank.total} · ${rank.tier}`, inline: true }]
        : []),
      {
        name: 'Type',
        value: item.type === 'gear'
          ? `${item.kind} · Class ${item.class}`
          :             item.type === 'role'
            ? 'Collectible role'
            : item.type === 'rankcard'
              ? 'Rank card'
              : item.type === 'ward'
                ? 'Wallet protection'
                : 'Collectible',
        inline: true,
      },
      ...(item.type === 'role' ? [{ name: 'Grants role', value: `**${item.name}** (created & assigned on purchase)`, inline: false }] : []),
      ...(item.effect ? [{ name: 'Effect', value: item.effect }] : []),
    )
    .setFooter({
      text: requested > 1 && qty === 1
        ? `Only one **${item.name}** can be owned, so it is bought one at a time.`
        : item.type === 'rankcard'
          ? 'The preview below uses your current stats · buying equips it immediately'
          : shopUnitOnly(item)
            ? 'Only one can be owned · Select Buy to see the confirmation step.'
            : 'Pick how many below, then press Buy · the total shows before you pay.',
    });
}

/** Quantities offered on the item screen; /shop quantity can pick any number 1–100. */
export const QUICK_QUANTITIES = [1, 5, 10, 25, 50, 100];

function itemComponents(userId, issuedAt, category, page, itemKey, quantity = 1) {
  const item = resolveItem(itemKey);
  const qty = purchaseQuantity(item, quantity);
  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(id(['buy', userId, issuedAt, category, page, encodeKey(itemKey), qty]))
        .setLabel('🛒 Buy')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(id(['back', userId, issuedAt, category, page, qty]))
        .setLabel('◀ Back to shop')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(id(['home', userId, issuedAt, qty]))
        .setLabel('🏠 Categories')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
  // One-only items (rank cards, role cards, unique property) have no picker.
  if (item && !shopUnitOnly(item)) {
    const quantities = [...new Set([...QUICK_QUANTITIES, qty])].sort((a, b) => a - b);
    rows.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(id(['qty', userId, issuedAt, category, page, encodeKey(itemKey)]))
        .setPlaceholder(`Quantity · ×${qty} selected`)
        .addOptions(quantities.map((value) => ({
          label: `×${value}`,
          description: `${formatShards(item.price * value)} total`.slice(0, 100),
          value: String(value),
          default: value === qty,
        }))),
    ));
  }
  return rows;
}

function confirmPurchaseEmbed(item, quantity = 1) {
  const requested = shopQuantity(quantity);
  const qty = purchaseQuantity(item, requested);
  const total = item.price * qty;
  return new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle('Confirm purchase')
    .setDescription(
      [
        `Buy **${item.name}**${qty > 1 ? ` ×${qty}` : ''} for ${formatShards(total)}?`,
        qty > 1 ? `**${qty}** × ${formatShards(item.price)} each.` : null,
        requested > 1 && qty === 1 ? `Only one **${item.name}** can be owned, so this buys 1.` : null,
        '',
        item.type === 'role'
          ? 'The collectible role is created and added to you right away.'
          : item.type === 'gear'
            ? 'The best class of this gear type is equipped automatically.'
            : item.type === 'rankcard'
              ? 'It is equipped and used by `/rank` the moment you buy it.'
              : item.type === 'ward'
                ? `Protection starts immediately and lasts ${24 * qty} hours.`
                : item.type === 'boost'
                  ? 'It goes to your inventory — activate it later with `/xpboost item:…`.'
                  : 'It is added to your inventory.',
      ].filter((line) => line !== null).join('\n'),
    )
    .setFooter({ text: `Confirm to spend ${RPG.currency.emoji} Titan Shards · Cancel changes nothing` });
}

function purchaseSuccessEmbed(result, roleOutcome = null) {
  const item = result.item;
  const qty = Number(result.quantity) || 1;
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ Purchase complete')
    .setDescription(
      [
        `You bought **${item.name}**${qty > 1 ? ` ×${qty}` : ''}.`,
        qty > 1 ? `**Total paid:** ${formatShards(item.price * qty)}` : null,
        '',
        `**Balance:** ${formatShards(result.balance)}`,
        roleOutcome?.ok ? `**Role:** <@&${roleOutcome.roleId}> is now on your profile.` : null,
        roleOutcome && !roleOutcome.ok
          ? `**Role:** I could not add it yet — ${roleOutcome.message}\nEquip it with \`/role manage\` once I have **Manage Roles** and a role above it.`
          : null,
        item.type === 'role' && !roleOutcome ? '**Next:** equip it with `/role manage`.' : null,
        TROLL_ITEM_COMMANDS[item.key]
          ? `**Use it:** \`/troll ${TROLL_ITEM_COMMANDS[item.key]} member:@user\` — it applies the 10-minute lock.`
          : null,
        item.type === 'rankcard' ? '**Equipped:** run `/rank` to see your new card.' : null,
        item.type === 'ward' && result.protectionUntil
          ? `**Protection until:** <t:${result.protectionUntil}:R>`
          : null,
        item.type === 'boost' ? `**Stored in your inventory${qty > 1 ? ` ×${qty}` : ''}.** Activate one with \`/xpboost item:${item.key}\`.` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    );
}

/* ---------------------------------------------------------------- bracket */

export function bracketEmbed(interaction, itemRef = null) {
  if (!itemRef) {
    return null;
  }
  const quote = bracketQuote(interaction.guildId, interaction.user.id, itemRef);
  return new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle('Confirm sale to the bot')
    .setDescription(
      [
        `Sell **${quote.name}** to the bot for ${formatShards(quote.payout)}?`,
        '',
        `-# The bot pays ${Math.round(RPG.bracketRate * 100)}% of catalogue value. This cannot be undone.`,
      ].join('\n'),
    );
}

export function bracketPayload(interaction, itemRef = null) {
  const userId = interaction.user.id;
  const issuedAt = Date.now();
  const embed = bracketEmbed(interaction, itemRef);
  if (!embed) return null;
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(id(['sell', userId, issuedAt, encodeKey(itemRef)]))
          .setLabel('Confirm sale')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(id(['sellcancel', userId, issuedAt]))
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

/* ------------------------------------------------------------- interaction */

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  } catch {
    /* closed */
  }
}

async function update(interaction, payload) {
  try {
    // A deferred component (see the role purchase below) must be finished with
    // editReply; calling update() again would fail with "already acknowledged".
    if (interaction.deferred && !interaction.replied) {
      await interaction.editReply(payload);
      return;
    }
    await interaction.update(payload);
  } catch (error) {
    if ([10062, 40060, 10008].includes(error?.code)) {
      await replyEphemeral(interaction, 'That menu is no longer active. Run the command again for a fresh one.');
      return;
    }
    throw error;
  }
}

export function shopOverviewEmbed(quantity = 1) {
  const qty = shopQuantity(quantity);
  return new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle('🛍️ Titan Shards shop')
    .setDescription(
      [
        'Browse every category below, then pick an item to inspect and buy.',
        ...(qty > 1 ? [`**Buy quantity:** ×${qty} per purchase. Rank cards and other one-only items are always 1.`] : []),
        '',
        ...SHOP_CATEGORIES.map((category) => `${category.emoji} **${category.label}** — ${category.blurb}`),
      ].join('\n').slice(0, 4096),
    )
    .setFooter({ text: `Select a category to start browsing · buying ${qty} at a time · prices in Titan Shards` });
}

export function shopOverviewComponents(userId, issuedAt, quantity = 1) {
  const select = new StringSelectMenuBuilder()
    .setCustomId(id(['category', userId, issuedAt, shopQuantity(quantity)]))
    .setPlaceholder('Select a shop category')
    .addOptions(
      SHOP_CATEGORIES.map((category) => ({
        label: category.label,
        description: category.blurb.slice(0, 100),
        value: category.key,
        emoji: category.emoji,
      })),
    );
  return [new ActionRowBuilder().addComponents(select)];
}

export function shopOverviewPayload(interaction, requestedQuantity = 1) {
  const userId = interaction.user?.id || '0';
  const issuedAt = Date.now();
  const quantity = shopQuantity(requestedQuantity);
  return {
    embeds: [shopOverviewEmbed(quantity)],
    components: shopOverviewComponents(userId, issuedAt, quantity),
    allowedMentions: { parse: [] },
  };
}

/** Handles all `rpg:*` shop/bracket components. */
export async function handleRpgComponent(interaction) {
  if (!interaction?.isButton?.() && !interaction?.isStringSelectMenu?.()) return false;
  const parsed = parse(interaction.customId);
  if (!parsed) return false;
  if (parsed.userId !== interaction.user?.id) {
    await replyEphemeral(interaction, `This menu belongs to <@${parsed.userId}>. Run the command yourself to open one.`);
    return true;
  }
  if (expired(parsed.issuedAt)) {
    await replyEphemeral(interaction, 'This menu expired. Run the command again for a fresh one.');
    return true;
  }

  const { action, userId, issuedAt, parts } = parsed;
  // Buy and confirm ids carry the item key first, so their quantity sits one
  // part further along than on the browse ids.
  const quantityIndex = action === 'buy' || action === 'confirm' ? 7
    : action === 'pick' || action === 'page' || action === 'back' ? 6
      : 4;
  const quantity = shopQuantity(parts[quantityIndex]);

  if (action === 'category' && interaction.isStringSelectMenu()) {
    const selected = interaction.values?.[0];
    const embed = shopEmbed(selected, 0, quantity);
    if (!embed) {
      await replyEphemeral(interaction, 'That shop category is not available.');
      return true;
    }
    await update(interaction, {
      embeds: [embed],
      components: shopComponents(userId, issuedAt, selected, 0, quantity),
      attachments: [],
    });
    return true;
  }

  if (action === 'home' && interaction.isButton()) {
    await update(interaction, {
      embeds: [shopOverviewEmbed(quantity)],
      components: shopOverviewComponents(userId, issuedAt, quantity),
      attachments: [],
    });
    return true;
  }

  const category = parts[4] || null;
  const page = Number(parts[5] || 0);
  try {
    if (action === 'qty' && interaction.isStringSelectMenu()) {
      const item = resolveItem(decodeKey(parts[6]));
      if (!item) {
        await replyEphemeral(interaction, 'That item is no longer available.');
        return true;
      }
      const nextQty = shopQuantity(interaction.values?.[0]);
      await update(interaction, {
        embeds: [itemDetailEmbed(item, nextQty)],
        components: itemComponents(userId, issuedAt, category, page, item.key, nextQty),
        attachments: [],
      });
      return true;
    }

    if (action === 'pick' && interaction.isStringSelectMenu()) {
      const item = resolveItem(interaction.values?.[0]);
      if (!item) {
        await replyEphemeral(interaction, 'That item is no longer available.');
        return true;
      }
      const embed = itemDetailEmbed(item, quantity);
      const components = itemComponents(userId, issuedAt, category, page, item.key, quantity);
      if (item.type === 'rankcard') {
        const preview = await rankCardPreview(interaction, item).catch(() => null);
        if (preview) {
          embed.setImage(`attachment://${preview.name}`);
          await update(interaction, { embeds: [embed], components, files: [preview], attachments: [] });
          return true;
        }
      }
      await update(interaction, { embeds: [embed], components, attachments: [] });
      return true;
    }

    if (action === 'page' && interaction.isButton()) {
      const embed = shopEmbed(category, page, quantity);
      if (!embed) {
        await replyEphemeral(interaction, 'That shop category is no longer available.');
        return true;
      }
      // attachments: [] drops a rank card preview when leaving the detail view.
      await update(interaction, { embeds: [embed], components: shopComponents(userId, issuedAt, category, page, quantity), attachments: [] });
      return true;
    }

    if (action === 'back' && interaction.isButton()) {
      const embed = shopEmbed(category, page, quantity);
      if (!embed) {
        await replyEphemeral(interaction, 'That shop category is no longer available.');
        return true;
      }
      await update(interaction, { embeds: [embed], components: shopComponents(userId, issuedAt, category, page, quantity), attachments: [] });
      return true;
    }

    if (action === 'buy' && interaction.isButton()) {
      const item = resolveItem(decodeKey(parts[6]));
      if (!item) {
        await replyEphemeral(interaction, 'That item is no longer in the shop.');
        return true;
      }
      await update(interaction, {
        embeds: [confirmPurchaseEmbed(item, quantity)],
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(id(['confirm', userId, issuedAt, category, page, parts[6], quantity]))
              .setLabel('Confirm purchase')
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(id(['back', userId, issuedAt, category, page, quantity]))
              .setLabel('Cancel')
              .setStyle(ButtonStyle.Secondary),
          ),
        ],
      });
      return true;
    }

    if (action === 'confirm' && interaction.isButton()) {
      const itemKey = decodeKey(parts[6]);
      // Creating the Discord role for a role card can take longer than the
      // three seconds a component interaction is allowed to answer in, so
      // acknowledge the click first and finish with editReply.
      if (
        resolveItem(itemKey)?.type === 'role'
        && typeof interaction.deferUpdate === 'function'
        && !interaction.deferred
        && !interaction.replied
      ) {
        await interaction.deferUpdate().catch(() => {});
      }
      try {
        const confirmedItem = resolveItem(itemKey);
        const result = purchaseCatalogItem({
          guildId: interaction.guildId,
          userId,
          itemKey,
          quantity: purchaseQuantity(confirmedItem, quantity),
        });
        // Role cards are useless without their Discord role, so a purchase
        // creates the role and puts it on the buyer straight away.
        let roleOutcome = null;
        if (result.item.type === 'role' && interaction.guild && interaction.member) {
          try {
            const role = await grantCardRole(interaction.guild, interaction.member, result.item);
            roleOutcome = { ok: true, roleId: role.id };
          } catch (error) {
            roleOutcome = { ok: false, message: error.message || 'the role could not be added.' };
          }
        }
        await update(interaction, {
          embeds: [purchaseSuccessEmbed(result, roleOutcome)],
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(id(['back', userId, issuedAt, category, 0, quantity]))
                .setLabel('◀ Back to shop')
                .setStyle(ButtonStyle.Secondary),
            ),
          ],
        });
      } catch (error) {
        await update(interaction, {
          embeds: [
            new EmbedBuilder()
              .setColor(0xed4245)
              .setTitle('Purchase failed')
              .setDescription(error.message || 'That purchase could not be completed.'),
          ],
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(id(['back', userId, issuedAt, category, page, quantity]))
                .setLabel('◀ Back to shop')
                .setStyle(ButtonStyle.Secondary),
            ),
          ],
        });
      }
      return true;
    }

    if (action === 'sell' && interaction.isButton()) {
      const itemRef = decodeKey(parts[4]);
      try {
        const sale = sellToBot({ guildId: interaction.guildId, userId, itemRef });
        await update(interaction, {
          embeds: [
            new EmbedBuilder()
              .setColor(0x57f287)
              .setTitle('✅ Sale complete')
              .setDescription(
                `The bot bought **${sale.name}** for ${formatShards(sale.payout)}.\n**Balance:** ${formatShards(sale.balance)}`,
              ),
          ],
          components: [],
        });
      } catch (error) {
        await replyEphemeral(interaction, error.message || 'That sale could not be completed.');
      }
      return true;
    }

    if (action === 'sellcancel' && interaction.isButton()) {
      await update(interaction, {
        embeds: [new EmbedBuilder().setColor(0x95a5a6).setTitle('Sale cancelled').setDescription('Nothing was sold.')],
        components: [],
      });
      return true;
    }
  } catch (error) {
    await replyEphemeral(interaction, error.message || 'That action could not be completed.');
    return true;
  }

  await replyEphemeral(interaction, 'That control is not valid here.');
  return true;
}

/* Re-exported for command modules that need market names without a second import. */
export { buyMarketListing, cancelMarketListing, itemName };
