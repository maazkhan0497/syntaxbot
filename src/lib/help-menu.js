/**
 * Category-based `/help`, in the style of a help-menu bot: the command posts a
 * menu of categories, and picking one shows that category's commands.
 *
 * The categories are the single source of truth for the help menu; the test
 * `check:help` asserts every registered command appears exactly once, so a new
 * command cannot be shipped without a home in the menu.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from 'discord.js';
import { registeredCommandName } from './command-names.js';
import { config } from './config.js';
import { GIVEAWAY_COMMAND_HELP } from './giveaway.js';
import { blockedHelpCategories } from './guild-features.js';
import { isSimpleCommand, isSimpleMode } from './simple-mode.js';

export const HELP_SELECT_ID = 'help:category';
export const HELP_BACK_ID = 'help:back';
export const HELP_SECRET_ID = 'help:secret';
const MAX_OPTIONS = 25;

/**
 * Bare-text commands: typed as normal messages, no slash and no command slot.
 * They are documented here so the help menu can show every one of them.
 */
export const SECRET_COMMANDS = [
  ['g.m [@member]', 'How many messages you or another member sent today, this week, this month and in total.'],
  ['carrier', 'Post the carrier application panel: general, raid, Warbringer and wave applications open a private ticket (Manage Server).'],
  ['carriersetup', 'Create or link the Free Carry role. It is pinged when a carry opens, it gates hosting, and onboarding offers it (Manage Server).'],
  ['host free|paid [missions|raids|warbringer|waves] [difficulty] [price]', 'Open a carry lobby. Difficulties: easy, hard, severe, aberrant, freedom. Carriers only.'],
  ['lfg [difficulty]', 'Shortcut for a free missions carry lobby. Carriers only.'],
  ['start', 'Start the carry lobby you host.'],
  ['close', 'Close the carry lobby you host.'],
  ['kick @member', 'Remove a player from your carry lobby.'],
  ['ban @member', 'Ban a player from your current carry lobby only.'],
  ['snipe [count|all]', 'The most recently deleted messages in this channel, or `snipe all` for every one still cached (up to 5, last ten minutes).'],
  ['jail @member [reason]', 'Strip a member’s roles and lock them to #jail until they are unjailed.'],
  ['unjail @member', 'Give a jailed member their saved roles back and remove the Jail role.'],
  ['syncperms', 'Make every category and channel visible to @everyone, except Logs, Staff Central, Applications and #jail.'],
  ['lock', 'Lock a channel so members cannot send messages (Manage Channels).'],
  ['unlock', 'Unlock a channel so members can send messages again (Manage Channels).'],
  ['rep', 'Open the reputation card with Rep + and Rep - buttons and a member picker.'],
  ['rep [@member]', 'Show a member’s reputation score and your remaining points.'],
  ['rep+ @member [amount]', 'Give a member positive reputation from your daily points.'],
  ['rep- @member [amount]', 'Give a member negative reputation from your daily points.'],
  ['aura [@member]', 'Show a member’s aura (level and XP).'],
  ['aura add @member <amount>', 'Add XP/aura to a member (Manage Server).'],
  ['aura remove @member <amount>', 'Remove XP/aura from a member (Manage Server).'],
  ['tickets', 'Open the ticket studio: log handled tickets and check monthly counts.'],
  ['ticket add @member [count]', 'Log handled tickets for a staff member (Manage Server).'],
  ['ticket remove @member [count]', 'Correct a staff member’s ticket total (Manage Server).'],
  ['ticket view [@member]', 'Show monthly tickets handled and the ticket quota.'],
  ['support', 'Open the support panel to create a private ticket channel.'],
  ['close', 'Close the support ticket in this channel.'],
];

/**
 * `entries` are [command, description] pairs. Command names are shown with any
 * owner rename applied, so the menu always matches the registered slash
 * commands.
 */
