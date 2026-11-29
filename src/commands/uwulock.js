/**
 * /uwulock — bot-owner only. Forces one member to speak in UwU for a chosen
 * number of days/hours/minutes/seconds; their messages are rewritten with the
 * member's own name and avatar. Run it without a member to see active locks.
 */
import { PermissionFlagsBits } from 'discord.js';
import { isBotOwner } from '../lib/owners.js';
import { humanDuration, listLocks, lockMember, MAX_LOCK_SECONDS } from '../lib/uwu-lock.js';
import { respond, safeExecute, slash } from './util.js';

export const data = slash('uwulock', 'Lock a member into UwU speech for a set time (bot owner only)')
  .addUserOption((option) => option.setName('member').setDescription('Member to lock (omit to list active locks)'))
  .addIntegerOption((option) => option.setName('days').setDescription('Days').setMinValue(0).setMaxValue(365))
  .addIntegerOption((option) => option.setName('hours').setDescription('Hours').setMinValue(0).setMaxValue(720))
  .addIntegerOption((option) => option.setName('minutes').setDescription('Minutes').setMinValue(0).setMaxValue(1440))
  .addIntegerOption((option) => option.setName('seconds').setDescription('Seconds').setMinValue(0).setMaxValue(86400));

function readDuration(interaction) {
  const days = interaction.options.getInteger('days') || 0;
  const hours = interaction.options.getInteger('hours') || 0;
  const minutes = interaction.options.getInteger('minutes') || 0;
  const seconds = interaction.options.getInteger('seconds') || 0;
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

async function listActive(interaction) {
  const locks = listLocks(interaction.guildId);
  if (!locks.length) {
    await respond(interaction, { content: 'No members are locked into UwU right now.', ephemeral: true });
    return;
  }
  const lines = locks
    .slice(0, 20)
    .map((lock) => `• <@${lock.user_id}> — **${humanDuration(lock.remaining)}** left (<t:${lock.expires_at}:R>)`);
  await respond(interaction, {
    content: `**UwU locks in this server** (${locks.length})\n${lines.join('\n')}${locks.length > 20 ? '\n…and more.' : ''}`,
    ephemeral: true,
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    // Enforced again here so the command stays owner-only even if the
    // dashboard's owner-only list is edited.
    if (!isBotOwner(interaction.user.id)) {
      await respond(interaction, { content: 'This command is restricted to the bot owner.', ephemeral: true });
      return;
    }
    if (!interaction.guildId) {
      await respond(interaction, { content: 'UwU locks only work inside a server.', ephemeral: true });
      return;
    }

    const target = interaction.options.getUser('member');
    if (!target) {
      await listActive(interaction);
      return;
    }
    if (target.bot) {
      await respond(interaction, { content: 'Bots cannot be locked into UwU.', ephemeral: true });
      return;
    }
    if (target.id === interaction.user.id) {
      await respond(interaction, { content: 'You are the one handing out the lock — pick another member.', ephemeral: true });
      return;
    }
    if (isBotOwner(target.id)) {
      await respond(interaction, { content: 'That member is a bot owner, so the lock would not apply.', ephemeral: true });
      return;
    }

    const seconds = readDuration(interaction);
    if (seconds < 1) {
      await respond(interaction, {
        content: 'Choose a duration with at least one of `days`, `hours`, `minutes` or `seconds`.\nExample: `/uwulock member:@user minutes:30`',
        ephemeral: true,
      });
      return;
    }
    if (seconds > MAX_LOCK_SECONDS) {
      await respond(interaction, { content: 'That is longer than the one-year maximum lock.', ephemeral: true });
      return;
    }

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      await respond(interaction, { content: 'That user is not a member of this server.', ephemeral: true });
      return;
    }

    const expiresAt = lockMember(interaction.guildId, target.id, seconds, interaction.user.id);
    const me = interaction.guild.members.me;
    const canRewrite = Boolean(
      me?.permissions.has(PermissionFlagsBits.ManageWebhooks) && me.permissions.has(PermissionFlagsBits.ManageMessages),
    );
    const note = canRewrite
      ? 'Their messages will be rewritten in UwU as they type.'
      : '⚠️ I need **Manage Webhooks** and **Manage Messages** in this channel before their messages can be rewritten.';

    await respond(interaction, {
      content: `🔒 Locked ${member} into UwU for **${humanDuration(seconds)}** (until <t:${expiresAt}:f>, <t:${expiresAt}:R>).\n${note}\nRelease them any time with \`/unlock\`.`,
    });
  });
}
