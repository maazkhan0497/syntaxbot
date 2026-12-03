import { ChannelType, PermissionsBitField } from 'discord.js';
import { logger } from './logger.js';
import { isBotOwner } from './owners.js';
import { enforceMessageCommandChannel } from './command-channel.js';

const log = logger.child('channel-lock');
const FLAGS = PermissionsBitField.Flags;

function reply(message, content) {
  return message.reply({ content, allowedMentions: { parse: [] } }).catch(() => {});
}

function canLock(member) {
  return Boolean(member?.permissions?.has?.(FLAGS.ManageChannels));
}

/** Handles the bare `lock` / `unlock` triggers. Returns true when it owns the message. */
export async function handleLockMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const match = /^(lock|unlock)(?:\s+([\\s\\S]*))?$/i.exec(message.content.trim());
  if (!match) return false;

  const command = match[1].toLowerCase();
  const rest = String(match[2] || '').trim();

  // Ordinary chat must not be hijacked: without Manage Channels this only
  // answers a staff member typing the bare command for the usage line.
  if (!canLock(message.member) && rest) return false;
  if (!canLock(message.member)) {
    // Still let the bare command be typed for help, but only by staff-ish users.
    // Non-staff get no reply at all.
    return false;
  }

  if (!(await enforceMessageCommandChannel(message))) return true;

  // Optional channel mention; defaults to the current channel.
  const mention = /^<#(\d+)>/.exec(rest);
  let channel = message.channel;
  if (mention) {
    const found = message.guild.channels.cache.get(mention[1]);
    if (found) channel = found;
  }

  if (!channel?.permissionOverwrites?.edit) {
    await reply(message, 'That channel cannot be locked.');
    return true;
  }

  const me = message.guild.members.me;
  if (!me?.permissions?.has?.(FLAGS.ManageChannels)) {
    await reply(message, 'I need the **Manage Channels** permission to lock or unlock a channel.');
    return true;
  }

  const everyone = message.guild.roles.everyone;
  const reason = `Locked by ${message.author.tag}`;
  try {
    if (command === 'unlock') {
      await channel.permissionOverwrites.edit(everyone, { SendMessages: null }, { reason });
      await reply(message, `🔓 ${channel} is open for messages again.`);
    } else {
      await channel.permissionOverwrites.edit(everyone, { SendMessages: false }, { reason });
      await reply(message, `🔒 ${channel} is now locked — members cannot send messages.`);
    }
  } catch (error) {
    log.error(`${command} failed for ${channel.id}`, error);
    await reply(message, `Could not ${command}: ${error.message || 'Discord rejected the change.'}`);
  }
  return true;
}
