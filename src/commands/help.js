/**
 * /help — a category menu like the one in the reference screenshot: one embed
 * listing every category, and a select menu that opens that category's
 * commands. The categories live in lib/help-menu.js.
 */
import { getGuildSettings } from '../lib/store.js';
import { HELP_CATEGORIES, helpCategoryEmbed, helpCategoryByKey, helpMenuPayload, helpBackRow } from '../lib/help-menu.js';
import { config } from '../lib/config.js';
import { blockedHelpCategories } from '../lib/guild-features.js';
import { langOf, respond, safeExecute, slash } from './util.js';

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
        const embed = category ? helpCategoryEmbed(category.key, interaction.guildId, interaction.user?.id) : null;
        if (embed) {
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
      const payload = helpMenuPayload(interaction.guildId, interaction.user?.id);
      // Keep the dashboard hint without crowding the category list.
      payload.embeds[0].setFooter({ text: `Dashboard: ${config.publicUrl}${prefix}`.slice(0, 2048) });
      await respond(interaction, payload);
    },
    lang,
  );
}
