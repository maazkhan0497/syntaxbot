/**
 * /help — a category menu like the one in the reference screenshot: one embed
 * listing every category, and a select menu that opens that category's
 * commands. The categories live in lib/help-menu.js.
 */
import { getGuildSettings } from '../lib/store.js';
import { HELP_CATEGORIES, helpCategoryEmbed, helpCategoryByKey, helpMenuPayload, helpBackRow, simpleHelpEmbed } from '../lib/help-menu.js';
import { isSimpleMode } from '../lib/simple-mode.js';
import { config } from '../lib/config.js';
import { blockedHelpCategories } from '../lib/guild-features.js';
import { isPrimaryOwner } from '../lib/owners.js';
import { langOf, respond, safeExecute, slash } from './util.js';

/** Secret commands only the original bot owner can see in /help. */
export const OWNER_SECRET_HELP = [
  ['g.m add @member 10', 'Original bot owner only: add messages to a member. Today, this week, this month and the total all go up, and the matching level XP is added so the level matches the message count.'],
];

/** Append the owner-only secret line to a help embed for the original owner. */
export function addOwnerSecretHint(embed, userId) {
  if (!embed || !isPrimaryOwner(userId)) return embed;
  const lines = OWNER_SECRET_HELP.map(([usage, description]) => `\`${usage}\` — ${description}`);
  const current = String(embed.data?.description || '');
  const hint = `\n\n**Owner only · original bot owner**\n${lines.join('\n')}`;
  const room = 4096 - current.length;
  if (room > 20) embed.setDescription(current + hint.slice(0, room));
  return embed;
}

export const data = slash('help', 'List every command the bot offers')
  .addStringOption((option) => option
    .setName('category')
    .setDescription('Show only one help category (for example rpg)')
    .addChoices(
      ...HELP_CATEGORIES.map((category) => ({ name: category.label, value: category.key })),
      { name: 'RPG commands', value: 'rpg' },
    ));

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      // `/help` is public: it works in DMs (no guild) and outside the private
      // bot's own server, and the menu is posted visibly so anyone in the
      // channel can read it and browse the categories.
      // Simple mode shows one clean embed with only the simple commands.
      if (interaction.guildId && isSimpleMode(interaction.guildId)) {
        await respond(interaction, {
          embeds: [simpleHelpEmbed(interaction.guildId)],
          allowedMentions: { parse: [] },
        });
        return;
      }
      const settings = interaction.guildId ? getGuildSettings(interaction.guildId) : { prefix: null };
      const prefix = settings.prefix ? ` · legacy prefix \`${settings.prefix}\`` : '';
      const requested = interaction.options.getString('category');
      if (requested) {
        const category = helpCategoryByKey(requested);
        if (category && blockedHelpCategories(interaction.guildId).has(category.key)) {
          await respond(interaction, {
            content: 'That category is turned off in this server.',
            ephemeral: true,
          });
          return;
        }
        const embed = category ? helpCategoryEmbed(category.key, interaction.guildId) : null;
        if (embed) {
          if (category.key === 'secret') addOwnerSecretHint(embed, interaction.user?.id);
          await respond(interaction, { embeds: [embed], components: [helpBackRow()] });
          return;
        }
        // Never fall back to the full menu when a category was asked for: that
        // showed every command instead of the one category.
        await respond(interaction, {
          content: `There is no help category called \`${String(requested).slice(0, 50)}\`. Run \`/help\` to see them.`,
          ephemeral: true,
        });
        return;
      }
      const payload = helpMenuPayload(interaction.guildId);
      if (payload.embeds[1]) addOwnerSecretHint(payload.embeds[1], interaction.user?.id);
      // Keep the dashboard hint without crowding the category list.
      payload.embeds[0].setFooter({ text: `Dashboard: ${config.publicUrl}${prefix}`.slice(0, 2048) });
      await respond(interaction, payload);
    },
    lang,
  );
}
