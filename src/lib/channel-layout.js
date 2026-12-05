/**
 * Channel layout revamp.
 *
 * Turns an existing server into one of the saved designs by renaming and moving
 * the channels it already has instead of adding a second copy of everything.
 * Because a revamp keeps the channel ids, every message already posted stays
 * where it is: Discord has no API to move messages between channels, so renaming
 * in place is the only way to restyle a server without losing history.
 *
 * Each run stores a before/after snapshot, so the layout can be undone and
 * redone later from the command's buttons or `/setupchannels action:undo`.
 */
import { ChannelType } from 'discord.js';
import { getDb } from './db.js';
import { getDesign, listDesigns } from './channel-designs.js';
import { logger } from './logger.js';

const log = logger.child('channel-layout');

const CATEGORY = ChannelType.GuildCategory;
const TEXTY = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum]);
const NAME_LIMIT = 100;
// Small gap between Discord writes; the checks lower it to keep the test fast.
const STEP_DELAY_MS = Number(process.env.CHANNEL_LAYOUT_DELAY_MS ?? 180);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nowSeconds = () => Math.floor(Date.now() / 1000);
const channelName = (value) => String(value || '').trim().slice(0, NAME_LIMIT);

/** The ten designs, in the order channel-designs.js lists them. */
export function layoutDesigns() {
  return listDesigns().map(({ key, display }) => ({ key, display }));
}

/** Category + channel names for one design, cleaned up. */
export function layoutGroups(designKey) {
  const design = getDesign(designKey);
  if (!design) return null;
  return design.groups
    .map((group) => ({
      title: channelName(group.title),
      channels: group.channels.map(channelName).filter(Boolean),
    }))
    .filter((group) => group.title && group.channels.length > 0);
}

export function layoutSummary(designKey) {
  const groups = layoutGroups(designKey);
  if (!groups) return null;
  return {
    key: designKey,
    display: (layoutDesigns().find((design) => design.key === designKey) || {}).display || designKey,
    categories: groups.length,
    channels: groups.reduce((total, group) => total + group.channels.length, 0),
  };
}

export function ensureLayoutTables() {
  getDb().exec(`
CREATE TABLE IF NOT EXISTS channel_layout_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  design_key  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'applied',
  before_json TEXT NOT NULL,
  after_json  TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_channel_layout_history_guild ON channel_layout_history (guild_id, id);
`);
}

function cachedChannels(guild) {
  const cache = guild.channels.cache;
  return [...cache.values()];
}

/** Everything undo has to put back, by id. */
export function snapshotGuild(guild) {
  const channels = [];
  for (const channel of cachedChannels(guild)) {
    if (channel.type !== CATEGORY && !TEXTY.has(channel.type)) continue;
    channels.push({
      id: channel.id,
      kind: channel.type === CATEGORY ? 'category' : 'channel',
      name: channel.name,
      type: channel.type,
      parentId: channel.parentId || null,
      topic: typeof channel.topic === 'string' ? channel.topic : null,
      existed: true,
    });
  }
  return { channels: channels.sort((a, b) => a.kind.localeCompare(b.kind)) };
}

/**
 * Work out which existing category/channel becomes which part of the design.
 * Exact name matches win; after that the oldest untouched channel in the target
 * category, then any untouched text channel. Anything left over is not touched.
 */
