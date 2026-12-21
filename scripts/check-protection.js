#!/usr/bin/env node
/**
 * Functional check for owner-approved anti-nuke and anti-raid alerts.
 *
 * No Discord call is made. The fake client records every DM and every
 * kick/ban so the test can assert:
 *  - only the original bot owner (first BOT_OWNER_IDS account) gets the DM
 *  - only that account can press the four buttons
 *  - raid, bot join and nuke events send an embed with Let it happen / Kick /
 *    Ban / Decline
 *  - Kick and Ban act on the targets, Let it happen does nothing
 *  - Decline undoes the event (kicks join targets, restores deleted channels)
 *  - A failed owner DM makes the log channel say the DM failed
 *  - the hidden `sectest` command works only for the original owner
 */
import assert from 'node:assert/strict';

process.env.BOT_OWNER_IDS = '111111111111111111,333333333333333333';

const { openDatabase } = await import('../src/lib/db.js');
const {
  requestOwnerDecision, handleSecurityComponent, originalOwnerId, __testing: secTesting,
} = await import('../src/lib/security-approval.js');
const { __testing: protTesting } = await import('../src/lib/protection.js');
const { addBotOwner } = await import('../src/lib/owners.js');

openDatabase(':memory:');
addBotOwner('222222222222222222', '111111111111111111');

assert.equal(originalOwnerId(), '111111111111111111', 'original owner is the first BOT_OWNER_IDS account');

const ORIGINAL = '111111111111111111';
const EXTRA_ENV_OWNER = '333333333333333333';
const RUNTIME_OWNER = '222222222222222222';

function fakeClient() {
  const fetched = [];
  const dms = [];
  const owner = {
    messages: dms,
    async send(payload) {
      const message = {
        payload,
        components: payload.components,
        edits: [],
        async edit(next) { this.payload = next; this.components = next.components; this.edits.push(next); },
      };
      dms.push(message);
      return message;
    },
  };
  return {
    fetched,
    dms,
    user: { id: 'bot-self' },
    users: {
      async fetch(id) {
        fetched.push(id);
        return {
          id,
          async send(payload) {
            if (id !== ORIGINAL) throw new Error('DM blocked');
            return owner.send(payload);
          },
        };
      },
    },
  };
}

function fakeGuild(client, id, name = 'Fake Guild') {
  const kicked = [];
  const banned = [];
  const channelMessages = [];
  const createdChannels = [];
  const createdRoles = [];
  const guild = {
    id,
    name,
    client,
    ownerId: 'guild-owner',
    members: {
      me: { id: 'bot-self' },
      async kick(memberId, options) { kicked.push({ id: memberId, reason: options?.reason }); },
      async ban(memberId, options) { banned.push({ id: memberId, reason: options?.reason }); },
    },
    channels: {
      cache: new Map([
        ['log', {
          id: 'log', name: 'staff-logs', isTextBased: () => true,
          async send(payload) { channelMessages.push(payload); },
        }],
      ]),
      async create(options) { createdChannels.push(options); return { id: `new-channel-${createdChannels.length}` }; },
    },
    roles: {
      async create(options) { createdRoles.push(options); return { id: `new-role-${createdRoles.length}` }; },
    },
    async fetchOwner() { return { async send(payload) { channelMessages.push(payload); } }; },
    kicked,
    banned,
    channelMessages,
    createdChannels,
    createdRoles,
  };
  return guild;
}

function fakeMember(guild, id, { bot = false } = {}) {
  return {
    id,
    guild,
    user: {
      id,
      bot,
      tag: `${bot ? 'Bot' : 'User'}#${id.slice(-4)}`,
      username: id,
      createdTimestamp: Date.now() - 1000,
    },
  };
}

function fakeInteraction(customId, userId) {
  const interaction = {
    customId,
    user: { id: userId },
    isButton: () => true,
    deferred: false,
    edits: [],
    replies: [],
    async deferUpdate() { this.deferred = true; },
    async editReply(payload) { this.edits.push(payload); },
    async reply(payload) { this.replies.push(payload); },
  };
  return interaction;
}

