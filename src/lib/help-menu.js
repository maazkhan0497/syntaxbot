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
  ['snipe [count]', 'The most recently deleted messages in this channel (up to 5, last ten minutes).'],
  ['jail @member [reason]', 'Strip a member’s roles and lock them to #jail until they are unjailed.'],
  ['unjail @member', 'Give a jailed member their saved roles back and remove the Jail role.'],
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
      ['earning', 'every way to earn Shards'],
      ['cd', 'your remaining RPG cooldowns'],
      ['assets', 'your net worth by category'],
      ['rich', 'the richest Shard holders in this server'],
      ['invest', 'stake Shards on a risky venture'],
      ['give', 'gift Shards, cards or gear to a member'],
      ['trade', 'swap Shards, collectibles and gear with another member'],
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
      ['roll', 'spend Shards on a daily-restocked collectible roll'],
      ['inventory', 'your role cards, gear, items and property'],
      ['role', 'manage, equip, hide or gift the roles you own'],
      ['show', 'browse weapons, armor, helmets, boots and rings'],
      ['sword', 'your swords, class, durability and equipped status'],
      ['armor', 'your armor, class, durability and equipped status'],
      ['helmet', 'your helmets, class and durability'],
      ['foot', 'your boots, class and durability'],
      ['rings', 'your rings, boosts and their effects'],
      ['merge', 'merge three matching gear pieces into the next class'],
      ['market', 'buy and sell member roles, spare rings and rank cards'],
      ['bracket', 'sell spare roles, rings and rank cards to the bot'],
      ['grant', 'bot owner only: give Shards, shop items or gear'],
    ],
  },
  {
    key: 'levels',
    emoji: '🏆',
    label: 'Levels & rankings',
    description: 'XP, rank cards, boosts and leaderboards',
    entries: [
      ['rank', 'your or another member’s XP rank card'],
      ['xp', 'view XP or configure leveling and rewards'],
      ['xpleaderboard', 'the top 10 XP earners'],
      ['levelrewards', 'role rewards for reaching levels'],
      ['xpinfo', 'how XP is earned and the current settings'],
      ['xpboost', 'view or start a temporary XP multiplier'],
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
      ['demotivator', 'demotivational poster'],
      ['rage', 'rage comic from generated panels'],
      ['comics', 'comic strip from recent conversation'],
      ['mock', 'repeat text or a member’s message in mocking case'],
    ],
  },
  {
    key: 'automation',
    emoji: '🤖',
    label: 'Automation & learning',
    description: 'Automatic posts, replies, reactions and what I learn',
    entries: [
      ['autogen', 'set up automatic message generation'],
      ['randominterval', 'randomise that timer'],
      ['event', 'post when something happens on the server'],
      ['autoresponder', 'automatic replies when a phrase appears'],
      ['autoreacter', 'automatic reactions when a phrase appears'],
      ['filters', 'words that are never learned from messages'],
      ['read', 'which channels I may learn from'],
      ['prefix', 'set or disable the legacy command prefix'],
      ['togglelinks', 'allow or neutralise links in generated content'],
      ['togglementions', 'allow or forbid mentions in generated content'],
    ],
  },
  {
    key: 'server',
    emoji: '🛡️',
    label: 'Server & setup',
    description: 'Verification, welcome, info panels and settings',
    entries: [
      ['config', 'view and change bot configuration'],
      ['wizard', 'guided setup: channels, automation and content types'],
      ['language', 'change the language of bot responses'],
      ['embed', 'post a custom embed'],
      ['verify', 'OAuth gate, onboarding questions, channel locks and backups'],
      ['welcome', 'welcome embed for new members'],
      ['serverinfo', 'server information panel with rules and guidelines'],
      ['information', 'statistics about what I learned here'],
      ['modstats', 'record and view moderation statistics'],
      ['warn', 'warn a member or review warning history'],
      ['timeout', 'time out a member for a chosen duration'],
      ['kick', 'kick a member from the server'],
      ['ban', 'ban a member and optionally clear recent messages'],
      ['afk', 'set an AFK note that pings will show'],
      ['botinfo', 'bot status, uptime and invite link'],
      ['premium', 'premium features and activation'],
      ['help', 'this menu'],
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
      ['staff', 'staff ranks, announcement template and rank ladder'],
      ['setupstaffroles', 'create every staff role, for AOTR Type 1 or Member Rush 1'],
      ['setupchannels', 'recreate every category and channel, for AOTR Type 1 or Member Rush 1'],
      ['setuppermissions', 'configure member and staff permissions, for AOTR Type 1 or Member Rush 1'],
      ['staffquota', 'public message, ticket and weekly invite quota progress'],
      ['ticket', 'log support tickets and check monthly counts'],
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
    key: 'owner',
    emoji: '🔧',
    label: 'Owner tools',
    description: 'Bot-owner commands and member data controls',
    entries: [
      ['botowner', 'manage bot owners or give the original owner my role'],
      ['botjoin', 'add the bot to any server and keep it there'],
      ['renamecommand', 'rename any slash command'],
      ['deploy', 're-register the slash commands'],
      ['uwulock', 'lock a member into UwU speech for a set time'],
      ['lisplock', 'lock a member into lisp speech for a set time'],
      ['shakelock', 'lock a member into shaky text for a set time'],
      ['unlock', 'remove a speech lock'],
      ['wipe', 'delete message data I have stored'],
      ['requestdata', 'download the data stored about a member'],
      ['the-worst', 'password-protected server reset'],
    ],
  },
];