export const HELP_CATEGORIES = [
  {
    key: 'economy',
    emoji: '💰',
    label: 'Economy & earning',
    description: 'Shards, earning, daily rewards and net worth',
    entries: [
      ['daily', 'claim your daily Titan Shards reward'],
      ['work', 'work an hourly shift for Shards'],
      ['fish', 'fish for Shards and the odd bonus item'],
      ['hunt', 'hunt for Shards'],
      ['mine', 'mine Titan crystal for Shards'],
      ['beg', 'ask for a small amount of Shards'],
      ['crime', 'risk a penalty for a large payout'],
      ['explore', 'explore the ruins for rewards and drops'],
      ['scavenge', 'scavenge supply routes for Shards'],
      ['pick', 'claim an active Titan Shard drop'],
      ['rob', 'attempt to steal Shards — protection applies'],
      ['balance', 'your Shards, net worth and level'],
      ['rich', 'the richest Shard holders in this server'],
      ['invest', 'stake Shards on a risky venture'],
      ['give', 'gift Shards, cards or gear to a member'],
      ['trade', 'swap Shards, collectibles, XP boosts and gear with another member'],
      ['messages', 'message totals for you or another member'],
    ],
  },
  {
    key: 'shop',
    emoji: '🛍️',
    label: 'Shop & items',
    description: 'Roles, rank cards, gear, the market and inventory',
    entries: [
      ['shop', 'browse roles, rank cards, gear, consumables, property and jets'],
      ['grant', 'bot owner only: give Shards, shop items or gear'],
    ],
  },
  {
    key: 'gear',
    emoji: '⚔️',
    label: 'Gear & inventory',
    description: 'Gear, inventory, market and rolls',
    entries: [
      ['gear', 'view, equip, upgrade, enhance, repair and salvage your gear'],
      ['bracket', 'sell spare roles, rings and rank cards directly to the bot'],
      ['inventory', 'view your role cards, gear, items and property'],
      ['market', 'buy and sell member roles, spare rings and rank cards'],
      ['role', 'manage your collectible role cards and this server’s self roles'],
      ['roll', 'roll for a collectible role, rank card or ring'],
    ],
  },
  {
    key: 'titan',
    emoji: '🩸',
    label: 'Titan RPG',
    description: 'Jobs, quests, characters, pets, clans, auctions and property',
    entries: [
      ['job', 'professions, job levels, training, contracts and companies (CEO, hiring, positions, salaries)'],
      ['quest', 'daily, weekly and special quests, plus missions'],
      ['character', 'profile, skills, prestige, titles, PvP duels, streaks and achievements'],
      ['craft', 'craft items from the materials you collect'],
      ['expedition', 'expeditions, dungeons, bosses, titans and raids'],
      ['clan', 'clans, clan vaults and adventuring parties'],
      ['pet', 'adopt, feed, train, evolve and see the power of a Titan pet'],
      ['auction', 'auction inventory items to other members'],
      ['property', 'buy, upgrade and earn income from property'],
    ],
  },
  {
    key: 'levels',
    emoji: '🏆',
    label: 'Levels & rankings',
    description: 'XP, rank cards, boosts and leaderboards',
    entries: [
      ['rank', 'your or another member’s XP rank card'],
      ['xp', 'how XP is earned, plus leveling and reward settings'],
      ['xpleaderboard', 'the top 10 XP earners'],
      ['levelrewards', 'role rewards for reaching levels'],
      ['xpboost', 'view or start a temporary XP multiplier'],
      ['boostgift', 'give an XP boost from your inventory to every member at once'],
      ['leaderboard', 'weekly and monthly level and activity boards'],
    ],
  },
  {
    key: 'fun',
    emoji: '🎨',
    label: 'Fun & images',
    description: 'Text generation, memes, comics and quote cards',
    entries: [
      ['generate', 'a sentence from messages I have learned'],
      ['write', 'a longer text in this server’s style'],
      ['string', 'continue a phrase you provide'],
      ['dialog', 'a fake conversation between two members'],
      ['impact', 'classic impact-font meme'],
      ['rage', 'rage comic from generated panels'],
      ['comics', 'comic strip from recent conversation'],
    ],
  },
  {
    key: 'troll',
    emoji: '🎭',
    label: 'Troll commands',
    description: 'Speech locks, mocking and other mischief',
    entries: [
      ['troll', 'UwU, lisp and shaky-text locks bought in /shop, mocking, and releasing a member'],
    ],
  },
  {
    key: 'automation',
    emoji: '🤖',
    label: 'Automation & learning',
    description: 'Automatic posts, replies, reactions and what I learn',
    entries: [
      ['autogen', 'set up automatic message generation, including a random timer'],
      ['event', 'post when something happens on the server'],
      ['autoresponder', 'automatic replies when a phrase appears'],
      ['autoreacter', 'automatic reactions when a phrase appears'],
      ['filters', 'words that are never learned from messages'],
      ['read', 'which channels I may learn from'],
      ['prefix', 'set or disable the legacy command prefix'],
    ],
  },
  {
    key: 'server',
    emoji: '🛡️',
    label: 'Server & setup',
    description: 'Verification, welcome, info panels and settings',
    entries: [
      ['config', 'view and change bot configuration, including the bot language'],
      ['wizard', 'guided setup: channels, automation and content types'],
      ['embed', 'post a custom embed'],
      ['verify', 'OAuth gate, onboarding questions, channel locks and backups'],
      ['welcome', 'welcome embed for new members'],
      ['serverinfo', 'server information panel with rules and guidelines'],
      ['information', 'statistics about what I learned here'],
      ['warn', 'warn a member or review warning history'],
      ['timeout', 'time out a member for a chosen duration'],
      ['kick', 'kick a member from the server'],
      ['ban', 'ban a member and optionally clear recent messages'],
      ['afk', 'set an AFK note that pings will show'],
      ['botinfo', 'bot status, uptime and invite link'],
      ['aotrhelp', 'Attack on Titan: Revolution help desk and topic reference'],
      ['premium', 'premium features and activation'],
      ['help', 'this menu'],
    ],
  },
  {
    key: 'giveaways',
    emoji: '🎉',
    label: 'Giveaways',
    description: 'Start, schedule, reuse and manage giveaways',
    entries: [
      ['giveaway', 'create, edit, list all running giveaways, end, reroll, pick the winner now or pre-pick a hidden winner, participants, delete and fix giveaways'],
      ['schedule', 'giveaways that start on their own later'],
      ['template', 'save and reuse giveaway setups'],
      ['list', 'running giveaways, schedules and templates'],
    ],
  },
  {
    key: 'moderation',
    emoji: '🔨',
    label: 'Moderation & channels',
    description: 'Snipes, jail, channel locks and permission sync',
    entries: [
      ['purge', 'delete recent messages, or every message in this channel'],
      ['snipe', 'recently deleted messages in this channel'],
      ['jail', 'jail a member or give their roles back'],
      ['channel', 'lock or unlock a channel, or sync channel visibility'],
      ['honeypot', 'arm a trap channel that punishes anyone who posts in it'],
      ['protection', 'anti-nuke, anti-raid and bad-word protection, on or off'],
    ],
  },
  {
    key: 'staff',
    emoji: '👑',
    label: 'Staff & reputation',
    description: 'Promotions, quotas, tickets and vouches',
    entries: [
      ['promote', 'promote a staff member and post the announcement'],
      ['demote', 'demote a staff member and post the announcement'],
      ['staff', 'staff ranks, your permissions report, announcement template, rank ladder and moderation stats'],
      ['setupstaffroles', 'create every staff role, for AOTR Type 1 or Member Rush 1'],
      ['setupchannels', 'recreate every category and channel, for AOTR Type 1 or Member Rush 1'],
      ['setuppermissions', 'configure member and staff permissions, for AOTR Type 1 or Member Rush 1'],
      ['staffquota', 'public message, ticket and weekly invite quota progress'],
      ['ticket', 'log support tickets, post the support panel and close a ticket'],
      ['tickethelp', 'every ticket command, button, setting and quota hook'],
      ['rep', 'give reputation and check reputation scores'],
      ['aura', 'view, add or remove member aura (XP)'],
      ['vouch', 'vouch for a member, view reputation, remove or configure vouches'],
    ],
  },
  {
    key: 'booster',
    emoji: '💎',
    label: 'Booster roles',
    description: 'Personal roles for server boosters',
    entries: [
      ['booster', 'set up and manage personal booster roles'],
      ['br', 'customise your personal booster role'],
      ['boostmessage', 'set up and edit the boost announcement'],
    ],
  },
  {
    key: 'secret',
    emoji: '🔒',
    label: 'Secret commands',
    description: 'Bare-text triggers for giveaways, snipes, jail and setup',
    bare: true,
    entries: [...SECRET_COMMANDS, ...GIVEAWAY_COMMAND_HELP],
    groups: [
      { name: 'Message tools', entries: SECRET_COMMANDS },
      { name: 'Giveaway · start and finish', entries: GIVEAWAY_COMMAND_HELP.slice(0, 2) },
      { name: 'Giveaway · manage', entries: GIVEAWAY_COMMAND_HELP.slice(2, 6) },
      { name: 'Giveaway · entries & prize codes', entries: GIVEAWAY_COMMAND_HELP.slice(6, 9) },
      { name: 'Giveaway · claim & setup', entries: GIVEAWAY_COMMAND_HELP.slice(9) },
    ],
  },
  {
    key: 'owner',
    emoji: '🔧',
    label: 'Owner tools',
    description: 'Bot-owner commands and member data controls',
    entries: [
      ['botowner', 'list, add and remove bot owners, and grant the owner role'],
      ['owner', 'invites, renames, deploy, wipes, data exports and reset'],
      ['botjoin', 'approve a server and get an invite link that keeps the bot there'],
    ],
  },
];

