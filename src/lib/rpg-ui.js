/**
 * Shop and bracket browser components.
 *
 * Item keys contain colons (`role:cadet`), so they are base64url-encoded
 * inside custom ids. Every id also carries the owner and issue time.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from 'discord.js';
import {
  RARITIES,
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
  purchaseCatalogItem,
  sellToBot,
} from './rpg-db.js';

export const RPG_MENU_TTL_MS = 15 * 60 * 1000;
export const SHOP_PAGE_SIZE = 8;
const PREFIX = 'rpg';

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
  return Math.max(1, Math.ceil(shopItems(category).length / SHOP_PAGE_SIZE));
}

function clampPage(category, page) {
  return Math.max(0, Math.min(Number(page) || 0, pageCount(category) - 1));
}

function rarityLine(key) {
  const rarity = RARITIES[resolveItem(key)?.rarity] || RARITIES.common;
  return `${rarity.emoji} ${rarity.label}`;
}

/* ------------------------------------------------------------------- shop */

export function shopEmbed(category, page = 0) {
  const meta = categoryMeta(category);
  if (!meta) return null;
  const items = shopItems(category);
  const safePage = clampPage(category, page);
  const slice = items.slice(safePage * SHOP_PAGE_SIZE, (safePage + 1) * SHOP_PAGE_SIZE);
  return new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle(`${meta.emoji} ${meta.label}`)
    .setDescription(
      [
        meta.blurb,
        '',
        ...slice.map(
          (item) =>
            `${rarityLine(item.key)} **${item.name}** — ${formatShards(item.price)}\n` +
            `-# ${clip(item.description, 90)}`,
        ),
        '',
        `-# Page ${safePage + 1}/${pageCount(category)} · choose an item below to inspect it.`,
      ].join('\n'),
    )
    .setFooter({ text: `${items.length} items · prices in ${RPG.currency.emoji} Titan Shards · purchases are confirmed` });
}

