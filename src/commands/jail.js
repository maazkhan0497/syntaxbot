/**
 * /jail — strip a member's roles and lock them to #jail, or give the roles
 * back. Same records and setup as the bare `jail` / `unjail` triggers.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { jailMember, listJailed, unjailMember } from '../lib/jail.js';
import { isBotOwner } from '../lib/owners.js';

function canJail(member) {
  return Boolean(member?.permissions?.has?.('ModerateMembers') || member?.permissions?.has?.('ManageRoles'));
}

export const data = slash('jail', 'Jail a member or give their roles back')
  .addSubcommand((s) => s.setName('list').setDescription('Members currently jailed in this server'))
  .addSubcommand((s) => s.setName('add').setDescription('Jail a member')
    .addUserOption((o) => o.setName('member').setDescription('Member to jail').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Why they are being jailed').setMaxLength(500)))
  .addSubcommand((s) => s.setName('remove').setDescription('Release a jailed member')
    .addUserOption((o) => o.setName('member').setDescription('Member to release').setRequired(true)));

async function list(interaction) {
  const rows = listJailed(interaction.guildId);
  if (!rows.length) {
    await respond(interaction, { content: 'Nobody is jailed in this server.', ephemeral: true });
    return;
  }
  const lines = rows.slice(0, 40).map((row) => {
    const since = row.jailed_at ? `<t:${row.jailed_at}:R>` : 'unknown';
    return `<@${row.user_id}> — jailed ${since}${row.reason ? ` · ${row.reason}` : ''}`;
  });
  await respond(interaction, {
    embeds: [embed({
      title: `Jailed members (${rows.length})`,
      description: lines.join('\n').slice(0, 4000),
      footer: 'Release with /jail remove',
    })],
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function add(interaction) {
  if (!canJail(interaction.member) && !isBotOwner(interaction.user.id)) {
    await respond(interaction, { content: 'You need Moderate Members or Manage Roles to jail members.', ephemeral: true });
    return;
  }
  const user = interaction.options.getUser('member', true);
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'I could not find that member in this server.', ephemeral: true });
    return;
  }
  if (member.id === interaction.user.id && member.id !== interaction.guild.ownerId && !isBotOwner(interaction.user.id)) {
    await respond(interaction, { content: 'You cannot jail yourself.', ephemeral: true });
    return;
  }
  try {
    const result = await jailMember(interaction.guild, member, {
      moderatorId: interaction.user.id,
      reason: interaction.options.getString('reason')?.trim() || 'No reason provided',
    });
    await respond(interaction, {
      content: result.already
        ? `${member} is already jailed.`
        : `🔒 Jailed ${member} in ${result.channel} — **${result.removed}** role(s) saved.`,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    await respond(interaction, { content: `Could not jail that member: ${error.message}`, ephemeral: true });
  }
}

async function remove(interaction) {
  if (!canJail(interaction.member) && !isBotOwner(interaction.user.id)) {
    await respond(interaction, { content: 'You need Moderate Members or Manage Roles to release members.', ephemeral: true });
    return;
  }
  const user = interaction.options.getUser('member', true);
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'I could not find that member in this server.', ephemeral: true });
    return;
  }
  try {
    const result = await unjailMember(interaction.guild, member, { moderatorId: interaction.user.id });
    if (result.notJailed) {
      await respond(interaction, { content: `${member} is not jailed.`, ephemeral: true });
      return;
    }
    await respond(interaction, {
      content: `🔓 Released ${member} — **${result.restored}** role(s) restored${result.missing ? `, ${result.missing} could not be restored` : ''}.`,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    await respond(interaction, { content: `Could not release that member: ${error.message}`, ephemeral: true });
  }
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') return list(interaction);
    if (sub === 'add') return add(interaction);
    return remove(interaction);
  });
}
