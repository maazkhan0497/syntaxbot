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

  // The carrier role is the free carry ping role. When it exists, onboarding
  // offers it so new members can ask for carry pings themselves.
  const carryRole = [...(guild.roles?.cache?.values?.() || [])].find((role) => {
    const name = String(role.name || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return name.includes('free carry') || name === 'carrier';
  });

  const baseOptions = [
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
  ];
  // Discord rejects an option with no channel and no role, so only add it when
  // the carrier role exists.
  if (carryRole) {
    baseOptions.push({
      title: 'Carry pings',
      description: 'Get pinged when a carrier opens a free or paid carry.',
      emoji: { name: '🎯' },
      channelIds: [],
      roleIds: [carryRole.id],
    });
  }

  const prompt = {
    title: 'Get started',
    options: baseOptions,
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
          '4. Profile - run /xp info and /balance to check your stats.',
          '5. Carries - type `.carrier` in the ticket channel to apply as a carrier.',
          '',
          'Start with step 1 now.',
        ].join('\n'),
      )
      .setFooter({ text: 'This guide will be removed automatically as you progress.' });

    const url = verifyUrl(guild.id);
    // Send the guide as a DM so only the new member sees it.
    const msg = await member.send({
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
    });
    messages.push(msg);
  } catch (error) {
    // ignore (DMs may be disabled)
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
