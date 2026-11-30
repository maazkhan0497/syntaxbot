#!/usr/bin/env node
/**
 * Functional check for the verification gate: permission planning, the full
 * setup pass over a fake guild, the on-join role, and both button outcomes.
 * Discord itself is not contacted — the fake guild records every write so the
 * test can assert exactly which overwrites/roles the gate produced.
 */
import assert from 'node:assert/strict';
import { ChannelType, PermissionsBitField } from 'discord.js';
import { openDatabase } from '../src/lib/db.js';
import {
  assignUnverifiedOnJoin, applyVerificationGate, everyoneCanView, gateOverwrites,
  gateStatus, isVerificationChannel, handleVerificationButton, roleCanView, verifyMember, __testing,
} from '../src/lib/verification.js';
import { getServerBackup, restoreServerBackup, saveServerBackup } from '../src/lib/server-backup.js';
import { configureOnboarding } from '../src/lib/onboarding.js';

openDatabase(':memory:');

const { ViewChannel, SendMessages } = PermissionsBitField.Flags;
const BOT_ID = '999999999999999999';

function fakeOverwrites(owner, { blockEveryoneEdit = false } = {}) {
  const cache = new Map();
  const edits = [];
  return {
    cache,
    edits,
    async edit(target, bits) {
      if (blockEveryoneEdit && target.id === owner.guild.roles.everyone.id && bits[ViewChannel] === false) {
        const error = new Error('Onboarding channels must be readable by everyone');
        error.code = 350003;
        throw error;
      }
      const allow = new Set();
      const deny = new Set();
      for (const [flag, wanted] of Object.entries(bits)) {
        (wanted ? allow : deny).add(BigInt(flag));
      }
      const record = { allow, deny };
      cache.set(target.id, record);
      edits.push({ target: target.name, allow, deny, bits });
      return record;
    },
  };
}

function fakeChannel({ id, name, type = ChannelType.GuildText, guild, parent = null, everyoneView = true, blockEveryoneEdit = false }) {
  const channel = {
    id,
    name,
    type,
    guild,
    parent,
    parentId: parent?.id ?? null,
    permissionOverwrites: fakeOverwrites({ guild }, { blockEveryoneEdit }),
    permissionsFor: () => ({ has: (flag) => flag === ViewChannel ? everyoneView : true }),
    messages: { list: [], async fetch(arg) {
      if (typeof arg === 'string') return this.list.find((message) => message.id === arg) || null;
      return this.list;
    } },
  };
  channel.send = async (payload) => {
    const message = {
      id: `msg-${id}`,
      payload,
      author: { id: BOT_ID },
      components: payload.components || [],
      edits: [],
      async edit(next) { this.payload = next; this.edits.push(next); },
    };
    channel.messages.list.push(message);
    return message;
  };
  return channel;
}

function fakeGuild() {
  let nextRole = 1;
  let nextChannel = 100;
  const everyoneId = 'guild-everyone';
  const guild = {
    id: '555555555555555555',
    name: 'Fake Guild',
    roles: {
      everyone: { id: everyoneId, name: '@everyone', permissions: { has: () => true } },
      cache: new Map(),
      async create({ name, reason }) {
        const role = {
          id: `role-${nextRole++}`, name, managed: false, position: 0, reason,
          comparePositionTo: () => 1,
        };
        guild.roles.cache.set(role.id, role);
        return role;
      },
    },
    channels: {
      cache: new Map(),
      async create({ name, type }) {
        const channel = fakeChannel({ id: `chan-${nextChannel++}`, name, type, guild });
        guild.channels.cache.set(channel.id, channel);
        return channel;
      },
    },
    onboarding: null,
    async editOnboarding(payload) { guild.onboarding = payload; },
    members: {
      me: { id: BOT_ID, permissions: { has: () => true }, roles: { highest: { comparePositionTo: () => 1, position: 100 } } },
      cache: new Map(),
      async fetch(id) {
        if (id) {
          const member = guild.members.cache.get(id);
          if (!member) throw new Error(`unknown member ${id}`);
          return member;
        }
        return guild.members.cache;
      },
    },
  };
  guild.roles.cache.set(everyoneId, guild.roles.everyone);
  return guild;
}

function addChannel(guild, options) {
  const channel = fakeChannel({ ...options, guild });
  guild.channels.cache.set(channel.id, channel);
  return channel;
}

function fakeMember(guild, { id = 'member-1', bot = false, roles = [] } = {}) {
  const roleIds = new Set(roles);
  const member = {
    id, user: { id, bot }, guild, added: [], removed: [],
    roles: {
      cache: { has: (roleId) => roleIds.has(roleId) },
      async add(role) { roleIds.add(role.id); member.added.push(role.id); },
      async remove(role) { roleIds.delete(role.id); member.removed.push(role.id); },
    },
  };
  guild.members.cache.set(member.id, member);
  return member;
}

