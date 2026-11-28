import { slash, respond, safeExecute, embed } from './util.js';

const NEW_COMMANDS = [
  {
    name: '/autoresponder',
    description: 'Send an automatic reply when a phrase appears.',
    usage: '/autoresponder add trigger:"..." response:"..." [channel:#...]',
  },
  {
    name: '/autoreacter',
    description: 'React automatically when a phrase appears.',
    usage: '/autoreacter add trigger:"..." emoji:"👍" [channel:#...]',
  },
  {
    name: '/grant',
    description: 'Owner-only: grant Titan Shards, shop items or gear.',
    usage: '/grant shards member:@user amount:1000',
  },
];

export const data = slash('newcommands', 'Show the commands recently added to the bot');

export async function execute(interaction) {
  await safeExecute(
    interaction,
    async () => {
      if (!NEW_COMMANDS.length) {
        await respond(interaction, { content: 'There are no new commands right now.', ephemeral: true });
        return;
      }
      const fields = NEW_COMMANDS.map((command) => ({
        name: command.name,
        value: `${command.description}\n\`${command.usage}\``,
      }));
      await respond(interaction, {
        embeds: [
          embed({
            title: 'New commands',
            description: 'Commands recently added to SyntaxBot.',
            fields,
          }),
        ],
        ephemeral: true,
      });
    },
    'en',
  );
}
