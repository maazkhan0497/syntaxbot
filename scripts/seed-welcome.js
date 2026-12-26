/**
 * Seed one-time welcome embeds (Membermax 2 and The Radcat Pirates) before the bot starts.
 *
 * Runs from the container command, so it only touches the database and exits.
 * A meta flag makes it idempotent: after the first boot it does nothing unless
 * WELCOME_BANNER_URL is set and differs from the saved banner.
 */
import { openDatabase, closeDatabase } from '../src/lib/db.js';
import {
  getMeta, setMeta, getWelcomeSettings, saveWelcomeSettings,
} from '../src/lib/store.js';
import { logger } from '../src/lib/logger.js';

const log = logger.child('seed-welcome');

const guildId = '1571249248761028638';
const channelId = '1581646078913290303';
const title = '✦・WELCOME TO {server}! 🎉';
const description = [
  '╭・₊˚✧ A NEW FACE HAS ARRIVED!',
  '│',
  '│ Hey {mention}! 👋',
  '│ We’re excited to have you here.',
  '│ You’ve just become our #{member_count} member, and we’re glad you’ve decided to join our community!',
  '│',
  '╰・₊˚✧ MAKE YOURSELF AT HOME! 🏡',
  '',
  '✧・📜 Read the Rules — Get familiar with our community guidelines.',
  '✧・💬 Join the Conversation — Meet new people and make friends.',
  '✧・👤 Introduce Yourself — Let everyone know a little about you.',
  '✧・🎮 Explore the Server — Discover channels, activities and events.',
  '✧・🎁 Get Involved — Participate, have fun and enjoy everything we offer!',
  '',
  '╭・₊˚✧ QUICK REMINDER',
  '│',
  '│ Please respect everyone, keep things friendly, and help us maintain a welcoming environment.',
  '│',
  '╰・₊˚✧',
  '',
  'We’re happy to have you here. Make memories, meet amazing people, and enjoy your stay!',
  '',
  '♡・Once again, welcome to the family!',
  '',
  '━━━━━━━━━━━━━━━━━━━━━━',
  '✦・MEMBERS: {member_count}',
  '✦・SERVER: {server}',
  '✦・ENJOY YOUR STAY! ♡',
].join('\n');

const seedKey = `welcome_seeded:${guildId}`;
const banner = String(process.env.WELCOME_BANNER_URL || '').trim() || null;

// The Radcat Pirates: ocean-blue welcome card for #welcome. The meta key is
// versioned so a fixed seed can be pushed once without touching admin edits.
const radcatSeedKey = 'welcome_seeded:1543588285841022976:v1';
const radcatGuildId = '1543588285841022976';
const radcatChannelId = '1586371005608235188';
const radcatBanner = 'https://raw.githubusercontent.com/maazkhan0497/syntaxbot/main/assets/welcome/welcome-banner.png';
const radcatWelcome = `╔══════════════════════════════╗
   🏴‍☠️ **WELCOME ABOARD, {user}!** ⚔️
╚══════════════════════════════╝
> 🌊 You're pirate **#{memberCount}** to set sail in **{server}**! 👑
> *Your adventure starts right here—grind, trade, raid, and conquer the seas with us!* 🍎🔥

╭┈・ **✦ QUICK START ✦** 🧭
> 📜 **Read Rules** ╰┈➤ **<#1586033961367380049>** *(stay safe & scam-free)*
> 🔔 **Pick Pings** ╰┈➤ **Channels & Roles** *(stock, raids, trials & events)*
> 🔄 **Trade Fruits** ╰┈➤ **<#1586033975649116315>** *(safe W/F/L & fair deals)*
> ⚓ **Join the Crew** ╰┈➤ **<#1586362638265487510>** *(3M+ Bounty required!)*
> 💬 **Say Hi!** ╰┈➤ **<#1586033991876616223>**

> ✨ *Enjoy your stay, trade safely, and happy grinding!* 🌊🏆👑`;

