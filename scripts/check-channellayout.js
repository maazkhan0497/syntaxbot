#!/usr/bin/env node
/**
 * Offline checks for the channel layout restyle: planning reuses the channels
 * that are already there, applying renames them in place (so messages survive),
 * undo puts the server back and deletes only what the run created, redo
 * re-applies it.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.CHANNEL_LAYOUT_DELAY_MS = '0';
process.env.DATABASE_PATH = './data/check-channellayout.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'error';

const dbFile = path.join(root, 'data', 'check-channellayout.db');
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

await import('../src/lib/db.js').then((db) => db.openDatabase());

const {
  layoutDesigns, layoutSummary, planLayout, revampLayout, undoLayout, redoLayout, findOperation,
  snapshotGuild,
} = await import('../src/lib/channel-layout.js');
const { ChannelType } = await import('discord.js');

/* --------------------------------------------------------------- fake guild */

let nextId = 1000;

function makeChannel({ id, name, type, parentId = null, topic = null }) {
  return {
    id: id || String(nextId++),
    name,
    type,
    parentId,
    topic,
    position: nextId,
    get children() {
      return { cache: { size: guild.channels.cache.list.filter((entry) => entry.parentId === this.id).length } };
    },
    async edit(payload) {
      if (payload.name !== undefined) this.name = payload.name;
      if (payload.parent !== undefined) this.parentId = payload.parent;
      if (payload.topic !== undefined) this.topic = payload.topic;
      return this;
    },
    async delete() {
      guild.channels.cache.list = guild.channels.cache.list.filter((entry) => entry.id !== this.id);
      for (const child of guild.channels.cache.list) if (child.parentId === this.id) child.parentId = null;
    },
  };
}

const cache = {
  list: [],
  values() { return this.list.values(); },
  get size() { return this.list.length; },
  get(id) { return this.list.find((entry) => entry.id === id) || null; },
  find(fn) { return this.list.find(fn) || null; },
  filter(fn) { return { values: () => this.list.filter(fn).values() }; },
};

const guild = {
  id: 'guild-1',
  channels: {
    cache,
    async create({ name, type, parent }) {
      const channel = makeChannel({ name, type, parentId: parent || null });
      cache.list.push(channel);
      return channel;
    },
  },
};

/* ------------------------------------------------------------------ fixture */

const catGeneral = makeChannel({ id: 'cat-1', name: 'General', type: ChannelType.GuildCategory });
const catStaff = makeChannel({ id: 'cat-2', name: 'Staff', type: ChannelType.GuildCategory });
const general = makeChannel({ id: 'ch-general', name: 'general', type: ChannelType.GuildText, parentId: 'cat-1', topic: 'say hi' });
const memes = makeChannel({ id: 'ch-memes', name: 'memes', type: ChannelType.GuildText, parentId: 'cat-1' });
const staffChat = makeChannel({ id: 'ch-staff', name: 'staff-chat', type: ChannelType.GuildText, parentId: 'cat-2' });
const announcements = makeChannel({ id: 'ch-news', name: 'announcements', type: ChannelType.GuildAnnouncement });
const voice = makeChannel({ id: 'ch-voice', name: 'Voice', type: ChannelType.GuildVoice, parentId: 'cat-1' });
cache.list.push(catGeneral, catStaff, general, memes, staffChat, announcements, voice);

const before = snapshotGuild(guild);
assert.equal(before.channels.length, 6, 'snapshot keeps categories and text channels, not voice');
assert.ok(!before.channels.some((entry) => entry.id === 'ch-voice'), 'voice channels are left out of the snapshot');

/* ------------------------------------------------------------------ designs */

assert.equal(layoutDesigns().length, 10, 'ten designs are offered');
const summary = layoutSummary('shadow-monarch');
assert.equal(summary.categories, 7, 'shadow-monarch has 7 categories');
assert.equal(summary.channels, 45, 'shadow-monarch has 45 channels');

/* ------------------------------------------------------------------ planning */

const plan = planLayout(guild, 'shadow-monarch');
assert.ok(plan, 'the design plans');
assert.equal(plan.steps.length, 52, 'plan covers every category and channel');
assert.equal(plan.stats.reusedCategories, 2, 'both existing categories are reused');
assert.equal(plan.stats.createdCategories, 5, 'five categories are created');
assert.equal(plan.stats.reusedChannels, 4, 'all four existing text channels are reused');
assert.equal(plan.stats.createdChannels, 41, 'the rest of the design is created');

const firstChannelStep = plan.steps.find((step) => step.kind === 'channel');
assert.equal(firstChannelStep.id, 'ch-general', 'the design renames the channel that is already there');