function customIdOf(message, action) {
  const row = message.payload.components[0].toJSON();
  const button = row.components.find((component) => component.custom_id.endsWith(`:${action}`));
  return button.custom_id;
}

function assertDecisionEmbed(message, title) {
  const embed = message.payload.embeds[0].toJSON();
  assert.equal(embed.title, title);
  const row = message.payload.components[0].toJSON();
  assert.deepEqual(
    row.components.map((component) => component.label),
    ['Let it happen', 'Kick', 'Ban', 'Decline'],
    'the DM has the four decision buttons',
  );
}

/* ------------------------------------------------- basic owner-only request */

{
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-basic');
  let decided = null;
  const requestId = await requestOwnerDecision(client, {
    guild,
    kind: 'test',
    key: 'k',
    title: 'Test alert',
    description: 'Something happened.',
    targets: [{ id: 'u1', tag: 'User#0001' }],
    onDecision: async (action) => { decided = action; return `did ${action}`; },
  });
  assert.ok(requestId, 'request created');
  assert.deepEqual(client.fetched, [ORIGINAL], 'DM goes only to the original bot owner');
  assert.equal(client.dms.length, 1, 'one DM sent');
  assertDecisionEmbed(client.dms[0], 'Test alert');

  for (const wrong of [EXTRA_ENV_OWNER, RUNTIME_OWNER, 'random-user']) {
    const click = fakeInteraction(customIdOf(client.dms[0], 'kick'), wrong);
    assert.equal(await handleSecurityComponent(click), true, 'handler owns the button');
    assert.equal(decided, null, `user ${wrong} cannot decide`);
    assert.match(click.replies[0].content, /original bot owner/i);
  }

  const click = fakeInteraction(customIdOf(client.dms[0], 'kick'), ORIGINAL);
  assert.equal(await handleSecurityComponent(click), true);
  assert.equal(decided, 'kick', 'original owner decides');
  assert.equal(click.deferred, true);
  assert.equal(click.edits.length, 1, 'the DM message is edited with the result');
  assert.equal(click.edits[0].components.length, 0, 'buttons removed after decision');
  assert.match(click.edits[0].embeds[0].toJSON().description, /did kick/);

  const replay = fakeInteraction(customIdOf(client.dms[0], 'ban'), ORIGINAL);
  await handleSecurityComponent(replay);
  assert.match(replay.replies[0].content, /already closed|expired/i, 'answered request cannot be replayed');
}

/* --------------------------------------------------------------- raid joins */

{
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-raid', 'Raid Guild');
  for (let i = 1; i <= 9; i += 1) {
    await protTesting.handleJoin(fakeMember(guild, `raid-member-${i}`));
  }
  assert.equal(client.dms.length, 0, 'no DM before the raid threshold');

  await protTesting.handleJoin(fakeMember(guild, 'raid-member-10'));
  assert.equal(client.dms.length, 1, 'raid DM sent at 10 joins');
  assertDecisionEmbed(client.dms[0], 'Raid detected');

  // One more join while the request waits is added to the same request.
  await protTesting.handleJoin(fakeMember(guild, 'raid-member-11'));
  assert.equal(client.dms.length, 1, 'no second raid DM while the first is waiting');

  const click = fakeInteraction(customIdOf(client.dms[0], 'ban'), ORIGINAL);
  await handleSecurityComponent(click);
  assert.equal(guild.banned.length, 11, 'Ban bans every recent joiner');
  assert.ok(guild.banned.every((entry) => /Anti-raid/.test(entry.reason)));
  assert.equal(guild.kicked.length, 0);
  assert.ok(guild.channelMessages.length >= 1, 'log channel gets a notice');
}

/* -------------------------------------------------------------- bot joining */

