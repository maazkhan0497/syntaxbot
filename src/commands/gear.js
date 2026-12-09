import { slash, respond, safeExecute, respondError } from './util.js';
import { GEAR_KINDS, gearOffer } from '../lib/rpg-catalog.js';
import { RPG } from '../lib/rpg-config.js';
import { mergeGear } from '../lib/rpg-db.js';
import {
  gearView, gearEquip, gearUnequip, gearUpgrade, gearRepair, gearEnhance, gearLoadout, gearSalvage,
} from '../lib/rpg-expansion.js';

const slotChoices = Object.values(GEAR_KINDS).map((kind) => ({ name: kind.label, value: kind.key }));

export const data = slash('gear', 'View, equip, upgrade, enhance and salvage your RPG gear')
  .addSubcommand((sub) => sub
    .setName('view')
    .setDescription('View one equipment slot, or everything you own')
    .addStringOption((option) => option
      .setName('slot')
      .setDescription('Equipment slot (omit for an overview)')
      .addChoices(...slotChoices, { name: 'Everything', value: 'all' })))
  .addSubcommand((sub) => sub
    .setName('equip')
    .setDescription('Equip a gear piece by its ID')
    .addIntegerOption((option) => option.setName('gear_id').setDescription('Gear ID from /gear view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('unequip')
    .setDescription('Unequip the piece in one slot')
    .addStringOption((option) => option.setName('slot').setDescription('Equipment slot').setRequired(true).addChoices(...slotChoices)))
  .addSubcommand((sub) => sub
    .setName('upgrade')
    .setDescription('Raise a gear piece by one class')
    .addIntegerOption((option) => option.setName('gear_id').setDescription('Gear ID from /gear view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('repair')
    .setDescription('Restore a gear piece to full durability')
    .addIntegerOption((option) => option.setName('gear_id').setDescription('Gear ID from /gear view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('enhance')
    .setDescription('Add an enhancement level to a gear piece (max +5)')
    .addIntegerOption((option) => option.setName('gear_id').setDescription('Gear ID from /gear view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub.setName('loadout').setDescription('Show what you have equipped in every slot'))
  .addSubcommand((sub) => sub
    .setName('salvage')
    .setDescription('Break down an unequipped piece for Shards')
    .addIntegerOption((option) => option.setName('gear_id').setDescription('Gear ID from /gear view').setRequired(true).setMinValue(1)))
  .addSubcommand((sub) => sub
    .setName('merge')
    .setDescription(`Merge three matching unequipped pieces into the next class (max ${RPG.maxClass})`)
    .addStringOption((option) => option.setName('kind').setDescription('Equipment slot').setRequired(true).addChoices(...slotChoices)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'view') return gearView(interaction);
    if (sub === 'equip') return gearEquip(interaction);
    if (sub === 'unequip') return gearUnequip(interaction);
    if (sub === 'upgrade') return gearUpgrade(interaction);
    if (sub === 'repair') return gearRepair(interaction);
    if (sub === 'enhance') return gearEnhance(interaction);
    if (sub === 'loadout') return gearLoadout(interaction);
    if (sub === 'salvage') return gearSalvage(interaction);
    if (sub === 'merge') {
      const kind = interaction.options.getString('kind');
      try {
        const result = mergeGear({ guildId: interaction.guildId, userId: interaction.user.id, kind });
        const offer = gearOffer(result.gear.kind, result.gear.class);
        await respond(interaction, {
          content: `✨ Three Class ${result.consumed} pieces became **${offer?.name || `Class ${result.created}`}**.`,
        });
      } catch (error) {
        await respondError(interaction, error.message || 'That merge could not be completed.');
      }
      return;
    }
    await respondError(interaction, 'Unknown gear subcommand.');
  });
}
