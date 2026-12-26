import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { slash, respond, respondError, safeExecute } from './util.js';
import { findCatalogItem, gearOffer, itemName, resolveItem } from '../lib/rpg-catalog.js';
import { RPG } from '../lib/rpg-config.js';
import {
  TRADE_TTL_SECONDS,
  acceptTrade,
  cancelTrade,
  createTrade,
  declineTrade,
  getGearById,
  getTrade,
  listInventory,
  listPendingTrades,
} from '../lib/rpg-db.js';

const EXPIRES = (trade) => Number(trade.created_at) + TRADE_TTL_SECONDS;

/** XP boost items the member owns, as autocomplete choices. */
function ownedXpBoostChoices(guildId, userId) {
  return listInventory(guildId, userId)
    .map((row) => ({ row, item: resolveItem(row.item_key) }))
    .filter(({ item }) => item?.type === 'boost' && item.boostType === 'xp')
    .map(({ row, item }) => ({
      name: `${item.name} ×${row.quantity}`.slice(0, 100),
      value: row.item_key,
    }));
}

/**
 * Autocomplete for your_xp_boost and their_xp_boost: only boosts that the
 * giving member owns (your inventory for your side, the other member's for
 * their side).
 */
export async function autocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  if (!focused || !['your_xp_boost', 'their_xp_boost'].includes(focused.name) || !interaction.guildId) {
    await interaction.respond([]).catch(() => {});
    return;
  }
  let ownerId = interaction.user.id;
  if (focused.name === 'their_xp_boost') {
    const target = interaction.options.getUser('member');
    if (!target) {
      await interaction.respond([]).catch(() => {});
      return;
    }
    ownerId = target.id;
  }
  const query = String(focused.value || '').toLowerCase();
  const choices = ownedXpBoostChoices(interaction.guildId, ownerId)
    .filter((choice) => !query || choice.name.toLowerCase().includes(query) || choice.value.toLowerCase().includes(query))
    .slice(0, 25);
  await interaction.respond(choices).catch(() => {});
}

function gearLabel(guildId, gearId) {
  const gear = getGearById(guildId, gearId);
  if (!gear) return `gear #${gearId}`;
  const name = gearOffer(gear.kind, gear.class)?.name || `${gear.kind} (Class ${gear.class})`;
  return `${name} · gear #${gear.id}`;
}

function sideLines(guildId, trade, side) {
  const lines = [];
  const shards = Number(side === 'from' ? trade.from_shards : trade.to_shards) || 0;
  const itemKey = side === 'from' ? trade.from_item_key : trade.to_item_key;
  const gearId = side === 'from' ? trade.from_gear_id : trade.to_gear_id;
  if (shards) lines.push(`${RPG.currency.emoji} **${shards.toLocaleString()}** Titan Shards`);
  if (itemKey) lines.push(`**${itemName(itemKey)}**`);
  if (gearId) lines.push(`**${gearLabel(guildId, gearId)}**`);
  return lines.length ? lines.map((line) => `• ${line}`).join('\n') : '• nothing';
}

function offerEmbed(trade) {
  return new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle(`🤝 Trade offer #${trade.id}`)
    .setDescription(
      [
        `<@${trade.from_user}> wants to trade with <@${trade.to_user}>.`,
        '',
        `**<@${trade.from_user}> gives**`,
        sideLines(trade.guild_id, trade, 'from'),
        '',
        `**<@${trade.to_user}> gives**`,
        sideLines(trade.guild_id, trade, 'to'),
        '',
        `-# <@${trade.to_user}> accepts or declines · <@${trade.from_user}> can cancel · expires <t:${EXPIRES(trade)}:R>`,
      ].join('\n'),
    )
    .setFooter({ text: 'Both sides must still own what they offered when the trade is accepted. Shard gifts carry a 3% trading tax.' });
}

function offerComponents(trade) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`trade:accept:${trade.id}`)
        .setLabel('Accept trade')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`trade:decline:${trade.id}`)
        .setLabel('Decline')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`trade:cancel:${trade.id}`)
        .setLabel('Cancel offer')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function completedEmbed(trade) {
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ Trade complete')
    .setDescription(
      [
        `<@${trade.from_user}> and <@${trade.to_user}> swapped:`,
        '',
        `**<@${trade.from_user}> received**`,
        sideLines(trade.guild_id, trade, 'to'),
        '',
        `**<@${trade.to_user}> received**`,
        sideLines(trade.guild_id, trade, 'from'),
      ].join('\n'),
    );
}

