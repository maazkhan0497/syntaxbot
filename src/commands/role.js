import {
  ActionRowBuilder, ChannelType, EmbedBuilder, MessageFlags, PermissionsBitField, StringSelectMenuBuilder,
} from 'discord.js';
import { embed, slash, respond, safeExecute } from './util.js';
import { config } from '../lib/config.js';
import {
  discoverSelfRoles, panelEmbed, panelRow, toggleSelfRole,
} from '../lib/self-roles.js';
import { RARITIES, ROLE_ITEMS, itemName } from '../lib/rpg-catalog.js';
import { getCollectible, hideCollectible, listCollectibles, transferCollectible } from '../lib/rpg-db.js';
import { grantCardRole } from '../lib/rpg-roles.js';

const roleChoices = ROLE_ITEMS.map((entry) => ({
  name: entry.name.slice(0, 100),
  value: entry.key,
}));

const PANEL_ID = 'selfroles:toggle';
const PANEL_WINDOW_MS = 10 * 60_000;
const PANEL_LIMIT = 25;

const builder = slash('role', 'Manage your collectible role cards and this server’s self roles')
  .addSubcommand((sub) =>
    sub
      .setName('panel')
      .setDescription('List every self role in the role channels and toggle them')
      .addChannelOption((option) =>
        option
          .setName('channel')
          .setDescription('Read only this role channel (default: every role channel)')
          .addChannelTypes(ChannelType.GuildText),
      ),
  )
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

function panelComponents(entries, member) {
  if (!entries.length) return [];
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(PANEL_ID)
        .setPlaceholder('Choose a ping to turn on or off')
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(panelRow(entries, member)),
    ),
  ];
}

function panelPayload(guild, state, member, notice = '') {
  const view = panelEmbed({
    guild,
    entries: state.entries,
    channels: state.channels,
    missing: state.missing,
    member,
    truncated: state.truncated,
  });
  if (notice) view.description = `${notice}\n\n${view.description}`;
  return { embeds: [embed(view)], components: panelComponents(state.entries, member) };
}

async function runPanel(interaction) {
  const guild = interaction.guild;
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
    await respond(interaction, {
      embeds: [embed({
        title: '❌ Missing permission',
        description: 'I need **Manage Roles** to read the self roles and hand them out. Grant it in Server Settings → Roles, then run this again.',
        color: config.colors.danger,
      })],
      ephemeral: true,
    });
    return;
  }

  const chosen = interaction.options.getChannel('channel');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const scan = await discoverSelfRoles({
    guild,
    channelIds: chosen ? [chosen.id] : null,
    botHighestPosition: me.roles?.highest?.position ?? 0,
  });
  const state = {
    entries: scan.entries,
    channels: scan.channels,
    missing: scan.missing,
    truncated: scan.entries.length > PANEL_LIMIT,
  };
  let member = await guild.members.fetch(interaction.user.id).catch(() => interaction.member);
  await interaction.editReply(panelPayload(guild, state, member));
  if (!state.entries.length) return;

  // The panel stays usable in this reply for ten minutes: each pick toggles the
  // role and redraws the same card, so no global component route is needed.
  let reply = await interaction.fetchReply().catch(() => null);
  const deadline = Date.now() + PANEL_WINDOW_MS;
  while (reply && Date.now() < deadline) {
    let picked;
    try {
      picked = await reply.awaitMessageComponent({
        filter: (component) => component.user.id === interaction.user.id && component.customId === PANEL_ID,
        time: Math.max(1_000, deadline - Date.now()),
      });
    } catch {
      break;
    }

    const roleId = picked.values?.[0];
    const role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId).catch(() => null);
    let notice = '⚠️ That role no longer exists — run `/role panel` again.';
    if (role) {
      try {
        const result = await toggleSelfRole(member, role);
        notice = result === 'added'
          ? `✅ You will now be pinged for **${role.name}**.`
          : `🔕 **${role.name}** is off again.`;
        member = await guild.members.fetch(interaction.user.id).catch(() => member);
      } catch (error) {
        notice = `❌ ${error.message || 'I could not change that role — check my role position.'}`;
      }
    }

    try {
      await picked.update(panelPayload(guild, state, member, notice));
      reply = picked.message || reply;
    } catch {
      break;
    }
  }
  await interaction.editReply({ components: [] }).catch(() => {});
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'panel') {
      await runPanel(interaction);
      return;
    }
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
