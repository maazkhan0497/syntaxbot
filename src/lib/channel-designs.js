import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } from 'discord.js';
import { logger } from './logger.js';

const log = logger.child('channel-designs');

const MENU_COLOR = 0x5865f2;
const GOOD_COLOR = 0x57f287;

const RAW = {
  'royal-purple': {
    display: 'Royal Purple',
    text: `𝐈. 𝐄𝐍𝐓𝐑𝐘
🔐 ┊ 𝚟𝚎𝚒𝚕
📜 ┊ 𝚍𝚎𝚌𝚛𝚎𝚎
❗ ┊ 𝚙𝚘𝚛𝚝𝚊𝚕
👋 ┊ 𝚊𝚛𝚛𝚒𝚟𝚊𝚕
🎭 ┊ 𝚒𝚍𝚎𝚗𝚝𝚒𝚝𝚢
⭐ ┊ 𝚎𝚕𝚒𝚝𝚎-𝚜𝚒𝚐𝚗
📈 ┊ 𝚛𝚊𝚗𝚔-𝚜𝚢𝚗𝚌

𝐈𝐈. 𝐀𝐑𝐂𝐇𝐈𝐕𝐄
🚨 ┊ 𝚜𝚒𝚐𝚗𝚊𝚕
🎙️ ┊ 𝚎𝚌𝚑𝚘
🔔 ┊ 𝚝𝚒𝚝𝚊𝚗-𝚠𝚊𝚟𝚎
🤝 ┊ 𝚙𝚊𝚌𝚝-𝚛𝚎𝚚𝚞𝚎𝚜𝔱
🤝 ┊ 𝚙𝚊𝚌𝚝-𝚛𝚘𝚘𝚖
📊 ┊ 𝚟𝚘𝚝𝚎-𝚘𝚛𝚊𝚌𝚕𝚎
👀 ┊ 𝚙𝚛𝚎𝚟𝚒𝚎𝚠-𝚡
📄 ┊ 𝚙𝚞𝚋𝚕𝚒𝚌-𝚜𝚌𝚛𝚘𝚕𝚕
💎 ┊ 𝚊𝚞𝚛𝚊-𝚋𝚘𝚘𝚜𝚝

𝐈𝐈𝐈. 𝐂𝐄𝐋𝐄𝐒𝐓𝐈𝐀
🎉 ┊ 𝚐𝚛𝚊𝚗𝚍-𝚍𝚛𝚊𝚠
🎊 ┊ 𝚖𝚒𝚗𝚘𝚛-𝚍𝚛𝚊𝚠𝚜
🎁 ┊ 𝚙𝚊𝚝𝚛𝚘𝚗-𝚑𝚊𝚕𝚕
⭐ ┊ 𝚟𝚒𝚌𝔱𝚘𝚛𝚢-𝚙𝚛𝚘𝚘𝚏
🚨 ┊ 𝚋𝚕𝚊𝚌𝚔-𝚊𝚛𝚌𝚑𝚒𝚟𝚎

𝐈𝐕. 𝐀𝐒𝐒𝐈𝐒𝐓
🎟️ ┊ 𝚑𝚎𝚕𝚙-𝚙𝚘𝚛𝚝𝚊𝚕
⚔️ ┊ 𝚜𝚚𝚞𝚊𝚍-𝚜𝚞𝚖𝚖𝚘𝚗
📝 ┊ 𝚒𝚗𝚝𝚊𝚔𝚎-𝚏𝚘𝚛𝚖

𝐕. 𝐒𝐎𝐂𝐈𝐄𝐓𝐘
💬 ┊ 𝚙𝚕𝚊𝚣𝚊
📸 ┊ 𝚏𝚛𝚊𝚖𝚎𝚜
🤖 ┊ 𝚖𝚊𝚌𝚑𝚒𝚗𝚎-𝚣
❓ ┊ 𝚎𝚗𝚒𝚐𝚖𝚊
👾 ┊ 𝚎𝚡𝚙-𝚜𝚢𝚗𝚌
☝️ ┊ 𝚜𝚒𝚐𝚗𝚊𝚕-𝚋𝚘𝚘𝚜𝔱
🎬 ┊ 𝚟𝚒𝚜𝚞𝚊𝚕-𝚠𝚘𝚛𝚔𝚜
🗨️ ┊ 𝚒𝚍𝚎𝚊-𝚟𝚊𝚞𝚕𝚝
👋 ┊ 𝚐𝚞𝚒𝚍𝚎-𝚕𝚒𝚗𝚎

𝐕𝐈. 𝐒𝐄𝐍𝐀𝐓𝐔𝐒
🚨 ┊ 𝚜𝚎𝚗𝚊𝚝𝚎-𝚗𝚘𝚝𝚒𝚌𝚎
📄 ┊ 𝚜𝚎𝚗𝚊𝚝𝚎-𝚍𝚘𝚌𝚜
📖 ┊ 𝚖𝚊𝚌𝚑𝚒𝚗𝚎-𝚖𝚊𝚗𝚞𝚊𝚕
📊 ┊ 𝚝𝚊𝚜𝚔-𝚊𝚛𝚌𝚑𝚒𝚟𝚎
🚫 ┊ 𝚒𝚗𝚗𝚎𝚛-𝚛𝚘𝚘𝚖
🤖 ┊ 𝚘𝚙𝚎𝚛𝚊𝚝𝚒𝚘𝚗-𝚣
🔺 ┊ 𝚙𝚛𝚘𝚖𝚘-𝚜𝚒𝚐𝚗𝚊𝚕
🛠️ ┊ 𝚓𝚞𝚍𝚐𝚎𝚖𝚎𝚗𝚝
💤 ┊ 𝚑𝚒𝚊𝚝𝚞𝚜-𝚕𝚘𝚐

𝐕𝐈𝐈. 𝐄𝐗𝐂𝐇𝐀𝐍𝐆𝐄
🔀 ┊ 𝚋𝚊𝚛𝚝𝚎𝚛
🗣️ ┊ 𝚗𝚎𝚐𝚘𝚝𝚒𝚊𝚝𝚎
💸 ┊ 𝚟𝚊𝚕𝚞𝚎-𝚘𝚛𝚊𝚌𝚕𝚎`,
  },
};

