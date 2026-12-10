import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { CARD_ITEMS, ROLE_ITEMS, itemName, resolveItem } from '../lib/rpg-catalog.js';
import { RPG, formatShards } from '../lib/rpg-config.js';
import {
  getGear,
  giveInventoryItem,
  transferBalance,
  transferCollectible,
  transferGear,
} from '../lib/rpg-db.js';

const TTL = 15 * 60 * 1000;
// Discord allows 25 choices per option; keep the most valuable ones.
const choices = [...ROLE_ITEMS, ...CARD_ITEMS]
  .sort((a, b) => (b.price || 0) - (a.price || 0))
  .slice(0, 25)
  .map((entry) => ({ name: entry.name.slice(0, 100), value: entry.key }));

export const data = slash('give', 'Give Titan Shards, cards or gear to another member')
  .addUserOption((option) => option.setName('member').setDescription('Member who receives the gift').setRequired(true))
  .addIntegerOption((option) =>
    option.setName('amount').setDescription('Titan Shards to give').setMinValue(1).setMaxValue(1_000_000_000),
  )
  .addStringOption((option) =>
    option.setName('item').setDescription('Role card or rank card to give').addChoices(...choices),
  )
  .addIntegerOption((option) =>
    option.setName('gear_id').setDescription('ID of an unequipped gear piece to give (see /inventory)').setMinValue(1),
  );

function encode({ targetId, amount, itemKey, gearId }) {
  return Buffer.from([targetId, amount || '', itemKey || '', gearId || ''].join('|'), 'utf8').toString('base64url');
}

function decode(value) {
  try {
    const [t, a, i, g] = Buffer.from(String(value), 'base64url').toString('utf8').split('|');
    if (!t) return null;
    return { t, a: Number(a) || null, i: i || null, g: Number(g) || null };
  } catch {
    return null;
  }
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const target = interaction.options.getUser('member');
    const amount = interaction.options.getInteger('amount');
    const itemKey = interaction.options.getString('item');
    const gearId = interaction.options.getInteger('gear_id');
    if (!target || target.bot) {
      await respond(interaction, { content: 'Choose a human member to receive the gift.', ephemeral: true });
      return;
    }
    if (target.id === interaction.user.id) {
      await respond(interaction, { content: 'You cannot give something to yourself.', ephemeral: true });
      return;
    }
    if (!amount && !itemKey && !gearId) {
      await respond(interaction, {
        content: `Provide an amount of ${RPG.currency.emoji} Titan Shards, an item or a gear ID.`,
        ephemeral: true,
      });
      return;
    }
    if ((amount ? 1 : 0) + (itemKey ? 1 : 0) + (gearId ? 1 : 0) > 1) {
      await respond(interaction, { content: 'Give one thing per command: Shards, an item or a gear piece.', ephemeral: true });
      return;
    }

    let description;
    if (amount) {
      description = `Give ${formatShards(amount)} to <@${target.id}>?`;
    } else if (itemKey) {
      const item = resolveItem(itemKey);
      if (!item) {
        await respond(interaction, { content: 'Unknown item.', ephemeral: true });
        return;
      }
      description = `Give **${item.name}** to <@${target.id}>?`;
    } else {
      const gear = getGear(interaction.guildId, interaction.user.id, gearId);
      if (!gear) {
        await respond(interaction, { content: 'You do not own that gear ID.', ephemeral: true });
        return;
      }
      description = `Give your **${gear.kind} (Class ${gear.class}, ID ${gear.id})** to <@${target.id}>?`;
    }

    const body = encode({ targetId: target.id, amount, itemKey, gearId });
    const issuedAt = Date.now();
    await respond(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(0xfee75c)
          .setTitle('Confirm gift')
          .setDescription(`${description}\n\n-# The transfer is immediate once confirmed.`),
      ],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`give:confirm:${interaction.user.id}:${issuedAt}:${body}`)
            .setLabel('Confirm gift')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`give:cancel:${interaction.user.id}:${issuedAt}`)
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Secondary),
        ),
      ],
      allowedMentions: { parse: [] },
    });
  });
}

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) return interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    return interaction.reply({ content, flags: MessageFlags.Ephemeral });
  } catch {
    return null;
  }
}

export async function handleGiveComponent(interaction) {
  if (!interaction?.isButton?.() || !interaction.customId?.startsWith('give:')) return false;
  const [prefix, action, userId, issuedAtRaw, bodyRaw] = interaction.customId.split(':');
  if (prefix !== 'give') return false;
  if (userId !== interaction.user?.id) {
    await replyEphemeral(interaction, 'This confirmation belongs to another member.');
    return true;
  }
  if (!Number.isFinite(Number(issuedAtRaw)) || Date.now() - Number(issuedAtRaw) > TTL) {
    await replyEphemeral(interaction, 'This confirmation expired. Run `/give` again.');
    return true;
  }
  if (action === 'cancel') {
    await interaction.update({
      embeds: [new EmbedBuilder().setColor(0x95a5a6).setTitle('Gift cancelled').setDescription('Nothing was transferred.')],
      components: [],
    }).catch(() => {});
    return true;
  }
  if (action !== 'confirm') {
    await replyEphemeral(interaction, 'That control is not valid.');
    return true;
  }
  const body = decode(bodyRaw);
  if (!body?.t) {
    await replyEphemeral(interaction, 'This confirmation is malformed. Run `/give` again.');
    return true;
  }
  try {
    let summary;
    if (body.a) {
      const result = await transferBalance({
        guildId: interaction.guildId,
        fromUser: interaction.user.id,
        toUser: body.t,
        amount: body.a,
      });
      summary = `Sent ${formatShards(body.a)} to <@${body.t}>. Your balance is ${formatShards(result.from.balance)}.`;
    } else if (body.i) {
      const item = resolveItem(body.i);
      if (item?.type === 'role') {
        await transferCollectible(interaction.guildId, interaction.user.id, body.t, body.i);
      } else {
        await giveInventoryItem(interaction.guildId, interaction.user.id, body.t, body.i, 1);
      }
      summary = `Gave **${itemName(body.i)}** to <@${body.t}>.`;
    } else {
      const gear = await transferGear(interaction.guildId, interaction.user.id, body.t, body.g);
      summary = `Gave your ${gear.kind} (Class ${gear.class}) to <@${body.t}>.`;
    }
    await interaction.update({
      embeds: [new EmbedBuilder().setColor(0x57f287).setTitle('✅ Gift sent').setDescription(summary)],
      components: [],
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    await replyEphemeral(interaction, `❌ ${error.message || 'That gift could not be completed.'}`);
  }
  return true;
}
