/**
 * `/boostgift` — give one XP boost item from your inventory to every other
 * human member in the server at once.
 *
 * When the giver does not own enough boosts, the panel shows exactly how many
 * are missing and what they cost, and lets the giver buy them from the panel
 * (with Titan Shards) until the gift can go out.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from 'discord.js';
import { resolveItem } from './rpg-catalog.js';
import { formatShards } from './rpg-config.js';
import {
  getBalance,
  getInventoryQuantity,
  giftBoostToMembers,
  listInventory,
  purchaseCatalogItem,
} from './rpg-db.js';
import { config } from './config.js';

export const BOOST_GIFT_TTL_MS = 15 * 60 * 1000;
const PREFIX = 'boostgift';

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

/** XP boost items the member owns, as select/autocomplete choices. */
export function ownedXpBoostChoices(guildId, userId) {
  return listInventory(guildId, userId)
    .map((row) => ({ row, item: resolveItem(row.item_key) }))
    .filter(({ item }) => item?.type === 'boost' && item.boostType === 'xp')
    .map(({ row, item }) => ({
      name: `${item.name} ×${row.quantity}`.slice(0, 100),
      value: row.item_key,
    }));
}

/** Every other human member in the server: the people who receive the boost. */
async function giftTargets(guild, giverId) {
  let members = null;
  if (typeof guild?.members?.fetch === 'function') {
    members = await guild.members.fetch().catch(() => null);
  }
  if (!members) members = guild?.members?.cache || null;
  const list = members?.values ? [...members.values()] : [];
  return list.filter((member) => member?.user && !member.user.bot && String(member.id) !== String(giverId));
}

/** Fresh numbers for the panel: owned, balance, missing and what can be bought now. */
export async function boostGiftState({ guild, userId, itemKey = null }) {
  const resolved = itemKey ? resolveItem(itemKey) : null;
  const item = resolved && resolved.type === 'boost' && resolved.boostType === 'xp' ? resolved : null;
  const targets = await giftTargets(guild, userId);
  const owned = item ? getInventoryQuantity(guild.id, userId, item.key) : 0;
  const balance = getBalance(guild.id, userId);
  const needed = targets.length;
  const missing = Math.max(0, needed - owned);
  const price = item?.price || 0;
  const cost = missing * price;
  const affordable = price > 0 ? Math.min(missing, Math.floor(balance / price)) : 0;
  return {
    guildId: guild.id,
    userId: String(userId),
    item,
    targetIds: targets.map((member) => String(member.id)),
    needed,
    owned,
    missing,
    price,
    cost,
    affordable,
    balance,
  };
}

/** The panel embed and its buttons/menus. */
export async function xpBoostGiftPanelPayload({
  guild, userId, itemKey = null, issuedAt = Date.now(), note = null, error = null,
}) {
  const state = await boostGiftState({ guild, userId, itemKey });
  const choices = ownedXpBoostChoices(guild.id, userId);
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setTitle('🎁 Give an XP boost to everyone');
  const components = [];

  if (!state.item) {
    embed.setDescription(
      [
        'Pick which XP boost from your inventory to give. Every other human member gets **one**.',
        '',
        choices.length
          ? choices.slice(0, 20).map((choice) => `• **${choice.name}**`).join('\n')
          : 'You do not own any XP boost items. Buy one with `/shop` (Boosts category), then run `/boostgift` again.',
      ].join('\n').slice(0, 4000),
    );
    embed.setFooter({ text: 'Nothing is given until you press the confirmation button.' });
    if (choices.length) {
      components.push(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(id(['pick', state.userId, issuedAt]))
          .setPlaceholder('Choose an XP boost from your inventory')
          .addOptions(choices.slice(0, 25).map((choice) => ({
            label: choice.name.slice(0, 100),
            value: choice.value,
          }))),
      ));
    }
    return { embeds: [embed], components, allowedMentions: { parse: [] } };
  }

  const item = state.item;
  const lines = [
    `Boost: **${item.name}**`,
    `Members to give to: **${state.needed}**`,
    `You own: **${state.owned}**`,
  ];
  let primary = null;

  if (state.needed === 0) {
    lines.push('', 'There are no other members to give the boost to.');
  } else if (state.missing === 0) {
    lines.push('', `✅ You have enough: **${state.owned}** owned, **${state.needed}** needed.`);
    primary = { label: `🎁 Give to everyone (${state.needed})`, style: ButtonStyle.Success };
  } else {
    lines.push(
      '',
      `❌ Missing: **×${state.missing}**`,
      `Cost to buy them: ${formatShards(state.cost)} (${formatShards(state.price)} each)`,
      `Your balance: ${formatShards(state.balance)}`,
    );
    if (state.affordable >= state.missing) {
      lines.push(`You can buy all **×${state.missing}** now. They go to all **${state.needed}** members right after you buy.`);
      primary = { label: `Buy ×${state.missing} & give to all (${state.needed})`, style: ButtonStyle.Primary };
    } else if (state.affordable >= 1) {
      lines.push(
        `You can buy **×${state.affordable}** now. You still need ${formatShards(state.cost - state.balance)} more for the rest.`,
      );
      primary = { label: `Buy ×${state.affordable} now`, style: ButtonStyle.Primary };
    } else {
      lines.push(`You need ${formatShards(state.cost - state.balance)} more to buy the missing boosts.`);
      primary = { label: 'Check again', style: ButtonStyle.Secondary };
    }
  }
  if (note) lines.push('', `-# ${note}`);
  if (error) lines.push('', `⚠️ ${error}`);

  embed.setDescription(lines.join('\n').slice(0, 4000));
  embed.setFooter({ text: 'Buying uses your Titan Shards · the boost goes to every other member' });

  if (primary) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(id(['primary', state.userId, issuedAt, encodeKey(item.key)]))
        .setLabel(primary.label)
        .setStyle(primary.style),
      new ButtonBuilder()
        .setCustomId(id(['cancel', state.userId, issuedAt]))
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Secondary),
    ));
  }
  if (choices.length > 1) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(id(['pick', state.userId, issuedAt]))
        .setPlaceholder('Change the XP boost to give')
        .addOptions(choices.slice(0, 25).map((choice) => ({
          label: choice.name.slice(0, 100),
          value: choice.value,
          default: choice.value === item.key,
        }))),
    ));
  }
  return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