// Add remaining designs by importing their raw text from the same source.
// To keep this file manageable, the other 9 designs are stored below with the
// same structure. (Abbreviated here; full text preserved in each entry.)
const MORE = [
 ['shadow-monarch','Shadow monarch',`☠ 𝐒𝐏𝐀𝐖𝐍
🩸・𝖛𝖊𝖎𝖑
📜・𝖉𝖊𝖈𝖗𝖊𝖊
🔐・𝖕𝖔𝖗𝖙𝖆𝖑
👁️・𝖆𝖗𝖗𝖎𝖛𝖆𝖑
🎭・𝖎𝖉𝖊𝖓𝔱𝖎𝔱𝔶
⭐・𝖊𝖑𝖎𝔱𝔢
📈・𝖗𝖆𝖓𝖐

🕷️ 𝐂𝐋𝐀𝐒𝐒𝐈𝐅𝐈𝐄𝐃
🚨・𝖘𝖎𝖌𝖓𝖆𝖑
🎙️・𝖊𝖈𝖍𝖔
🔔・𝖙𝖎𝔱𝖆𝖓
🤝・𝖕𝖆𝖈𝔱-𝖎
🤝・𝖕𝖆𝖈𝔱-𝖎𝖎
📊・𝖔𝖗𝖆𝖈𝖑𝖊
👀・𝖛𝖎𝖘𝖎𝖔𝖓
📄・𝖘𝖈𝖗𝖔𝖑𝖑
💎・𝖆𝖚𝖗𝖆

🎲 𝐂𝐀𝐋𝐋𝐈𝐍𝐆
🎉・𝖌𝖗𝖆𝖓𝖉
🎊・𝖒𝖎𝖓𝖔𝖗
🎁・𝖕𝖆𝔱𝖗𝖔𝖓
⭐・𝖕𝖗𝖔𝖔𝖋
🚨・𝖇𝖑𝖆𝖈𝖐𝖑𝖎𝖘𝔱

🎟️ 𝐕𝐎𝐈𝐃
🎟️・𝖍𝖊𝖑𝖕
⚔️・𝖘𝖖𝖚𝖆𝖉
📝・𝖎𝖓𝖙𝖆𝖐𝖊

🦇 𝐀𝐁𝐘𝐒𝐒
💬・𝖕𝖑𝖆𝖟𝖆
📸・𝖋𝖗𝖆𝖒𝖊𝖘
🤖・𝖒𝖆𝖈𝖍𝖎𝖓𝔢
❓・𝖊𝖓𝖎𝖌𝖒𝖆
👾・𝖊𝖝𝖕
☝️・𝖇𝖔𝖔𝖘𝔱
🎬・𝖛𝖎𝖘𝖚𝖆𝖑
🗨️・𝖎𝖉𝖊𝖆𝖘
👋・𝖌𝖚𝖎𝖉𝖊

⚔️ 𝐓𝐇𝐄 𝐎𝐑𝐃𝐄𝐑
🚨・𝖘𝖊𝖓𝖆𝔱𝖊-𝖎
📄・𝖘𝖊𝖓𝖆𝔱𝖊-𝖎𝖎
📖・𝖒𝖆𝖓𝖚𝖆𝖑
📊・𝖖𝖚𝖔𝔱𝖆
🚫・𝖈𝖎𝖗𝖈𝖑𝖊
🤖・𝖙𝖔𝖔𝖑𝖘
🔺・𝖕𝖗𝖔𝖒𝖔
🛠️・𝖏𝖚𝖘𝔱𝖎𝖈𝖊
💤・𝖍𝖎𝖆𝔱𝖚𝖘

💰 𝐌𝐀𝐑𝐊𝐄𝐓
🔀・𝖇𝖆𝖗𝔱𝖊𝖗
🗣️・𝖉𝖊𝖆𝖑
💸・𝖛𝖆𝖑𝖚𝔢`],
 ['neon-cyberpunk','Neon Cyberpunk 💜',`⚡ NEXUS
🔐・ｖｅｉｌ
📜・ｄｅｃｒｅｅ
❗・ｐｏｒｔａｌ
👋・ａｒｒｉｖａｌ
🎭・ｉｄｅｎｔｉｔｙ
⭐・ｅｌｉｔｅ
📈・ｒａｎｋ

📡 DATA CORE
🚨・ｓｉｇｎａｌ
🎙️・ｅｃｈｏ
🔔・ｔｉｔａｎ
🤝・ｐａｃｔ-ｉ
🤝・ｐａｃｔ-ｉｉ
📊・ｏｒａｃｌｅ
👀・ｖｉｓｉｏｎ
📄・ｓｃｒｏｌｌ
💎・ａｕｒａ

🎰 LUCKY GRID
🎉・ｇｒａｎｄ
🎊・ｍｉｎｏｒ
🎁・ｐａｔｒｏｎ
⭐・ｐｒｏｏｆ
🚨・ｂｌａｃｋｌｉｓｔ

🎫 ACCESS HUB
🎟️・ｈｅｌｐ
⚔️・ｓｑｕａｄ
📝・ｉｎｔａｋｅ

🌐 SOCIAL GRID
💬・ｐｌａｚａ
📸・ｆｒａｍｅｓ
🤖・ｍａｃｈｉｎｅ
❓・ｅｎｉｇｍａ
👾・ｅｘｐ
☝️・ｂｏｏｓｔ
🎬・ｖｉｓｕａｌ
🗨️・ｉｄｅａｓ
👋・ｇｕｉｄｅ

🛡️ CONTROL GRID
🚨・ｓｅｎａｔｅ-ｉ
📄・ｓｅｎａｔｅ-ｉｉ
📖・ｍａｎｕａｌ
📊・ｑｕｏｔａ
🚫・ｃｉｒｃｌｅ
🤖・ｔｏｏｌｓ
🔺・ｐｒｏｍｏ
🛠️・ｊｕｓｔｉｃｅ
💤・ｈｉａｔｕｓ

💠 EXCHANGE GRID
🔀・ｂａｒｔｅｒ
🗣️・ｄｅａｌ
💸・ｖａｌｕｅ`],
];
for (const [key, display, text] of MORE) {
  RAW[key] = { display, text };
}

