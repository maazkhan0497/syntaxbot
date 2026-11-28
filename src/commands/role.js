import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { RARITIES, ROLE_ITEMS, itemName } from '../lib/rpg-catalog.js';
import { equipCollectible, getCardRole, getCollectible, hideCollectible, listCollectibles, saveCardRole, setCollectibleRoleId, transferCollectible } from '../lib/rpg-db.js';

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

async function resolveDiscordRole(guild, item) {
  // Only a role recorded by this feature is ever assigned. Name matching alone
  // could hand a member an unrelated staff/admin role with the same name.
  const linked = getCardRole(guild.id, item.key);
  if (linked) {
    const existing = guild.roles.cache.get(linked.role_id)
      || await guild.roles.fetch(linked.role_id).catch(() => null);
    if (existing && !existing.managed && existing.id !== guild.id) {
      const me = guild.members.me;
      if (me?.roles?.highest && existing.position >= me.roles.highest.position) {
        throw new Error('My bot role must be above that collectible role to assign it.');
      }
      return existing;
    }
  }

  const me = guild.members.me;
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
    throw new Error('I need the **Manage Roles** permission to create and assign collectible roles.');
  }
  const discordRole = await guild.roles.create({
    name: item.name,
    color: item.roleColor,
    permissions: [],
    mentionable: false,
    reason: `Titan Shards collectible role: ${item.name}`,
  });
  saveCardRole(guild.id, item.key, discordRole.id);
  if (me?.roles?.highest && discordRole.position >= me.roles.highest.position) {
    throw new Error('My bot role must be above that collectible role to assign it.');
  }
  return discordRole;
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
      // Only one collectible role is worn at a time. Remove the previous
      // Discord role as well as clearing the database flag, otherwise roles
      // accumulate on the member every time they equip a different card.
      const previous = listCollectibles(interaction.guildId, interaction.user.id)
        .find((row) => row.equipped && row.item_key !== itemKey);
      if (previous?.role_id) {
        const previousRole = interaction.guild.roles.cache.get(previous.role_id)
          || await interaction.guild.roles.fetch(previous.role_id).catch(() => null);
        if (previousRole) await interaction.member.roles.remove(previousRole).catch(() => {});
      }
      const discordRole = await resolveDiscordRole(interaction.guild, item);
      await interaction.member.roles.add(discordRole, `Equipped collectible role: ${item.name}`);
      await equipCollectible(interaction.guildId, interaction.user.id, itemKey, discordRole.id);
      await setCollectibleRoleId(interaction.guildId, interaction.user.id, itemKey, discordRole.id);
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