/* -------------------------------------------------- pure gate planning */

const publicSpec = gateOverwrites({ mode: 'public' });
assert.equal(publicSpec.everyone[ViewChannel], false, '@everyone loses a public channel');
assert.equal(publicSpec.verified[ViewChannel], true, 'Verified gains it');
assert.equal(publicSpec.unverified[ViewChannel], false, 'Unverified is denied');
assert.equal('everyone' in gateOverwrites({ mode: 'private' }), false, 'private channels keep their existing @everyone rule');

const verificationSpec = gateOverwrites({ mode: 'verification' });
assert.equal(verificationSpec.everyone[ViewChannel], true, '@everyone keeps the verification channel');
assert.equal(verificationSpec.everyone[SendMessages], false, 'nobody writes in the verification channel');
assert.equal(verificationSpec.unverified[ViewChannel], true, 'unverified members can see it');
assert.equal(verificationSpec.verified[ViewChannel], true, 'verified members can still see it');

/* ------------------------------------------------------------ fake guild */

const guild = fakeGuild();
const publicCategory = addChannel(guild, { id: 'cat-public', name: 'COMMUNITY', type: ChannelType.GuildCategory });
const privateCategory = addChannel(guild, { id: 'cat-private', name: 'STAFF', type: ChannelType.GuildCategory, everyoneView: false });
addChannel(guild, { id: 'cat-start', name: 'START HERE', type: ChannelType.GuildCategory });

const general = addChannel(guild, { id: 'ch-general', name: 'general', parent: publicCategory, everyoneView: true });
const staffChat = addChannel(guild, { id: 'ch-staff', name: 'staff-chat', parent: privateCategory, everyoneView: false });
const staffNested = addChannel(guild, { id: 'ch-staff-2', name: 'staff-logs', parent: privateCategory, everyoneView: false });
const rules = addChannel(guild, { id: 'ch-rules', name: 'rules', parent: publicCategory, everyoneView: true });
const startChild = addChannel(guild, { id: 'ch-start', name: 'announcements', parent: publicCategory, everyoneView: true });
const voice = addChannel(guild, { id: 'ch-voice', name: 'General VC', type: ChannelType.GuildVoice, parent: publicCategory, everyoneView: true });
const verification = addChannel(guild, { id: 'ch-verify', name: '✅-verification', parent: publicCategory, everyoneView: true });

// The parent category of a child must decide its visibility even when the child
// has no overwrite of its own (discord.js' permissionsFor ignores the parent).
assert.equal(everyoneCanView(publicCategory), true);
assert.equal(everyoneCanView(privateCategory), false);
assert.equal(everyoneCanView(staffChat), false, 'staff channel is not public');
assert.equal(isVerificationChannel(verification, {}), true, 'verification channel is detected by name');
assert.equal(isVerificationChannel(general, {}), false);

/* ----------------------------------------------------------- full setup */

const report = await applyVerificationGate(guild, { reason: 'check' });

assert.equal(report.roles.createdVerified, true, 'Verified role created');
assert.equal(report.roles.createdUnverified, true, 'Unverified role created');
assert.equal(report.channel.created, false, 'existing verification channel reused');
assert.equal(report.channel.id, verification.id);
assert.equal(report.channel.messageAction, 'posted', 'verification message posted');
assert.equal(report.channels.total, 7, 'every text/voice channel is covered');
assert.equal(report.categories.total, 3);

const verifiedRole = guild.roles.cache.get(report.roles.verified);
const unverifiedRole = guild.roles.cache.get(report.roles.unverified);
assert.equal(verifiedRole.name, 'Verified');
assert.equal(unverifiedRole.name, 'Unverified');
assert.equal(gateStatus(guild).active, true);

const overwriteFor = (channel, role) => channel.permissionOverwrites.cache.get(role.id);

for (const channel of [general, rules, startChild, voice]) {
  assert.equal(overwriteFor(channel, guild.roles.everyone)?.deny.has(ViewChannel), true, `${channel.name}: @everyone denied`);
  assert.equal(overwriteFor(channel, verifiedRole)?.allow.has(ViewChannel), true, `${channel.name}: Verified allowed`);
  assert.equal(overwriteFor(channel, unverifiedRole)?.deny.has(ViewChannel), true, `${channel.name}: Unverified denied`);
}