export let DESIGN_KEYS = Object.keys(RAW);

export function parseDesign(rawText) {
  const groups = [];
  let current = null;
  for (const line of String(rawText || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // category header: contains no separator and has roman/emoji or uppercase
    if (!trimmed.includes('・') && !trimmed.includes('┊')) {
      current = { title: trimmed, channels: [] };
      groups.push(current);
      continue;
    }
    const sep = trimmed.includes('・') ? '・' : '┊';
    const parts = trimmed.split(sep);
    const name = (parts[parts.length - 1] || '').trim();
    if (name) {
      if (!current) { current = { title: 'Channels', channels: [] }; groups.push(current); }
      current.channels.push(name);
    }
  }
  return groups;
}

export function getDesign(key) {
  const entry = RAW[key];
  if (!entry) return null;
  return { key, display: entry.display, groups: parseDesign(entry.text) };
}

export function listDesigns() {
  return DESIGN_KEYS.map((k) => ({ key: k, display: RAW[k].display }));
}

function sanitizeChannelName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\u0080-\uffff\-_]/g, '')
    .slice(0, 90) || 'channel';
}

export async function previewDesign(message, key) {
  const design = getDesign(key);
  if (!design) { await message.reply({ content: 'Unknown design.', allowedMentions: { parse: [] } }).catch(() => {}); return; }
  const lines = design.groups.map((g) => `**${g.title}**\n${g.channels.map((c) => `• ${c}`).join('\n')}`).join('\n\n');
  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setDescription(`### 🎨 ${design.display}\nPreview of channel layout`)
    .addFields({ name: 'Channels', value: lines.slice(0, 1024) || 'None' })
    .setFooter({ text: 'SyntaxBot · Channel Designs' })
    .setTimestamp();
  await message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}

export async function handleChannelDesignMessage(message) {
  const content = String(message.content || '').trim().toLowerCase();
  if (!/^aotrchannels|channelconfig|channeldesigns?$/.test(content.split(/\s+/)[0])) return false;
  if (!message.guild) return false;

  const embed = new EmbedBuilder()
    .setColor(MENU_COLOR)
    .setDescription('### 🎨 AOTR Channel Designs\nSelect a preset to preview. Admins can apply it to create channels.')
    .setFooter({ text: 'SyntaxBot · Channel Designs' })
    .setTimestamp();

  const select = new StringSelectMenuBuilder()
    .setCustomId('chandesign:pick')
    .setPlaceholder('Choose a design to preview')
    .addOptions(listDesigns().map((d) => new StringSelectMenuOptionBuilder().setLabel(d.display).setValue(d.key)));
  const row = new ActionRowBuilder().addComponents(select);
  const applyRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('chandesign:apply').setLabel('Apply selected').setEmoji('✅').setStyle(ButtonStyle.Success),
  );

  await message.reply({ embeds: [embed], components: [row, applyRow], allowedMentions: { parse: [] } }).catch(() => {});
  return true;
}

export function planDesign(guild, designKey) {
  const design = getDesign(designKey);
  if (!design) return null;
  const plan = { categories: [], channels: [], existing: [] };
  for (const group of design.groups) {
    const catExists = guild.channels.cache.some((c) => c.type === 4 && c.name.toLowerCase() === group.title.toLowerCase());
    plan.categories.push({ title: group.title, exists: catExists });
    for (const ch of group.channels) {
      const name = sanitizeChannelName(ch);
      const exists = guild.channels.cache.some((c) => c.type === 0 && c.name === name);
      if (exists) plan.existing.push(name);
      else plan.channels.push({ name, category: group.title });
    }
  }
  return { design, plan };
}