{
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-bot', 'Bot Guild');
  await protTesting.handleJoin(fakeMember(guild, 'bot-1', { bot: true }));
  assert.equal(client.dms.length, 1, 'bot join sends a DM');
  assertDecisionEmbed(client.dms[0], 'Bot joined');

  const click = fakeInteraction(customIdOf(client.dms[0], 'kick'), ORIGINAL);
  await handleSecurityComponent(click);
  assert.equal(guild.kicked.length, 1, 'Kick kicks the bot');
  assert.equal(guild.kicked[0].id, 'bot-1');
  assert.equal(guild.banned.length, 0);
}

/* ---------------------------------------------------------------- nuke flow */

{
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-nuke', 'Nuke Guild');
  const actor = { id: '444444444444444444', tag: 'acker0492' };

  await protTesting.recordNukeAction(guild, actor, 'channel_delete', { channelName: 'general' });
  await protTesting.recordNukeAction(guild, actor, 'channel_delete', { channelName: 'chat' });
  assert.equal(client.dms.length, 0, 'no DM before the nuke threshold');
  assert.equal(guild.banned.length, 0, 'the bot does not ban on its own');

  await protTesting.recordNukeAction(guild, actor, 'channel_delete', { channelName: 'staff' });
  assert.equal(client.dms.length, 1, 'nuke DM sent at 3 channel deletes');
  assertDecisionEmbed(client.dms[0], 'Anti-nuke detected');
  assert.match(client.dms[0].payload.embeds[0].toJSON().description, /acker0492/);
  assert.equal(guild.banned.length, 0, 'still no automatic ban');

  const click = fakeInteraction(customIdOf(client.dms[0], 'ban'), ORIGINAL);
  await handleSecurityComponent(click);
  assert.equal(guild.banned.length, 1, 'Ban bans the nuke actor');
  assert.equal(guild.banned[0].id, actor.id);

  // A trusted actor (server owner) never triggers a DM.
  await protTesting.recordNukeAction(guild, { id: guild.ownerId, tag: 'Owner#0001' }, 'channel_delete');
  await protTesting.recordNukeAction(guild, { id: guild.ownerId, tag: 'Owner#0001' }, 'channel_delete');
  await protTesting.recordNukeAction(guild, { id: guild.ownerId, tag: 'Owner#0001' }, 'channel_delete');
  assert.equal(client.dms.length, 1, 'trusted owner actions are ignored');
}

/* ----------------------------------------------- allow and decline do nothing */

{
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-allow', 'Allow Guild');
  const actor = { id: '555555555555555555', tag: 'helper' };
  for (const type of ['role_delete', 'role_delete', 'role_delete']) {
    await protTesting.recordNukeAction(guild, actor, type);
  }
  const allowClick = fakeInteraction(customIdOf(client.dms[0], 'allow'), ORIGINAL);
  await handleSecurityComponent(allowClick);
  assert.equal(guild.kicked.length, 0, 'Let it happen does nothing');
  assert.equal(guild.banned.length, 0);

  const guild2 = fakeGuild(client, 'g-decline', 'Decline Guild');
  await protTesting.handleJoin(fakeMember(guild2, 'bot-2', { bot: true }));
  assert.equal(client.dms.length, 2);
  const declineClick = fakeInteraction(customIdOf(client.dms[1], 'decline'), ORIGINAL);
  await handleSecurityComponent(declineClick);
  assert.equal(guild2.kicked.length, 1, 'Decline kicks the joined bot');
  assert.equal(guild2.kicked[0].id, 'bot-2');
  assert.equal(guild2.banned.length, 0, 'Decline does not ban');
  assert.match(declineClick.edits[0].embeds[0].toJSON().description, /Declined/);
}

/* ------------------------------------------------- decline restores nuke */