function shopComponents(userId, issuedAt, category, page) {
  const items = shopItems(category);
  const safePage = clampPage(category, page);
  const slice = items.slice(safePage * SHOP_PAGE_SIZE, (safePage + 1) * SHOP_PAGE_SIZE);
  const select = new StringSelectMenuBuilder()
    .setCustomId(id(['pick', userId, issuedAt, category, safePage]))
    .setPlaceholder('Choose an item…')
    .addOptions(
      slice.map((item) => ({
        label: `${item.name} — ${item.price}`.slice(0, 100),
        description: `${(RARITIES[item.rarity]?.label || 'Common')} · ${RPG.currency.emoji} ${item.price} Titan Shards`.slice(0, 100),
        value: item.key,
        emoji: RARITIES[item.rarity]?.emoji || '▫️',
      })),
    );
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(id(['page', userId, issuedAt, category, safePage - 1]))
      .setLabel('◀ Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 0),
    new ButtonBuilder()
      .setCustomId(id(['page', userId, issuedAt, category, safePage + 1]))
      .setLabel('Next ▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= pageCount(category) - 1),
  );
  return [new ActionRowBuilder().addComponents(select), buttons];
}

export function shopPayload(interaction, category, page = 0) {
  const userId = interaction.user?.id || '0';
  const issuedAt = Date.now();
  const embed = shopEmbed(category, page);
  if (!embed) return null;
  return {
    embeds: [embed],
    components: shopComponents(userId, issuedAt, category, clampPage(category, page)),
    allowedMentions: { parse: [] },
  };
}

function itemDetailEmbed(item) {
  return new EmbedBuilder()
    .setColor(RARITIES[item.rarity]?.color || 0x5865f2)
    .setTitle(`${RARITIES[item.rarity]?.emoji || '▫️'} ${item.name}`)
    .setDescription(item.description || 'No further description.')
    .addFields(
      { name: 'Price', value: formatShards(item.price), inline: true },
      { name: 'Rarity', value: RARITIES[item.rarity]?.label || 'Common', inline: true },
      {
        name: 'Type',
        value: item.type === 'gear'
          ? `${item.kind} · Class ${item.class}`
          : item.type === 'role'
            ? 'Collectible role'
            : item.type === 'ward'
              ? 'Wallet protection'
              : 'Collectible',
        inline: true,
      },
      ...(item.effect ? [{ name: 'Effect', value: item.effect }] : []),
    )
    .setFooter({ text: 'Select Buy to see the confirmation step.' });
}

function itemComponents(userId, issuedAt, category, page, itemKey) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(id(['buy', userId, issuedAt, category, page, encodeKey(itemKey)]))
        .setLabel('🛒 Buy')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(id(['back', userId, issuedAt, category, page]))
        .setLabel('◀ Back to shop')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function confirmPurchaseEmbed(item) {
  return new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle('Confirm purchase')
    .setDescription(
      [
        `Buy **${item.name}** for ${formatShards(item.price)}?`,
        '',
        item.type === 'role'
          ? 'After buying, equip it with `/role manage`.'
          : item.type === 'gear'
            ? 'The best class of this gear type is equipped automatically.'
            : item.type === 'ward'
              ? 'Protection starts immediately and lasts 24 hours.'
              : 'It is added to your inventory.',
      ].join('\n'),
    )
    .setFooter({ text: `Confirm to spend ${RPG.currency.emoji} Titan Shards · Cancel changes nothing` });
}

function purchaseSuccessEmbed(result) {
  const item = result.item;
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ Purchase complete')
    .setDescription(
      [
        `You bought **${item.name}**.`,
        '',
        `**Balance:** ${formatShards(result.balance)}`,
        item.type === 'role' ? '**Next:** equip it with `/role manage`.' : null,
        item.type === 'ward' && result.protectionUntil
          ? `**Protection until:** <t:${result.protectionUntil}:R>`
          : null,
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
    await interaction.update(payload);
  } catch (error) {
    if ([10062, 40060, 10008].includes(error?.code)) {
      await replyEphemeral(interaction, 'That menu is no longer active. Run the command again for a fresh one.');
      return;
    }
    throw error;
  }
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
  const category = parts[4] || null;
  const page = Number(parts[5] || 0);
  try {
    if (action === 'pick' && interaction.isStringSelectMenu()) {
      const item = resolveItem(interaction.values?.[0]);
      if (!item) {
        await replyEphemeral(interaction, 'That item is no longer available.');
        return true;
      }
      await update(interaction, {
        embeds: [itemDetailEmbed(item)],
        components: itemComponents(userId, issuedAt, category, page, item.key),
      });
      return true;
    }

    if (action === 'page' && interaction.isButton()) {
      const embed = shopEmbed(category, page);
      if (!embed) {
        await replyEphemeral(interaction, 'That shop category is no longer available.');
        return true;
      }
      await update(interaction, { embeds: [embed], components: shopComponents(userId, issuedAt, category, page) });
      return true;
    }

    if (action === 'back' && interaction.isButton()) {
      const embed = shopEmbed(category, page);
      if (!embed) {
        await replyEphemeral(interaction, 'That shop category is no longer available.');
        return true;
      }
      await update(interaction, { embeds: [embed], components: shopComponents(userId, issuedAt, category, page) });
      return true;
    }

    if (action === 'buy' && interaction.isButton()) {
      const item = resolveItem(decodeKey(parts[6]));
      if (!item) {
        await replyEphemeral(interaction, 'That item is no longer in the shop.');
        return true;
      }
      await update(interaction, {
        embeds: [confirmPurchaseEmbed(item)],
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(id(['confirm', userId, issuedAt, category, page, parts[6]]))
              .setLabel('Confirm purchase')
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(id(['back', userId, issuedAt, category, page]))
              .setLabel('Cancel')
              .setStyle(ButtonStyle.Secondary),
          ),
        ],
      });
      return true;
    }

    if (action === 'confirm' && interaction.isButton()) {
      const itemKey = decodeKey(parts[6]);
      try {
        const result = purchaseCatalogItem({ guildId: interaction.guildId, userId, itemKey });
        await update(interaction, {
          embeds: [purchaseSuccessEmbed(result)],
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(id(['back', userId, issuedAt, category, 0]))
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
                .setCustomId(id(['back', userId, issuedAt, category, page]))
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