if (HELP_CATEGORIES.length > MAX_OPTIONS) {
  throw new Error(`/help has ${HELP_CATEGORIES.length} categories but a select menu allows ${MAX_OPTIONS}.`);
}

/** Other words people use for a category. `rpg` is the common one. */
const CATEGORY_ALIASES = {
  rpg: 'titan',
  'rpg commands': 'titan',
  'titan rpg': 'titan',
};

export function helpCategoryByKey(key) {
  const raw = String(key || '').trim().toLowerCase();
  const resolved = CATEGORY_ALIASES[raw] || raw;
  return HELP_CATEGORIES.find((category) => category.key === resolved) || null;
}

/** The category key for a typed value, or null when nothing matches. */
export function resolveHelpCategoryKey(value) {
  return helpCategoryByKey(value)?.key || null;
}

/** Every slash command mentioned in the menu. Bare-text categories are not
 * slash commands, so they are left out of the registry coverage check. */
export function helpCommandNames() {
  return HELP_CATEGORIES
    .filter((category) => !category.bare)
    .flatMap((category) => category.entries.map(([command]) => command));
}

function shown(command) {
  return `/${registeredCommandName(command)}`;
}

export function helpOverviewEmbed(guildId = null) {
  const blocked = blockedHelpCategories(guildId);
  const lines = HELP_CATEGORIES
    .filter((category) => !blocked.has(category.key))
    .map((category) => `${category.emoji} **${category.label}** | ${category.description}`);
  return new EmbedBuilder()
    .setColor(config.colors.brand)
    .setAuthor({ name: 'PATHS Help Menu' })
    .setDescription([
      '**ℹ️ Learn more** about what **PATHS** has to offer.',
      '',
      ...lines,
    ].join('\n').slice(0, 4096));
}

