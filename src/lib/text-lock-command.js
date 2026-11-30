/**
 * Shared body of /uwulock, /lisplock and /shakelock.
 *
 * All three are bot-owner-only and differ only in how the member's text is
 * rewritten. Keeping the permission, duration and hierarchy checks here means
 * the three commands cannot drift apart.
 */
import { PermissionFlagsBits } from 'discord.js';
import { isBotOwner } from './owners.js';
import { humanDuration, listLocks, lockMember, lockTargetError, MAX_LOCK_SECONDS } from './uwu-lock.js';
import { respond } from '../commands/util.js';

const STYLES = {
  uwu: {
    command: 'uwulock',
    title: 'UwU locks',
    empty: 'No members are locked into UwU right now.',
    mode: 'into UwU',
    note: 'Their messages will be rewritten in UwU as they type.',
  },
  lisp: {
    command: 'lisplock',
    title: 'Lisp locks',
    empty: 'No members are locked with a lisp right now.',
    mode: 'with a lisp',
    note: 'Their messages will be rewritten with a lisp as they type.',
  },
  shake: {
    command: 'shakelock',
    title: 'Shaky-text locks',
    empty: 'No members are locked into shaky text right now.',
    mode: 'into shaky text',
    note: 'Their messages will be rewritten as shaky text as they type.',
  },
};

function readDuration(interaction) {
  const days = interaction.options.getInteger('days') || 0;
  const hours = interaction.options.getInteger('hours') || 0;
  const minutes = interaction.options.getInteger('minutes') || 0;
  const seconds = interaction.options.getInteger('seconds') || 0;
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

async function listActive(interaction, style) {
  const locks = listLocks(interaction.guildId, Date.now(), style.key);
  if (!locks.length) {
    await respond(interaction, { content: style.empty, ephemeral: true });
    return;
  }
  const lines = locks
    .slice(0, 20)
    .map((lock) => `• <@${lock.user_id}> — **${humanDuration(lock.remaining)}** left (<t:${lock.expires_at}:R>)`);
  await respond(interaction, {
    content: `**${style.title} in this server** (${locks.length})\n${lines.join('\n')}${locks.length > 20 ? '\n…and more.' : ''}`,
    ephemeral: true,
  });
}

export async function runTextLock(interaction, styleKey) {
  const style = { ...STYLES[styleKey], key: styleKey };

  if (!isBotOwner(interaction.user.id)) {
    await respond(interaction, { content: 'This command is restricted to the bot owner.', ephemeral: true });
    return;
  }
  if (!interaction.guildId) {
    await respond(interaction, { content: 'Text locks only work inside a server.', ephemeral: true });
    return;
  }

  const target = interaction.options.getUser('member');
  if (!target) {
    await listActive(interaction, style);
    return;
  }
  if (target.bot) {
    await respond(interaction, { content: 'Bots cannot be locked.', ephemeral: true });
    return;
  }
  const blocked = lockTargetError(interaction.user.id, target.id);
  if (blocked) {
    await respond(interaction, { content: blocked, ephemeral: true });
    return;
  }

  const seconds = readDuration(interaction);
  if (seconds < 1) {
    await respond(interaction, {
      content: `Choose a duration with at least one of \`days\`, \`hours\`, \`minutes\` or \`seconds\`.\nExample: \`/${style.command} member:@user minutes:30\``,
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

  const expiresAt = lockMember(interaction.guildId, target.id, seconds, interaction.user.id, Date.now(), style.key);
  const me = interaction.guild.members.me;
  const canRewrite = Boolean(
    me?.permissions.has(PermissionFlagsBits.ManageWebhooks) && me.permissions.has(PermissionFlagsBits.ManageMessages),
  );
  const note = canRewrite
    ? style.note
    : '⚠️ I need **Manage Webhooks** and **Manage Messages** in this channel before their messages can be rewritten.';

  await respond(interaction, {
    content: `🔒 Locked ${member} ${style.mode} for **${humanDuration(seconds)}** (until <t:${expiresAt}:f>, <t:${expiresAt}:R>).\n${note}\nRelease them any time with \`/unlock\`.`,
  });
}
