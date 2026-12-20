/**
 * Owner approval for anti-nuke and anti-raid events.
 *
 * When protection sees a nuke, a raid or a bot join, it does not act on its
 * own. It sends one DM embed to the original bot owner (the first account in
 * BOT_OWNER_IDS, the one who made the bot) with four buttons:
 *
 *   Let it happen  — allow the event, no action
 *   Kick           — kick the target member(s)
 *   Ban            — ban the target member(s)
 *   Decline        — deny the event and undo it as far as possible
 *                    (kick joined bot/raid targets, restore deleted
 *                    channels and roles)
 *
 * Only that original owner can press the buttons. Runtime owners added with
 * `/botowner` do not get these DMs and cannot answer them. If the owner does
 * not answer in time, the request expires and nothing happens.
 */
import { randomBytes } from 'node:crypto';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags,
} from 'discord.js';
import { primaryOwnerIds } from './owners.js';
import { logger } from './logger.js';

const log = logger.child('security-approval');
export const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;
export const DECISION_ACTIONS = ['allow', 'kick', 'ban', 'decline'];

const BUTTONS = [
  { action: 'allow', label: 'Let it happen', emoji: '✅', style: ButtonStyle.Success },
  { action: 'kick', label: 'Kick', emoji: '👢', style: ButtonStyle.Primary },
  { action: 'ban', label: 'Ban', emoji: '🔨', style: ButtonStyle.Danger },
  { action: 'decline', label: 'Decline', emoji: '✖️', style: ButtonStyle.Secondary },
];

const pending = new Map();
const pendingKeys = new Map();

function newRequestId() {
  return randomBytes(5).toString('hex');
}

function dedupeKey(guildId, kind, key = '') {
  return `${guildId}:${kind}:${key}`;
}

/** The original bot owner: the first permanent account in BOT_OWNER_IDS. */
export function originalOwnerId() {
  return primaryOwnerIds()[0] || null;
}

/** True while a request for this guild, kind and key is still waiting. */
export function isRequestPending(guildId, kind, key = '') {
  return pendingKeys.has(dedupeKey(guildId, kind, key));
}

/** Add more targets to a request that is still waiting (for example a raid). */
export function addPendingTargets(guildId, kind, key, targets) {
  const id = pendingKeys.get(dedupeKey(guildId, kind, key));
  if (!id) return false;
  const request = pending.get(id);
  if (!request) return false;
  const seen = new Set(request.targets.map((target) => target.id));
  for (const target of targets || []) {
    if (!target?.id || seen.has(target.id)) continue;
    seen.add(target.id);
    request.targets.push({ id: String(target.id), tag: String(target.tag || target.id) });
  }
  return true;
}

function decisionRow(requestId) {
  return new ActionRowBuilder().addComponents(
    BUTTONS.map((button) => new ButtonBuilder()
      .setCustomId(`sec:${requestId}:${button.action}`)
      .setLabel(button.label)
      .setEmoji(button.emoji)
      .setStyle(button.style)),
  );
}

function targetText(targets) {
  if (!targets?.length) return '—';
  const lines = targets.slice(0, 15).map((target) => `• ${target.tag} (\`${target.id}\`)`);
  if (targets.length > 15) lines.push(`…and ${targets.length - 15} more`);
  return lines.join('\n');
}

function buildEmbed({ guild, title, description, fields = [], targets = [], footer }) {
  const embed = new EmbedBuilder()
    .setColor(0x8b2635)
    .setTitle(title)
    .setDescription(description)
    .addFields(
      { name: 'Server', value: `${guild.name || 'Unknown server'}\n\`${guild.id}\``, inline: true },
      { name: 'Targets', value: targetText(targets), inline: true },
      ...fields,
    )
    .setFooter({ text: footer || 'Only the original bot owner can answer · expires in 5 minutes' })
    .setTimestamp();
  return embed;
}

/**
 * Send a DM embed to the original bot owner and wait for a button press.
 * Returns the request id, or null when the DM could not be sent.
 */