/* ------------------------------------------------------------------- revamp */

const result = await revampLayout(guild, 'shadow-monarch', { userId: 'user-1' });
assert.ok(result.id > 0, 'the run is recorded for undo');

const renamed = cache.get('ch-general');
assert.ok(renamed, 'the reused channel kept its id (and therefore its messages)');
assert.equal(renamed.name, '𝖛𝖊𝖎𝖑', 'the reused channel took the design name');
assert.equal(renamed.parentId, cache.list.find((entry) => entry.name === '☠ 𝐒𝐏𝐀𝐖𝐍').id, 'and moved into the design category');
assert.equal(renamed.topic, 'say hi', 'the topic survived the rename');
assert.equal(cache.list.filter((entry) => entry.type === ChannelType.GuildCategory).length, 7, 'the server has 7 categories');
assert.equal(cache.list.filter((entry) => entry.type !== ChannelType.GuildCategory && entry.type !== ChannelType.GuildVoice).length, 45, 'and 45 text channels');

const operation = findOperation('guild-1', 'undo');
assert.ok(operation, 'the operation can be found for undo');

/* --------------------------------------------------------------------- undo */

const undone = await undoLayout(guild);
assert.equal(undone.ok, true, 'undo runs');
assert.equal(cache.get('ch-general').name, 'general', 'the original name is back');
assert.equal(cache.get('ch-general').parentId, 'cat-1', 'the original category is back');
assert.equal(cache.get('ch-general').topic, 'say hi', 'the topic is still there');
assert.equal(cache.get('ch-memes').name, 'memes', 'the second channel is restored');
assert.equal(cache.get('ch-staff').parentId, 'cat-2', 'staff chat is back in its category');
assert.equal(cache.get('ch-news').parentId, null, 'the unparented announcement is unparented again');
assert.equal(cache.list.filter((entry) => entry.type === ChannelType.GuildCategory).length, 2, 'created categories were deleted');
assert.equal(cache.list.filter((entry) => entry.type === ChannelType.GuildText).length, 3, 'created channels were deleted');
assert.equal(cache.list.length, 7, 'only the original channels remain (plus the voice channel)');
assert.equal(findOperation('guild-1', 'undo'), null, 'nothing is left to undo');

/* --------------------------------------------------------------------- redo */

const redone = await redoLayout(guild);
assert.equal(redone.ok, true, 'redo runs');
assert.equal(cache.get('ch-general').name, '𝖛𝖊𝖎𝖑', 'the design name is back after redo');
assert.equal(cache.list.filter((entry) => entry.type === ChannelType.GuildCategory).length, 7, 'categories are back');
assert.equal(cache.list.filter((entry) => entry.type !== ChannelType.GuildCategory && entry.type !== ChannelType.GuildVoice).length, 45, 'channels are back');
assert.ok(findOperation('guild-1', 'undo'), 'the redo can be undone again');

/* ------------------------------------------------------------- second layout */

const second = await revampLayout(guild, 'obsidian', { userId: 'user-1' });
assert.ok(second.id > operation.id, 'a second run is recorded separately');
assert.equal(cache.get('ch-general').name, '𝙫𝙚𝙞𝙡', 'the second design takes over the same channel');
assert.equal(cache.list.filter((entry) => entry.type === ChannelType.GuildCategory).length, 7, 'categories are reused, not doubled');

const backAgain = await undoLayout(guild);
assert.equal(backAgain.ok, true, 'the second run can be undone on its own');
assert.equal(cache.get('ch-general').name, '𝖛𝖊𝖎𝖑', 'undo returns to the first design, not to an empty server');

/* ------------------------------------------------------------------ payload */

const { commandPayload } = await import('../src/commands/index.js');
const payload = commandPayload.find((command) => command.name === 'setupchannels');
assert.ok(payload, '/setupchannels is registered');
const options = payload.options || [];
assert.equal(options.length, 3, '/setupchannels carries template, design and action, not a new command');
assert.equal(options.find((option) => option.name === 'template').choices.length, 12, 'template keeps both built-ins and the ten designs');
const designOption = options.find((option) => option.name === 'design');
assert.deepEqual(designOption.choices.map((choice) => choice.value), layoutDesigns().map((design) => design.key), 'the design option lists every design');
assert.deepEqual(options.find((option) => option.name === 'action').choices.map((choice) => choice.value), ['designs', 'undo', 'redo'], 'the action option offers the picker, undo and redo');

console.log('channel layout checks passed (plan, revamp, undo, redo)');