function secretLines(entries) {
  return entries.map(([usage, description]) => `\`${usage}\` — ${description}`).join('\n');
}

export function helpCategoryEmbed(key, guildId = null) {
  if (isSimpleMode(guildId)) return simpleHelpEmbed(guildId);
  const category = helpCategoryByKey(key);
  if (!category) return null;
  // A category blocked in this guild is not shown, even from an old menu.
  if (blockedHelpCategories(guildId).has(category.key)) return null;

  // Bare-text categories list usages, not slash commands, and need fields so
  // every command fits without truncating the embed. Discord counts the
  // description, field names and field values against one 6000-character
  // budget per embed, so the lines are clipped and the field list stops before
  // the budget is used up.
  if (category.bare) {
    const embed = new EmbedBuilder()
      .setColor(config.colors.muted)
      .setAuthor({ name: `PATHS Help Menu · ${category.label}` })
      .setDescription([
        `**${category.emoji} ${category.label}**`,
        'Type these as normal messages — no slash, no prefix and no menu entry.',
        'Giveaway commands need Manage Server, Manage Messages, or a role with “Giveaway” and Host/Manager/Admin in its name. `gconfig` needs Manage Server.',
        '',
        category.entries.map(([usage]) => `/${usage}`).join('  '),
      ].join('\n').slice(0, 4096));
    let used = embed.data.description.length;
    const BUDGET = 5700;
    for (const group of category.groups || [{ name: category.label, entries: category.entries }]) {
      const lines = group.entries.map(([usage, description]) => {
        const text = String(description || '').replace(/\s+/g, ' ').trim();
        const short = text.length > 60 ? `${text.slice(0, 59)}…` : text;
        return short ? `\`${usage}\` — ${short}` : `\`${usage}\``;
      });
      // Discord caps a field at 1024 characters, so split a long group into
      // several fields instead of truncating the tail of it.
      let chunk = '';
      for (const line of lines) {
        const next = chunk ? `${chunk}\n${line}` : line;
        if (next.length > 1024) {
          if (chunk) {
            embed.addFields({ name: group.name, value: chunk });
            used += group.name.length + chunk.length;
          }
          chunk = line.slice(0, 1024);
        } else {
          chunk = next;
        }
      }
      if (!chunk) continue;
      if (used + group.name.length + chunk.length > BUDGET) {
        const room = BUDGET - used - group.name.length;
        if (room > 40) embed.addFields({ name: group.name, value: `${chunk.slice(0, room - 1)}…` });
        break;
      }
      embed.addFields({ name: group.name, value: chunk });
      used += group.name.length + chunk.length;
    }
    return embed.setFooter({ text: 'Use the menu to switch category · /help to start over' });
  }

  const lines = category.entries.map(([command, description]) => `\`${shown(command)}\` — ${description}`);
  return new EmbedBuilder()
    .setColor(config.colors.brand)
    .setAuthor({ name: `PATHS Help Menu · ${category.label}` })
    .setDescription([`**${category.emoji} ${category.label}**`, category.description, '', ...lines].join('\n').slice(0, 4096))
    .setFooter({ text: 'Use the menu to switch category · /help to start over' });
}