function successEmbed(item, gave, remaining) {
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ XP boost given to everyone')
    .setDescription([
      `You gave **${item.name}** to **${gave}** member${gave === 1 ? '' : 's'}.`,
      'Each member got **×1**.',
      `Left in your inventory: **×${remaining}**.`,
      'They can activate it with `/xpboost item:…`.',
    ].join('\n'));
}

function cancelledEmbed() {
  return new EmbedBuilder()
    .setColor(0x95a5a6)
    .setTitle('Gift cancelled')
    .setDescription('No boosts were given or bought.');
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

async function updatePanel(interaction, payload) {
  try {
    if (interaction.deferred && !interaction.replied) await interaction.editReply(payload);
    else await interaction.update(payload);
  } catch {
    await replyEphemeral(interaction, 'That panel is no longer active. Run `/boostgift` again.');
  }
}

/**
 * Handles the `/boostgift` panel controls: boost picker, primary action
 * (give / buy missing / buy what fits / check again) and cancel.
 */
export async function handleBoostGiftComponent(interaction) {
  if (!interaction?.isButton?.() && !interaction?.isStringSelectMenu?.()) return false;
  const parts = String(interaction.customId || '').split(':');
  if (parts[0] !== PREFIX) return false;

  const [action, userId, issuedAtRaw] = [parts[1], parts[2], Number(parts[3])];
  if (!interaction.guild || !interaction.guildId) {
    await replyEphemeral(interaction, 'This only works inside a server.');
    return true;
  }
  if (String(interaction.user?.id) !== userId) {
    await replyEphemeral(interaction, 'This panel belongs to another member. Run `/boostgift` yourself.');
    return true;
  }
  if (!Number.isFinite(issuedAtRaw) || Date.now() - issuedAtRaw > BOOST_GIFT_TTL_MS) {
    await replyEphemeral(interaction, 'This panel expired. Run `/boostgift` again.');
    return true;
  }

  if (action === 'cancel') {
    await updatePanel(interaction, { embeds: [cancelledEmbed()], components: [] });
    return true;
  }

  if (action === 'pick' && interaction.isStringSelectMenu()) {
    const itemKey = String(interaction.values?.[0] || '');
    const payload = await xpBoostGiftPanelPayload({ guild: interaction.guild, userId, itemKey, issuedAt: issuedAtRaw });
    await updatePanel(interaction, payload);
    return true;
  }

  if (action === 'primary' && interaction.isButton()) {
    const itemKey = decodeKey(parts[4]);
    let state;
    try {
      state = await boostGiftState({ guild: interaction.guild, userId, itemKey });
    } catch (error) {
      await replyEphemeral(interaction, error?.message || 'Could not check your XP boosts.');
      return true;
    }
    if (!state.item) {
      await replyEphemeral(interaction, 'That XP boost is no longer available. Run `/boostgift` again.');
      return true;
    }
    if (state.needed === 0) {
      await replyEphemeral(interaction, 'There are no other members to give the boost to.');
      return true;
    }

    try {
      // Enough owned: give one to every other member in one transaction.
      if (state.missing === 0) {
        const result = giftBoostToMembers({
          guildId: state.guildId,
          fromUser: userId,
          toUsers: state.targetIds,
          itemKey: state.item.key,
        });
        await updatePanel(interaction, {
          embeds: [successEmbed(result.item, result.gave, result.remaining)],
          components: [],
        });
        return true;
      }

      // Not enough shards to buy any yet: just refresh the numbers.
      if (state.affordable < 1) {
        const payload = await xpBoostGiftPanelPayload({ guild: interaction.guild, userId, itemKey, issuedAt: issuedAtRaw });
        await updatePanel(interaction, payload);
        return true;
      }

      // Buy all missing boosts when possible, otherwise as many as fit.
      const bought = state.affordable;
      purchaseCatalogItem({ guildId: state.guildId, userId, itemKey: state.item.key, quantity: bought });
      const next = await boostGiftState({ guild: interaction.guild, userId, itemKey });

      if (next.missing === 0) {
        const result = giftBoostToMembers({
          guildId: next.guildId,
          fromUser: userId,
          toUsers: next.targetIds,
          itemKey: next.item.key,
        });
        await updatePanel(interaction, {
          embeds: [successEmbed(result.item, result.gave, result.remaining)],
          components: [],
        });
        return true;
      }

      const payload = await xpBoostGiftPanelPayload({
        guild: interaction.guild,
        userId,
        itemKey,
        issuedAt: issuedAtRaw,
        note: `Bought **×${bought}** for ${formatShards(bought * state.price)}. You still need **×${next.missing}** more.`,
      });
      await updatePanel(interaction, payload);
    } catch (error) {
      const payload = await xpBoostGiftPanelPayload({
        guild: interaction.guild,
        userId,
        itemKey,
        issuedAt: issuedAtRaw,
        error: error?.message || 'That action could not be completed.',
      }).catch(() => null);
      if (payload) await updatePanel(interaction, payload);
      else await replyEphemeral(interaction, error?.message || 'That action could not be completed.');
    }
    return true;
  }

  await replyEphemeral(interaction, 'That control is not valid.');
  return true;
}