// KIZ JR GAMING HUB: welcome card for #『👋』welcome, adapted to its channels.
const kizSeedKey = 'welcome_seeded:1543699030687617214:v1';
const kizGuildId = '1543699030687617214';
const kizChannelId = '1586477047797260359';
const kizBanner = 'https://raw.githubusercontent.com/maazkhan0497/syntaxbot/main/assets/welcome/welcome-banner.png';
const kizWelcome = `╔══════════════════════════════╗
   🎮 **WELCOME TO {server}!** ✨
╚══════════════════════════════╝
> 👋 Hey {user}, you're member **#{memberCount}**! We're happy to have you here.
> *Grab a seat, join the chat, and enjoy the games with us!* 🕹️🔥

╭┈・ **✦ QUICK START ✦** 🧭
> 📜 **Read the Rules** ╰┈➤ **<#1586359214731952151>** *(stay safe & friendly)*
> 📝 **Apply for Staff / Crew** ╰┈➤ **<#1586477044454133891>** *(check the applications panel)*
> 🎫 **Need Help?** ╰┈➤ **<#1586477045565755595>** *(open a support ticket)*
> 💬 **Say Hi!** ╰┈➤ **<#1543707089677848706>** *(chat with everyone)*

> ✨ *Have fun, play fair, and enjoy your stay!* 🎮🏆`;

openDatabase();
try {
  if (!getMeta(seedKey)) {
    saveWelcomeSettings({ guildId, channelId, title, description, bannerUrl: banner });
    setMeta(seedKey, '1');
    log.info('welcome settings saved for Membermax 2');
  } else if (banner) {
    const existing = getWelcomeSettings(guildId);
    if (existing && existing.banner_url !== banner) {
      saveWelcomeSettings({
        guildId,
        channelId: existing.channel_id,
        title: existing.title,
        description: existing.description,
        bannerUrl: banner,
      });
      log.info('welcome banner updated for Membermax 2');
    }
  }
  const current = getWelcomeSettings(guildId);
  log.info(current
    ? `welcome present for Membermax 2: channel=${current.channel_id} banner=${current.banner_url || 'none'}`
    : 'welcome missing for Membermax 2');
  if (!getMeta(radcatSeedKey)) {
    saveWelcomeSettings({
      guildId: radcatGuildId,
      channelId: radcatChannelId,
      title: 'Welcome aboard, Pirate! 🏴‍☠️',
      description: radcatWelcome,
      bannerUrl: radcatBanner,
      color: '#3498DB',
      layout: 'message',
    });
    setMeta(radcatSeedKey, '1');
    log.info('welcome settings saved for The Radcat Pirates');
  }
  const radcatCurrent = getWelcomeSettings(radcatGuildId);
  log.info(radcatCurrent
    ? `welcome present for The Radcat Pirates: channel=${radcatCurrent.channel_id} banner=${radcatCurrent.banner_url || 'none'} layout=${radcatCurrent.layout || 'card'} color=${radcatCurrent.color || 'default'}`
    : 'welcome missing for The Radcat Pirates');
  if (!getMeta(kizSeedKey)) {
    saveWelcomeSettings({
      guildId: kizGuildId,
      channelId: kizChannelId,
      title: 'Welcome to {server}! 🎮',
      description: kizWelcome,
      bannerUrl: kizBanner,
      color: '#3498DB',
      layout: 'message',
    });
    setMeta(kizSeedKey, '1');
    log.info('welcome settings saved for KIZ JR GAMING HUB');
  }
  const kizCurrent = getWelcomeSettings(kizGuildId);
  log.info(kizCurrent
    ? `welcome present for KIZ JR GAMING HUB: channel=${kizCurrent.channel_id} banner=${kizCurrent.banner_url || 'none'} layout=${kizCurrent.layout || 'card'} color=${kizCurrent.color || 'default'}`
    : 'welcome missing for KIZ JR GAMING HUB');
} finally {
  closeDatabase();
}