export async function requestOwnerDecision(client, {
  guild,
  kind,
  key = '',
  title,
  description,
  fields = [],
  targets = [],
  timeoutMs = REQUEST_TIMEOUT_MS,
  onDecision,
}) {
  const ownerId = originalOwnerId();
  if (!ownerId) {
    log.warn(`no original bot owner is configured; cannot ask about ${kind} in ${guild?.id}`);
    return null;
  }
  const dedupe = dedupeKey(guild.id, kind, key);
  if (pendingKeys.has(dedupe)) return null;

  const requestId = newRequestId();
  const cleanTargets = (targets || [])
    .filter((target) => target?.id)
    .map((target) => ({ id: String(target.id), tag: String(target.tag || target.id) }));

  const request = {
    id: requestId,
    guildId: guild.id,
    guildName: guild.name || 'Unknown server',
    kind,
    key,
    dedupe,
    ownerId,
    targets: cleanTargets,
    onDecision,
    createdAt: Date.now(),
    message: null,
    timer: null,
    resolved: false,
  };
  pending.set(requestId, request);
  pendingKeys.set(dedupe, requestId);

  const embed = buildEmbed({ guild, title, description, fields, targets: cleanTargets });
  try {
    const user = await client.users.fetch(ownerId);
    request.message = await user.send({ embeds: [embed], components: [decisionRow(requestId)] });
  } catch (error) {
    pending.delete(requestId);
    pendingKeys.delete(dedupe);
    log.warn(`could not DM the original bot owner about ${kind} in ${guild.id}: ${error?.message || error}`);
    return null;
  }

  request.timer = setTimeout(() => {
    expireRequest(requestId).catch((error) => log.warn(`could not expire request ${requestId}: ${error?.message || error}`));
  }, timeoutMs);
  request.timer.unref?.();
  return requestId;
}

async function expireRequest(requestId) {
  const request = pending.get(requestId);
  if (!request || request.resolved) return;
  request.resolved = true;
  pending.delete(requestId);
  pendingKeys.delete(request.dedupe);
  try {
    await request.onDecision?.('timeout', request);
  } catch (error) {
    log.warn(`timeout handling failed for ${requestId}: ${error?.message || error}`);
  }
  if (!request.message) return;
  const embed = buildEmbed({
    guild: { id: request.guildId, name: request.guildName },
    title: 'Request expired',
    description: 'No answer came in time. Nothing was done.',
    targets: request.targets,
    footer: 'Expired · no action taken',
  });
  await request.message.edit({ embeds: [embed], components: [] }).catch(() => {});
}

/**
 * Handle the four decision buttons. Returns true when the interaction belongs
 * to this module, so the main interaction router stops.
 */
export async function handleSecurityComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  const customId = String(interaction.customId || '');
  if (!customId.startsWith('sec:')) return false;

  const [, requestId, action] = customId.split(':');
  if (!DECISION_ACTIONS.includes(action)) {
    await interaction.reply({ content: 'Unknown action.', flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }

  const request = pending.get(requestId);
  if (!request || request.resolved) {
    await interaction.reply({
      content: 'This request is already closed or expired.',
      flags: MessageFlags.Ephemeral,
    }).catch(() => {});
    return true;
  }
  if (interaction.user?.id !== request.ownerId) {
    await interaction.reply({
      content: 'Only the original bot owner can answer this.',
      flags: MessageFlags.Ephemeral,
    }).catch(() => {});
    return true;
  }

  request.resolved = true;
  pending.delete(requestId);
  pendingKeys.delete(request.dedupe);
  if (request.timer) clearTimeout(request.timer);

  await interaction.deferUpdate().catch(() => {});

  let summary = 'No action taken.';
  try {
    const result = await request.onDecision?.(action, request);
    if (typeof result === 'string' && result.trim()) summary = result.trim();
  } catch (error) {
    summary = `Action failed: ${error?.message || error}`;
    log.warn(`decision ${action} failed for ${requestId}: ${error?.message || error}`);
  }

  const labels = {
    allow: 'Allowed — let it happen',
    kick: 'Kicked',
    ban: 'Banned',
    decline: 'Declined — event undone',
  };
  const embed = buildEmbed({
    guild: { id: request.guildId, name: request.guildName },
    title: `${labels[action] || 'Decision'}`,
    description: summary,
    targets: request.targets,
    footer: `Answered by the original bot owner · ${new Date().toLocaleString('en-US', { timeZone: 'UTC' })} UTC`,
  });
  await interaction.editReply({ embeds: [embed], components: [] }).catch(() => {});
  return true;
}

export const __testing = { pending, pendingKeys, BUTTONS, buildEmbed };