export function planLayout(guild, designKey) {
  const groups = layoutGroups(designKey);
  if (!groups) return null;

  const all = cachedChannels(guild);
  const categories = all.filter((channel) => channel.type === CATEGORY).sort((a, b) => (a.position || 0) - (b.position || 0));
  const texts = all.filter((channel) => TEXTY.has(channel.type)).sort((a, b) => (a.position || 0) - (b.position || 0));
  const usedCategories = new Set();
  const usedChannels = new Set();
  const steps = [];
  const stats = { reusedCategories: 0, createdCategories: 0, reusedChannels: 0, createdChannels: 0 };

  for (const group of groups) {
    const title = channelName(group.title);
    const existing =
      categories.find((channel) => !usedCategories.has(channel.id) && channel.name.toLowerCase() === title.toLowerCase())
      || categories.find((channel) => !usedCategories.has(channel.id));
    if (existing) {
      usedCategories.add(existing.id);
      stats.reusedCategories += 1;
    } else {
      stats.createdCategories += 1;
    }
    steps.push({ kind: 'category', id: existing ? existing.id : null, name: title, group: title, existed: Boolean(existing) });

    for (const raw of group.channels) {
      const name = channelName(raw);
      const current =
        texts.find((channel) => !usedChannels.has(channel.id) && channel.name.toLowerCase() === name.toLowerCase() && (channel.parentId || null) === (existing ? existing.id : null))
        || texts.find((channel) => !usedChannels.has(channel.id) && channel.name.toLowerCase() === name.toLowerCase())
        || texts.find((channel) => !usedChannels.has(channel.id) && (channel.parentId || null) === (existing ? existing.id : null))
        || texts.find((channel) => !usedChannels.has(channel.id));
      if (current) {
        usedChannels.add(current.id);
        stats.reusedChannels += 1;
      } else {
        stats.createdChannels += 1;
      }
      steps.push({ kind: 'channel', id: current ? current.id : null, name, group: title, existed: Boolean(current) });
    }
  }

  return { designKey, steps, stats };
}

function cacheChannel(guild, channel) {
  return guild.channels.cache.get(channel.id) || channel;
}

async function ensureCategory(guild, step) {
  let channel = step.id ? guild.channels.cache.get(step.id) : null;
  if (!channel) channel = await guild.channels.create({ name: step.name, type: CATEGORY });
  else if (channel.name !== step.name) await channel.edit({ name: step.name });
  return cacheChannel(guild, channel);
}

async function ensureTextChannel(guild, step, parent) {
  let channel = step.id ? guild.channels.cache.get(step.id) : null;
  if (!channel) {
    channel = await guild.channels.create({ name: step.name, type: ChannelType.GuildText, parent: parent?.id });
  } else {
    const payload = {};
    if (channel.name !== step.name) payload.name = step.name;
    if (parent && channel.parentId !== parent.id) payload.parent = parent.id;
    if (Object.keys(payload).length) await channel.edit(payload);
  }
  return cacheChannel(guild, channel);
}

/** Apply a plan and return the resulting state (used for redo). */
export async function applyPlan(guild, plan, { onProgress } = {}) {
  const byGroup = new Map();
  const state = [];
  const total = plan.steps.length;
  let done = 0;

  for (const step of plan.steps) {
    let channel;
    if (step.kind === 'category') {
      channel = await ensureCategory(guild, step);
      byGroup.set(step.group, channel);
    } else {
      channel = await ensureTextChannel(guild, step, byGroup.get(step.group));
    }
    state.push({
      id: channel.id,
      kind: step.kind,
      name: channel.name ?? step.name,
      type: channel.type ?? (step.kind === 'category' ? CATEGORY : ChannelType.GuildText),
      parentId: channel.parentId || null,
      topic: typeof channel.topic === 'string' ? channel.topic : null,
      existed: step.existed,
    });
    done += 1;
    onProgress?.({ done, total, step, channel });
    await sleep(STEP_DELAY_MS);
  }

  return { channels: state };
}

/**
 * Put the server back into a stored state: delete what that run created, create
 * anything missing, then rename and re-parent everything in the snapshot.
 */
