import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { CARD_ITEMS, ROLE_ITEMS, gearOffer, itemName } from '../lib/rpg-catalog.js';
import { formatShards } from '../lib/rpg-config.js';
import {
  buyMarketListing,
  cancelMarketListing,
  createMarketListing,
  getGear,
  getMarketListing,
  listMarket,
} from '../lib/rpg-db.js';

const PAGE_SIZE = 8;
const TTL = 15 * 60 * 1000;
// Discord allows 25 choices per option; keep the most valuable ones.
const choices = [...ROLE_ITEMS, ...CARD_ITEMS]
  .sort((a, b) => (b.price || 0) - (a.price || 0))
  .slice(0, 25)
  .map((entry) => ({ name: entry.name.slice(0, 100), value: entry.key }));

export const data = slash('market', 'Buy and sell member roles, spare rings and rank cards')
  .addSubcommand((sub) => sub.setName('browse').setDescription('Browse active player market listings'))
  .addSubcommand((sub) =>
    sub
      .setName('list')
      .setDescription('List an unequipped role, rank card or spare ring for sale')
      .addIntegerOption((option) =>
        option.setName('price').setDescription('Asking price in Titan Shards').setRequired(true).setMinValue(1).setMaxValue(1_000_000_000),
      )
      .addStringOption((option) =>
        option.setName('item').setDescription('Role card or rank card to list').addChoices(...choices),
      )
      .addIntegerOption((option) => option.setName('ring_id').setDescription('Spare ring gear ID from /rings').setMinValue(1)),
  )
  .addSubcommand((sub) =>
    sub
      .setName('buy')
      .setDescription('Buy a listing by its number')
      .addIntegerOption((option) => option.setName('listing_id').setDescription('Listing number from /market browse').setRequired(true).setMinValue(1)),
  )
  .addSubcommand((sub) =>
    sub
      .setName('cancel')
      .setDescription('Remove one of your own listings')
      .addIntegerOption((option) => option.setName('listing_id').setDescription('Listing number').setRequired(true).setMinValue(1)),
  );

function listingName(guildId, listing) {
  if (listing.item_type === 'gear') {
    const gear = getGear(guildId, listing.seller_id, listing.gear_id);
    return gear ? gearOffer(gear.kind, gear.class)?.name || `Ring #${gear.id}` : `Ring #${listing.gear_id}`;
  }
  return itemName(listing.item_key);
}

function browseEmbed(guildId, page = 0) {
  const rows = listMarket(guildId);
  const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, maxPage - 1));
  const slice = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  return {
    embed: new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🏪 Player market')
      .setDescription(
        slice.length
          ? slice
              .map(
                (listing) =>
                  `**#${listing.id}** · ${listingName(guildId, listing)} — ${formatShards(listing.price)}\n` +
                  `-# Seller <@${listing.seller_id}> · ${listing.item_type === 'gear' ? 'Ring' : 'Card/role'}`,
              )
              .join('\n')
          : 'No active listings. Use `/market list` to put something up for sale.',
      )
      .setFooter({ text: `Page ${safePage + 1}/${maxPage} · ${rows.length} listings · buy with /market buy` }),
    page: safePage,
    maxPage,
  };
}

function browsePayload(userId, guildId, page = 0) {
  const { embed, page: safePage, maxPage } = browseEmbed(guildId, page);
  const issuedAt = Date.now();
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`market:page:${userId}:${issuedAt}:${safePage - 1}`)
          .setLabel('◀ Prev')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage <= 0),
        new ButtonBuilder()
          .setCustomId(`market:page:${userId}:${issuedAt}:${safePage + 1}`)
          .setLabel('Next ▶')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage >= maxPage - 1),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

function confirmPayload(userId, listing, name) {
  const issuedAt = Date.now();
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle('Confirm market purchase')
        .setDescription(
          `Buy **${name}** from <@${listing.seller_id}> for ${formatShards(listing.price)}?\n\n-# Listing #${listing.id} is removed when the purchase succeeds.`,
        ),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`market:buy:${userId}:${issuedAt}:${listing.id}`)
          .setLabel('Confirm purchase')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`market:cancel:${userId}:${issuedAt}`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