export function helpSelectRow(guildId = null) {
  const blocked = blockedHelpCategories(guildId);
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(HELP_SELECT_ID)
      .setPlaceholder('Select a help category')
      .addOptions(
        HELP_CATEGORIES
          .filter((category) => !blocked.has(category.key))
          .map((category) => ({
          label: category.label,
          description: category.description.slice(0, 100),
          value: category.key,
          emoji: category.emoji,
        })),
      ),
  );
}

export function helpBackRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(HELP_BACK_ID).setLabel('Back to categories').setStyle(ButtonStyle.Secondary).setEmoji('◀️'),
  );
}

/** A real link to the configured dashboard, not a placeholder. */
export function helpDashboardRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Website Dashboard')
      .setStyle(ButtonStyle.Link)
      .setEmoji('🌐')
      .setURL(`${config.publicUrl}/dashboard`),
  );
}

/**
 * A compact embed that summarises the bare-text secret commands on the first
 * screen. The full list is one button press away; showing every line here made
 * the first screen exceed Discord's 6000-character embed budget.
 */
export function helpSecretSectionEmbed(guildId = null) {
  const category = helpCategoryByKey('secret');
  if (!category || blockedHelpCategories(guildId).has(category.key)) return null;
  const groups = category.groups || [{ name: category.label, entries: category.entries }];
  return new EmbedBuilder()
    .setColor(config.colors.muted)
    .setAuthor({ name: 'PATHS Help Menu · Secret commands' })
    .setDescription([
      `**${category.emoji} ${category.label}**`,
      category.description,
      '',
      ...groups.map((group) => `**${group.name}** · ${group.entries.length} command${group.entries.length === 1 ? '' : 's'}`),
      '',
      'Press **Secret commands** to see the full list.',
    ].join('\n').slice(0, 2000))
    .addFields(...[groups[0], { name: 'Giveaway · start and finish', entries: GIVEAWAY_COMMAND_HELP.slice(0, 2) }]
      .filter(Boolean)
      .map((group) => ({
        name: String(group.name).slice(0, 256),
        value: group.entries
          .map(([usage, description]) => `\`${usage}\` — ${String(description || '').slice(0, 60)}`)
          .join('\n')
          .slice(0, 1024),
      })));
}

