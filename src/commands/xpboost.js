import { PermissionsBitField } from 'discord.js';
import { slash, respond, respondError, safeExecute, embed } from './util.js';
import { getXPSettings, setXPBoost, XP_ICON_NAMES } from '../lib/xp.js';
import { xpIconAttachment, xpIconColor } from '../lib/xp-ui.js';
import { resolveItem } from '../lib/rpg-catalog.js';
import { getInventoryQuantity, consumeInventoryItem, setActiveBoost, listInventory } from '../lib/rpg-db.js';

export const data = slash('xpboost', 'View or set a temporary server XP multiplier, or activate a personal boost item')
  .addNumberOption((o) => o.setName('multiplier').setDescription('Multiplier from 1.1× to 5×').setMinValue(1.1).setMaxValue(5))
  .addIntegerOption((o) => o.setName('minutes').setDescription('Boost duration').setMinValue(1).setMaxValue(10080))
  .addStringOption((o) => o
    .setName('item')
    .setDescription('Personal boost item from your inventory')
    .setAutocomplete(true));

/** Every boost item the member owns, as autocomplete choices. */
function ownedBoostChoices(guildId, userId) {
  return listInventory(guildId, userId)
    .map((row) => ({ row, item: resolveItem(row.item_key) }))
    .filter(({ item }) => item?.type === 'boost')
    .map(({ row, item }) => ({
      name: `${item.name} ×${row.quantity}`.slice(0, 100),
      value: row.item_key,
    }));
}

export async function autocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'item' || !interaction.guildId) {
    await interaction.respond([]).catch(() => {});
    return;
  }
  const query = String(focused.value || '').toLowerCase();
  const choices = ownedBoostChoices(interaction.guildId, interaction.user.id)
    .filter((choice) => !query || choice.name.toLowerCase().includes(query) || choice.value.toLowerCase().includes(query))
    .slice(0, 25);
  await interaction.respond(choices).catch(() => {});
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const itemKey = interaction.options.getString('item');
    if (itemKey) {
      const item = resolveItem(itemKey);
      if (!item || item.type !== 'boost') {
        await respondError(interaction, 'That is not a boost item.');
        return;
      }
      const guildId = interaction.guildId;
      const userId = interaction.user.id;
      if (getInventoryQuantity(guildId, userId, item.key) < 1) {
        await respondError(interaction, `You do not own **${item.name}**. Buy it in \`/shop\` first.`);
        return;
      }
      const consumed = consumeInventoryItem(guildId, userId, item.key, 1);
      if (!consumed) {
        await respondError(interaction, 'Could not consume that item. Try again.');
        return;
      }
      const multiplier = 1 + (Number(item.percent) || 0) / 100;
      const until = setActiveBoost(guildId, userId, item.boostType === 'xp' ? 'xp' : 'gold', multiplier, Number(item.seconds) || 0);
      await respond(interaction, {
        content: `Activated **${item.name}**. ${item.boostType === 'xp' ? 'XP' : 'Shard'} boost of **+${item.percent}%** is active until <t:${until}:R>.`,
        ephemeral: true,
      });
      return;
    }

    const multiplier = interaction.options.getNumber('multiplier');
    const minutes = interaction.options.getInteger('minutes');
    if ((multiplier === null) !== (minutes === null)) {
      await respond(interaction, { content: 'Set both `multiplier` and `minutes`, leave both blank to view, or use `item:` to activate a personal boost.', ephemeral: true }); return;
    }
    if (multiplier !== null) {
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
        await respond(interaction, { content: 'You need Manage Server permission to start a server XP boost.', ephemeral: true }); return;
      }
      const settings = setXPBoost(interaction.guildId, multiplier, minutes);
      await respond(interaction, { content: `Started a **${multiplier}× XP boost** for ${minutes} minutes, until <t:${settings.boost_until}:R>.` });
      return;
    }
    const settings = getXPSettings(interaction.guildId);
    const icon = xpIconAttachment(settings.icon_type);
    const active = settings.boost_until > Math.floor(Date.now() / 1000);
    const owned = ownedBoostChoices(interaction.guildId, interaction.user.id);
    const ownedField = {
      name: 'Your boost items',
      value: owned.length
        ? owned.slice(0, 20).map((choice) => `• **${choice.name}** — \`/xpboost item:${choice.value}\``).join('\n')
        : 'You have no boost items. Buy one in `/shop` boosts or craft one with `/craft`.',
    };
    await respond(interaction, { embeds: [embed({
      title: 'Server XP boost',
      description: active
        ? `**${settings.boost_multiplier}× XP** is active until <t:${settings.boost_until}:R>.`
        : 'No temporary XP boost is active. A server manager can start one with `/xpboost multiplier:2 minutes:60`.',
      color: xpIconColor(settings.icon_type),
      author: XP_ICON_NAMES[settings.icon_type],
      fields: [ownedField],
      thumbnail: icon ? 'attachment://xp-icon.png' : null })], files: icon ? [icon] : [] });
  });
}