export async function applyDesign(guild, designKey) {
  const design = getDesign(designKey);
  if (!design) return { ok: false, reason: 'Unknown design.' };
  let created = 0;
  for (const group of design.groups) {
    let category = guild.channels.cache.find((c) => c.type === 4 && c.name.toLowerCase() === group.title.toLowerCase());
    if (!category) {
      try {
        category = await guild.channels.create({ name: group.title, type: 4 });
        created++;
      } catch (e) {
        log.warn('category create failed', e);
        continue;
      }
    }
    for (const ch of group.channels) {
      const name = sanitizeChannelName(ch);
      const exists = guild.channels.cache.find((c) => c.type === 0 && c.name === name);
      if (exists) continue;
      try {
        await guild.channels.create({ name, type: 0, parent: category.id });
        created++;
        await new Promise((r) => setTimeout(r, 300));
      } catch (e) {
        log.warn('channel create failed', e);
      }
    }
  }
  return { ok: true, created };
}
const MORE3 = [
['celestial-moon','Celestial Moon',`☾ 𝐋𝐔𝐍𝐀𝐑 𝐆𝐀𝐓𝐄 ☽
🌙・𝓿𝓮𝓲𝓵
📜・𝓭𝓮𝓬𝓻𝓮𝓮
🔑・𝓹𝓸𝓻𝓽𝓪𝓵
🦋・𝓪𝓻𝓻𝓲𝓿𝓪𝓵
🎭・𝓲𝓭𝓮𝓷𝔱𝓲𝔱𝔶
⭐・𝓮𝓵𝓲𝓽𝔢
📈・𝓻𝓪𝓷𝓴

☾ 𝐎𝐑𝐀𝐂𝐋𝐄 𝐂𝐇𝐀𝐌𝐁𝐄𝐑 ☽
📢・𝓼𝓲𝓰𝓷𝓪𝓵
🎙️・𝓮𝓬𝓱𝓸
🔔・𝓽𝓲𝓽𝓪𝓷
🤝・𝓹𝓪𝓬𝔱-𝓲
🤝・𝓹𝓪𝓬𝔱-𝓲𝓲
📊・𝓸𝓻𝓪𝓬𝓵𝔢
👁️・𝓿𝓲𝓼𝓲𝓸𝓷
📄・𝓼𝓬𝓻𝓸𝓵𝓵
💎・𝓪𝓾𝓻𝓪

☾ 𝐒𝐓𝐀𝐑𝐅𝐀𝐋𝐋 ☽
🎉・𝓰𝓻𝓪𝓷𝓭
🎊・𝓶𝓲𝓷𝓸𝓻
🎁・𝓹𝓪𝓽𝓻𝓸𝓷
⭐・𝓹𝓻𝓸𝓸𝓯
🚨・𝓫𝓵𝓪𝓬𝓴𝓵𝓲𝓼𝔱

☾ 𝐌𝐎𝐎𝐍𝐋𝐈𝐆𝐇𝐓 ☽
🎟️・𝓱𝓮𝓵𝓹
⚔️・𝓼𝓺𝓾𝓪𝓭
📝・𝓲𝓷𝓽𝓪𝓴𝓮

☾ 𝐃𝐑𝐄𝐀𝐌𝐒𝐂𝐀𝐏𝐄 ☽
💬・𝓹𝓵𝓪𝔃𝓪
📸・𝓯𝓻𝓪𝓶𝓮𝓼
🤖・𝓶𝓪𝓬𝓱𝓲𝓷𝔢
❓・𝓮𝓷𝓲𝓰𝓶𝓪
👾・𝓮𝔁𝓹
☝️・𝓫𝓸𝓸𝓼𝔱
🎬・𝓿𝓲𝓼𝓾𝓪𝓵
🗨️・𝓲𝓭𝓮𝓪𝓼
👋・𝓰𝓾𝓲𝓭𝔢

☾ 𝐄𝐂𝐋𝐈𝐏𝐒𝐄 ☽
🚨・𝓼𝔢𝓷𝓪𝔱𝔢-𝓲
📄・𝓼𝔢𝓷𝓪𝔱𝔢-𝓲𝓲
📖・𝓶𝓪𝓷𝓾𝓪𝓵
📊・𝓺𝓾𝓸𝓽𝓪
🚫・𝓬𝓲𝓻𝓬𝓵𝔢
🤖・𝓽𝓸𝓸𝓵𝓼
🔺・𝓹𝓻𝓸𝓶𝓸
🛠️・𝓳𝓾𝓼𝓽𝓲𝓬𝔢
💤・𝓱𝓲𝓪𝓽𝓾𝓼

☾ 𝐀𝐔𝐑𝐔𝐌 ☽
🔀・𝓫𝓪𝓻𝓽𝓮𝓻
🗣️・𝓭𝓮𝓪𝓵
💸・𝓿𝓪𝓵𝓾𝔢`],
['military','Military / AOTR',`🛡️ 𝐑𝐄𝐂𝐎𝐍
🔐・ᴀᴄᴄᴇss
📜・ᴄᴏᴅᴇx
❗・ᴘᴏʀᴛᴀʟ
👋・ʀᴇᴄʀᴜɪᴛs
🎭・ɪᴅᴇɴᴛɪᴛʏ
⭐・ᴇʟɪᴛᴇ
📈・ʀᴀɴᴋs

📡 𝐇𝐄𝐀𝐃𝐐𝐔𝐀𝐑𝐓𝐄𝐑𝐒
🚨・ᴏʀᴅᴇʀs
🎙️・ʀᴇᴘᴏʀᴛs
🔔・ɪɴᴛᴇʟ
🤝・ᴀʟʟɪᴀɴᴄᴇ-ɪ
🤝・ᴀʟʟɪᴀɴᴄᴇ-ɪɪ
📊・ᴠᴏᴛᴇs
👀・ʀᴇᴄᴏɴ
📄・ʀᴇᴄᴏʀᴅs
💎・sᴜᴘᴘᴏʀᴛ

🎖️ 𝐌𝐄𝐑𝐈𝐓
🎉・ᴏᴘᴇʀᴀᴛɪᴏɴ-ɪ
🎊・ᴏᴘᴇʀᴀᴛɪᴏɴ-ɪɪ
🎁・sᴘᴏɴsᴏʀs
⭐・ᴇᴠɪᴅᴇɴᴄᴇ
🚨・ᴡᴀɴᴛᴇᴅ

🎫 𝐌𝐈𝐒𝐒𝐈𝐎𝐍𝐒
🎟️・ᴀssɪsᴛ
⚔️・sǫᴜᴀᴅ
📝・ᴇɴʟɪsᴛ

⚔️ 𝐁𝐀𝐑𝐑𝐀𝐂𝐊𝐒
💬・ʙᴀʀʀᴀᴄᴋs
📸・ᴍᴇᴍᴏɪʀs
🤖・ᴅᴇᴠɪᴄᴇ
❓・ɪɴǫᴜɪʀʏ
👾・ᴇxᴘ
☝️・ʀᴇɴᴏᴡɴ
🎬・ᴍᴇᴅɪᴀ
🗨️・ᴘʀᴏᴘᴏsᴀʟs
👋・ɢᴜɪᴅᴀɴᴄᴇ

🛡️ 𝐂𝐎𝐌𝐌𝐀𝐍𝐃
🚨・ᴄᴏᴍᴍᴀɴᴅ-ɪ
📄・ᴄᴏᴍᴍᴀɴᴅ-ɪɪ
📖・ᴍᴀɴᴜᴀʟ
📊・ǫᴜᴏᴛᴀ
🚫・ɪɴɴᴇʀ-ᴄɪʀᴄʟᴇ
🤖・ᴛᴏᴏʟs
🔺・ᴘʀᴏᴍᴏ
🛠️・ᴅɪsᴄɪᴘʟɪɴᴇ
💤・ʟᴇᴀᴠᴇ

💰 𝐒𝐔𝐏𝐏𝐋𝐘
🔀・ᴇxᴄʜᴀɴɢᴇ
🗣️・ɴᴇɢᴏᴛɪᴀᴛᴇ
💸・ᴠᴀʟᴜᴇs`],
['gothic-romance','Gothic romance',`🥀 𝐓𝐇𝐄 𝐕𝐄𝐈𝐋
🗝️・𝔳𝔢𝔦𝔩
📜・𝔡𝔢𝔠𝔯𝔢𝔢
🔐・𝔭𝔬𝔯𝔱𝔞𝔩
🥀・𝔞𝔯𝔯𝔦𝔳𝔞𝔩
🎭・𝔦𝔡𝔢𝔫𝔱𝔦𝔱𝔶
⭐・𝔢𝔩𝔦𝔱𝔢
📈・𝔯𝔞𝔫𝔨

🕯️ 𝐓𝐇𝐄 𝐀𝐑𝐂𝐇𝐈𝐕𝐄
🚨・𝔰𝔦𝔤𝔫𝔞𝔩
🎙️・𝔢𝔠𝔥𝔬
🔔・𝔱𝔦𝔱𝔞𝔫
🤝・𝔭𝔞𝔠𝔱-𝔦
🤝・𝔭𝔞𝔠𝔱-𝔦𝔦
📊・𝔬𝔯𝔞𝔠𝔩𝔢
👁️・𝔳𝔦𝔰𝔦𝔬𝔫
📄・𝔰𝔠𝔯𝔬𝔩𝔩
💎・𝔞𝔲𝔯𝔞

🎀 𝐓𝐇𝐄 𝐁𝐀𝐋𝐋
🎉・𝔤𝔯𝔞𝔫𝔡
🎊・𝔪𝔦𝔫𝔬𝔯
🎁・𝔭𝔞𝔱𝔯𝔬𝔫
⭐・𝔭𝔯𝔬𝔬𝔣
🚨・𝔟𝔩𝔞𝔠𝔨𝔩𝔦𝔰𝔱

🎟️ 𝐓𝐇𝐄 𝐃𝐎𝐎𝐑
🎟️・𝔥𝔢𝔩𝔭
⚔️・𝔰𝔮𝔲𝔞𝔡
📝・𝔦𝔫𝔱𝔞𝔨𝔢

🥀 𝐓𝐇𝐄 𝐆𝐀𝐑𝐃𝐄𝐍
💬・𝔭𝔩𝔞𝔷𝔞
📸・𝔣𝔯𝔞𝔪𝔢𝔰
🤖・𝔪𝔞𝔠𝔥𝔦𝔫𝔢
❓・𝔢𝔫𝔦𝔤𝔪𝔞
👾・𝔢𝔵𝔭
☝️・𝔟𝔬𝔬𝔰𝔱
🎬・𝔳𝔦𝔰𝔲𝔞𝔩
🗨️・𝔦𝔡𝔢𝔞𝔰
👋・𝔤𝔲𝔦𝔡𝔢

🕸️ 𝐓𝐇𝐄 𝐎𝐑𝐃𝐄𝐑
🚨・𝔰𝔢𝔫𝔞𝔱𝔢-𝔦
📄・𝔰𝔢𝔫𝔞𝔱𝔢-𝔦𝔦
📖・𝔪𝔞𝔫𝔲𝔞𝔩
📊・𝔮𝔲𝔬𝔱𝔞
🚫・𝔠𝔦𝔯𝔠𝔩𝔢
🤖・𝔱𝔬𝔬𝔩𝔰
🔺・𝔭𝔯𝔬𝔪𝔬
🛠️・𝔧𝔲𝔰𝔱𝔦𝔠𝔢
💤・𝔥𝔦𝔞𝔱𝔲𝔰

💍 𝐓𝐇𝐄 𝐌𝐀𝐑𝐊𝐄𝐓
🔀・𝔟𝔞𝔯𝔱𝔢𝔯
🗣️・𝔡𝔢𝔞𝔩
💸・𝔳𝔞𝔩𝔲𝔢`],
['luxury-gold','Luxury gold',`♛ 𝐓𝐇𝐄 𝐆𝐀𝐓𝐄
🔐・𝐯𝐞𝐢𝐥
📜・𝐝𝐞𝐜𝐫𝐞𝐞
❗・𝐩𝐨𝐫𝐭𝐚𝐥
👋・𝐚𝐫𝐫𝐢𝐯𝐚𝐥
🎭・𝐢𝐝𝐞𝐧𝐭𝐢𝐭𝐲
⭐・𝐞𝐥𝐢𝐭𝐞
📈・𝐫𝐚𝐧𝐤

♛ 𝐓𝐇𝐄 𝐂𝐎𝐔𝐑𝐓
🚨・𝐬𝐢𝐠𝐧𝐚𝐥
🎙️・𝐞𝐜𝐡𝐨
🔔・𝐭𝐢𝐭𝐚𝐧
🤝・𝐩𝐚𝐜𝐭-𝐢
🤝・𝐩𝐚𝐜𝐭-𝐢𝐢
📊・𝐨𝐫𝐚𝐜𝐥𝐞
👀・𝐯𝐢𝐬𝐢𝐨𝐧
📄・𝐬𝐜𝐫𝐨𝐥𝐥
💎・𝐚𝐮𝐫𝐚

♛ 𝐓𝐇𝐄 𝐁𝐀𝐋𝐋
🎉・𝐠𝐫𝐚𝐧𝐝
🎊・𝐦𝐢𝐧𝐨𝐫
🎁・𝐩𝐚𝐭𝐫𝐨𝐧
⭐・𝐩𝐫𝐨𝐨𝐟
🚨・𝐛𝐥𝐚𝐜𝐤𝐥𝐢𝐬𝐭

♛ 𝐓𝐇𝐄 𝐀𝐔𝐃𝐈𝐄𝐍𝐂𝐄
🎟️・𝐡𝐞𝐥𝐩
⚔️・𝐬𝐪𝐮𝐚𝐝
📝・𝐢𝐧𝐭𝐚𝐤𝐞

♛ 𝐓𝐇𝐄 𝐇𝐀𝐋𝐋
💬・𝐩𝐥𝐚𝐳𝐚
📸・𝐟𝐫𝐚𝐦𝐞𝐬
🤖・𝐦𝐚𝐜𝐡𝐢𝐧𝐞
❓・𝐞𝐧𝐢𝐠𝐦𝐚
👾・𝐞𝐱𝐩
☝️・𝐛𝐨𝐨𝐬𝐭
🎬・𝐯𝐢𝐬𝐮𝐚𝐥
🗨️・𝐢𝐝𝐞𝐚𝐬
👋・𝐠𝐮𝐢𝐝𝐞

♛ 𝐓𝐇𝐄 𝐆𝐔𝐀𝐑𝐃
🚨・𝐬𝐞𝐧𝐚𝐭𝐞-𝐢
📄・𝐬𝐞𝐧𝐚𝐭𝐞-𝐢𝐢
📖・𝐦𝐚𝐧𝐮𝐚𝐥
📊・𝐪𝐮𝐨𝐭𝐚
🚫・𝐜𝐢𝐫𝐜𝐥𝐞
🤖・𝐭𝐨𝐨𝐥𝐬
🔺・𝐩𝐫𝐨𝐦𝐨
🛠️・𝐣𝐮𝐬𝐭𝐢𝐜𝐞
💤・𝐡𝐢𝐚𝐭𝐮𝐬

♛ 𝐓𝐇𝐄 𝐄𝐗𝐂𝐇𝐀𝐍𝐆𝐄
🔀・𝐛𝐚𝐫𝐭𝐞𝐫
🗣️・𝐝𝐞𝐚𝐥
💸・𝐯𝐚𝐥𝐮𝐞`],
['minimalist','Minimalist symbols',`◈ 𝐀𝐂𝐂𝐄𝐒𝐒
◈・veil
◈・decree
◈・portal
◈・arrival
◈・identity
◈・elite-sign
◈・rank-sync

◈ 𝐑𝐄𝐂𝐎𝐑𝐃𝐒
◈・signal
◈・echo
◈・titan-wave
◈・pact-request
◈・pact-room
◈・oracle
◈・vision
◈・scroll
◈・aura

◈ 𝐑𝐄𝐖𝐀𝐑𝐃𝐒
◈・grand-draw
◈・minor-draws
◈・patron-hall
◈・victory-proof
◈・black-archive

◈ 𝐒𝐔𝐏𝐏𝐎𝐑𝐓
◈・help-portal
◈・squad-summon
◈・intake-form

◈ 𝐒𝐎𝐂𝐈𝐀𝐋
◈・plaza
◈・frames
◈・machine-z
◈・enigma
◈・exp-sync
◈・signal-boost
◈・visual-works
◈・idea-vault
◈・guide-line

◈ 𝐂𝐎𝐔𝐍𝐂𝐈𝐋
◈・senate-notice
◈・senate-docs
◈・machine-manual
◈・task-archive
◈・inner-room
◈・operation-z
◈・promo-signal
◈・judgement
◈・hiatus-log

◈ 𝐄𝐗𝐂𝐇𝐀𝐍𝐆𝐄
◈・barter
◈・negotiate
◈・value-oracle`],
['mystic-japanese','Mystic japanese',`⛩️「 𝐊𝐀𝐆𝐄 」
🌸・𝚔𝚊𝚐𝚎-𝚒
📜・𝚔𝚊𝚐𝚎-𝚒𝚒
🔐・𝚔𝚊𝚐𝚎-𝚒𝚒𝚒
🦋・𝚔𝚊𝚐𝚎-𝚒𝚟
🎭・𝚔𝚊𝚐𝚎-𝚟
⭐・𝚔𝚊𝚐𝚎-𝚟𝚒
📈・𝚔𝚊𝚐𝚎-𝚟𝚒𝚒

⛩️「 𝐊𝐀𝐌𝐈 」
🚨・𝚔𝚊𝚖𝚒-𝚒
🎙️・𝚔𝚊𝚖𝚒-𝚒𝚒
🔔・𝚔𝚊𝚖𝚒-𝚒𝚒𝚒
🤝・𝚔𝚊𝚖𝚒-𝚒𝚟
🤝・𝚔𝚊𝚖𝚒-𝚟
📊・𝚔𝚊𝚖𝚒-𝚟𝚒
👀・𝚔𝚊𝚖𝚒-𝚟𝚒𝚒
📄・𝚔𝚊𝚖𝚒-𝚟𝚒𝚒𝚒
💎・𝚔𝚊𝚖𝚒-𝚒𝚡

⛩️「 𝐑𝐘𝐔 」
🎉・𝚛𝚢𝚞-𝚒
🎊・𝚛𝚢𝚞-𝚒𝚒
🎁・𝚛𝚢𝚞-𝚒𝚒𝚒
⭐・𝚛𝚢𝚞-𝚒𝚟
🚨・𝚛𝚢𝚞-𝚟

⛩️「 𝐒𝐇𝐈𝐍 」
🎟️・𝚜𝚑𝚒𝚗-𝚒
⚔️・𝚜𝚑𝚒𝚗-𝚒𝚒
📝・𝚜𝚑𝚒𝚗-𝚒𝚒𝚒

⛩️「 𝐘𝐎𝐑𝐔 」
💬・𝚢𝚘𝚛𝚞-𝚒
📸・𝚢𝚘𝚛𝚞-𝚒𝚒
🤖・𝚢𝚘𝚛𝚞-𝚒𝚒𝚒
❓・𝚢𝚘𝚛𝚞-𝚒𝚟
👾・𝚢𝚘𝚛𝚞-𝚟
☝️・𝚢𝚘𝚛𝚞-𝚟𝚒
🎬・𝚢𝚘𝚛𝚞-𝚟𝚒𝚒
🗨️・𝚢𝚘𝚛𝚞-𝚟𝚒𝚒𝚒
👋・𝚢𝚘𝚛𝚞-𝚒𝚡

⛩️「 𝐑𝐀𝐈𝐉𝐈𝐍 」
🚨・𝚛𝚊𝚒𝚓𝚒𝚗-𝚒
📄・𝚛𝚊𝚒𝚓𝚒𝚗-𝚒𝚒
📖・𝚛𝚊𝚒𝚓𝚒𝚗-𝚒𝚒𝚒
📊・𝚛𝚊𝚒𝚓𝚒𝚗-𝚒𝚟
🚫・𝚛𝚊𝚒𝚓𝚒𝚗-𝚟
🤖・𝚛𝚊𝚒𝚓𝚒𝚗-𝚟𝚒
🔺・𝚛𝚊𝚒𝚓𝚒𝚗-𝚟𝚒𝚒
🛠️・𝚛𝚊𝚒𝚓𝚒𝚗-𝚟𝚒𝚒𝚒
💤・𝚛𝚊𝚒𝚓𝚒𝚗-𝚒𝚡

⛩️「 𝐊𝐈𝐍𝐆𝐃𝐎𝐌 」
🔀・𝚔𝚒𝚗𝚐𝚍𝚘𝚖-𝚒
🗣️・𝚔𝚒𝚗𝚐𝚍𝚘𝚖-𝚒𝚒
💸・𝚔𝚒𝚗𝚐𝚍𝚘𝚖-𝚒𝚒𝚒`],
['obsidian','Obsidian signature',`⛧ 𝐎𝐁𝐒𝐈𝐃𝐈𝐀𝐍 ⛧

𝐈. 𝐓𝐇𝐄 𝐕𝐄𝐈𝐋
⛧・𝙫𝙚𝙞𝙡
❖・𝙙𝙚𝙘𝙧𝙚𝙚
⛓️・𝙥𝙤𝙧𝙩𝙖𝙡
🕯️・𝙖𝙧𝙧𝙞𝙫𝙖𝙡
🎭・𝙞𝙙𝙚𝙣𝙩𝙞𝙩𝙮
♛・𝙚𝙡𝙞𝙩𝙚
📈・𝙧𝙖𝙣𝙠

𝐈𝐈. 𝐓𝐇𝐄 𝐄𝐂𝐇𝐎
⚡・𝙨𝙞𝙜𝙣𝙖𝙡
🎙️・𝙚𝙘𝙝𝙤
🔔・𝙩𝙞𝙩𝙖𝙣
🤝・𝙥𝙖𝙘𝔱-𝓲
🤝・𝙥𝙖𝙘𝔱-𝓲𝓲
📊・𝙤𝙧𝙖𝙘𝙡𝙚
👁️・𝙫𝙞𝙨𝙞𝙤𝙣
📄・𝙨𝙘𝙧𝙤𝙡𝙡
💎・𝙖𝙪𝙧𝙖

𝐈𝐈𝐈. 𝐓𝐇𝐄 𝐂𝐑𝐎𝐖𝐍
🎉・𝙜𝙧𝙖𝙣𝙙
🎊・𝙢𝙞𝙣𝙤𝙧
🎁・𝙥𝙖𝙩𝙧𝙤𝙣
⭐・𝙥𝙧𝙤𝙤𝙛
🚨・𝙗𝙡𝙖𝙘𝙠𝙡𝙞𝙨𝔱

𝐈𝐕. 𝐓𝐇𝐄 𝐊𝐄𝐘
🎟️・𝙝𝙚𝙡𝙥
⚔️・𝙨𝙦𝙪𝙖𝙙
📝・𝙞𝙣𝙩𝙖𝙠𝙚

𝐕. 𝐓𝐇𝐄 𝐕𝐎𝐈𝐃
💬・𝙥𝙡𝙖𝙯𝙖
📸・𝙛𝙧𝙖𝙢𝙚𝙨
🤖・𝙢𝙖𝙘𝙝𝙞𝙣𝙚
❓・𝙚𝙣𝙞𝙜𝙢𝙖
👾・𝙚𝙭𝙥
☝️・𝙗𝙤𝙤𝙨𝙩
🎬・𝙫𝙞𝙨𝙪𝙖𝙡
🗨️・𝙞𝙙𝙚𝙖𝙨
👋・𝙜𝙪𝙞𝙙𝙚

𝐕𝐈. 𝐓𝐇𝐄 𝐂𝐎𝐕𝐄𝐍
🚨・𝙨𝙚𝙣𝙖𝔱𝔢-𝓲
📄・𝙨𝙚𝙣𝙖𝔱𝔢-𝓲𝓲
📖・𝙢𝙖𝙣𝙪𝙖𝙡
📊・𝙦𝙪𝙤𝙩𝙖
🚫・𝙘𝙞𝙧𝙘𝙡𝙚
🤖・𝙩𝙤𝙤𝙡𝙨
🔺・𝙥𝙧𝙤𝙢𝙤
🛠️・𝙟𝙪𝙨𝙩𝙞𝙘𝙚
💤・𝙝𝙞𝙖𝔱𝙪𝙨

𝐕𝐈𝐈. 𝐓𝐇𝐄 𝐕𝐀𝐔𝐋𝐓
🔀・𝙗𝙖𝙧𝙩𝙚𝙧
🗣️・𝙙𝙚𝙖𝙡
💸・𝙫𝙖𝙡𝙪𝙚`],
];
for (const [key, display, text] of MORE3) {
  RAW[key] = { display, text };
}
DESIGN_KEYS = Object.keys(RAW);


