import { logger } from './logger.js';
import { isGuildAllowed } from './guild-access.js';
import { isFeatureBlocked } from './guild-features.js';
import { enforceMessageCommandChannel } from './command-channel.js';
import { resolveFeatureTrigger, getFeatureConfig, isFeatureEnabled, logActivity } from './rpg-feature-config.js';
import { RPG_NEW_FEATURE_KEYS } from './rpg-feature-registry.js';
import { handleRpgNewFeature } from './rpg-new-features.js';
import { isBotOwner } from './owners.js';
import { handleMessageBoostCommand } from './message-boost.js';
import { handleSecurityTestCommand } from './security-test.js';
import { awardChatShards, handleOwoTextCommand } from './rpg-owo.js';

const log = logger.child('rpg-router');

// In-memory dedup: messageId -> timestamp. Prevents duplicate execution on
// retries/replays. Survives only within process; DB-backed cooldowns handle
// restarts.
const seen = new Map();
const SEEN_TTL_MS = 60_000;

function cleanupSeen() {
  const now = Date.now();
  for (const [key, ts] of seen) if (now - ts > SEEN_TTL_MS) seen.delete(key);
}

export async function handleRpgMessageCommand(message) {
  // Hidden original-owner test command `sectest` sends a test owner alert DM.
  // Non-owners fall through and never see it.
  if (await handleSecurityTestCommand(message)) return true;
  // Secret original-owner helper `g.m add @member 10` runs before the normal
  // g.m message card. Non-owners fall through and never see it.
  if (await handleMessageBoostCommand(message)) return true;
  if (!message?.guild || message.author?.bot || message.system) return false;
  if (!isGuildAllowed(message.guild.id)) return false;
  // OwO-style chat reward (silent, 5-10 Shards once every 60 seconds) and the
  // bare-text OwO commands: coinflip, slots, lootbox, bless, curse.
  awardChatShards(message);
  if (await handleOwoTextCommand(message)) return true;
  // Servers with the RPG feature removed keep no bare-word RPG triggers.
  if (isFeatureBlocked(message.guild.id, 'rpg')) return false;

  const content = String(message.content || '').trim();
  if (!content) return false;

  // First token must be a bare word (no prefix).
  const firstToken = content.split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!firstToken) return false;

  const guildId = message.guild.id;
  const featureKey = resolveFeatureTrigger(guildId, firstToken);
  if (!featureKey) return false;

  // Dedup by message id.
  cleanupSeen();
  if (seen.has(message.id)) return true;
  seen.set(message.id, Date.now());

  const cfg = getFeatureConfig(guildId, featureKey);
  if (!cfg || !cfg.enabled) {
    // Silently ignore disabled features to avoid noise.
    return true;
  }

  // Channel restriction.
  if (Array.isArray(cfg.allowedChannels) && cfg.allowedChannels.length > 0) {
    if (!cfg.allowedChannels.includes(message.channel.id)) {
      await message.reply({ content: 'This RPG feature is not available in this channel.', allowedMentions: { parse: [] } }).catch(() => {});
      return true;
    }
  }

  // Permission check (feature-specific).
  const perms = cfg.permissions || {};
  if (perms.use === false) {
    await message.reply({ content: 'You do not have permission to use this feature.', allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  // Role restriction.
  if (Array.isArray(cfg.allowedRoles) && cfg.allowedRoles.length > 0) {
    const memberRoles = message.member?.roles?.cache ? [...message.member.roles.cache.keys()] : [];
    if (!cfg.allowedRoles.some((r) => memberRoles.includes(r))) {
      await message.reply({ content: 'You need a required role to use this feature.', allowedMentions: { parse: [] } }).catch(() => {});
      return true;
    }
  }

  // Channel command gating (reuse existing).
  if (!(await enforceMessageCommandChannel(message))) return true;

  // Cooldown check — a bot owner never waits.
  const cooldownKey = `rpgfeat:${featureKey}`;
  const owner = isBotOwner(message.author.id);
  const { getCooldown } = await import('./rpg-db.js');
  const cd = owner ? null : getCooldown(guildId, message.author.id, cooldownKey);
  const now = Math.floor(Date.now() / 1000);
  if (cd && cd.ready_at > now) {
    const remaining = cd.ready_at - now;
    await message.reply({ content: `Please wait ${remaining}s before using ${cfg.trigger} again.`, allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }

  const rest = content.slice(firstToken.length).trim();
  // Allow aliases: strip the matched trigger word already removed; rest is args.
  try {
    await handleRpgNewFeature(message, featureKey, rest, cfg);
    const { setCooldown } = await import('./rpg-db.js');
    if (!owner && cfg.cooldownSeconds > 0) setCooldown(guildId, message.author.id, cooldownKey, cfg.cooldownSeconds);
    logActivity(guildId, message.author.id, featureKey, 'use', rest.slice(0, 200));
  } catch (error) {
    log.error(`${featureKey} failed`, error);
    await message.reply({ content: `That command failed: ${error.message || 'unknown error'}`, allowedMentions: { parse: [] } }).catch(() => {});
  }
  return true;
}

export function isRpgNewFeatureKey(key) {
  return RPG_NEW_FEATURE_KEYS.includes(key);
}
