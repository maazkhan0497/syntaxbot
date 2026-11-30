/**
 * Complete server structure recreated by `/setupchannels`.
 *
 * Category and channel names are reproduced verbatim from the reference server
 * (decorative Unicode, emojis, pipes and spacing preserved). Types follow
 * Discord's channel kinds: 0 = text, 5 = announcement, 15 = forum (threads).
 *
 * Two independent templates:
 *   - 'aotr'        -> AOTR Type 1 (CATEGORY_SPECS)
 *   - 'member_rush' -> Member Rush 1 (MEMBER_RUSH_CATEGORY_SPECS)
 */
import { ChannelType } from 'discord.js';

export const TEMPLATE_AOTR = 'aotr';
export const TEMPLATE_MEMBER_RUSH = 'member_rush';

export const AOTR_CATEGORY_SPECS = [
  {
    name: '━━「✦ START HERE ✦」━━',
    channels: [
      { name: 'verification', type: ChannelType.GuildText },
      { name: '📜 | rules', type: ChannelType.GuildText },
      { name: '⁉️ | how-to-see-all-channels', type: ChannelType.GuildText },
      { name: '👋 | welcome', type: ChannelType.GuildText },
      { name: '🎭 | self-roles', type: ChannelType.GuildText },
      { name: '🌟 | exclusive-roles', type: ChannelType.GuildText },
      { name: '📈 | leaderboard', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 INFORMATION 」 ━━━➜',
    channels: [
      { name: '📢 🚨 | announcements', type: ChannelType.GuildAnnouncement },
      { name: '🎙️ | sub-announcements', type: ChannelType.GuildAnnouncement },
      { name: '🔔 | aotr-announcements', type: ChannelType.GuildAnnouncement },
      { name: '🤝 | partnership-requirement', type: ChannelType.GuildText },
      { name: '🤝 | partnerships', type: ChannelType.GuildText },
      { name: '📈 | polls', type: ChannelType.GuildText },
      { name: '👀 | sneaks', type: ChannelType.GuildText },
      { name: '📄 | server-ad', type: ChannelType.GuildText },
      { name: '💎 | booster', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 COMMUNITY 」 ━━━➜',
    channels: [
      { name: '💬 | general', type: ChannelType.GuildText },
      { name: '📸 | media', type: ChannelType.GuildText },
      { name: '🤖 | bot-commands', type: ChannelType.GuildText },
      { name: '❓ | questions', type: ChannelType.GuildText },
      { name: '👾 | level', type: ChannelType.GuildText },
      { name: '☝️ | disboard-dump', type: ChannelType.GuildText },
      { name: '🎬 | content-creation', type: ChannelType.GuildText },
      { name: '💭 | suggestions', type: ChannelType.GuildForum },
      { name: '👋 | help', type: ChannelType.GuildForum },
    ],
  },
  {
    name: '「 GIVEAWAYS 」 ━━━➜',
    channels: [
      { name: '🎉 | giveaways-1', type: ChannelType.GuildText },
      { name: '🎉 | small-giveaways', type: ChannelType.GuildText },
      { name: '🎉 | sponsorships', type: ChannelType.GuildText },
      { name: '🌟 | giveaway-proof', type: ChannelType.GuildText },
      { name: '🚨 | scammer-list', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 TICKET CENTRAL',
    channels: [
      { name: '💳 | support-request', type: ChannelType.GuildText },
      { name: '💳 | carry-request', type: ChannelType.GuildText },
      { name: '📝 | applications', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 TRADING CENTRAL 」 ━━━➜',
    channels: [
      { name: '🔀 | trading', type: ChannelType.GuildText },
      { name: '🗣️ | trading-discussion', type: ChannelType.GuildText },
      { name: '💸 | aotr-value-bot', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 STAFF CENTRAL 」 ━━━━━➤',
    channels: [
      { name: '🚨 | staff-announcements', type: ChannelType.GuildAnnouncement },
      { name: '📄 | staff-information', type: ChannelType.GuildText },
      { name: '📖 | bot-help', type: ChannelType.GuildText },
      { name: '📖 | weekly-quota', type: ChannelType.GuildText },
      { name: '🚫 | staff-chat', type: ChannelType.GuildText },
      { name: '🤖 | staff-commands', type: ChannelType.GuildText },
      { name: '🔺 | staff-promo', type: ChannelType.GuildText },
      { name: '🛠️ | punishments', type: ChannelType.GuildText },
      { name: '💤 | break-requests', type: ChannelType.GuildText },
    ],
  },
];

// Member Rush 1 channel structure, transcribed from the supplied prompt.
// Exact decorative separators/Unicode must be verified against source files;
// the transcription below uses the names as listed in the prompt.
export const MEMBER_RUSH_CATEGORY_SPECS = [
  {
    name: '「 GET STARTED 」',
    channels: [
      { name: '👋 welcome', type: ChannelType.GuildText },
      { name: '📚 lawz', type: ChannelType.GuildText },
      { name: '☑️ verification', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 IMPORTANT 」',
    channels: [
      { name: '🚫 do-not-type', type: ChannelType.GuildText },
      { name: '📢 announcement', type: ChannelType.GuildAnnouncement },
      { name: '🚀 boosters', type: ChannelType.GuildText },
      { name: '🎉 giveaways', type: ChannelType.GuildText },
      { name: '📝 applications', type: ChannelType.GuildText },
      { name: '📢 gg / mr', type: ChannelType.GuildText },
      { name: '🤝 partner-reqs', type: ChannelType.GuildText },
      { name: '🤝 partners', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 COMMUNITY 」',
    channels: [
      { name: '💬 general', type: ChannelType.GuildText },
      { name: '💬 inter-chat', type: ChannelType.GuildText },
      { name: '📸 media-posts', type: ChannelType.GuildText },
      { name: '⚡ commands', type: ChannelType.GuildText },
      { name: '🔑 invite-logs', type: ChannelType.GuildText },
      { name: '🤖 chat-with-ai', type: ChannelType.GuildText },
      { name: '✅ are-we-legit', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 FREE MEMBERS 」',
    channels: [
      { name: '📚 tutorial', type: ChannelType.GuildText },
      { name: '🔗 add-bot', type: ChannelType.GuildText },
      { name: '🔐 authorize', type: ChannelType.GuildText },
      { name: '🌾 f4rm-here', type: ChannelType.GuildText },
      { name: '📦 restocks', type: ChannelType.GuildText },
      { name: '⭐ vouches', type: ChannelType.GuildText },
      { name: '🛒 plans', type: ChannelType.GuildText },
      { name: '🎁 invite-rewards', type: ChannelType.GuildText },
      { name: '🥉 free-bronze', type: ChannelType.GuildText },
      { name: '🏷️ server-tag', type: ChannelType.GuildText },
      { name: '🔑 bronze-logs', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 SERVICES 」',
    channels: [
      { name: '🛍️ m3mb3rs', type: ChannelType.GuildText },
      { name: '🛍️ nitro-shop', type: ChannelType.GuildText },
      { name: '🛍️ insta-service', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 AUTO QUEST 」',
    channels: [
      { name: '🧩 quest-logs', type: ChannelType.GuildText },
      { name: '🔑 help-token', type: ChannelType.GuildText },
      { name: '🎯 auto-quest', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 SUPPORT 」',
    channels: [
      { name: '🎟️ support', type: ChannelType.GuildText },
      { name: '🌵 bump-us', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 LOGS 」',
    channels: [
      { name: 'staff-logs', type: ChannelType.GuildText },
      { name: '📋 ticket-logs', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 STAFF INFORMATION 」',
    channels: [
      { name: '📣 staff-annc', type: ChannelType.GuildAnnouncement },
      { name: '⚜️ staff-rules', type: ChannelType.GuildText },
      { name: '📋 staff-tasks', type: ChannelType.GuildText },
      { name: '💸 staff-salary', type: ChannelType.GuildText },
      { name: '📊 staff-quota', type: ChannelType.GuildText },
      { name: '⛓️ staff-chain', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 STAFF MANAGEMENT 」',
    channels: [
      { name: '📊 activity-check', type: ChannelType.GuildText },
      { name: '📈 staff-promos', type: ChannelType.GuildText },
      { name: '📉 staff-demos', type: ChannelType.GuildText },
      { name: '💀 staff-punishments', type: ChannelType.GuildText },
    ],
  },
  {
    name: '「 STAFF LOUNGE 」',
    channels: [
      { name: '💬 staff-chat', type: ChannelType.GuildText },
      { name: '⚙️ staff-cmds', type: ChannelType.GuildText },
      { name: '🌴 staff-leave-reqs', type: ChannelType.GuildText },
    ],
  },
];

// Backward-compatible default (AOTR).
export const CATEGORY_SPECS = AOTR_CATEGORY_SPECS;

export function getCategorySpecs(template = TEMPLATE_AOTR) {
  if (template === TEMPLATE_MEMBER_RUSH) return MEMBER_RUSH_CATEGORY_SPECS;
  return AOTR_CATEGORY_SPECS;
}

export const CATEGORY_COUNT = CATEGORY_SPECS.length;
export const CHANNEL_COUNT = CATEGORY_SPECS.reduce((n, c) => n + c.channels.length, 0);

export function countsFor(template = TEMPLATE_AOTR) {
  const specs = getCategorySpecs(template);
  return { categories: specs.length, channels: specs.reduce((n, c) => n + c.channels.length, 0) };
}

export function findCategory(guild, name) {
  return guild.channels.cache.find((ch) => ch.type === ChannelType.GuildCategory && ch.name === name) || null;
}

export function findChannel(guild, name) {
  return guild.channels.cache.find((ch) => ch.type !== ChannelType.GuildCategory && ch.name === name) || null;
}

/**
 * Apply the full structure. Never deletes anything; reuses existing categories
 * and channels by exact name, updating their parent where needed.
 */
export async function applyServerStructure(guild, { onProgress, template = TEMPLATE_AOTR } = {}) {
  const specs = getCategorySpecs(template);
  const results = {
    categoriesCreated: 0,
    categoriesUpdated: 0,
    channelsCreated: 0,
    channelsUpdated: 0,
    failed: 0,
    details: [],
  };
  const total = specs.length + specs.reduce((n, c) => n + c.channels.length, 0);
  let done = 0;

  for (const catSpec of specs) {
    let category = findCategory(guild, catSpec.name);
    let catStatus = 'updated';
    if (!category) {
      try {
        category = await guild.channels.create({ name: catSpec.name, type: ChannelType.GuildCategory });
        results.categoriesCreated += 1;
        catStatus = 'created';
      } catch (error) {
        results.failed += 1;
        results.details.push(`❌ category ${catSpec.name}: ${error.message || error}`);
        done += 1 + catSpec.channels.length;
        onProgress?.({ done, total, result: { status: 'failed', name: catSpec.name }, results });
        continue;
      }
    } else {
      results.categoriesUpdated += 1;
    }
    results.details.push(`${catStatus === 'created' ? '✅' : '♻️'} ${catSpec.name}`);
    done += 1;
    onProgress?.({ done, total, result: { status: catStatus, name: catSpec.name }, results });

    for (const chSpec of catSpec.channels) {
      let channel = findChannel(guild, chSpec.name);
      let status = 'updated';
      if (!channel) {
        try {
          channel = await guild.channels.create({ name: chSpec.name, type: chSpec.type, parent: category.id });
          results.channelsCreated += 1;
          status = 'created';
        } catch (error) {
          results.failed += 1;
          results.details.push(`❌ ${chSpec.name}: ${error.message || error}`);
          done += 1;
          onProgress?.({ done, total, result: { status: 'failed', name: chSpec.name }, results });
          continue;
        }
      } else {
        results.channelsUpdated += 1;
        if (channel.parentId !== category.id) {
          try { await channel.setParent(category.id); } catch { /* ignore */ }
        }
      }
      results.details.push(`${status === 'created' ? '✅' : '♻️'} ${chSpec.name}`);
      done += 1;
      onProgress?.({ done, total, result: { status, name: chSpec.name }, results });
    }
  }

  return results;
}

export const __testing = { CATEGORY_SPECS, MEMBER_RUSH_CATEGORY_SPECS, countsFor, findCategory, findChannel, getCategorySpecs };