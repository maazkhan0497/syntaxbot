/**
 * `/serverinfo` — the public server information panel.
 *
 * One embed with the server's real numbers (owner, age, members, boosts,
 * channels, roles, emojis, verification, economy) and a row of buttons that
 * open the community guidelines: rules, roles, moderation, carries, trading and
 * how to invite people. Everything is read from the live guild, so the panel
 * never shows a hardcoded member count.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { config } from './config.js';
import { formatShards, RPG } from './rpg-config.js';
import { economySummary } from './rpg-db.js';
import { countRankedMembers } from './xp.js';
import { ROLE_ITEMS } from './rpg-catalog.js';

const ACCENT = 0x5865f2;
const ID_PREFIX = 'sinfo';

const VERIFICATION_LEVELS = {
  0: 'None',
  1: 'Low — verified email',
  2: 'Medium — registered 5+ minutes',
  3: 'High — member for 10+ minutes',
  4: 'Highest — verified phone',
};

export const SECTIONS = [
  { key: 'rules', label: 'Rules', style: ButtonStyle.Danger },
  { key: 'roles', label: 'Roles Info', style: ButtonStyle.Success },
  { key: 'moderation', label: 'Moderation Guidelines', style: ButtonStyle.Primary },
  { key: 'carry', label: 'Carry Guidelines', style: ButtonStyle.Primary },
  { key: 'trading', label: 'Trading Guidelines', style: ButtonStyle.Primary },
  { key: 'invite', label: 'Invite Tutorial', style: ButtonStyle.Secondary },
];

const num = (value) => Number(value || 0).toLocaleString('en-US');

function channelCounts(guild) {
  const channels = [...(guild?.channels?.cache?.values?.() || [])];
  const text = channels.filter(
    (channel) => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement,
  ).length;
  const voice = channels.filter((channel) => channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice).length;
  const forum = channels.filter((channel) => channel.type === ChannelType.GuildForum).length;
  const categories = channels.filter((channel) => channel.type === ChannelType.GuildCategory).length;
  return { text, voice, forum, categories };
}

function roleCount(guild) {
  const roles = [...(guild?.roles?.cache?.values?.() || [])];
  return Math.max(0, roles.filter((role) => role.id !== guild?.id).length);
}

function createdLine(guild) {
  const seconds = Math.floor(Number(guild?.createdTimestamp || 0) / 1000);
  if (!seconds) return 'Unknown';
  return `<t:${seconds}:D> (<t:${seconds}:R>)`;
}

function sectionButtons({ link = true } = {}) {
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
  if (link && config.publicUrl) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Website').setStyle(ButtonStyle.Link).setURL(config.publicUrl),
      ),
    );
  }
  return rows;
}

/* ------------------------------------------------------------------ overview */

export function serverInfoEmbed(guild) {
  const counts = channelCounts(guild);
  const members = Number(guild?.memberCount ?? guild?.members?.cache?.size ?? 0);
  const boosts = Number(guild?.premiumSubscriptionCount ?? 0);
  const tier = Number(guild?.premiumTier ?? 0);
  const economy = guild?.id ? economySummary(guild.id) : { members: 0, shards: 0 };
  const ranked = guild?.id ? countRankedMembers(guild.id) : 0;
  const name = guild?.name || 'This server';

  const embed = new EmbedBuilder()
    .setColor(ACCENT)
    .setAuthor({ name: `${name} · server information`, iconURL: guild?.iconURL?.({ size: 128 }) || undefined })
    .setTitle(`Welcome to ${name}`.slice(0, 256))
    .setDescription(
      [
        `Welcome to **${name}** — a community for Attack on Titan Revolution players, traders and anime fans.`,
        '',
        'Whether you are grinding AOTR, trading items and Titan Shards, or just looking for people to chill with, you have found your place.',
        '',
        '**Explore the server with the buttons below.**',
        '-# Rules · roles · moderation · carries · trading · invites',
      ].join('\n'),
    )
    .addFields(
      { name: '👑 Owner', value: guild?.ownerId ? `<@${guild.ownerId}>` : 'Unknown', inline: true },
      { name: '📅 Created', value: createdLine(guild), inline: true },
      { name: '👥 Members', value: `${num(members)}`, inline: true },
      { name: '🚀 Boosts', value: `${num(boosts)} · Tier ${tier}`, inline: true },
      { name: '💬 Channels', value: `${num(counts.text)} text · ${num(counts.voice)} voice`, inline: true },
      { name: '🎭 Roles', value: `${num(roleCount(guild))}`, inline: true },
      { name: '😄 Emojis', value: `${num(guild?.emojis?.cache?.size ?? 0)}`, inline: true },
      { name: '🛡️ Verification', value: VERIFICATION_LEVELS[Number(guild?.verificationLevel ?? 0)] || 'Unknown', inline: true },
      { name: '🏆 Ranked members', value: `${num(ranked)}`, inline: true },
      { name: `${RPG.currency.emoji} Titan Shards in circulation`, value: formatShards(economy.shards), inline: false },
    )
    .setFooter({ text: `${name} · use the buttons to read the guidelines` });

  const icon = guild?.iconURL?.({ size: 256 });
  if (icon) embed.setThumbnail(icon);
  const banner = guild?.bannerURL?.({ size: 1024 });
  if (banner) embed.setImage(banner);
  return embed;
}

