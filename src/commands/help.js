import { slash, respond, langOf, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { getGuildSettings } from '../lib/store.js';
import { registeredCommandName } from '../lib/command-names.js';

const COMMANDS = {
  generation: [
    ['/generate', 'a sentence from learned messages'],
    ['/write', 'a longer text in the server style'],
    ['/string begin', 'continue a phrase you provide'],
    ['/dialog', 'a fake conversation between two members'],
    ['/bugurt', 'an absurd, over-the-top rant'],
  ],
  images: [
    ['/bruh', 'avatar or picture as a "bruh" reaction'],
    ['/impact', 'classic impact-font meme'],
    ['/demotivator', 'demotivational poster'],
    ['/rage', 'rage comic panels'],
    ['/jacque', 'framed quote card'],
    ['/lobster', 'decorative gold-framed text'],
    ['/comics', 'comic strip from real conversation'],
  ],
  automation: [
    ['/autogen', 'enable, disable, choose types or test'],
    ['/interval', 'timer between automatic posts'],
    ['/randominterval', 'randomize that timer'],
    ['/event', 'post on joins, leaves, boosts, daily'],
  ],
  settings: [
    ['/config', 'view and change every setting'],
    ['/read', 'control what I may learn from'],
    ['/language', 'change bot language'],
    ['/prefix', 'legacy command prefix'],
    ['/filters', 'words that are never learned'],
    ['/wizard', 'guided first-time setup'],
    ['/togglementions', 'mentions in generated content'],
    ['/togglelinks', 'links in generated content'],
  ],
  roles: [
    ['/booster setup', 'enable or disable personal roles for boosters'],
    ['/booster create', 'create a personal name-and-color role'],
    ['/booster rename', 'rename your personal role'],
    ['/booster color', 'change your personal role color'],
    ['/booster share', 'share or revoke access to your personal role'],
    ['/booster delete', 'delete your personal role'],
  ],
  privacy: [
    ['/wipe', 'delete stored messages or images'],
    ['/requestdata', 'export the data stored about a member'],
  ],
  moderation: [
    ['/verify', 'post a same-server verification role button'],
    ['/welcome setup', 'send a welcome embed with member count, inviter, account age, join time and optional banner'],
    ['/welcome test [public]', 'preview the full saved welcome embed privately or publicly'],
    ['/welcome disable', 'turn off automatic welcome embeds'],
    ['/modstats view', 'moderation totals for 7 days, 14 days and all time'],
    ['/modstats record', 'record a staff moderation action for the statistics'],
    ['/embed', 'create a custom embed (Manage Messages required)'],
    ['/messages [user]', 'show message counts'],
  ],
  leveling: [
    ['/rank [user]', 'show the XP rank card'],
    ['/level [user]', 'show current level and XP progress'],
    ['/xp view [user]', 'show a member’s XP (Discord requires the view subcommand)'],
    ['/xpleaderboard', 'top XP earners in this server'],
    ['/levelrewards', 'role rewards for reaching levels'],
    ['/xpinfo', 'XP earning rules and current settings'],
    ['/xpboost [multiplier] [minutes]', 'view or start a temporary XP boost'],
    ['/xp config', 'configure message XP and daily activity bonuses'],
    ['/xp add, remove, set, reset', 'manage a member’s XP'],
    ['/xp icon set/preview', 'choose or preview a custom XP icon'],
    ['/xp reward set/remove', 'configure level role rewards'],
  ],
  aotr: [
    ['/values', 'browse the PDF value database — Families, Perks and Leaderboards'],
    ['/aotr value <item>', 'Attack on Titan: Revolution price check (families, perks, artifacts, serums, cosmetics)'],
    ['/aotr trade <offer> <want>', 'trade calculator with a win / fair / loss verdict'],
    ['/aotr top / search', 'most valuable items or search the item database'],
    ['/aotr guide <topic>', 'families, perks, artifacts, serums, raids, waves, prestige and more'],
    ['@mention the bot', 'opens the AOTR help desk menu'],
  ],
  staff: [
    ['/promote', 'promote a staff member and post the announcement'],
    ['/staff', 'staff ranks, announcement template and previous-rank settings'],
    ['/staffquota', 'monthly message and ticket quota progress'],
    ['/ticket add/remove/view', 'log support tickets staff handled this month'],
    ['/vouch', 'vouch for a member'],
    ['/vouches', 'vouch reputation and leaderboard'],
    ['/vouchconfig', 'vouch channel and rules'],
    ['/vouchremove', 'remove a vouch (staff)'],
    ['/botowner', 'manage bot owners (bot owner only)'],
    ['/botjoin', 'add the bot to any server and keep it there (bot owner only)'],
    ['/renamecommand', 'rename any slash command (bot owner only)'],
    ['/deploy', 're-register the slash commands (bot owner only)'],
  ],
  info: [
    ['/help', 'this list'],
    ['/information', 'server statistics'],
    ['/botinfo', 'bot status and invite link'],
    ['/premium', 'premium features and activation'],
  ],
};

export const data = slash('help', 'List every command the bot offers');

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      const settings = getGuildSettings(interaction.guildId);
      const prefix = settings.prefix ? `\nLegacy prefix: \`${settings.prefix}\` — try \`${settings.prefix}gen\` or \`${settings.prefix}help\`.` : '';
      const fields = Object.entries(COMMANDS).map(([group, entries]) => ({
        name: group[0].toUpperCase() + group.slice(1),
        value: entries.map(([name, description]) => {
          const shown = name.replace(/^\/([a-z0-9-]+)/, (match, command) => `/${registeredCommandName(command)}`);
          return `\`${shown}\` — ${description}`;
        }).join('\n'),
      }));
      await respond(interaction, {
        embeds: [
          embed({
            title: 'SyntaxBot commands',
            description: `I learn how this server talks, then generate text, memes and comics from it. Type \`g.m\` to check your message count. Settings live in \`/config\`; the web dashboard is at ${config.publicUrl}.${prefix}`,
            color: config.colors.brand,
            fields,
            footer: 'Everything I generate is fictional and based on anonymised patterns.',
          }),
        ],
        ephemeral: true,
      });
    },
    lang,
  );
}
