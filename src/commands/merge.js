import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { GEAR_KINDS, gearOffer } from '../lib/rpg-catalog.js';
import { RPG } from '../lib/rpg-config.js';
import { mergeGear } from '../lib/rpg-db.js';

const builder = slash('merge', 'Merge three matching unequipped gear pieces into the next class');
for (const kind of Object.keys(GEAR_KINDS)) {
  builder.addSubcommand((sub) =>
    sub.setName(kind).setDescription(`Merge three matching ${GEAR_KINDS[kind].label.toLowerCase()}s (max Class ${RPG.maxClass})`),
  );
}

export const data = builder;

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const kind = interaction.options.getSubcommand();
    try {
      const result = mergeGear({ guildId: interaction.guildId, userId: interaction.user.id, kind });
      const gear = result.gear;
      const offer = gearOffer(gear.kind, gear.class);
      await respond(interaction, {
        embeds: [
          new EmbedBuilder()
            .setColor(0x57f287)
            .setTitle('✨ Merge complete')
            .setDescription(
              [
                `Three Class ${result.consumed} pieces became **${offer?.name || `Class ${result.created}`}**.`,
                `**Effect:** ${offer?.effect || 'Not provided'}`,
                `**Durability:** ${gear.durability}/100`,
                `**Equipped:** ${gear.equipped ? 'yes' : 'no'}`,
              ].join('\n'),
            )
            .setFooter({ text: `Class ${result.created} of ${RPG.maxClass} · merge again with three more matching pieces` }),
        ],
        ephemeral: true,
      });
    } catch (error) {
      await respond(interaction, { content: `❌ ${error.message || 'That merge could not be completed.'}`, ephemeral: true });
    }
  });
}