{
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-restore', 'Restore Guild');
  const actor = { id: '666666666666666666', tag: 'nuker' };
  const snapshot = { name: 'general', type: 0, permissionOverwrites: [] };
  for (let i = 0; i < 3; i += 1) {
    await protTesting.recordNukeAction(guild, actor, 'channel_delete', { channelName: `ch-${i}`, snapshot });
  }
  assert.equal(client.dms.length, 1);
  const declineClick = fakeInteraction(customIdOf(client.dms[0], 'decline'), ORIGINAL);
  await handleSecurityComponent(declineClick);
  assert.equal(guild.createdChannels.length, 3, 'Decline recreates the deleted channels');
  assert.equal(guild.createdChannels[0].name, 'general');
  assert.match(declineClick.edits[0].embeds[0].toJSON().description, /restored \*\*3\*\* of \*\*3\*\*/);
}

/* ------------------------------------------------------- failed owner DM log */

{
  const client = fakeClient();
  const send = client.users.fetch;
  client.users.fetch = async (id) => {
    const user = await send(id);
    return { ...user, send: async () => { throw new Error('DMs closed'); } };
  };
  const guild = fakeGuild(client, 'g-dmfail', 'DM Fail Guild');
  await protTesting.handleJoin(fakeMember(guild, 'bot-dmfail', { bot: true }));
  assert.equal(client.dms.length, 0, 'no DM was delivered');
  assert.equal(guild.channelMessages.length, 1, 'log channel gets a failure notice');
  const text = JSON.stringify(guild.channelMessages[0].embeds[0].toJSON());
  assert.match(text, /Could not DM the original bot owner/i);
  assert.doesNotMatch(text, /A DM was sent/i);
}

/* ------------------------------------------------ hidden owner test command */

{
  const { handleSecurityTestCommand } = await import('../src/lib/security-test.js');
  const client = fakeClient();
  const guild = fakeGuild(client, 'g-testcmd', 'Test Command Guild');
  const makeMessage = (authorId, content) => ({
    guild,
    client,
    author: { id: authorId, bot: false },
    system: false,
    content,
    member: { id: authorId },
    deleted: false,
    replies: [],
    channel: { send: async () => {} },
    async reply(payload) { this.replies.push(payload); },
    async delete() { this.deleted = true; },
  });

  for (const wrong of [EXTRA_ENV_OWNER, RUNTIME_OWNER, 'random-user']) {
    const msg = makeMessage(wrong, '.sectest');
    assert.equal(await handleSecurityTestCommand(msg), false, `user ${wrong} cannot run the hidden test command`);
    assert.equal(msg.deleted, false, 'non-owner message is left alone');
  }
  assert.equal(client.dms.length, 0, 'non-owners get no test DM');

  const good = makeMessage(ORIGINAL, '.sectest');
  assert.equal(await handleSecurityTestCommand(good), true, 'original owner runs the hidden test command');
  assert.equal(client.dms.length, 1, 'test alert DM sent');
  assertDecisionEmbed(client.dms[0], 'Test alert');
  assert.match(client.dms[0].payload.embeds[0].toJSON().description, /nothing in this server will change/i);
  assert.equal(good.deleted, true, 'the command message is removed');

  const again = makeMessage(ORIGINAL, 'sectest');
  assert.equal(await handleSecurityTestCommand(again), true);
  assert.equal(client.dms.length, 1, 'second test alert waits for the first');
  assert.ok(again.replies.some((payload) => /already waiting/i.test(payload.content)));

  const decline = fakeInteraction(customIdOf(client.dms[0], 'decline'), ORIGINAL);
  await handleSecurityComponent(decline);
  assert.match(decline.edits[0].embeds[0].toJSON().description, /Test only/i);
}

assert.equal(secTesting.pending.size, 0, 'all test requests are closed');

console.log('protection check passed');
console.log(JSON.stringify({
  originalOwner: originalOwnerId(),
  readyRequests: 0,
  buttons: secTesting.BUTTONS.map((button) => button.label),
  raidThreshold: protTesting.RAID_JOIN_THRESHOLD,
  nukeThreshold: protTesting.NUKE_THRESHOLD,
}, null, 2));
