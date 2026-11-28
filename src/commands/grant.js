import { SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { GEAR_KINDS, findCatalogItem, gearOffer } from '../lib/rpg-catalog.js';
import { formatShards } from '../lib/rpg-config.js';
import { creditBalance, grantCatalogItem } from '../lib/rpg-db.js';
import { isBotOwner } from '../lib/owners.js';

const GEAR_CHOICES = Object.values(GEAR_KINDS).map((entry) => ({
  name: entry.label,
  value: entry.key,
}));

const shards = new SlashCommandSubcommandBuilder()
  .setName('shards')
  .setDescription('Give Titan Shards to a member')
  .addUserOption((option) => option.setName('member').setDescription('Member to credit').setRequired(true))
  .addIntegerOption((option) =>
    option
      .setName('amount')
      .setDescription('Titan Shards to add')
      .setRequired(true)
      .setMinValue(1)
      .setMaxValue(1_000_000_000),
  );

const item = new SlashCommandSubcommandBuilder()
  .setName('item')
  .setDescription('Give any shop item to a member')
  .addUserOption((option) => option.setName('member').setDescription('Member who receives the item').setRequired(true))
  .addStringOption((option) =>
    option
      .setName('item')
      .setDescription('Item name or key, e.g. "Gold Rank Card" or cards:gold')
      .setRequired(true)
      .setMaxLength(100),
  )
  .addIntegerOption((option) =>
    option
      .setName('quantity')
      .setDescription('How many to give (stackable items only)')
      .setMinValue(1)
      .setMaxValue(100),
  );

const gear = new SlashCommandSubcommandBuilder()
  .setName('gear')
  .setDescription('Give a piece of equipment to a member')
  .addUserOption((option) => option.setName('member').setDescription('Member who receives the gear').setRequired(true))
  .addStringOption((option) =>
    option
      .setName('kind')
      .setDescription('Equipment type')
      .setRequired(true)
      .addChoices(...GEAR_CHOICES),
  )
  .addIntegerOption((option) =>
    option
      .setName('class')
      .setDescription('Gear class, 1–30')
      .setRequired(true)
      .setMinValue(1)
      .setMaxValue(30),
  );

export const data = slash('grant', 'Bot owners only: grant Shards, items or gear')
  .addSubcommand(shards)
  .addSubcommand(item)
  .addSubcommand(gear);

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!isBotOwner(interaction.user.id)) {
      await respond(interaction, {
        content: 'Only the bot owner can grant economy items.',
        ephemeral: true,
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    const target = interaction.options.getUser('member', true);
    if (!target || target.bot) {
      await respond(interaction, { content: 'Choose a human member to receive this.', ephemeral: true });
      return;
    }

    if (sub === 'shards') {
      const amount = interaction.options.getInteger('amount', true);
      const user = creditBalance(interaction.guildId, target.id, amount, {
        kind: 'owner_grant',
        memo: `owner grant by ${interaction.user.id}`,
      });
      await respond(interaction, {
        content: `Granted ${formatShards(amount)} to <@${target.id}>. Their balance is now ${formatShards(user.balance)}.`,
        allowedMentions: { parse: [] },
        ephemeral: true,
      });
      return;
    }

    if (sub === 'item') {
      const itemQuery = interaction.options.getString('item', true);
      const quantity = interaction.options.getInteger('quantity') || 1;
      const resolved = findCatalogItem(itemQuery);
      if (!resolved) {
        await respond(interaction, {
          content: 'Unknown item. Use the exact name or key from `/shop`.',
          ephemeral: true,
        });
        return;
      }
      const itemKey = resolved.key;
      if ((resolved.type === 'role' || resolved.type === 'ward' || resolved.unique) && quantity !== 1) {
        await respond(interaction, {
          content: `**${resolved.name}** can only be granted one at a time.`,
          ephemeral: true,
        });
        return;
      }
      const result = grantCatalogItem({
        guildId: interaction.guildId,
        userId: target.id,
        itemKey,
        quantity,
      });
      if (result.duplicate) {
        await respond(interaction, {
          content: `<@${target.id}> already owns **${resolved.name}**.`,
          allowedMentions: { parse: [] },
          ephemeral: true,
        });
        return;
      }
      const count = result.quantity > 1 ? ` ×${result.quantity}` : '';
      await respond(interaction, {
        content: `Granted **${resolved.name}**${count} to <@${target.id}>.`,
        allowedMentions: { parse: [] },
        ephemeral: true,
      });
      return;
    }

    const kind = interaction.options.getString('kind', true);
    const cls = interaction.options.getInteger('class', true);
    const offer = gearOffer(kind, cls);
    if (!offer) {
      await respond(interaction, { content: 'Choose a valid equipment type and class from 1 to 30.', ephemeral: true });
      return;
    }
    grantCatalogItem({
      guildId: interaction.guildId,
      userId: target.id,
      itemKey: offer.key,
    });
    await respond(interaction, {
      content: `Granted **${offer.name}** to <@${target.id}>.`,
      allowedMentions: { parse: [] },
      ephemeral: true,
    });
  });
}
