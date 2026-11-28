import { ChannelType, SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, safeExecute, canManageGuild, embed } from './util.js';
import {
  addAutoResponder,
  clearAutoResponders,
  listAutoResponders,
  removeAutoResponder,
} from '../lib/store.js';
import { MAX_AUTO_RULES, normalizeAutoTrigger } from '../lib/auto.js';

const add = new SlashCommandSubcommandBuilder()
  .setName('add')
  .setDescription('Send an automatic reply when a phrase appears')
  .addStringOption((option) =>
    option.setName('trigger').setDescription('Phrase to watch for').setRequired(true).setMaxLength(100),
  )
  .addStringOption((option) =>
    option.setName('response').setDescription('What the bot should reply').setRequired(true).setMaxLength(500),
  )
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Only reply in this channel (default: every channel)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const remove = new SlashCommandSubcommandBuilder()
  .setName('remove')
  .setDescription('Remove an automatic reply')
  .addStringOption((option) =>
    option.setName('trigger').setDescription('Trigger phrase to remove').setRequired(true).setMaxLength(100),
  );

const clear = new SlashCommandSubcommandBuilder().setName('clear').setDescription('Remove every automatic reply');
const list = new SlashCommandSubcommandBuilder().setName('list').setDescription('Show automatic replies');

export const data = slash('autoresponder', 'Automatic replies when a phrase appears')
  .addSubcommand(add)
  .addSubcommand(remove)
  .addSubcommand(clear)
  .addSubcommand(list);

export async function execute(interaction) {
  await safeExecute(
    interaction,
    async () => {
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: 'You need **Manage Server** to manage auto responders.', ephemeral: true });
        return;
      }

      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'list') {
        const rules = listAutoResponders(guildId);
        if (!rules.length) {
          await respond(interaction, {
            content: 'No auto responders yet. Add one with `/autoresponder add`.',
            ephemeral: true,
          });
          return;
        }
        const fields = rules.map((rule, index) => {
          const scope = rule.channel_id ? ` in <#${rule.channel_id}>` : '';
          return {
            name: `${index + 1}. ${rule.trigger_text}${scope}`,
            value: rule.response,
          };
        });
        await respond(interaction, {
          embeds: [
            embed({
              title: 'Auto responders',
              description: `**${rules.length} / ${MAX_AUTO_RULES}** rules. Matching is case-insensitive. Automatic replies never ping anyone.`,
              fields,
            }),
          ],
          allowedMentions: { parse: [] },
          ephemeral: true,
        });
        return;
      }

      if (sub === 'clear') {
        const removed = clearAutoResponders(guildId);
        await respond(interaction, {
          content: removed ? `Removed **${removed}** auto responder${removed === 1 ? '' : 's'}.` : 'There were no auto responders to remove.',
          ephemeral: true,
        });
        return;
      }

      if (sub === 'remove') {
        const trigger = interaction.options.getString('trigger', true);
        const removed = removeAutoResponder(guildId, trigger);
        await respond(interaction, {
          content: removed ? `Removed the auto responder for \`${trigger.trim()}\`.` : `No auto responder matches \`${trigger.trim()}\`.`,
          ephemeral: true,
        });
        return;
      }

      const trigger = interaction.options.getString('trigger', true).trim().replace(/\s+/g, ' ');
      const response = interaction.options.getString('response', true).trim();
      const channel = interaction.options.getChannel('channel');
      if (!normalizeAutoTrigger(trigger)) {
        await respond(interaction, { content: 'The trigger cannot be empty.', ephemeral: true });
        return;
      }
      if (!response) {
        await respond(interaction, { content: 'The response cannot be empty.', ephemeral: true });
        return;
      }

      const existing = listAutoResponders(guildId);
      if (existing.some((rule) => rule.trigger_norm === normalizeAutoTrigger(trigger))) {
        await respond(interaction, { content: `An auto responder for \`${trigger}\` already exists.`, ephemeral: true });
        return;
      }
      if (existing.length >= MAX_AUTO_RULES) {
        await respond(interaction, {
          content: `This server already has the maximum of **${MAX_AUTO_RULES}** auto responders. Remove one first.`,
          ephemeral: true,
        });
        return;
      }

      const added = addAutoResponder({
        guildId,
        trigger,
        response,
        channelId: channel?.id || null,
        createdBy: interaction.user.id,
      });
      await respond(interaction, {
        content: added
          ? `Auto responder added for \`${trigger}\`${channel ? ` in ${channel}` : ''}. Automatic replies do not ping anyone.`
          : `Could not add an auto responder for \`${trigger}\`.`,
        ephemeral: true,
      });
    },
    'en',
  );
}
