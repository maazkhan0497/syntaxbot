/**
 * Discord server onboarding.
 *
 * The verification gate already decides what a new member can see; onboarding
 * then asks what they are interested in and opts them into the matching public
 * channels. We only ever use channels the member can already see and roles the
 * bot is allowed to assign, so an onboarding answer cannot bypass the gate.
 */
import { ChannelType } from 'discord.js';

const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum]);
const lower = (value) => String(value || '').trim().toLowerCase();

function findChannel(channels, words, exclude = new Set()) {
  return channels.find((channel) => {
    if (exclude.has(channel.id)) return false;
    const name = lower(channel.name);
    return words.some((word) => name.includes(word));
  }) || null;
}

function unique(items) {
  return [...new Map(items.filter(Boolean).map((item) => [item.id, item])).values()];
}

/** Build the onboarding prompts from the server's existing public channels. */
export function onboardingPlan(guild, { verificationChannel = null } = {}) {
  const channels = [...guild.channels.cache.values()];
  const text = channels.filter((channel) => TEXT_TYPES.has(channel.type));
  const verification = verificationChannel || findChannel(text, ['verification', 'verify']);
  const rules = findChannel(text, ['rules', 'guideline', 'start-here', 'start_here']);
  const general = findChannel(text, ['general', 'chat', 'lounge', 'lobby'], new Set([verification?.id, rules?.id]));
  const announcements = findChannel(text, ['announcement', 'news', 'update']);
  const events = findChannel(text, ['event', 'calendar']);
  const support = findChannel(text, ['support', 'help', 'ticket']);
  const media = findChannel(text, ['media', 'art', 'showcase', 'clips']);

  const options = [];
  const add = (title, description, channel, emoji) => {
    if (channel && !options.some((option) => option.channels?.includes(channel))) {
      options.push({ title, description, channels: [channel], emoji });
    }
  };
  add('Chat with the community', 'Join the general conversation.', general, '💬');
  add('News and updates', 'See announcements and important updates.', announcements, '📣');
  add('Events', 'Get pinged for events and community nights.', events, '🎉');
  add('Get support', 'Open a help or support conversation.', support, '🛟');
  add('Share media', 'Find the art, clips and showcase channels.', media, '🎨');

  const prompts = [];
  if (options.length >= 2) {
    prompts.push({
      title: 'What brings you here?',
      singleSelect: false,
      required: true,
      inOnboarding: true,
      type: 0,
      options,
    });
  }

  // Role pings are optional: only offer roles the bot can actually assign.
  const me = guild.members?.me;
  const highestPosition = me?.roles?.highest?.position ?? 0;
  const pingRoles = [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id
      && !role.managed
      && role.position < highestPosition
      && ['announcement', 'event', 'giveaway', 'ping', 'update'].some((word) => lower(role.name).includes(word)))
    .slice(0, 4);
  if (pingRoles.length >= 2) {
    prompts.push({
      title: 'Which pings do you want?',
      singleSelect: false,
      required: false,
      inOnboarding: true,
      type: 0,
      options: pingRoles.map((role) => ({
        title: role.name.slice(0, 50),
        description: `Get notified for ${role.name}.`,
        roles: [role],
        emoji: '🔔',
      })),
    });
  }

  const defaultChannels = unique([
    verification,
    rules,
    general,
    announcements,
    support,
  ]).slice(0, 7);

  return { prompts, defaultChannels, channels: { verification, rules, general, announcements, events, support, media } };
}

/** Apply the generated plan. Returns a small report instead of throwing on a missing API. */
export async function configureOnboarding(guild, { verificationChannel = null, reason = 'Verification setup: onboarding' } = {}) {
  if (typeof guild.editOnboarding !== 'function') {
    return { applied: false, reason: 'Discord onboarding is unavailable for this server.' };
  }
  const plan = onboardingPlan(guild, { verificationChannel });
  if (!plan.prompts.length && !plan.defaultChannels.length) {
    return { applied: false, reason: 'No public text channels were available for onboarding.', ...plan };
  }

  await guild.editOnboarding({
    enabled: true,
    mode: 0,
    prompts: plan.prompts,
    defaultChannels: plan.defaultChannels,
    reason,
  });
  return {
    applied: true,
    prompts: plan.prompts.length,
    options: plan.prompts.reduce((sum, prompt) => sum + prompt.options.length, 0),
    defaultChannels: plan.defaultChannels.length,
    channels: plan.channels,
  };
}
