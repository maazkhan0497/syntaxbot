import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';

export const BUTTON_ROLE_GUILD_ID = '1543588285841022976';
export const BUTTON_ROLE_CHANNEL_ID = '1586362636822384671';

export const BUTTON_ROLE_GROUPS = {
  pings: {
    title: '🔔 Ping Notifications',
    description: 'Choose any notifications you want. Click a role again to turn it off.',
    mode: 'multi',
    roleIds: [
      '1586362611514085428', // 📢┃Announcements Ping
      '1586362613040947231', // 🎉┃Giveaways Ping
      '1586362614139850792', // 🍎┃Fruit Stock Ping
      '1586362615196811284', // 🔄┃Trading Ping
      '1586362616207511703', // 🔥┃Raids Ping
      '1586362617209954445', // 🌊┃Sea Events Ping
      '1586362618128371763', // 🦖┃Prehistoric Ping
      '1586362622003908658', // 🧬┃Trials Ping
      '1586362623086301359', // 🏰┃Dungeons Ping
      '1586362624495583434', // ⚔️┃PvP & Events Ping
      '1586362625548353701', // ⚓┃Crew Ping
    ],
  },
  sea: {
    title: '🌊 Choose Your Sea',
    description: 'Choose one sea. Selecting another replaces your current sea role.',
    mode: 'single',
    roleIds: [
      '1586362627779723354', // 🌊┃First Sea
      '1586362628777713768', // 🌴┃Second Sea
      '1586362629734146099', // 🔥┃Third Sea
    ],
  },
  device: {
    title: '🎮 Choose Your Device',
    description: 'Choose one device. Selecting another replaces your current device role.',
    mode: 'single',
    roleIds: [
      '1586362630778392686', // 💻┃PC
      '1586362631776899126', // 📱┃Mobile
      '1586362633395900496', // 🎮┃Console
    ],
  },
  crew: {
    title: '⚓ Crew Role',
    description: 'Toggle the existing crew role on or off.',
    mode: 'multi',
    roleIds: ['1586390255114788904'], // ⚓┃Crew
  },
};

export const BUTTON_ROLE_PREFIX = 'selfrole';

export function buttonRoleEmbed(groupKey, guild) {
  const group = BUTTON_ROLE_GROUPS[groupKey];
  if (!group) return null;
  return new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle(group.title)
    .setDescription(group.description)
    .setFooter({ text: guild?.name || 'Server roles' });
}

export function buttonRoleRows(groupKey, roles) {
  const group = BUTTON_ROLE_GROUPS[groupKey];
  if (!group) return [];
  const buttons = group.roleIds
    .map((id) => roles.get(id))
    .filter(Boolean)
    .map((role) => new ButtonBuilder()
      .setCustomId(`${BUTTON_ROLE_PREFIX}:${groupKey}:${role.id}`)
      .setLabel(role.name.slice(0, 80))
      .setStyle(ButtonStyle.Secondary));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    const row = new ActionRowBuilder();
    for (let j = i; j < Math.min(i + 5, buttons.length); j += 1) row.addComponents(buttons[j]);
    rows.push(row);
  }
  return rows;
}

/** Handle persistent self-role buttons posted in the configured role panels. */
export async function handleButtonRoleComponent(interaction) {
  if (!interaction.isButton?.() || !interaction.customId?.startsWith(`${BUTTON_ROLE_PREFIX}:`)) return false;
  const [, groupKey, roleId] = interaction.customId.split(':');
  const group = BUTTON_ROLE_GROUPS[groupKey];
  if (!group?.roleIds.includes(roleId) || interaction.guildId !== BUTTON_ROLE_GUILD_ID || !interaction.guild) {
    await interaction.reply({ content: '❌ This role button is no longer available.', ephemeral: true });
    return true;
  }

  const role = interaction.guild.roles.cache.get(roleId)
    || await interaction.guild.roles.fetch(roleId).catch(() => null);
  const botMember = interaction.guild.members.me
    || await interaction.guild.members.fetchMe().catch(() => null);
  if (!role || role.managed || !botMember || role.position >= botMember.roles.highest.position) {
    await interaction.reply({ content: '❌ I cannot manage that role yet. Ask a server admin to move my highest role above it.', ephemeral: true });
    return true;
  }

  try {
    const member = await interaction.guild.members.fetch(interaction.user.id);
    const hasRole = member.roles.cache.has(roleId);
    if (hasRole) {
      await member.roles.remove(role, 'Self-role button toggled off');
      await interaction.reply({ content: `❌ Removed <@&${roleId}>`, ephemeral: true, allowedMentions: { parse: [] } });
      return true;
    }

    if (group.mode === 'single') {
      const previous = group.roleIds.filter((id) => id !== roleId && member.roles.cache.has(id));
      if (previous.length) await member.roles.remove(previous, 'Member selected another role in a single-select panel');
    }
    await member.roles.add(role, 'Self-role button toggled on');
    await interaction.reply({ content: `✅ Added <@&${roleId}>`, ephemeral: true, allowedMentions: { parse: [] } });
  } catch (error) {
    await interaction.reply({ content: `❌ I could not update that role: ${error.message || 'check my role permissions'}`, ephemeral: true });
  }
  return true;
}