function closedEmbed(trade, title, description) {
  return new EmbedBuilder().setColor(0x95a5a6).setTitle(title).setDescription(description);
}

export const data = slash('trade', 'Trade Titan Shards, collectibles, XP boosts and gear with another member')
  .addSubcommand((sub) =>
    sub
      .setName('offer')
      .setDescription('Offer a trade to another member')
      .addUserOption((option) =>
        option.setName('member').setDescription('Member you want to trade with').setRequired(true),
      )
      .addIntegerOption((option) =>
        option.setName('your_shards').setDescription('Titan Shards you will give').setMinValue(0).setMaxValue(1_000_000_000),
      )
      .addStringOption((option) =>
        option.setName('your_item').setDescription('Exact shop item name you will give (e.g. Trost Studio)'),
      )
      .addStringOption((option) =>
        option.setName('your_xp_boost').setDescription('XP boost from your inventory that you give').setAutocomplete(true),
      )
      .addIntegerOption((option) =>
        option.setName('your_gear_id').setDescription('Unequipped gear ID you will give (see /inventory)').setMinValue(1),
      )
      .addIntegerOption((option) =>
        option.setName('their_shards').setDescription('Titan Shards you want from them').setMinValue(0).setMaxValue(1_000_000_000),
      )
      .addStringOption((option) =>
        option.setName('their_item').setDescription('Exact shop item name you want from them'),
      )
      .addStringOption((option) =>
        option.setName('their_xp_boost').setDescription('XP boost from their inventory that you want').setAutocomplete(true),
      )
      .addIntegerOption((option) =>
        option.setName('their_gear_id').setDescription('Gear ID you want from them').setMinValue(1),
      ),
  )
  .addSubcommand((sub) => sub.setName('list').setDescription('Your open trade offers'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Trades only work inside a server.');
      return;
    }
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const userId = interaction.user.id;
      const rows = listPendingTrades(interaction.guildId, userId);
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle('🤝 Your open trades')
        .setDescription(
          rows.length
            ? rows
                .map((trade) => {
                  const partner = String(trade.from_user) === String(userId) ? trade.to_user : trade.from_user;
                  const direction = String(trade.from_user) === String(userId) ? 'to' : 'from';
                  return `**#${trade.id}** · ${direction} <@${partner}> · expires <t:${EXPIRES(trade)}:R>`;
                })
                .join('\n')
            : 'No open trades. Start one with `/trade offer member:@user`.',
        )
        .setFooter({ text: 'Open the original offer message to accept, decline or cancel.' });
      await respond(interaction, { embeds: [embed], ephemeral: true, allowedMentions: { parse: [] } });
      return;
    }

    const target = interaction.options.getUser('member');
    if (!target || target.bot) {
      await respondError(interaction, 'Choose a human member to trade with.');
      return;
    }
    if (target.id === interaction.user.id) {
      await respondError(interaction, 'You cannot trade with yourself.');
      return;
    }

    let giveItem = null;
    let wantItem = null;
    const giveItemRaw = interaction.options.getString('your_item');
    const wantItemRaw = interaction.options.getString('their_item');
    const giveBoostRaw = interaction.options.getString('your_xp_boost');
    const wantBoostRaw = interaction.options.getString('their_xp_boost');
    if (giveItemRaw && giveBoostRaw) {
      await respondError(interaction, 'Offer one item on your side: use either `your_item` or `your_xp_boost`.');
      return;
    }
    if (wantItemRaw && wantBoostRaw) {
      await respondError(interaction, 'Ask for one item on their side: use either `their_item` or `their_xp_boost`.');
      return;
    }
    if (giveBoostRaw) {
      giveItem = resolveItem(giveBoostRaw);
      if (!giveItem || giveItem.type !== 'boost' || giveItem.boostType !== 'xp') {
        await respondError(interaction, 'Choose an XP boost from the list.');
        return;
      }
    }
    if (wantBoostRaw) {
      wantItem = resolveItem(wantBoostRaw);
      if (!wantItem || wantItem.type !== 'boost' || wantItem.boostType !== 'xp') {
        await respondError(interaction, 'Choose an XP boost from the list.');
        return;
      }
    }
    if (giveItemRaw && !giveItem) {
      giveItem = findCatalogItem(giveItemRaw);
      if (!giveItem) {
        await respondError(interaction, `No shop item matches **${giveItemRaw}**. Use the exact name from \`/shop\`.`);
        return;
      }
    }
    if (wantItemRaw && !wantItem) {
      wantItem = findCatalogItem(wantItemRaw);
      if (!wantItem) {
        await respondError(interaction, `No shop item matches **${wantItemRaw}**. Use the exact name from \`/shop\`.`);
        return;
      }
    }

    try {
      const trade = createTrade({
        guildId: interaction.guildId,
        fromUser: interaction.user.id,
        toUser: target.id,
        fromShards: interaction.options.getInteger('your_shards') || 0,
        toShards: interaction.options.getInteger('their_shards') || 0,
        fromItemKey: giveItem?.key || null,
        fromGearId: interaction.options.getInteger('your_gear_id') || null,
        toItemKey: wantItem?.key || null,
        toGearId: interaction.options.getInteger('their_gear_id') || null,
      });
      await respond(interaction, {
        content: `<@${target.id}>`,
        embeds: [offerEmbed(trade)],
        components: offerComponents(trade),
        allowedMentions: { users: [target.id] },
      });
    } catch (error) {
      await respondError(interaction, `❌ ${error.message || 'That trade could not be created.'}`);
    }
  });
}

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  } catch {
    /* interaction closed */
  }
}