if (HELP_CATEGORIES.length > MAX_OPTIONS) {
  throw new Error(`/help has ${HELP_CATEGORIES.length} categories but a select menu allows ${MAX_OPTIONS}.`);
}

export function helpCategoryByKey(key) {
  return HELP_CATEGORIES.find((category) => category.key === key) || null;
}

/** Every command mentioned in the menu, with the category that lists it. */
export function helpCommandNames() {
  return HELP_CATEGORIES.flatMap((category) => category.entries.map(([command]) => command));
}

function shown(command) {
  return `/${registeredCommandName(command)}`;
}

export function helpOverviewEmbed() {
  const lines = HELP_CATEGORIES.map((category) => `${category.emoji} **${category.label}** | ${category.description}`);
  return new EmbedBuilder()
    .setColor(config.colors.brand)
    .setAuthor({ name: 'PATHS Help Menu' })
    .setDescription([
      '**ℹ️ Learn more** about what **PATHS** has to offer.',
      '',
      ...lines,
      '',
      '🔒 **Secret commands** | every bare-text trigger with its use is listed in the next embed.',
    ].join('\n').slice(0, 4096));
}

function secretLines(entries) {
  return entries.map(([usage, description]) => `\`${usage}\` — ${description}`).join('\n');
}

/** Every bare-text command, with its usage, on one embed. */
export function helpSecretEmbed() {
  return new EmbedBuilder()
    .setColor(config.colors.muted)
    .setAuthor({ name: 'PATHS Help Menu · Secret commands' })
    .setDescription([
      '🔒 **Secret commands**',
      'Type these as normal messages — no slash, no prefix and no menu entry.',
      'Giveaway commands need Manage Server, Manage Messages, or a role with “Giveaway” and Host/Manager/Admin in its name.',
    ].join('\n'))
    .addFields(
      { name: 'Moderation & message tools', value: secretLines(SECRET_COMMANDS).slice(0, 1024) },
      { name: 'Giveaway · start and finish', value: secretLines(GIVEAWAY_COMMAND_HELP.slice(0, 3)).slice(0, 1024) },
      { name: 'Giveaway · manage and list', value: secretLines(GIVEAWAY_COMMAND_HELP.slice(3, 7)).slice(0, 1024) },
      { name: 'Giveaway · bonus entries & prize codes', value: secretLines(GIVEAWAY_COMMAND_HELP.slice(7)).slice(0, 1024) },
    )
    .setFooter({ text: 'Every secret command · press Back to return to the categories' });
}

export function helpCategoryEmbed(key) {
  const category = helpCategoryByKey(key);
  if (!category) return null;
  const lines = category.entries.map(([command, description]) => `\`${shown(command)}\` — ${description}`);
  return new EmbedBuilder()
    .setColor(config.colors.brand)
    .setAuthor({ name: `PATHS Help Menu · ${category.label}` })
    .setDescription([`**${category.emoji} ${category.label}**`, category.description, '', ...lines].join('\n').slice(0, 4096))
    .setFooter({ text: 'Use the menu to switch category · /help to start over' });
}

export function helpSelectRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(HELP_SELECT_ID)
      .setPlaceholder('Select a help category')
      .addOptions(
        HELP_CATEGORIES.map((category) => ({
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

export function helpSecretRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(HELP_SECRET_ID)
      .setLabel('Secret commands')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('🔒'),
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
 * The first screen: the category overview, the full secret-commands section,
 * the category menu, the secret-commands button and the dashboard link.
 */
export function helpMenuPayload() {
  return {
    embeds: [helpOverviewEmbed(), helpSecretEmbed()],
    components: [helpSelectRow(), helpSecretRow(), helpDashboardRow()],
    allowedMentions: { parse: [] },
  };
}

/**
 * Handles the category select and the back button. Returns true when the
 * interaction belonged to the help menu.
 */
export async function handleHelpComponent(interaction) {
  if (interaction.isStringSelectMenu() && interaction.customId === HELP_SELECT_ID) {
    const embed = helpCategoryEmbed(interaction.values?.[0]);
    if (!embed) {
      await interaction.reply({ content: 'That category is not available. Run `/help` again.', ephemeral: true }).catch(() => {});
      return true;
    }
    await interaction.update({ embeds: [embed], components: [helpBackRow()] }).catch(() => {});
    return true;
  }
  if (interaction.isButton() && interaction.customId === HELP_SECRET_ID) {
    await interaction.update({ embeds: [helpSecretEmbed()], components: [helpBackRow()] }).catch(() => {});
    return true;
  }
  if (interaction.isButton() && interaction.customId === HELP_BACK_ID) {
    await interaction.update(helpMenuPayload()).catch(() => {});
    return true;
  }
  return false;
}
