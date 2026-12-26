/**
 * /boostgift — give one XP boost from your inventory to every other member in
 * the server at once. When you lack boosts, the panel shows how many to buy
 * and lets you buy them from the same panel, then continues the gift.
 */
import { slash, respond, respondError, safeExecute } from './util.js';
import { resolveItem } from '../lib/rpg-catalog.js';
import { getInventoryQuantity } from '../lib/rpg-db.js';
import { ownedXpBoostChoices, xpBoostGiftPanelPayload } from '../lib/xp-boost-gift.js';

export const data = slash('boostgift', 'Give an XP boost from your inventory to every member at once')
  .addStringOption((option) => option
    .setName('boost')
    .setDescription('XP boost from your inventory to give (leave empty to pick from a list)')
    .setAutocomplete(true));

export async function autocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  if (!focused || focused.name !== 'boost' || !interaction.guildId) {
    await interaction.respond([]).catch(() => {});
    return;
  }
  const query = String(focused.value || '').toLowerCase();
  const choices = ownedXpBoostChoices(interaction.guildId, interaction.user.id)
    .filter((choice) => !query || choice.name.toLowerCase().includes(query) || choice.value.toLowerCase().includes(query))
    .slice(0, 25);
  await interaction.respond(choices).catch(() => {});
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId || !interaction.guild) {
      await respondError(interaction, 'This command only works inside a server.');
      return;
    }
    const owned = ownedXpBoostChoices(interaction.guildId, interaction.user.id);
    if (!owned.length) {
      await respondError(interaction, 'You do not own any XP boost items. Buy one in `/shop` (Boosts category), then run `/boostgift` again.');
      return;
    }
    const raw = interaction.options.getString('boost');
    let itemKey = null;
    if (raw) {
      const item = resolveItem(raw);
      if (!item || item.type !== 'boost' || item.boostType !== 'xp') {
        await respondError(interaction, 'Pick one of your XP boosts from the list.');
        return;
      }
      if (getInventoryQuantity(interaction.guildId, interaction.user.id, item.key) < 1) {
        await respondError(interaction, `You do not own **${item.name}**.`);
        return;
      }
      itemKey = item.key;
    }
    const payload = await xpBoostGiftPanelPayload({
      guild: interaction.guild,
      userId: interaction.user.id,
      itemKey,
    });
    await respond(interaction, { ...payload, ephemeral: true });
  });
}
