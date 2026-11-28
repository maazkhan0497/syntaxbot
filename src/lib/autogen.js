/**
 * Automatic generation.
 *
 * Three triggers, all opt-in per guild:
 *  - after N learned messages in a channel
 *  - on a fixed or randomized timer per channel
 *  - on server events (member join / leave / boost / daily)
 *
 * One scheduler tick handles every guild; timers are not created per channel so
 * a thousand servers cost one interval, not a thousand.
 */

import { ChannelType } from 'discord.js';
import { buildGeneratedContent, chooseType } from './generator.js';
import {
  effectiveChannelConfig,
  getGuildSettings,
  getMeta,
  isPremiumGuild,
  listChannelSettings,
  listGuilds,
  setMeta,
} from './store.js';
import { limitsFor } from './premium.js';
import { channelAttachFiles, channelSendable } from './permissions.js';
import { isGuildAllowed } from './guild-access.js';
import { logger } from './logger.js';

const log = logger.child('autogen');

const TICK_MS = 60_000;
const messageCounters = new Map();
let timer = null;
let clientRef = null;
let ticking = false;

function lastRunKey(guildId, channelId) {
  return `autogen:last:${guildId}:${channelId}`;
}

function getLastRun(guildId, channelId) {
  const raw = getMeta(lastRunKey(guildId, channelId));
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function setLastRun(guildId, channelId, seconds) {
  setMeta(lastRunKey(guildId, channelId), seconds);
}

/** Channels explicitly opted into automatic generation. */
export function activeChannels(guildId) {
  return listChannelSettings(guildId).filter((row) => row.autogen_enabled === 1);
}

export function intervalFor(guildId, channelId) {
  const config = effectiveChannelConfig(guildId, channelId);
  const min = Math.max(0, config.intervalMin || 0);
  const max = Math.max(min, config.intervalMax || 0);
  if (!min) return 0;
  if (!config.randomize || max <= min) return min;
  return min + Math.floor(Math.random() * (max - min + 1));
}

async function fetchChannel(client, channelId) {
  return client.channels.cache.get(channelId) || (await client.channels.fetch(channelId).catch(() => null));
}

async function sendGenerated(client, guildId, channelId) {
  const channel = await fetchChannel(client, channelId);
  if (!channel || channel.type === ChannelType.GuildCategory) return false;
  if (!channelSendable(channel)) {
    log.debug(`skip autogen for #${channelId}: missing send permission`);
    return false;
  }
  const guild = channel.guild;
  if (!guild) return false;

  const premium = isPremiumGuild(guildId);
  const type = chooseType(guildId, channelId, premium);
  const content = await buildGeneratedContent({
    guild,
    channelId,
    type,
    lang: getGuildSettings(guildId).language,
    premiumOverride: premium,
  });
  // A channel without Attach Files would reject the whole message; keep the
  // text part instead of failing the automatic post.
  if (content.files.length && !channelAttachFiles(channel)) content.files.length = 0;
  if (!content.text && !content.files.length) return false;

  const payload = {};
  if (content.files.length) payload.files = content.files;
  if (content.text) payload.content = content.text;
  await channel.send(payload);
  setLastRun(guildId, channelId, Math.floor(Date.now() / 1000));
  return true;
}

/** Called by the learning pipeline for every stored message. */
export function noteMessage(guildId, channelId) {
  const config = effectiveChannelConfig(guildId, channelId);
  if (!config.guild.autogen_enabled || !config.autogenEnabled) return;
  const key = `${guildId}:${channelId}`;
  const next = (messageCounters.get(key) || 0) + 1;
  const every = Math.max(5, config.autogenEvery || 120);
  if (next < every) {
    messageCounters.set(key, next);
    return;
  }
  messageCounters.set(key, 0);
  if (!clientRef) return;
  sendGenerated(clientRef, guildId, channelId).catch((error) => log.error('message-triggered autogen failed', error));
}

async function runDailyEvents() {
  const today = new Date().toISOString().slice(0, 10);
  const hour = new Date().getUTCHours();
  if (hour < 10) return;
  for (const guildRow of listGuilds()) {
    if (!isGuildAllowed(guildRow.guild_id)) continue;
    if (!guildRow.event_types?.includes?.('daily')) continue;
    const key = `autogen:daily:${guildRow.guild_id}`;
    if (getMeta(key) === today) continue;
    // Resolve the guild before recording the day: a guild that is not in the
    // cache yet must still get its daily post once it is available.
    const guild = clientRef?.guilds?.cache?.get(guildRow.guild_id);
    if (!guild) continue;
    setMeta(key, today);
    await triggerEvent(guild, 'daily').catch((error) => log.error('daily event failed', error));
  }
}

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const now = Math.floor(Date.now() / 1000);
    await runDailyEvents();
    for (const guildRow of listGuilds()) {
      if (!isGuildAllowed(guildRow.guild_id)) continue;
      if (!guildRow.autogen_enabled) continue;
      const premium = isPremiumGuild(guildRow.guild_id);
      const limits = limitsFor(premium);
      const channels = activeChannels(guildRow.guild_id).slice(0, limits.maxAutogenChannels);
      for (const row of channels) {
        const minutes = intervalFor(guildRow.guild_id, row.channel_id);
        if (!minutes) continue;
        const last = getLastRun(guildRow.guild_id, row.channel_id);
        if (last === null) {
          // Spread the first automatic post so a restart does not spam.
          setLastRun(guildRow.guild_id, row.channel_id, now);
          continue;
        }
        if (now - last < minutes * 60) continue;
        await sendGenerated(clientRef, guildRow.guild_id, row.channel_id);
      }
    }
  } catch (error) {
    log.error('scheduler tick failed', error);
  } finally {
    ticking = false;
  }
}

export function startScheduler(client) {
  clientRef = client;
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    tick();
  }, TICK_MS);
  timer.unref?.();
  log.info('autogen scheduler started');
}

export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Generate for an event; channels come from the guild's active autogen list. */
export async function triggerEvent(guild, eventName) {
  if (!isGuildAllowed(guild.id)) return false;
  const settings = getGuildSettings(guild.id);
  if (!settings.event_types?.includes(eventName)) return false;
  const channels = activeChannels(guild.id);
  if (!channels.length) return false;
  const limits = limitsFor(isPremiumGuild(guild.id));
  const target = channels.slice(0, limits.maxAutogenChannels)[0];
  const channel = await fetchChannel(clientRef || guild.client, target.channel_id);
  if (!channel || !channelSendable(channel)) return false;
  return sendGenerated(guild.client, guild.id, target.channel_id);
}

export function resetChannelTimer(guildId, channelId) {
  setLastRun(guildId, channelId, Math.floor(Date.now() / 1000));
  messageCounters.delete(`${guildId}:${channelId}`);
}

export async function runNow(guildId, channelId) {
  return sendGenerated(clientRef, guildId, channelId);
}
