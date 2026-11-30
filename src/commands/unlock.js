/**
 * /unlock — bot-owner only. Removes a speech lock from one member, or every
 * lock in the server when no member is given.
 */
import { isBotOwner } from '../lib/owners.js';
import { getLock, humanDuration, lockTargetError, unlockAll, unlockMember } from '../lib/uwu-lock.js';
import { respond, safeExecute, slash } from './util.js';

export const data = slash('unlock', 'Remove a speech lock from a member, or from everyone (bot owner only)')
  .addUserOption((option) => option.setName('member').setDescription('Member to release (omit to clear every lock)'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!isBotOwner(interaction.user.id)) {
      await respond(interaction, { content: 'This command is restricted to the bot owner.', ephemeral: true });
      return;
    }
    if (!interaction.guildId) {
      await respond(interaction, { content: 'Speech locks only exist inside a server.', ephemeral: true });
      return;
    }

    const target = interaction.options.getUser('member');
    if (!target) {
      const cleared = unlockAll(interaction.guildId);
      await respond(interaction, {
        content: cleared
          ? `Released **${cleared}** member${cleared === 1 ? '' : 's'} from speech locks.`
          : 'Nobody is locked right now.',
        ephemeral: true,
      });
      return;
    }

    // Owners can free themselves; only the main owner can free another owner.
    const blocked = lockTargetError(interaction.user.id, target.id);
    if (blocked) {
      await respond(interaction, { content: blocked, ephemeral: true });
      return;
    }

    const lock = getLock(interaction.guildId, target.id);
    if (!lock) {
      await respond(interaction, { content: `${target} is not locked.`, ephemeral: true });
      return;
    }
    const style = { uwu: 'UwU', lisp: 'lisp', shake: 'shaky-text' }[lock.style] || 'speech';
    unlockMember(interaction.guildId, target.id);
    await respond(interaction, {
      content: `🔓 ${target} is free — the ${style} lock is gone (it had **${humanDuration(lock.remaining)}** left).`,
    });
  });
}
