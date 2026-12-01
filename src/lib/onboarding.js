import { EmbedBuilder } from 'discord.js';
import { getVerifySettings, verifyUrl } from './verify.js';
// Discord server onboarding configuration + per-member join guide.

const GUIDE_MESSAGES = new Map();

function key(guildId, userId) {
  return `${guildId}:${userId}`;
}

export async function configureOnboarding(guild, { verificationChannel = null, reason = 'onboarding setup' } = {}) {
  const everyone = guild.roles?.everyone;
  const channels = [...(guild.channels?.cache?.values?.() || [])];
  const textChannels = channels.filter((c) => c.type === 0 || c.type === 5 || c.type === 15); // text/news/forum

  // Pick default channels: verification + a "start here"/announcements + general
  const defaults = [];
  if (verificationChannel?.id) defaults.push(verificationChannel.id);
  const startChannel = textChannels.find((c) => /start|announce|welcome|general/i.test(c.name));
  if (startChannel && !defaults.includes(startChannel.id)) defaults.push(startChannel.id);
  const generalChannel = textChannels.find((c) => c.name === 'general');
  if (generalChannel && !defaults.includes(generalChannel.id)) defaults.push(generalChannel.id);
  if (defaults.length === 0 && textChannels.length) defaults.push(textChannels[0].id);

  const prompt = {
    title: 'Get started',
    options: [
      {
        title: 'Verify your account',
        description: 'Complete verification to unlock the server.',
        emoji: { name: '✅' },
        channelIds: verificationChannel?.id ? [verificationChannel.id] : (defaults.slice(0, 1)),
        roleIds: [],
      },
      {
        title: 'Explore the server',
        description: 'Check out the community channels.',
        emoji: { name: '🧭' },
        channelIds: defaults.slice(0, 2),
        roleIds: [],
      },
    ],
  };

  const payload = {
    enabled: true,
    mode: 0, // default mode
    defaultChannels: defaults,
    prompts: [prompt],
  };

  if (typeof guild.editOnboarding === 'function') {
    await guild.editOnboarding(payload);
  } else if (guild.onboarding !== undefined) {
    guild.onboarding = payload;
  }

  const prompts = payload.prompts.length;
  const options = payload.prompts.reduce((n, p) => n + (p.options?.length || 0), 0);
  const defaultChannels = (guild.onboarding?.defaultChannels || payload.defaultChannels || []).length;

  return { applied: true, prompts, options, defaultChannels };
}

// Per-member join guide (Discord messages) — kept for backward compat.

export async function sendOnboarding(member) {
  const guild = member.guild;
  const settings = getVerifySettings(guild.id);
  let channel = null;
  if (settings.channel_id) {
    channel = await guild.channels.fetch(settings.channel_id).catch(() => null);
  }
  if (!channel?.isTextBased()) {
    channel = guild.systemChannel || guild.channels.cache.find((c) => c.isTextBased()) || null;
  }
  if (!channel) return;

  const messages = [];
  try {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('Welcome - your setup guide')
      .setDescription(
        [
          `Hi ${member}, welcome to **${guild.name}**!`,
          '',
          'Follow these steps. Each instruction disappears once you finish it:',
          '',
          '1. Verify your account - open the verification link below.',
          '2. Explore commands - type /help to see everything the bot can do.',
          '3. Shop - use /shop to browse roles, gear, cards and more.',
          '4. Profile - run /xpinfo and /balance to check your stats.',
          '',
          'Start with step 1 now.',
        ].join('\n'),
      )
      .setFooter({ text: 'This guide will be removed automatically as you progress.' });

    const url = verifyUrl(guild.id);
    const msg = await channel.send({
      content: `${member}`,
      embeds: [embed],
      components: [
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 5,
              label: 'Verify now',
              url,
            },
          ],
        },
      ],
      allowedMentions: { users: [member.id], parse: [] },
    });
    messages.push(msg);
  } catch (error) {
    // ignore
  }

  GUIDE_MESSAGES.set(key(guild.id, member.id), messages);
}

export async function clearOnboarding(guildId, userId) {
  const messages = GUIDE_MESSAGES.get(key(guildId, userId));
  if (!messages) return;
  for (const msg of messages) {
    await msg.delete().catch(() => {});
  }
  GUIDE_MESSAGES.delete(key(guildId, userId));
}
