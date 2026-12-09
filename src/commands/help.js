/**
 * /help — a category menu like the one in the reference screenshot: one embed
 * listing every category, and a select menu that opens that category's
 * commands. The categories live in lib/help-menu.js.
 */
import { getGuildSettings } from '../lib/store.js';
import { HELP_CATEGORIES, helpCategoryEmbed, helpMenuPayload, helpBackRow } from '../lib/help-menu.js';
import { config } from '../lib/config.js';
import { langOf, respond, safeExecute, slash } from './util.js';

export const data = slash('help', 'List every command the bot offers')
  .addStringOption((option) => option
    .setName('category')
    .setDescription('Show one help category (use rpg for the Titan RPG commands)')
    .addChoices(
      ...HELP_CATEGORIES.map((category) => ({ name: category.label, value: category.key })),
      { name: 'Titan RPG', value: 'rpg' },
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
        const key = requested === 'rpg' ? 'titan' : requested;
        const embed = helpCategoryEmbed(key);
        if (embed) {
          await respond(interaction, { embeds: [embed], components: [helpBackRow()] });
          return;
        }
      }
      const payload = helpMenuPayload();
      // Keep the dashboard hint without crowding the category list.
      payload.embeds[0].setFooter({ text: `Dashboard: ${config.publicUrl}${prefix}`.slice(0, 2048) });
      await respond(interaction, payload);
    },
    lang,
  );
}
