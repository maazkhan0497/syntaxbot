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
    ['/autoresponder add/remove/list/clear', 'automatic replies when a phrase appears'],
    ['/autoreacter add/remove/list/clear', 'automatic reactions when a phrase appears'],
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
  builds: [
    ['/builds', 'browse verified AOTR builds by family, weapon and purpose'],
  ],
  shards: [
    ['/daily, /work, /fish', 'claim Titan Shard rewards with persistent cooldowns'],
    ['/hunt, /mine, /beg, /crime', 'more earning methods, including risk and penalties'],
    ['/explore, /scavenge', 'explore for rewards and active Titan Shard drops'],
    ['/pick', 'claim the latest active drop'],
    ['/rob <member>', 'attempt a robbery — protection and failure apply'],
    ['/give', 'gift Shards, role cards, rank cards or gear'],
    ['/balance, /bal, /b', 'wallet, net worth and the earning guide'],
    ['/earning, /cd', 'every earning method and your cooldowns'],
    ['/assets, /rich', 'net worth by category and the richest members'],
    ['/invest <amount>', 'stake Shards on a risky venture'],
  ],
  shop: [
    ['/shop roles/equipment/...', 'browse roles, gear, consumables, property, jets and more'],
    ['/shop restock', 'admin: refill roll stock'],
    ['/roll', 'spend 250 Shards on a daily-restocked collectible roll'],
    ['/inventory, /inv', 'view role cards, gear, items and property'],
    ['/role manage', 'equip, hide or list your roles'],
    ['/role give', 'gift an unequipped role'],
    ['/show, /sword, /armor', 'view gear by category, class, durability'],
    ['/foot, /helmet, /rings', 'view boots, helmets, rings'],
    ['/merge <type>', 'merge three matching pieces to Class 30'],
    ['/market', 'browse, list, buy, cancel listings'],
    ['/bracket', 'sell spare roles, rings, cards'],
    ['/grant', 'owner only: give Shards, shop items or gear'],
  ],
  aotr: [
    ['/values', 'browse the PDF value database — Families, Perks and Leaderboards'],
    ['/aotr value <item>', 'Attack on Titan: Revolution price check (families, perks, artifacts, serums, cosmetics)'],
    ['/aotr trade <offer> <want>', 'trade calculator with a win / fair / loss verdict'],
    ['/aotr top / search', 'most valuable items or search the item database'],
    ['/aotr guide <topic>', 'families, perks, artifacts, serums, raids, waves, prestige and more'],
    ['@mention me with something', 'chat casually — a bare mention or \`help\` opens the AOTR help desk'],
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
    ['/newcommands', 'commands recently added to the bot'],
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
            description: `I learn how this server talks, then chat, generate text, memes and comics from it. Mention me with some words to talk; a bare mention or \`help\` opens the AOTR help desk. Settings live in \`/config\`; the dashboard is at ${config.publicUrl}.${prefix}`,
            color: config.colors.brand,
            fields,
            footer: 'Generated content is fictional.',
          }),
        ],
        ephemeral: true,
      });
    },
    lang,
  );
}
