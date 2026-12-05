/**
 * Self roles (ping roles): discovered from the button and menu labels already
 * posted in the server's role channels, then mirrored in the bot's own panel.
 *
 * Discovery is read-only: the bot looks at recent messages in role-ish
 * channels, collects the labels on their buttons and select options, and maps
 * each label back to a Discord role it is allowed to hand out. The panel only
 * ever shows roles the bot can assign (below its own highest role, not managed
 * by an integration), and each pick toggles the role on and off.
 */
import { ComponentType } from 'discord.js';

/** Channels that usually hold self-role buttons. */
const ROLE_CHANNEL = /(self[\s-]?roles?|reaction[\s-]?roles?|\broles?\b|pings?|notifications?)/i;
/** Channels that mention roles but are not self-role menus. */
const NOT_ROLE_CHANNEL = /(log|ticket|transcript|staff|welcome|farewell|booster|vouch|level|shop|rule|announce|info)/i;

const MAX_OPTIONS = 25;

export function isSelfRoleChannel(channel) {
  if (!channel || channel.type !== 0 || typeof channel.name !== 'string') return false;
  return ROLE_CHANNEL.test(channel.name) && !NOT_ROLE_CHANNEL.test(channel.name);
}

function normalise(value) {
  return String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function addLabel(labels, label) {
  const text = String(label || '').trim();
  if (!text || text.length > 100) return;
  labels.set(normalise(text), text);
}

/** Labels on the buttons and select menus of one message. */
export function labelsFromMessage(message) {
  const labels = new Map();
  for (const row of message?.components || []) {
    if (row.type !== ComponentType.ActionRow) continue;
    for (const component of row.components || []) {
      if (component.type === ComponentType.Button && !component.url) addLabel(labels, component.label);
      if (component.type === ComponentType.StringSelect) {
        for (const option of component.options || []) addLabel(labels, option.label);
      }
    }
  }
  return labels;
}

/** Works with a Collection, a Map, a plain object or an array of channels. */
function toList(fetched) {
  if (!fetched) return [];
  if (typeof fetched.values === 'function') return [...fetched.values()].filter(Boolean);
  return Array.isArray(fetched) ? fetched.filter(Boolean) : Object.values(fetched).filter(Boolean);
}

export async function selfRoleChannels(guild, channelIds = null) {
  const wanted = channelIds?.length ? new Set(channelIds.map(String)) : null;
  const all = toList(await guild.channels.fetch().catch(() => null));
  if (wanted) return all.filter((channel) => wanted.has(channel.id) && channel.type === 0);
  return all.filter(isSelfRoleChannel);
}

/** Find the role a label belongs to, exact match first, then containment. */
export function matchRole(label, roles) {
  const key = normalise(label);
  if (!key) return null;
  const named = roles.filter((role) => role && typeof role.name === 'string' && normalise(role.name) !== 'everyone' && !role.managed && role.id !== role.guild?.id);
  const exact = named.filter((role) => normalise(role.name) === key);
  if (exact.length) return exact.sort((a, b) => (b.position || 0) - (a.position || 0))[0];
  const partial = named.filter((role) => {
    const name = normalise(role.name);
    return name.length >= 3 && (name.includes(key) || key.includes(name));
  });
  if (!partial.length) return null;
  // The closest name wins, then the higher role, so "Ping" prefers "Chat Ping".
  return partial.sort((a, b) => {
    const delta = Math.abs(normalise(a.name).length - key.length) - Math.abs(normalise(b.name).length - key.length);
    return delta || (b.position || 0) - (a.position || 0);
  })[0];
}

/** Whether the bot can hand this role out. */
export function canAssign(role, botHighestPosition) {
  return Boolean(role) && !role.managed && !role.tags?.botId
    && (role.position || 0) < (botHighestPosition || 0);
}

/**
 * Scan the role channels and return the self roles found there.
 * `missing` holds labels that had no assignable matching role.
 */
export async function discoverSelfRoles({
  guild, channelIds = null, botHighestPosition = 0, messagesPerChannel = 50,
}) {
  const channels = await selfRoleChannels(guild, channelIds);
  const roles = toList(await guild.roles.fetch?.().catch(() => null));
  const found = new Map();
  const missing = new Set();
  const scanned = [];

  for (const channel of channels) {
    let messages;
    try {
      messages = await channel.messages.fetch({ limit: messagesPerChannel });
    } catch {
      continue;
    }
    scanned.push(channel);
    for (const message of messages.values()) {
      for (const [key, label] of labelsFromMessage(message)) {
        if (found.has(key)) continue;
        const role = matchRole(label, roles);
        if (role && canAssign(role, botHighestPosition) && !found.has(key)) {
          found.set(key, { label, name: role.name, roleId: role.id, position: role.position || 0 });
        } else {
          missing.add(label);
        }
      }
    }
  }

  const entries = [...found.values()].sort((left, right) => right.position - left.position);
  for (const entry of entries) {
    if (missing.has(entry.label)) missing.delete(entry.label);
  }
  return { channels: scanned, entries, missing: [...missing] };
}

/** Add the role if missing, remove it if the member has it. */
export async function toggleSelfRole(member, role) {
  if (member.roles.cache.has(role.id)) {
    await member.roles.remove(role);
    return 'removed';
  }
  await member.roles.add(role);
  return 'added';
}

/** The styled panel: every self role with the member's current state. */
export function panelEmbed({
  guild, entries, channels = [], missing = [], member = null, truncated = false,
}) {
  const has = (roleId) => Boolean(member?.roles?.cache?.has(roleId));
  const shown = entries.slice(0, MAX_OPTIONS);
  const on = shown.filter((entry) => has(entry.roleId));
  const lines = shown.length
    ? shown.map((entry) => `${has(entry.roleId) ? '✅' : '▫️'} **${entry.name}**`).join('\n')
    : 'No self roles were found in the scanned channels.';
  const hidden = entries.length - shown.length;

  const fields = [
    {
      name: 'Your pings',
      value: `${on.length} on · ${shown.length - on.length} off${shown.length ? '' : ' · none found'}`,
      inline: true,
    },
    {
      name: 'Checked',
      value: channels.length
        ? channels.map((channel) => `<#${channel.id}>`).join(' ').slice(0, 1024)
        : 'No role channels found — name one with the channel option.',
      inline: true,
    },
  ];
  if (missing.length) {
    fields.push({
      name: 'Skipped',
      value: `${missing.slice(0, 10).map((label) => `\`${label}\``).join(' ')}${missing.length > 10 ? ' …' : ''} — no role I can hand out`,
    });
  }

  return {
    title: '💛 Self roles',
    description: [
      'Pick a ping below to turn it **on**, and pick it again to turn it **off**.',
      '',
      lines,
      hidden > 0 || truncated ? `\n_Only the first ${MAX_OPTIONS} roles are listed._` : '',
    ].filter(Boolean).join('\n'),
    fields,
    footer: `Only in ${guild?.name || 'this server'} · your pings follow you across the server`,
    color: 0xffd83d,
  };
}

export function panelRow(entries, member = null) {
  const options = entries.slice(0, MAX_OPTIONS).map((entry) => ({
    label: entry.name.slice(0, 100),
    description: (member?.roles?.cache?.has(entry.roleId) ? 'On — pick to turn off' : 'Off — pick to turn on').slice(0, 100),
    value: entry.roleId,
  }));
  return options;
}

export const __testing = { normalise, labelsFromMessage, matchRole, canAssign, MAX_OPTIONS };
