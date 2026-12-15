/**
 * Seed the welcome embed for Membermax 2 once, before the bot starts.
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
} finally {
  closeDatabase();
}
