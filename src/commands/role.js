import { EmbedBuilder } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { RARITIES, ROLE_ITEMS, itemName } from '../lib/rpg-catalog.js';
import { getCollectible, hideCollectible, listCollectibles, transferCollectible } from '../lib/rpg-db.js';
import { grantCardRole } from '../lib/rpg-roles.js';

const roleChoices = ROLE_ITEMS.map((entry) => ({
  name: entry.name.slice(0, 100),
  value: entry.key,
}));

const builder = slash('role', 'Manage or gift the collectible roles you own')
  .addSubcommand((sub) =>
    sub
      .setName('manage')
      .setDescription('Equip or hide one of your collectible roles')
      .addStringOption((option) =>
        option.setName('role').setDescription('Role card to manage (omit to list your cards)').addChoices(...roleChoices),
      )
      .addStringOption((option) =>
        option
          .setName('action')
          .setDescription('Equip or hide the card')
          .addChoices({ name: 'Equip', value: 'equip' }, { name: 'Hide', value: 'hide' }),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('give')
      .setDescription('Gift an unequipped role card to another member')
      .addStringOption((option) =>
        option.setName('role').setDescription('Role card to give').setRequired(true).addChoices(...roleChoices),
      )
      .addUserOption((option) => option.setName('member').setDescription('Member who receives the role').setRequired(true)),
  );

export const data = builder;

function ownedEmbed(guildId, userId) {
  const rows = listCollectibles(guildId, userId);
  return new EmbedBuilder()
    .setColor(0xc0392b)
    .setTitle('🎭 Your collectible roles')
    .setDescription(
      rows.length
        ? rows
            .map((row) => `${row.equipped ? '✅' : '▫️'} **${itemName(row.item_key)}**${row.role_id ? ` · Discord role <@&${row.role_id}>` : ''}`)
            .join('\n')
        : 'You do not own any role cards. Browse `/shop roles` or try `/roll`.',
    )
    .setFooter({ text: 'Equip a card with /role manage role:<name> · hide it again at any time' });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'give') {
      const itemKey = interaction.options.getString('role');
      const target = interaction.options.getUser('member');
      if (!target || target.bot) {
        await respond(interaction, { content: 'Choose a human member to receive the role.', ephemeral: true });
        return;
      }
      try {
        await transferCollectible(interaction.guildId, interaction.user.id, target.id, itemKey);
        await respond(interaction, {
          embeds: [
            new EmbedBuilder()
              .setColor(0x57f287)
              .setTitle('🎁 Role gifted')
              .setDescription(`You gave **${itemName(itemKey)}** to <@${target.id}>.\nThey can equip it with \`/role manage\`.`),
          ],
          allowedMentions: { parse: [] },
        });
      } catch (error) {
        await respond(interaction, { content: `❌ ${error.message || 'That role could not be gifted.'}`, ephemeral: true });
      }
      return;
    }

    const itemKey = interaction.options.getString('role');
    const action = interaction.options.getString('action') || 'equip';
    if (!itemKey) {
      await respond(interaction, { embeds: [ownedEmbed(interaction.guildId, interaction.user.id)], ephemeral: true });
      return;
    }
    const owned = getCollectible(interaction.guildId, interaction.user.id, itemKey);
    if (!owned) {
      await respond(interaction, { content: 'You do not own that role card.', ephemeral: true });
      return;
    }

    if (action === 'hide') {
      try {
        if (owned.role_id) {
          const discordRole = interaction.guild.roles.cache.get(owned.role_id)
            || await interaction.guild.roles.fetch(owned.role_id).catch(() => null);
          if (discordRole) await interaction.member.roles.remove(discordRole).catch(() => {});
        }
        await hideCollectible(interaction.guildId, interaction.user.id, itemKey);
        await respond(interaction, {
          embeds: [new EmbedBuilder().setColor(0x95a5a6).setTitle('Role hidden').setDescription(`**${itemName(itemKey)}** is no longer displayed.`)],
          ephemeral: true,
        });
      } catch (error) {
        await respond(interaction, { content: `❌ ${error.message}`, ephemeral: true });
      }
      return;
    }

    try {
      const item = ROLE_ITEMS.find((entry) => entry.key === itemKey);
      if (!item) throw new Error('That role card is not available.');
      // Only one collectible role is worn at a time; the shared helper removes
      // the previous Discord role as well as clearing the database flag.
      const discordRole = await grantCardRole(interaction.guild, interaction.member, item);
      await respond(interaction, {
        embeds: [
          new EmbedBuilder()
            .setColor(RARITIES[item.rarity]?.color || 0x57f287)
            .setTitle('🎭 Role equipped')
            .setDescription(`You are now wearing **${item.name}** — <@&${discordRole.id}>.`)
            .setFooter({ text: 'Hide it with /role manage action:Hide' }),
        ],
        ephemeral: true,
      });
    } catch (error) {
      await respond(interaction, {
        content: `❌ ${error.message || 'That role could not be equipped. Check my role position and permissions.'}`,
        ephemeral: true,
      });
    }
  });
}
