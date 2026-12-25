import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from 'discord.js';

/**
 * Welcome / rules panel for the Blox Fruits server.
 *
 * The panel message holds one embed and five button rows. Every button sends
 * its own section back as an ephemeral embed, so only the clicker sees it.
 * The banner is the file attached to the panel message; set
 * BLOX_PANEL_BANNER_URL to an HTTPS image URL to use a hosted banner instead.
 */
export const BLOX_PANEL_PREFIX = 'bloxpanel';
export const BLOX_PANEL_BANNER_FILE = 'blox-fruits-banner.png';
export const BLOX_PANEL_FOOTER = 'Enjoy the server, trade safely, and happy grinding! 🍎⚔️🌊👑';
export const BLOX_PANEL_COLOR = 0x3498db;

const MAIN_TITLE = '🏴‍☠️ Welcome to our Blox Fruits Server!';
const MAIN_DESCRIPTION = [
  "Welcome aboard, Pirate! ⚓ Whether you're here to grind, trade fruits, join raids, hunt Leviathans, or hit 3M+ Bounty with the crew, you've found your place.",
  '',
  'Explore the server rules & info using the buttons below!',
].join('\n');

const SECTIONS = {
  rules: {
    label: 'RULES',
    style: ButtonStyle.Danger,
    title: '🔴 RULES — Core Server Rules',
    color: 0xe74c3c,
    description: [
      '**`01`** 🚫 **No Scamming, Bullying, or Toxicity** 🤬',
      '╰┈➤ Scamming trades/fruits, harassment, bullying, hate speech, slurs, or toxic drama is **strictly forbidden** ⛔. Violators will be **kicked 👢 or permanently banned 🔨**.',
      '',
      '**`02`** ⚓ **Crew Requirements (3M+ Bounty)** 🏆',
      '╰┈➤ Want to join the crew? You must have **3M+ Bounty** 💰🔥. Post your **Roblox Username 🎮** and **Current Bounty 💎** in the crew channel so the owner 👑 can review you!',
      '',
      '**`03`** 📂 **Use the Correct Channels Only** 🧭',
      '╰┈➤ Post **fruit values 📊**, **W/F/L checks ⚖️**, **trades 🔄**, and **Blox Fruits videos/clips 🎬** **ONLY** in their designated channels! Keep every channel clean & on-topic! 🧹✨',
      '',
      '**`04`** 🔞 **No Inappropriate Content (Strictly SFW)** ❌',
      '╰┈➤ Never post NSFW, explicit, gore 🩸, suggestive, or offensive images 🖼️, videos 🎥, GIFs, links, or avatars anywhere in the server! 🛡️',
      '',
      '**`05`** 🔇 **No Chatting in This Channel** 🤫',
      '╰┈➤ Keep this rules channel clean 📌—**do NOT send messages here** 🚫💬. Use the general chat channels for all conversations! 🗣️✨',
    ].join('\n'),
  },
  crew: {
    label: 'CREW & ROLES INFO',
    style: ButtonStyle.Success,
    title: '🟢 CREW & ROLES INFO',
    color: 0x2ecc71,
    description: [
      '- To apply for our crew, you must have **3M+ Bounty** 💰 and submit your **Roblox Username** + **Current Bounty** in the crew channel.',
      '- Staff hierarchy: Community Manager → Deputy Community Manager → Head Admin → Admin → Junior Admin → Head Mod → Senior Mod → Moderator → Trial Mod → Support Staff / Event Manager / Partnership Manager / Middleman.',
    ].join('\n'),
  },
  moderation: {
    label: 'MODERATION GUIDELINES',
    style: ButtonStyle.Primary,
    title: '🔵 MODERATION GUIDELINES — Safety, Spam & ToS',
    color: 0x3498db,
    description: [
      '**`01`** 🔗 **No Spam, Self-Promo, or Suspicious Links** 🕵️',
      "╰┈➤ Don't flood chat 💬, mass-ping 🔔, beg for fruits/Nitro, advertise servers 📢, or send phishing/malicious links 🎣🚫.",
      '',
      '**`02`** 🎙️ **Voice Chat Courtesy** 🔊',
      '╰┈➤ No ear-rape, mic spam, soundboard abuse, loud screaming, or recording voice chats without permission! 🎧❌',
      '',
      '**`03`** 🔐 **Zero Tolerance for Doxxing, Threats & Raiding** 🚨',
      '╰┈➤ Never leak personal info (PII), threaten anyone, impersonate staff 🎭, or participate in server raids or ban evasion. ⛔',
      '',
      '**`04`** ⚖️ **Follow Roblox & Discord ToS** 📋',
      '╰┈➤ By staying here, you agree to follow all **Roblox Terms of Service 🎮** and **Discord Community Guidelines 💙**. Staff decisions are final! 👑',
    ].join('\n'),
  },
  trading: {
    label: 'TRADING GUIDELINES',
    style: ButtonStyle.Primary,
    title: '🔵 TRADING GUIDELINES',
    color: 0x3498db,
    description: [
      '**`01`** 💸 **No Cross-Trading or Fake Middlemen** 🎭',
      '╰┈➤ Trading Blox Fruits items for **Robux 💵, real money 💳, gift cards, accounts, or other games 🎮** is strictly bannable! Never trust shady middlemen or "go first" deals! 🚫',
      '',
      '**`02`** ❄️ **No Trade Scams or Phishing Links** 🔗',
      '╰┈➤ Using **trade-freeze scripts**, bait-and-switch trades, fake value sheets, or account-stealing links = **instant permanent ban** 🔨⛔.',
      '',
      '**`03`** 🍇 **No Fruit Begging** 🙏',
      "╰┈➤ Don't spam chats begging for permanent fruits, free fruits, or carries—use the proper help/raid channels and ask politely! ✨",
    ].join('\n'),
  },
  game: {
    label: 'GAME & EVENT GUIDELINES',
    style: ButtonStyle.Primary,
    title: '🔵 GAME & EVENT GUIDELINES',
    color: 0x3498db,
    description: [
      '**`01`** 💻 **Zero Exploits, Hacks, or Scripts** 🐛',
      '╰┈➤ Auto-farm, bounty scripts, speed hacks, fruit finders, or bug/glitch abuse violate Blox Fruits rules & Roblox ToS. **Zero tolerance — instant permanent ban!** 🔨🚨',
      '',
      '**`02`** ⚔️ **Respectful PvP & No Unwanted Hunting** 🎯',
      '╰┈➤ In private servers or crew grinding, **no bounty hunting or jumping players** without permission 🤝. Keep 1v1s fair—no running, teaming, or toxic "ez" spam! 😈❌',
      '',
      '**`03`** 🌊 **Sea Events, Raids & Trials Etiquette** 🐉',
      '╰┈➤ During **Leviathan hunts, Mirage Island 🌙, Race V4 Trials 🧬, or Raids 🔥**: play as **Marine** when asked ⚓, listen to the host 👑, stay on the boat ⛵, and **don\'t steal NPC kills** or start bosses early!',
    ].join('\n'),
  },
  punishment: {
    label: 'PUNISHMENT SYSTEM',
    style: ButtonStyle.Secondary,
    title: '⚪ PUNISHMENT SYSTEM',
    color: 0x95a5a6,
    description: [
      '> 🟨 **1st Offense:** Verbal / Formal Warning',
      '> 🟧 **2nd Offense:** Timeout / Mute 🔇',
      '> 🟥 **3rd Offense:** Kick from Server 👢',
      '> ⬛ **Severe Offense:** **Permanent Ban** 🔨 *(Scamming, Exploits, Cross-Trading, NSFW, Doxxing)*',
    ].join('\n'),
  },
};