export async function applyState(guild, state, { onProgress } = {}) {
  const removed = (state.removed || []).map((id) => guild.channels.cache.get(id)).filter(Boolean);
  for (const channel of removed.filter((entry) => entry.type !== CATEGORY)) {
    try {
      await channel.delete('Channel layout rollback');
    } catch (error) {
      log.warn(`could not delete ${channel.name}:`, error?.message || error);
    }
  }

  const entries = [...(state.channels || [])];
  const categories = entries.filter((entry) => entry.kind === 'category');
  const rest = entries.filter((entry) => entry.kind !== 'category');
  const total = entries.length;
  let done = 0;

  for (const entry of categories) {
    let channel = entry.id ? guild.channels.cache.get(entry.id) : null;
    if (!channel) channel = await guild.channels.create({ name: entry.name, type: CATEGORY });
    else if (channel.name !== entry.name) await channel.edit({ name: entry.name });
    entry.resolved = cacheChannel(guild, channel);
    done += 1;
    onProgress?.({ done, total, entry });
    await sleep(STEP_DELAY_MS);
  }

  for (const entry of rest) {
    let channel = entry.id ? guild.channels.cache.get(entry.id) : null;
    if (!channel) {
      channel = await guild.channels.create({ name: entry.name, type: entry.type ?? ChannelType.GuildText, parent: entry.parentId || undefined });
    } else {
      const payload = {};
      if (channel.name !== entry.name) payload.name = entry.name;
      if (entry.type !== CATEGORY && (channel.parentId || null) !== (entry.parentId || null)) payload.parent = entry.parentId || null;
      if (entry.topic !== null && entry.topic !== undefined && TEXTY.has(channel.type) && channel.topic !== entry.topic) payload.topic = entry.topic;
      if (Object.keys(payload).length) await channel.edit(payload);
    }
    done += 1;
    onProgress?.({ done, total, entry });
    await sleep(STEP_DELAY_MS);
  }

  const staleCategories = removed.filter((entry) => entry.type === CATEGORY);
  for (const channel of staleCategories) {
    const fresh = guild.channels.cache.get(channel.id);
    if (!fresh) continue;
    if (fresh.children?.cache?.size) continue;
    try {
      await fresh.delete('Channel layout rollback');
    } catch (error) {
      log.warn(`could not delete category ${fresh.name}:`, error?.message || error);
    }
  }

  return state;
}

/** Undo state: the "before" snapshot plus the ids this run created. */
export function undoState(operation) {
  return {
    channels: operation.before.channels || [],
    removed: (operation.after.channels || []).filter((entry) => !entry.existed).map((entry) => entry.id),
  };
}

/** Redo state: the "after" snapshot; undo already deleted anything it created. */
export function redoState(operation) {
  return { channels: operation.after.channels || [], removed: [] };
}

export function saveOperation({ guildId, userId, designKey, before, after }) {
  ensureLayoutTables();
  const info = getDb()
    .prepare('INSERT INTO channel_layout_history (guild_id, user_id, design_key, status, before_json, after_json, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(guildId, userId, designKey, 'applied', JSON.stringify(before), JSON.stringify(after), nowSeconds());
  return Number(info.lastInsertRowid);
}

export function findOperation(guildId, mode = 'undo') {
  ensureLayoutTables();
  const status = mode === 'undo' ? 'applied' : 'undone';
  const row = getDb()
    .prepare('SELECT * FROM channel_layout_history WHERE guild_id = ? AND status = ? ORDER BY id DESC LIMIT 1')
    .get(guildId, status);
  if (!row) return null;
  return {
    id: row.id,
    guildId: row.guild_id,
    userId: row.user_id,
    designKey: row.design_key,
    status: row.status,
    before: JSON.parse(row.before_json),
    after: JSON.parse(row.after_json),
  };
}

export function setOperationStatus(id, status) {
  getDb().prepare('UPDATE channel_layout_history SET status = ? WHERE id = ?').run(status, id);
}

/** Revamp the guild into a design and record it for undo. */
export async function revampLayout(guild, designKey, { userId = '', onProgress } = {}) {
  const plan = planLayout(guild, designKey);
  if (!plan) throw new Error('Unknown design.');
  const before = snapshotGuild(guild);
  const after = await applyPlan(guild, plan, { onProgress });
  const id = saveOperation({ guildId: guild.id, userId, designKey, before, after });
  return { id, designKey, stats: plan.stats };
}

export async function undoLayout(guild, { onProgress } = {}) {
  const operation = findOperation(guild.id, 'undo');
  if (!operation) return { ok: false, reason: 'There is no layout left to undo.' };
  await applyState(guild, undoState(operation), { onProgress });
  setOperationStatus(operation.id, 'undone');
  return { ok: true, designKey: operation.designKey };
}

export async function redoLayout(guild, { onProgress } = {}) {
  const operation = findOperation(guild.id, 'redo');
  if (!operation) return { ok: false, reason: 'There is nothing to redo.' };
  await applyState(guild, redoState(operation), { onProgress });
  setOperationStatus(operation.id, 'applied');
  return { ok: true, designKey: operation.designKey };
}

export const __testing = {
  CATEGORY, TEXTY, snapshotGuild, planLayout, applyPlan, applyState, undoState, redoState, ensureLayoutTables,
};
