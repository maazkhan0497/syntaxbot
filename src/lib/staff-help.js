/**
 * `/staff info` — the staff help panel.
 *
 * One embed plus a row of buttons. Each button opens a private copy of one
 * section: moderation guidelines, moderation commands and how to use them,
 * XP and Shard boosts, staff ranks and quotas, and appeals. Nothing here is
 * tied to a specific game or community.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { config } from './config.js';

const ACCENT = 0x5865f2;
const ID_PREFIX = 'shelp';

export const SECTIONS = [
  { key: 'moderation', label: 'Moderation', style: ButtonStyle.Primary },
  { key: 'commands', label: 'Mod Commands', style: ButtonStyle.Primary },
  { key: 'boosts', label: 'XP & Shard Boosts', style: ButtonStyle.Success },
  { key: 'staff', label: 'Staff Ranks', style: ButtonStyle.Secondary },
  { key: 'rpg', label: 'RPG & Economy', style: ButtonStyle.Secondary },
  { key: 'appeals', label: 'Appeals', style: ButtonStyle.Secondary },
];

function sectionButtons() {
  const rows = [];
  for (let index = 0; index < SECTIONS.length; index += 2) {
    rows.push(
      new ActionRowBuilder().addComponents(
        ...SECTIONS.slice(index, index + 2).map((section) =>
          new ButtonBuilder()
            .setCustomId(`${ID_PREFIX}:${section.key}`)
            .setLabel(section.label)
            .setStyle(section.style),
        ),
      ),
    );
  }
  if (config.publicUrl) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Dashboard').setStyle(ButtonStyle.Link).setURL(config.publicUrl),
      ),
    );
  }
  return rows;
}

export function staffHelpEmbed(guild) {
  const name = guild?.name || 'this server';
  return new EmbedBuilder()
    .setColor(ACCENT)
    .setAuthor({ name: `${name} · staff help`, iconURL: guild?.iconURL?.({ size: 128 }) || undefined })
    .setTitle('Staff help panel')
    .setDescription(
      [
        'Staff tools for moderation, quotas and boosts. Use the buttons below to read each section.',
        '',
        '**Quick reference**',
        '• `/warn` · `/kick` · `/ban` · `/timeout` · `/jail`',
        '• `/staff rank list` · `/staff quota check` · `/staff stats view`',
        '• `/xpboost` for server-wide XP multipliers; personal boost items are activated with `/xpboost item:<key>`.',
        '',
        '-# Only staff with the right permissions can run the moderation commands.',
      ].join('\\n'),
    )
    .setFooter({ text: `${name} · staff help` });
}

export function staffHelpPayload(guild) {
  return {
    embeds: [staffHelpEmbed(guild)],
    components: sectionButtons(),
    allowedMentions: { parse: [] },
  };
}

/* ---------------------------------------------------------------- sections */

function moderationEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🛡️ Moderation guidelines')
    .setDescription(
      [
        '**What staff will do**',
        '• First offences usually get a warning with the rule that was broken.',
        '• Repeated or serious offences lead to a timeout, then a kick or ban.',
        '• Raiding, scams, exploits and slurs are an immediate ban.',
        '• Every action is logged with the reason, so appeals have something to check.',
        '',
        '**What we expect from you**',
        '• Read the reason before arguing — most warnings are self-explanatory.',
        '• Do not argue with staff in public channels. Open a ticket.',
        '• Do not mini-mod. Report the message or ping a moderator once.',
        '• Do not evade a mute or ban with an alt account; that makes it permanent.',
        '',
        '-# Punishments scale with severity and history, not with who you know.',
      ].join('\\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · moderation` });
}

function commandsEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🛠️ Moderation commands')
    .setDescription(
      [
        '**`/warn member:@user reason:...`** — warn a member. Add `history:true` to view their warnings.',
        '**`/kick member:@user reason:...`** — remove a member from the server.',
        '**`/ban member:@user reason:... delete_days:N`** — ban a member and optionally clear recent messages.',
        '**`/timeout member:@user minutes:N reason:...`** — time a member out.',
        '**`/jail member:@user reason:...`** — jail a member (strips roles).',
        '',
        '**Hierarchy and permissions**',
        '• You cannot act on members with equal or higher roles.',
        '• Each command needs the matching Discord permission (Manage Messages, Kick, Ban, Moderate, etc.).',
        '• Bot role must be above the target for the action to succeed.',
        '',
        '**Statistics**',
        '• `/staff stats view` shows 7-day, 14-day and all-time moderation totals.',
      ].join('\\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · mod commands` });
}

function boostsEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('⚡ XP and Shard boosts')
    .setDescription(
      [
        '**Server-wide boost (staff)**',
        '• `/xpboost multiplier:2 minutes:60` starts a server XP multiplier. Needs Manage Server.',
        '• `/xpboost` with no options shows the current boost.',
        '',
        '**Personal boost items (members)**',
        '• Boost items bought in `/shop` (Boosts category) are stored in your inventory instead of activating at once.',
        '• Activate one anytime with `/xpboost item:<item key>` (for example `xp_10_30m`).',
        '• An active personal boost runs for its full duration from the moment you activate it.',
        '• Only one XP boost and one Shard boost can be active at a time per member.',
        '',
        '**Shard boosts** work the same way and use the `gold_...` item keys.',
      ].join('\\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · boosts` });
}

function staffEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('👥 Staff ranks and quotas')
    .setDescription(
      [
        '**Ranks**',
        '• `/staff rank list` shows staff roles in Discord role order.',
        '• `/staff rank set role:@role ...` adds or updates a rank with quota targets.',
        '',
        '**Quotas**',
        '• `/staff quota check period:weekly` evaluates a completed period and issues strikes.',
        '• Add `dry_run:true` to preview without recording.',
        '• `/staff quota strikes` shows recent strikes.',
        '',
        '**Promotions**',
        '• `/staff message view` / `edit` / `reset` manage the promotion announcement template.',
        '• `/promote` and `/demote` move members between ranks.',
        '',
        '**Owner and Co-Owner roles** are always exempt from quotas and strikes.',
      ].join('\\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · staff` });
}

function appealsEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('⚖️ Appeals')
    .setDescription(
      [
        '• Open a ticket with your user id, what happened and why you think it was wrong.',
        '• Appeals are answered by a different staff member than the one who acted where possible.',
        '• Do not argue in public channels; use a ticket.',
        '',
        '-# Punishments scale with severity and history, not with who you know.',
      ].join('\\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · appeals` });
}

function rpgEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🩸 RPG and economy commands')
    .setDescription(
      [
        '**Economy** — `/daily`, `/work`, `/fish`, `/hunt`, `/mine`, `/beg`, `/crime`, `/explore`, `/scavenge`, `/pick`, `/rob`, `/balance`, `/rich`, `/invest`, `/give`, `/trade`, `/messages`.',
        '**Shop & items** — `/shop`, `/grant` (owner).',
        '**Gear & inventory** — `/gear`, `/bracket`, `/inventory`, `/market`, `/role`, `/roll`.',
        '**Titan RPG** — `/job`, `/quest`, `/character`, `/craft`, `/expedition`, `/clan`, `/pet`, `/auction`, `/property`.',
        '**Levels** — `/rank`, `/xp`, `/xpleaderboard`, `/levelrewards`, `/xpboost`, `/leaderboard`.',
        '',
        '**How staff use them**',
        '• Economy and RPG commands are available to all members; staff moderate misuse.',
        '• `/grant` is bot-owner only and can give Shards, items or gear.',
        '• `/balance` and `/rich` help check wealth when handling disputes.',
        '• `/inventory` and `/gear` show what a member owns.',
        '• Boosts: `/xpboost` for server-wide; personal boosts via `/xpboost item:<key>`.',
        '',
        '-# See `/help` for the full list and descriptions.',
      ].join('\\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · rpg & economy` });
}

const BUILDERS = {
  moderation: moderationEmbed,
  commands: commandsEmbed,
  boosts: boostsEmbed,
  staff: staffEmbed,
  rpg: rpgEmbed,
  appeals: appealsEmbed,
};

export function sectionEmbed(key, guild) {
  const build = BUILDERS[key];
  return build ? build(guild) : null;
}

async function replyEphemeral(interaction, payload) {
  const body = typeof payload === 'string'
    ? { content: payload, flags: MessageFlags.Ephemeral }
    : { ...payload, flags: MessageFlags.Ephemeral };
  try {
    if (interaction.replied || interaction.deferred) await interaction.followUp(body);
    else await interaction.reply(body);
  } catch {
    /* interaction already closed */
  }
}

export async function handleStaffHelpComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  const [prefix, section] = String(interaction.customId || '').split(':');
  if (prefix !== ID_PREFIX) return false;

  const embed = sectionEmbed(section, interaction.guild);
  if (!embed) {
    await replyEphemeral(interaction, 'That section is not available. Run `/staff info` for a fresh panel.');
    return true;
  }

  const ephemeral = Boolean(interaction.message?.flags?.has?.(MessageFlags.Ephemeral));
  const payload = { embeds: [embed], components: sectionButtons(), allowedMentions: { parse: [] } };
  try {
    if (ephemeral && typeof interaction.update === 'function') {
      await interaction.update(payload);
    } else {
      await replyEphemeral(interaction, payload);
    }
  } catch {
    await replyEphemeral(interaction, 'That panel expired. Run `/staff info` for a fresh one.');
  }
  return true;
}
