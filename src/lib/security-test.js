/**
 * Hidden test command for the original bot owner.
 *
 * Type `sectest` (or `.sectest`) in a server where the bot is present.
 * The bot sends one test alert DM to the original bot owner with the same
 * four buttons as real protective alerts. Nothing in the server changes;
 * each button only shows a short result in the DM.
 *
 * Only the original bot owner (the first BOT_OWNER_IDS account) can use it.
 * Non-owners get no reply and the message falls through to normal handling,
 * so the command stays hidden.
 */
import { originalOwnerId, requestOwnerDecision, isRequestPending } from './security-approval.js';
import { enforceMessageCommandChannel } from './command-channel.js';

const COMMAND_PATTERN = /^[.,?!]?sectest(?:\s+\S+)?$/i;

export async function handleSecurityTestCommand(message) {
  if (!message?.guild || message.author?.bot || message.system) return false;
  if (!COMMAND_PATTERN.test(String(message.content || '').trim())) return false;
  if (message.author.id !== originalOwnerId()) return false;
  if (!(await enforceMessageCommandChannel(message))) return true;

  if (isRequestPending(message.guild.id, 'test')) {
    await message.reply({
      content: 'A test owner alert is already waiting in your DMs. Answer or close it first.',
      allowedMentions: { parse: [] },
    }).catch(() => {});
    return true;
  }

  const requestId = await requestOwnerDecision(message.client, {
    guild: message.guild,
    kind: 'test',
    key: '',
    title: 'Test alert',
    description: 'This is a test of the owner alert DM.\n\nPress any button to see how it works. **Nothing in this server will change.**',
    fields: [{ name: 'Mode', value: 'Test only · no real action' }],
    targets: [],
    onDecision: async (action) => {
      if (action === 'allow') return 'Let it happen — no action taken. (Test only.)';
      if (action === 'kick') return 'Kick — would kick the target. (Test only: nothing was kicked.)';
      if (action === 'ban') return 'Ban — would ban the target. (Test only: nothing was banned.)';
      if (action === 'decline') return 'Decline — would undo the event. (Test only: nothing was changed.)';
      return 'No answer in time — no action taken. (Test only.)';
    },
  });

  await message.delete().catch(() => {});
  if (!requestId) {
    await message.channel.send({
      content: 'Could not DM the original bot owner. No test alert was sent.',
      allowedMentions: { parse: [] },
    }).catch(() => {});
  }
  return true;
}