async function ephemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) return interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    return interaction.reply({ content, flags: MessageFlags.Ephemeral });
  } catch {
    return null;
  }
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'browse') {
      await respond(interaction, browsePayload(interaction.user.id, interaction.guildId, 0));
      return;
    }

    if (sub === 'list') {
      const itemKey = interaction.options.getString('item');
      const ringId = interaction.options.getInteger('ring_id');
      const price = interaction.options.getInteger('price');
      if ((itemKey ? 1 : 0) + (ringId ? 1 : 0) !== 1) {
        await ephemeral(interaction, 'List exactly one item: a role/card or a ring ID.');
        return;
      }
      try {
        const listing = createMarketListing({
          guildId: interaction.guildId,
          userId: interaction.user.id,
          itemRef: itemKey || `gear:${ringId}`,
          price,
        });
        await respond(interaction, {
          embeds: [
            new EmbedBuilder()
              .setColor(0x57f287)
              .setTitle('✅ Listing created')
              .setDescription(`**${listingName(interaction.guildId, listing)}** is listed as **#${listing.id}** for ${formatShards(listing.price)}.`),
          ],
          ephemeral: true,
        });
      } catch (error) {
        await ephemeral(interaction, `❌ ${error.message || 'That item could not be listed.'}`);
      }
      return;
    }

    const listingId = interaction.options.getInteger('listing_id');
    const listing = getMarketListing(interaction.guildId, listingId);
    if (!listing) {
      await ephemeral(interaction, 'That listing no longer exists.');
      return;
    }

    if (sub === 'cancel') {
      if (String(listing.seller_id) !== interaction.user.id) {
        await ephemeral(interaction, 'Only the seller can cancel that listing.');
        return;
      }
      const removed = cancelMarketListing({ guildId: interaction.guildId, userId: interaction.user.id, listingId });
      await respond(interaction, {
        embeds: [new EmbedBuilder().setColor(0x95a5a6).setTitle('Listing cancelled').setDescription(`**#${removed.id}** was removed.`)],
        ephemeral: true,
      });
      return;
    }

    await respond(interaction, confirmPayload(interaction.user.id, listing, listingName(interaction.guildId, listing)));
  });
}

export async function handleMarketComponent(interaction) {
  if (!interaction?.isButton?.() || !interaction.customId?.startsWith('market:')) return false;
  const [prefix, action, userId, issuedAtRaw, value] = interaction.customId.split(':');
  if (prefix !== 'market') return false;
  if (userId !== interaction.user?.id) {
    await ephemeral(interaction, 'This market menu belongs to another member.');
    return true;
  }
  if (!Number.isFinite(Number(issuedAtRaw)) || Date.now() - Number(issuedAtRaw) > TTL) {
    await ephemeral(interaction, 'This market menu expired. Run `/market browse` again.');
    return true;
  }
  try {
    if (action === 'page') {
      await interaction.update(browsePayload(userId, interaction.guildId, Number(value) || 0));
      return true;
    }
    if (action === 'cancel') {
      await interaction.update({
        embeds: [new EmbedBuilder().setColor(0x95a5a6).setTitle('Purchase cancelled').setDescription('Nothing was bought.')],
        components: [],
      });
      return true;
    }
    if (action === 'buy') {
      const listingId = Number(value);
      const listing = getMarketListing(interaction.guildId, listingId);
      if (!listing) {
        await ephemeral(interaction, 'That listing no longer exists.');
        return true;
      }
      const result = buyMarketListing({ guildId: interaction.guildId, buyerId: userId, listingId });
      await interaction.update({
        embeds: [
          new EmbedBuilder()
            .setColor(0x57f287)
            .setTitle('✅ Purchase complete')
            .setDescription(
              `You bought **${listingName(interaction.guildId, result.listing)}** for ${formatShards(result.listing.price)}.\n**Balance:** ${formatShards(result.balance)}`,
            ),
        ],
        components: [],
      });
      return true;
    }
  } catch (error) {
    await ephemeral(interaction, `❌ ${error.message || 'That market action could not be completed.'}`);
    return true;
  }
  await ephemeral(interaction, 'That market control is not valid.');
  return true;
}