for (const channel of [staffChat, staffNested]) {
  assert.equal(overwriteFor(channel, guild.roles.everyone), undefined, `${channel.name}: @everyone rule untouched`);
  assert.equal(overwriteFor(channel, verifiedRole), undefined, `${channel.name}: Verified gets no staff access`);
  assert.equal(overwriteFor(channel, unverifiedRole)?.deny.has(ViewChannel), true, `${channel.name}: Unverified denied`);
}

assert.equal(overwriteFor(privateCategory, guild.roles.everyone), undefined, 'private category keeps its @everyone rule');
assert.equal(overwriteFor(publicCategory, guild.roles.everyone)?.deny.has(ViewChannel), true, 'public category locked');
assert.equal(overwriteFor(publicCategory, verifiedRole)?.allow.has(ViewChannel), true, 'public category unlocked for Verified');

// The one channel a new member must see.
assert.equal(overwriteFor(verification, guild.roles.everyone)?.allow.has(ViewChannel), true, 'everyone can see verification');
assert.equal(overwriteFor(verification, guild.roles.everyone)?.deny.has(SendMessages), true, 'nobody talks in verification');
assert.equal(overwriteFor(verification, unverifiedRole)?.allow.has(ViewChannel), true, 'Unverified can see verification');
assert.equal(overwriteFor(verification, verifiedRole)?.allow.has(ViewChannel), true, 'Verified keeps verification');

const posted = verification.messages.list[0];
assert.equal(posted.payload.embeds[0].toJSON().title, 'Verification');
assert.match(posted.payload.components[0].toJSON().components[0].url, new RegExp(`/verify/start\\?guild=${guild.id}`));
assert.equal(posted.payload.components[0].toJSON().components[0].style, 5);
assert.equal(posted.payload.components[0].toJSON().components[0].emoji.name, '✅');

// Idempotent: a second pass reuses the roles/channel and skips matching overwrites.
// The bot's own Verified allow must not make a staff channel look public.
assert.equal(roleCanView(general, verifiedRole), true, 'Verified sees a public channel');
assert.equal(roleCanView(staffChat, verifiedRole), false, 'Verified does not see a staff channel');

const onboarding = await configureOnboarding(guild);
assert.equal(onboarding.applied, true, 'onboarding is configured');
assert.ok(onboarding.prompts >= 1, 'onboarding has at least one question');
assert.ok(onboarding.options >= 2, 'the question has selectable options');
assert.ok(guild.onboarding.defaultChannels.length >= 1, 'onboarding opts members into channels');

const backup = saveServerBackup(guild);
assert.ok(backup.roles >= 3, 'backup snapshots the roles');
assert.ok(getServerBackup(guild.id), 'backup is readable');
const restored = await restoreServerBackup(guild);
assert.equal(restored.rolesCreated, 0, 'restore does not duplicate existing roles');
assert.equal(restored.channelsCreated, 0, 'restore does not duplicate existing channels');
assert.deepEqual(restored.failed, [], 'restore completes without errors');

const second = await applyVerificationGate(guild, { reason: 'check again' });
assert.equal(second.channels.public, 5, 'a re-run still classifies the locked channels as public');
assert.equal(second.channels.private, 2, 'staff channels stay private on a re-run');
assert.equal(overwriteFor(staffChat, verifiedRole), undefined, 'a re-run still gives Verified no staff access');
assert.equal(second.roles.createdVerified, false);
assert.equal(second.roles.createdUnverified, false);
assert.equal(second.channel.messageAction, 'edited', 'existing message edited, not duplicated');
assert.equal(verification.messages.list.length, 1, 'no duplicate verification message');
assert.ok(second.channels.skipped > 0, 'matching overwrites are skipped');
assert.equal(guild.roles.cache.size, 3 + 0, 'no extra roles created');

/* -------------------------------------------------------- join behaviour */

const newMember = fakeMember(guild, { id: 'new-member' });
const joined = await assignUnverifiedOnJoin(newMember);
assert.equal(joined.assigned, unverifiedRole.id, 'Unverified granted on join');
assert.deepEqual(newMember.added, [unverifiedRole.id]);
assert.equal(newMember.roles.cache.has(verifiedRole.id), false, 'no Verified before verifying');

const botMember = fakeMember(guild, { id: 'bot-member', bot: true });
assert.deepEqual(await assignUnverifiedOnJoin(botMember), { skipped: 'bot' });
assert.deepEqual(botMember.added, []);

const already = fakeMember(guild, { id: 'verified-1', roles: [verifiedRole.id] });
assert.deepEqual(await assignUnverifiedOnJoin(already), { skipped: 'already-verified' });
assert.equal(already.added.length, 0, 'verified members are left alone');

/* ------------------------------------------------------------- button */

