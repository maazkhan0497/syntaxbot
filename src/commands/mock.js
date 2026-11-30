/**
 * /mock — repeats text, or a member's most recent message in this channel, in
 * the classic alternating-case mocking voice. Mentions, links and code are
 * preserved by the transform.
 */
import { mockify } from '../lib/text-effects.js';
import { respond, respondError, safeExecute, slash } from './util.js';

export const data = slash('mock', 'Repeat text or a member’s last message in mocking case')
  .addStringOption((option) => option
    .setName('text')
    .setDescription('Text to mock')
    .setMaxLength(500))
  .addUserOption((option) => option
    .setName('member')
    .setDescription('Mock this member’s most recent message in the channel'));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Mocking only works inside a server.');
      return;
    }

    const text = interaction.options.getString('text')?.trim();
    const member = interaction.options.getUser('member');
    if (text && member) {
      await respondError(interaction, 'Choose text or a member, not both.');
      return;
    }

    let source = text;
    if (!source && member) {
      const messages = await interaction.channel?.messages?.fetch?.({ limit: 50 }).catch(() => null);
      const recent = messages?.find?.((message) => message.author?.id === member.id && message.content?.trim());
      if (recent) source = recent.content;
    }

    if (!source) {
      await respondError(interaction, 'Provide text, or a member who has spoken in this channel recently.');
      return;
    }

    await respond(interaction, { content: mockify(source), allowedMentions: { parse: [] } });
  });
}