const selectedByMessage = new Map();
const pendingApply = new Map();

export async function handleChannelDesignComponent(interaction) {
  if (!interaction?.guild) return false;
  const id = interaction.customId;
  if (id === 'chandesign:pick' && interaction.isStringSelectMenu()) {
    const key = interaction.values?.[0];
    const design = getDesign(key);
    if (!design) { await interaction.reply({ content: 'Unknown design.', ephemeral: true }).catch(() => {}); return true; }
    selectedByMessage.set(interaction.message.id, key);
    const lines = design.groups.map((g) => `**${g.title}**\n${g.channels.map((c) => `• ${c}`).join('\n')}`).join('\n\n');
    const embed = new EmbedBuilder()
      .setColor(MENU_COLOR)
      .setDescription(`### 🎨 ${design.display}\nPreview of channel layout`)
      .addFields({ name: 'Channels', value: lines.slice(0, 1024) || 'None' })
      .setFooter({ text: 'SyntaxBot · Channel Designs' })
      .setTimestamp();
    await interaction.update({ embeds: [embed], components: interaction.message.components }).catch(() => {});
    return true;
  }
  if (id === 'chandesign:apply' && interaction.isButton()) {
    const key = selectedByMessage.get(interaction.message.id);
    if (!key) { await interaction.reply({ content: 'Select a design first.', ephemeral: true }).catch(() => {}); return true; }
    const member = interaction.member;
    const canManage = interaction.guild.ownerId === interaction.user.id || (member?.permissions?.has?.(8) ?? false);
    if (!canManage) { await interaction.reply({ content: 'You need Administrator to apply a design.', ephemeral: true }).catch(() => {}); return true; }
    const planned = planDesign(interaction.guild, key);
    if (!planned) { await interaction.reply({ content: 'Unknown design.', ephemeral: true }).catch(() => {}); return true; }
    const { design, plan } = planned;
    const summary = [
      `**Dry-run preview for ${design.display}**`,
      `Categories to create: ${plan.categories.filter((c) => !c.exists).length} (existing: ${plan.categories.filter((c) => c.exists).length})`,
      `Channels to create: ${plan.channels.length} (already exist: ${plan.existing.length})`,
      '',
      'New channels:',
      plan.channels.slice(0, 25).map((c) => `• #${c.name}`).join('\n') || '(none)',
    ].join('\n');
    const confirmRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('chandesign:confirm').setLabel('Confirm apply').setEmoji('✅').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('chandesign:cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary),
    );
    await interaction.reply({ content: summary.slice(0, 1900), components: [confirmRow], ephemeral: true }).catch(() => {});
    pendingApply.set(interaction.user.id, key);
    return true;
  }
  if (id === 'chandesign:confirm' && interaction.isButton()) {
    const key = pendingApply.get(interaction.user.id);
    if (!key) { await interaction.reply({ content: 'No pending design.', ephemeral: true }).catch(() => {}); return true; }
    const member = interaction.member;
    const canManage = interaction.guild.ownerId === interaction.user.id || (member?.permissions?.has?.(8) ?? false);
    if (!canManage) { await interaction.reply({ content: 'You need Administrator.', ephemeral: true }).catch(() => {}); return true; }
    await interaction.deferReply({ ephemeral: true }).catch(() => {});
    const result = await applyDesign(interaction.guild, key);
    const design = getDesign(key);
    await interaction.editReply({ content: result.ok ? `✅ Applied **${design.display}**: created ${result.created} channels.` : `❌ ${result.reason}` }).catch(() => {});
    return true;
  }
  if (id === 'chandesign:cancel' && interaction.isButton()) {
    await interaction.reply({ content: 'Cancelled.', ephemeral: true }).catch(() => {});
    return true;
  }
  return false;
}