function fakeInteraction({ customId = `verify:${guild.id}`, member, messageAuthor = BOT_ID, guildId = guild.id, inGuild = true } = {}) {
  const replies = [];
  return {
    replies,
    customId,
    guildId,
    guild,
    user: { id: member.id },
    member,
    message: { author: { id: messageAuthor } },
    client: { user: { id: BOT_ID }, log: { warn() {}, error() {} } },
    isButton: () => true,
    inGuild: () => inGuild,
    async reply(payload) { replies.push(payload); return payload; },
  };
}

const clicking = fakeMember(guild, { id: 'new-member', roles: [unverifiedRole.id] });
const click = fakeInteraction({ member: clicking });
assert.equal(await handleVerificationButton(click), true, 'handler owns the old button');
assert.deepEqual(clicking.added, [], 'old button no longer grants without OAuth');
assert.match(click.replies[0].content, /verify\/start\?guild=/i, 'old button sends the member through OAuth');

const oauth = await verifyMember(guild, clicking.id);
assert.equal(oauth.role.id, verifiedRole.id, 'OAuth grant uses the configured role');
assert.deepEqual(clicking.added, [verifiedRole.id], 'Verified granted after OAuth');
assert.deepEqual(clicking.removed, [unverifiedRole.id], 'Unverified removed after OAuth');

const again = fakeInteraction({ member: clicking });
await handleVerificationButton(again);
assert.match(again.replies[0].content, /verify\/start\?guild=/i, 'second click is sent through OAuth too');
assert.deepEqual(clicking.added, [verifiedRole.id], 'no duplicate role write');

const foreignButton = fakeInteraction({ member: clicking, guildId: 'other-guild' });
assert.equal(await handleVerificationButton(foreignButton), true);
assert.match(foreignButton.replies[0].content, /invalid for this server/i, 'button cannot be replayed elsewhere');

const forgedMessage = fakeInteraction({ member: clicking, messageAuthor: 'not-the-bot' });
await handleVerificationButton(forgedMessage);
assert.match(forgedMessage.replies[0].content, /invalid for this server/i, 'message must belong to the bot');

const unconfiguredGuild = fakeGuild();
const stranger = fakeMember(unconfiguredGuild, { id: 'stranger' });
const unconfigured = fakeInteraction({ member: stranger, guildId: unconfiguredGuild.id, customId: `verify:${unconfiguredGuild.id}` });
unconfigured.guild = unconfiguredGuild;
await handleVerificationButton(unconfigured);
assert.match(unconfigured.replies[0].content, /not configured/i);

assert.equal(__testing.overwriteAlreadyMatches(general, verifiedRole.id, { [ViewChannel]: true }), true);
assert.equal(__testing.overwriteAlreadyMatches(general, verifiedRole.id, { [SendMessages]: true }), false);

/* ---------------------- channels Discord keeps readable by @everyone */

const blockedGuild = fakeGuild();
const blockedCategory = addChannel(blockedGuild, { id: 'cat-blocked', name: 'START HERE', type: ChannelType.GuildCategory });
addChannel(blockedGuild, { id: 'ch-blocked-verify', name: 'verification', parent: blockedCategory, everyoneView: true });
const rulesChannel = addChannel(blockedGuild, { id: 'ch-rules-locked', name: 'rules', parent: blockedCategory, everyoneView: true, blockEveryoneEdit: true });

const blockedReport = await applyVerificationGate(blockedGuild, { backfill: false });
const blockedUnverified = blockedGuild.roles.cache.get(blockedReport.roles.unverified);
const blockedEveryone = blockedGuild.roles.everyone;
assert.equal(blockedReport.channels.failed, 0, 'onboarding-protected channels are not reported as failures');
assert.equal(blockedReport.channels.restricted, 1, 'one channel is flagged as restricted');
assert.ok(blockedReport.warnings.some((warning) => /deny View Channel to @everyone/.test(warning)), 'warning explains the Discord rule');
assert.equal(rulesChannel.permissionOverwrites.cache.get(blockedEveryone.id), undefined, 'readable channel keeps its @everyone allow');
assert.equal(rulesChannel.permissionOverwrites.cache.get(blockedUnverified.id)?.deny.has(ViewChannel), true, 'Unverified is still denied there');

console.log('verification check passed');
console.log(JSON.stringify({
  roles: report.roles,
  channel: report.channel,
  channels: { total: report.channels.total, edits: report.channels.edited },
  memberFlow: { join: joined, click: click.replies[0].content, second: again.replies[0].content },
  secondPass: { actions: second.channels.edited, skipped: second.channels.skipped },
}, null, 2));