/** Handles the Accept, Decline and Cancel buttons on a trade offer. */
export async function handleTradeComponent(interaction) {
  if (!interaction?.isButton?.() || !String(interaction.customId || '').startsWith('trade:')) return false;
  const [, action, idRaw] = interaction.customId.split(':');
  const tradeId = Number(idRaw);
  const trade = interaction.guildId ? getTrade(interaction.guildId, tradeId) : null;
  if (!trade) {
    await replyEphemeral(interaction, 'That trade no longer exists.');
    return true;
  }
  if (trade.status !== 'pending') {
    await replyEphemeral(interaction, `That trade is already ${trade.status}.`);
    return true;
  }

  if (action === 'accept') {
    if (interaction.user.id !== String(trade.to_user)) {
      await replyEphemeral(interaction, 'Only the member who was offered this trade can accept it.');
      return true;
    }
    try {
      const done = acceptTrade({ guildId: interaction.guildId, tradeId, userId: interaction.user.id });
      await interaction.update({ embeds: [completedEmbed(done)], components: [] });
    } catch (error) {
      await replyEphemeral(interaction, `❌ ${error.message || 'That trade could not be completed.'}`);
    }
    return true;
  }

  if (action === 'decline') {
    if (interaction.user.id !== String(trade.to_user)) {
      await replyEphemeral(interaction, 'Only the member who was offered this trade can decline it.');
      return true;
    }
    try {
      const closed = declineTrade({ guildId: interaction.guildId, tradeId, userId: interaction.user.id });
      await interaction.update({
        embeds: [closedEmbed(closed, 'Trade declined', `<@${closed.to_user}> declined the offer. Nothing moved.`)],
        components: [],
      });
    } catch (error) {
      await replyEphemeral(interaction, `❌ ${error.message || 'That trade could not be declined.'}`);
    }
    return true;
  }

  if (action === 'cancel') {
    if (interaction.user.id !== String(trade.from_user)) {
      await replyEphemeral(interaction, 'Only the member who made this offer can cancel it.');
      return true;
    }
    try {
      const closed = cancelTrade({ guildId: interaction.guildId, tradeId, userId: interaction.user.id });
      await interaction.update({
        embeds: [closedEmbed(closed, 'Trade cancelled', `<@${closed.from_user}> cancelled the offer. Nothing moved.`)],
        components: [],
      });
    } catch (error) {
      await replyEphemeral(interaction, `❌ ${error.message || 'That trade could not be cancelled.'}`);
    }
    return true;
  }

  await replyEphemeral(interaction, 'That trade control is not valid.');
  return true;
}