/** Button rows and the friendly order shown on the panel. */
const ROWS = [
  ['rules', 'crew'],
  ['moderation'],
  ['trading'],
  ['game'],
  ['punishment'],
];

/** Section keys in the order of the buttons. */
export const BLOX_PANEL_SECTIONS = ROWS.flat();

/** The banner image URL used by the main embed. */
export function bloxPanelBanner() {
  const custom = String(process.env.BLOX_PANEL_BANNER_URL || '').trim();
  return custom || `attachment://${BLOX_PANEL_BANNER_FILE}`;
}

/** Main embed shown above the buttons. */
export function bloxPanelMainEmbed() {
  return new EmbedBuilder()
    .setColor(BLOX_PANEL_COLOR)
    .setTitle(MAIN_TITLE)
    .setDescription(MAIN_DESCRIPTION)
    .setImage(bloxPanelBanner())
    .setFooter({ text: BLOX_PANEL_FOOTER });
}

/** Ephemeral embed for one section, or null when the section is unknown. */
export function bloxPanelSectionEmbed(key) {
  const section = SECTIONS[key];
  if (!section) return null;
  return new EmbedBuilder()
    .setColor(section.color)
    .setTitle(section.title)
    .setDescription(section.description)
    .setFooter({ text: BLOX_PANEL_FOOTER });
}

/** The button rows in panel order. */
export function bloxPanelRows() {
  return ROWS.map((keys) => new ActionRowBuilder().addComponents(
    keys.map((key) => new ButtonBuilder()
      .setCustomId(`${BLOX_PANEL_PREFIX}:${key}`)
      .setLabel(SECTIONS[key].label)
      .setStyle(SECTIONS[key].style)),
  ));
}

/** Full message payload for the panel (embed + buttons; attach the banner file too). */
export function bloxPanelPayload() {
  return {
    embeds: [bloxPanelMainEmbed()],
    components: bloxPanelRows(),
    allowedMentions: { parse: [] },
  };
}

/** Returns true when the interaction was one of the panel buttons. */
export async function handleBloxPanelComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  const customId = String(interaction.customId || '');
  if (!customId.startsWith(`${BLOX_PANEL_PREFIX}:`)) return false;
  const key = customId.slice(BLOX_PANEL_PREFIX.length + 1);
  const embed = bloxPanelSectionEmbed(key);
  if (!embed) {
    await interaction.reply({ content: 'That section is not available.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }
  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return true;
}