/** A row with the button that opens the full secret-commands view. */
export function helpSecretButtonRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(HELP_SECRET_ID)
      .setLabel('Secret commands')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Secondary),
  );
}

/**
 * The first screen: the category overview, the secret commands section, the
 * category menu, the secret-commands button and the dashboard link.
 */
/**
 * The simple-mode help screen: one clean embed with only the simple commands.
 * No category menu and no secret commands, because simple mode is slash-only.
 */
export function simpleHelpEmbed(guildId = null) {
  const blocked = blockedHelpCategories(guildId);
  const lines = HELP_CATEGORIES
    .filter((category) => !category.bare && !blocked.has(category.key))
    .flatMap((category) => category.entries.map(([command, description]) => ({ command, description })))
    .filter(({ command }) => isSimpleCommand(command.split(/\s+/)[0]))
    .map(({ command, description }) => `\`${shown(command)}\` — ${description}`);
  return new EmbedBuilder()
    .setColor(config.colors.brand)
    .setAuthor({ name: 'PATHS Help Menu · Simple mode' })
    .setDescription([
      '**✨ Simple mode**',
      'This server uses only the commands below. Type `/` in Discord to see them.',
      '',
      ...lines,
    ].join('\n').slice(0, 4096))
    .setFooter({ text: 'Turn simple mode off with /config simple enabled:false' });
}

export function helpMenuPayload(guildId = null) {
  if (isSimpleMode(guildId)) {
    return { embeds: [simpleHelpEmbed(guildId)], components: [], allowedMentions: { parse: [] } };
  }
  return {
    embeds: [helpOverviewEmbed(guildId), helpSecretSectionEmbed(guildId)].filter(Boolean),
    components: [helpSelectRow(guildId), helpSecretButtonRow(), helpDashboardRow()],
    allowedMentions: { parse: [] },
  };
}

/**
 * Handles the category select and the back button. Returns true when the
 * interaction belonged to the help menu.
 */
export async function handleHelpComponent(interaction) {
  if (interaction.isStringSelectMenu() && interaction.customId === HELP_SELECT_ID) {
    const embed = helpCategoryEmbed(interaction.values?.[0], interaction.guildId);
    if (!embed) {
      await interaction.reply({ content: 'That category is not available. Run `/help` again.', ephemeral: true }).catch(() => {});
      return true;
    }
    await interaction.update({ embeds: [embed], components: [helpBackRow()] }).catch(() => {});
    return true;
  }
  if (interaction.isButton() && interaction.customId === HELP_SECRET_ID) {
    const embed = helpCategoryEmbed('secret', interaction.guildId);
    await interaction.update({ embeds: [embed], components: [helpBackRow()] }).catch(() => {});
    return true;
  }
  if (interaction.isButton() && interaction.customId === HELP_BACK_ID) {
    await interaction.update(helpMenuPayload(interaction.guildId)).catch(() => {});
    return true;
  }
  return false;
}