export function serverInfoPayload(guild) {
  return {
    embeds: [serverInfoEmbed(guild)],
    components: sectionButtons(),
    allowedMentions: { parse: [] },
  };
}

/* ------------------------------------------------------------------ sections */

function rulesEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('📜 Server rules')
    .setDescription(
      [
        '**1. Respect everyone.** No harassment, slurs, hate speech or personal attacks — in chat, DMs, voice or trades.',
        '**2. Keep it clean.** No NSFW, gore, shock content or illegal material.',
        '**3. Use the right channel.** Trades go to trading, carries to carries, builds and values to their channels. Keep general chat on topic.',
        '**4. No spam.** No mass mentions, copy-paste walls, self-bots or repeated advertising. Invite links need staff approval.',
        '**5. No advertising in DMs.** Do not DM members to sell, promote or beg.',
        '**6. Trade safely.** Follow the trading guidelines, use a middleman for high-value deals and never send first without one.',
        '**7. Follow Discord’s Terms of Service** and the AOTR rules — no exploits, scams, account sales or real-money trades.',
        '**8. Staff word is final.** Warnings and mutes are not arguments. If you disagree, open a ticket instead of arguing in chat.',
        '',
        '-# Breaking a rule can lead to a warn, mute, kick or ban depending on severity and history.',
      ].join('\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · rules` });
}

function rolesEmbed(guild) {
  const collectible = [...ROLE_ITEMS].sort((a, b) => b.price - a.price);
  const cheapest = collectible[collectible.length - 1];
  const priciest = collectible[0];
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('🎭 Roles information')
    .setDescription(
      [
        `This server has **${num(roleCount(guild))}** roles, including colour roles, staff roles and collectible role cards.`,
        '',
        '**How to get roles**',
        `• **Collectible roles** — buy a card in \`/shop roles\` and the Discord role is added to you immediately. Prices run from ${formatShards(cheapest?.price ?? 0)} to ${formatShards(priciest?.price ?? 0)}.`,
        '• **Level roles** — earn XP by chatting; level rewards are handed out automatically.',
        '• **Roll rewards** — `/roll` can drop a role card that you can equip with `/role manage`.',
        '• **Market** — members can list spare role cards for sale in `/market`.',
        '• **Staff roles** — earned through activity and given by the staff team, never bought.',
        '',
        '**Good to know**',
        '• You wear one collectible role at a time; `/role manage action:Hide` removes it.',
        '• A role you own can be gifted with `/role manage` → gift, or sold in the market.',
        '• Do not ask staff for free roles — the shop and roll system is how they are earned.',
      ].join('\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · roles` });
}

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
        '• Do not mini-mod. Report the message with the report button or ping a moderator once.',
        '• Do not evade a mute or ban with an alt account; that makes it permanent.',
        '',
        '**Appeals**',
        '• Open a ticket with your user id, what happened and why you think it was wrong.',
        '• Appeals are answered by a different staff member than the one who acted where possible.',
        '',
        '-# Punishments scale with severity and history, not with who you know.',
      ].join('\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · moderation` });
}

function carryEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🎯 Carry guidelines')
    .setDescription(
      [
        '**Booking a carry**',
        '• Post your request in the carry channel with your build, the raid or boss, and the time you are available.',
        '• Wait for a carrier to accept. Do not open five requests for the same raid.',
        '• Agree the price and payment method before the run starts.',
        '',
        '**Paying**',
        `• Pay in ${RPG.currency.name} only — never real money, accounts or gift cards.`,
        '• High-value carries should use a staff middleman. Ask before the run, not after.',
        '• Do not pay the full amount upfront to a carrier with no vouches. Check `/vouches @member` first.',
        '',
        '**During the run**',
        '• Be online and ready at the agreed time; a no-show loses the slot.',
        '• Follow the carrier’s instructions — do not pull extra mobs or leave the group.',
        '• Leaving halfway still counts as a completed carry.',
        '',
        '**If something goes wrong**',
        '• Open a ticket with screenshots of the agreement and the payment.',
        '• Staff only refund what can be proven. Always keep proof.',
      ].join('\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · carries` });
}

function tradingEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🤝 Trading guidelines')
    .setDescription(
      [
        '**Before you trade**',
        '• Check the value first: `/values <item>` or ask in the values channel. Do not trade blind.',
        '• Check the other member’s reputation with `/vouches @member`.',
        '• Screenshot or record every agreement — proof is the only thing staff can act on.',
        '',
        '**Safe trading**',
        '• Use a staff middleman for anything high value. Both sides send to the middleman.',
        '• Never send first to a member with no vouches, even if they seem friendly.',
        '• Keep the trade inside the server. Deals made in DMs are not moderated.',
        '',
        '**AOTR specifics**',
        '• High-end AOTR trades commonly carry an 80,000–100,000 gem tax — agree who pays it before the trade.',
        '• Do not trade accounts, exploits or anything that breaks AOTR or Discord rules.',
        '',
        '**Scams**',
        '• Report with the full conversation, trade screen and user id in a ticket.',
        '• Confirmed scammers are banned and their vouches removed.',
        '• Fake vouches or vouch farming wipe your reputation and end in a ban.',
      ].join('\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · trading` });
}

function inviteEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x95a5a6)
    .setTitle('✉️ Invite tutorial')
    .setDescription(
      [
        '**Invite a friend to the server**',
        '1. Tap the server name at the top of the channel list.',
        '2. Choose **Invite People** (or **Invite**) and copy the link.',
        '3. Send it to your friend — they tap it and accept the invite.',
        '',
        '**After they join**',
        '• They land in the welcome channel and can verify with the button there.',
        '• Point them at the rules and roles channels before they start chatting.',
        '• Trading and carries only open up after verification.',
        '',
        '**Invite the bot to another server**',
        '• Server owners can use `/botjoin` with the server id, or the invite button on the website dashboard.',
        '',
        '**Links**',
        `• Dashboard: ${config.publicUrl}`,
        '• Commands: `/help` or the website command list',
        '',
        '-# Only share invites with people who actually want to be here. Mass-inviting or advertising gets links removed.',
      ].join('\n'),
    )
    .setFooter({ text: `${guild?.name || 'Server'} · invites` });
}

const BUILDERS = {
  rules: rulesEmbed,
  roles: rolesEmbed,
  moderation: moderationEmbed,
  carry: carryEmbed,
  trading: tradingEmbed,
  invite: inviteEmbed,
};

export function sectionEmbed(key, guild) {
  const build = BUILDERS[key];
  return build ? build(guild) : null;
}

/* -------------------------------------------------------------- interaction */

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

/** Handles every `sinfo:*` button; false means the interaction is not ours. */
export async function handleServerInfoComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  const [prefix, section] = String(interaction.customId || '').split(':');
  if (prefix !== ID_PREFIX) return false;

  const embed = sectionEmbed(section, interaction.guild);
  if (!embed) {
    await replyEphemeral(interaction, 'That section is not available. Run `/serverinfo` for a fresh panel.');
    return true;
  }

  // Pressing a button on the public panel opens a private copy; pressing one on
  // that private copy edits it in place instead of stacking new messages.
  const ephemeral = Boolean(interaction.message?.flags?.has?.(MessageFlags.Ephemeral));
  const payload = { embeds: [embed], components: sectionButtons(), allowedMentions: { parse: [] } };
  try {
    if (ephemeral && typeof interaction.update === 'function') {
      await interaction.update(payload);
    } else {
      await replyEphemeral(interaction, payload);
    }
  } catch {
    await replyEphemeral(interaction, 'That panel expired. Run `/serverinfo` for a fresh one.');
  }
  return true;
}
