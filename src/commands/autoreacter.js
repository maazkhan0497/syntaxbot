import { ChannelType, SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, safeExecute, canManageGuild, embed } from './util.js';
import {
  addAutoReaction,
  clearAutoReactions,
  listAutoReactions,
  removeAutoReaction,
} from '../lib/store.js';
import { MAX_AUTO_RULES, isValidAutoEmoji, normalizeAutoTrigger } from '../lib/auto.js';

const add = new SlashCommandSubcommandBuilder()
  .setName('add')
  .setDescription('React automatically when a phrase appears')
  .addStringOption((option) =>
    option.setName('trigger').setDescription('Phrase to watch for').setRequired(true).setMaxLength(100),
  )
  .addStringOption((option) =>
    option
      .setName('emoji')
      .setDescription('Unicode emoji or custom <:name:id>')
      .setRequired(true)
      .setMaxLength(100),
  )
  .addChannelOption((option) =>
    option
      .setName('channel')
      .setDescription('Only react in this channel (default: every channel)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  );

const remove = new SlashCommandSubcommandBuilder()
  .setName('remove')
  .setDescription('Remove an automatic reaction')
  .addStringOption((option) =>
    option.setName('trigger').setDescription('Trigger phrase to remove').setRequired(true).setMaxLength(100),
  );

const clear = new SlashCommandSubcommandBuilder().setName('clear').setDescription('Remove every automatic reaction');
const list = new SlashCommandSubcommandBuilder().setName('list').setDescription('Show automatic reactions');

export const data = slash('autoreacter', 'Automatic reactions when a phrase appears')
  .addSubcommand(add)
  .addSubcommand(remove)
  .addSubcommand(clear)
  .addSubcommand(list);

export async function execute(interaction) {
  await safeExecute(
    interaction,
    async () => {
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: 'You need **Manage Server** to manage auto reactions.', ephemeral: true });
        return;
      }

      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'list') {
        const rules = listAutoReactions(guildId);
        if (!rules.length) {
          await respond(interaction, {
            content: 'No auto reactions yet. Add one with `/autoreacter add`.',
            ephemeral: true,
          });
          return;
        }
        const fields = rules.map((rule, index) => {
          const scope = rule.channel_id ? ` in <#${rule.channel_id}>` : '';
          return {
            name: `${index + 1}. ${rule.trigger_text}`,
            value: `${rule.emoji}${scope}`,
          };
        });
        await respond(interaction, {
          embeds: [
            embed({
              title: 'Auto reactions',
              description: `**${rules.length} / ${MAX_AUTO_RULES}** rules. Matching is case-insensitive.`,
              fields,
            }),
          ],
          allowedMentions: { parse: [] },
          ephemeral: true,
        });
        return;
      }

      if (sub === 'clear') {
        const removed = clearAutoReactions(guildId);
        await respond(interaction, {
          content: removed ? `Removed **${removed}** auto reaction${removed === 1 ? '' : 's'}.` : 'There were no auto reactions to remove.',
          ephemeral: true,
        });
        return;
      }

      if (sub === 'remove') {
        const trigger = interaction.options.getString('trigger', true);
        const removed = removeAutoReaction(guildId, trigger);
        await respond(interaction, {
          content: removed ? `Removed the auto reaction for \`${trigger.trim()}\`.` : `No auto reaction matches \`${trigger.trim()}\`.`,
          ephemeral: true,
        });
        return;
      }

      const trigger = interaction.options.getString('trigger', true).trim().replace(/\s+/g, ' ');
      const emoji = interaction.options.getString('emoji', true).trim();
      const channel = interaction.options.getChannel('channel');
      if (!normalizeAutoTrigger(trigger)) {
        await respond(interaction, { content: 'The trigger cannot be empty.', ephemeral: true });
        return;
      }
      if (!isValidAutoEmoji(emoji)) {
        await respond(interaction, {
          content: 'Use one standard Unicode emoji or a custom emoji in `<:name:id>` form.',
          ephemeral: true,
        });
        return;
      }

      const existing = listAutoReactions(guildId);
      if (existing.some((rule) => rule.trigger_norm === normalizeAutoTrigger(trigger))) {
        await respond(interaction, { content: `An auto reaction for \`${trigger}\` already exists.`, ephemeral: true });
        return;
      }
      if (existing.length >= MAX_AUTO_RULES) {
        await respond(interaction, {
          content: `This server already has the maximum of **${MAX_AUTO_RULES}** auto reactions. Remove one first.`,
          ephemeral: true,
        });
        return;
      }

      const added = addAutoReaction({
        guildId,
        trigger,
        emoji,
        channelId: channel?.id || null,
        createdBy: interaction.user.id,
      });
      await respond(interaction, {
        content: added
          ? `Auto reaction added: ${emoji} for \`${trigger}\`${channel ? ` in ${channel}` : ''}.`
          : `Could not add an auto reaction for \`${trigger}\`.`,
        ephemeral: true,
      });
    },
    'en',
  );
}
