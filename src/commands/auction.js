import { slash, safeExecute, respondError } from './util.js';
import { auctionList, auctionCreate, auctionBid, auctionCancel, auctionHistory } from '../lib/rpg-expansion-world.js';

export const data = slash('auction', 'Auction inventory items to other members')
  .addSubcommand((sub) => sub.setName('list').setDescription('List active auctions'))
  .addSubcommand((sub) => sub
    .setName('create')
    .setDescription('List one inventory item for auction')
    .addStringOption((option) => option.setName('item').setDescription('Item key from /inventory').setRequired(true))
    .addIntegerOption((option) => option.setName('price').setDescription('Starting price in Shards').setRequired(true).setMinValue(10)))
  .addSubcommand((sub) => sub
    .setName('bid')
    .setDescription('Bid on an auction')
    .addIntegerOption((option) => option.setName('auction_id').setDescription('Auction ID from /auction list').setRequired(true).setMinValue(1))
    .addIntegerOption((option) => option.setName('amount').setDescription('Your bid in Shards').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('cancel')
    .setDescription('Cancel your auction and take the item back')
    .addIntegerOption((option) => option.setName('auction_id').setDescription('Auction ID from /auction list').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub.setName('history').setDescription('Show your auction history'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    const handlers = { list: auctionList, create: auctionCreate, bid: auctionBid, cancel: auctionCancel, history: auctionHistory };
    const handler = handlers[sub];
    if (!handler) {
      await respondError(interaction, 'Unknown auction subcommand.');
      return;
    }
    await handler(interaction);
  });
}
