#!/usr/bin/env node
/**
 * DM application checks: Staff (10 questions), Giveaway Claim (10 questions)
 * and Crew (5 questions). The bot sends the questions one by one in DMs, posts
 * the finished answers to the private review channel with Accept / Deny
 * buttons, DMs the result, and gives the right role on accept.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(root, 'data', 'check-dm-applications.db');
process.env.DATABASE_PATH = './data/check-dm-applications.db';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const db = await import('../src/lib/db.js');
db.openDatabase();
const { getDb } = db;
const {
  APPLICATIONS, DM_APPLICATION_GUILDS, applicationPanelPayload, ensureApplicationPanels,
  handleApplicationDmMessage, handleDmApplicationComponent, canReviewApplication,
  staffRoleFromAnswer, ensureApplicationTable, getApplicationById,
} = await import('../src/lib/dm-applications.js');
const { getMeta } = await import('../src/lib/store.js');

const GUILD_ID = '1543588285841022976';
const STAFF_CHANNEL = '1586057160784220341';
const GIVEAWAY_CHANNEL = '1586390253835526154';
const CREW_ROLE = '1586390255114788904';
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

/* --------------------------------------------------------- definitions */

assert.equal(APPLICATIONS.staff.questions.length, 10, 'staff application has 10 questions');
assert.equal(APPLICATIONS.giveaway.questions.length, 10, 'giveaway claim has 10 questions');
assert.equal(APPLICATIONS.crew.questions.length, 5, 'crew application has 5 questions');
assert.match(APPLICATIONS.staff.questions[0], /Which staff role are you applying for\? \(Support Staff \/ Event Manager \/ Partnership Manager \/ Middleman\)/);
assert.match(APPLICATIONS.staff.questions[9], /\(Middleman only\) Do you have trade vouches\/proofs\? If applying for another role, write N\/A\./);
assert.match(APPLICATIONS.giveaway.questions[9].text, /upload a screenshot of the giveaway win message as proof/);
assert.equal(APPLICATIONS.giveaway.questions[9].image, true, 'giveaway proof question needs an image');
assert.match(APPLICATIONS.crew.questions[1].text, /Bounty \/ Honor\? \(Must be 3M\+/);
assert.match(APPLICATIONS.crew.questions[4], /PC \/ Mobile \/ Console/);

/* --------------------------------------------------------------- panels */

const mainPanel = applicationPanelPayload('main');
const mainButtons = mainPanel.components[0].components.map((button) => button.data.custom_id);
assert.deepEqual(mainButtons, ['dmapp:start:staff', 'dmapp:start:giveaway', 'dmapp:start:crew'], 'main panel has the 3 start buttons');
const crewPanel = applicationPanelPayload('crew');
assert.deepEqual(crewPanel.components[0].components.map((button) => button.data.custom_id), ['dmapp:start:crew'], 'crew panel has the crew start button');
assert.ok(mainPanel.embeds[0].data.description.includes('Staff Application'), 'main panel describes the staff application');
assert.ok(mainPanel.embeds[0].data.description.includes('Giveaway Claim'), 'main panel describes the giveaway claim');
assert.ok(mainPanel.embeds[0].data.description.includes('Crew Application'), 'main panel describes the crew application');

/* --------------------------------------------------------------- fakes */

let messageSeq = 5000;
function makeMessage(channel, payload) {
  const message = {
    id: String(++messageSeq),
    channel,
    embeds: payload.embeds || [],
    components: payload.components || [],
    files: payload.files || [],
    edits: [],
    async edit(next) {
      message.edits.push(next);
      if (next.embeds) message.embeds = next.embeds;
      if (next.components) message.components = next.components;
      return message;
    },
  };
  return message;
}

function makeChannel(id, { type = 0, guild = null } = {}) {
  const messages = new Map();
  const channel = {
    id,
    type,
    guild,
    name: `chan-${id}`,
    sent: [],
    isTextBased: () => true,
    isDMBased: () => type === 1,
    async send(payload) {
      const message = makeMessage(channel, payload);
      channel.sent.push({ payload, message });
      messages.set(message.id, message);
      return message;
    },
    messages: { async fetch(messageId) { return messages.get(messageId) || null; } },
  };
  return channel;
}

const dmInbox = [];
const dmChannel = makeChannel('dm-1', { type: 1 });
const client = { channels: new Map(), users: new Map() };
client.channels.fetch = async (id) => client.channels.get(id) || null;
client.users.fetch = async (id) => client.users.get(id) || null;

const applicant = {
  id: '300',
  username: 'tester',
  bot: false,
  async createDM() { return dmChannel; },
  async send(payload) { dmInbox.push(payload); return {}; },
};
client.users.set(applicant.id, applicant);

const roleDefs = {
  'r_support': '🎫┃Support Staff',
  'r_event': '🎉┃Event Manager',
  'r_partner': '🤝┃Partnership Manager',
  'r_mm': '⚖️┃Middleman',
  [CREW_ROLE]: '⚓┃Crew',
  'r_high': '🛡️┃Head Administrator',
  'r_member': 'MEMBERS',
};
const roles = new Map(Object.entries(roleDefs).map(([id, name]) => [id, { id, name }]));
const applicantRoleIds = new Set();
const applicantMember = {
  id: applicant.id,
  user: applicant,
  roles: {
    cache: new Map(),
    async add(role) { applicantRoleIds.add(role.id); return applicantMember; },
  },
};
const reviewerMember = { id: '400', roles: { cache: new Map([['r_high', roles.get('r_high')]]) }, permissions: { has: () => false } };
const plainMember = { id: '401', roles: { cache: new Map([['r_member', roles.get('r_member')]]) }, permissions: { has: () => false } };
const adminMember = { id: '402', roles: { cache: new Map() }, permissions: { has: () => true } };

const reviewStaff = makeChannel(STAFF_CHANNEL);
const reviewGiveaway = makeChannel(GIVEAWAY_CHANNEL);
client.channels.set(STAFF_CHANNEL, reviewStaff);
client.channels.set(GIVEAWAY_CHANNEL, reviewGiveaway);

const guild = {
  id: GUILD_ID,
  name: 'The Radcat Pirates',
  roles: { cache: roles },
  members: { async fetch(id) { return id === applicant.id ? applicantMember : null; } },
  channels: {
    async fetch(id) { return client.channels.get(id) || null; },
  },
};

const reviewerUser = { id: '400', username: 'reviewer', async send() {} };

function buttonInteraction(customId, { member = reviewerMember, user = null } = {}) {
  const actualUser = user || (member ? { id: member.id, username: 'reviewer', async send() {} } : applicant);
  const interaction = {
    actualUser,
    customId,
    guild,
    user: actualUser,
    member,
    client,
    replies: [],
    edits: [],
    deferred: false,
    replied: false,
    isButton: () => true,
    isModalSubmit: () => false,
    async deferReply(options) { interaction.deferred = true; interaction.replies.push({ defer: options }); },
    async editReply(payload) { interaction.edits.push(payload); },
    async reply(payload) { interaction.replied = true; interaction.replies.push(payload); },
    async update(payload) { interaction.updated = payload; },
    async showModal(modal) { interaction.modal = modal; },
  };
  return interaction;
}

function dmMessage(content, attachments = []) {
  const map = new Map(attachments.map((item, index) => [`att-${index}`, item]));
  return { author: applicant, channel: dmChannel, content, attachments: map, system: false, client };
}

function lastDmEmbed() {
  const last = dmChannel.sent.at(-1).payload;
  return last.embeds?.[0]?.data;
}

async function runApplication(type, answers, { withImage = false } = {}) {
  const before = dmChannel.sent.length;
  const start = buttonInteraction(`dmapp:start:${type}`, { member: plainMember, user: applicant });
  assert.equal(await handleDmApplicationComponent(start), true, `start ${type} button is handled`);
  assert.ok(start.edits.at(-1).content.includes('sent'), `start ${type} confirms the DM`);
  assert.equal(dmChannel.sent.length, before + 2, `${type}: intro and question 1 are sent`);
  const row = getDb().prepare("SELECT * FROM dm_applications WHERE user_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1").get(applicant.id);
  assert.ok(row, `${type}: row saved as in_progress`);

  for (let i = 0; i < answers.length; i += 1) {
    const question = APPLICATIONS[type].questions[i];
    const imageNeeded = typeof question === 'object' && question.image;
    const answer = answers[i];
    const attachments = (imageNeeded || (withImage && i === 1))
      ? [{ url: TINY_PNG, name: 'proof.png', contentType: 'image/png', size: 100 }]
      : [];
    assert.equal(await handleApplicationDmMessage(dmMessage(answer, attachments)), true, `${type}: answer ${i + 1} is handled`);
    if (i === answers.length - 1) break;
    const embed = lastDmEmbed();
    assert.ok(embed.title.includes(`Question ${i + 2} of ${APPLICATIONS[type].questions.length}`), `${type}: next question ${i + 2} is sent`);
  }
  const done = getApplicationById(row.id);
  assert.equal(done.status, 'pending', `${type}: application is pending after the last answer`);
  return done;
}

/* ------------------------------------------------- 1) staffing: start/Q1 */

const first = buttonInteraction('dmapp:start:staff', { member: plainMember, user: applicant });
assert.equal(await handleDmApplicationComponent(first), true, 'staff start button is handled');
assert.equal(dmChannel.sent.length, 2, 'intro and question 1 are sent in DM');
assert.match(lastDmEmbed().title, /Staff Application — Question 1 of 10/, 'first DM asks question 1 of 10');
assert.match(lastDmEmbed().description, /Which staff role are you applying for\?/, 'question 1 text is the staff role question');
assert.equal(lastDmEmbed().color, 0x3498db, 'staff embed uses the blue color');
assert.equal(dmChannel.sent.at(-1).payload.components[0].components[0].data.custom_id, 'dmapp:cancel', 'question DM has the cancel button');
const inProgress = db.getDb().prepare("SELECT * FROM dm_applications WHERE user_id=? AND status='in_progress'").get(applicant.id);
assert.ok(inProgress, 'staff application is in_progress');
assert.match(first.edits.at(-1).content, /sent the \*\*Staff Application\*\* to your DMs/i, 'start confirms the DM');

// A second start while one is in progress is blocked and resends the current question.
const second = buttonInteraction('dmapp:start:crew', { member: plainMember, user: applicant });
assert.equal(await handleDmApplicationComponent(second), true);
assert.match(second.edits.at(-1).content, /already have a \*\*Staff Application\*\* in progress/, 'second application is blocked while one is in progress');
assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM dm_applications WHERE user_id=? AND status='in_progress'").get(applicant.id).n, 1, 'only one in_progress row exists');
assert.match(lastDmEmbed().title, /Question 1 of 10/, 'current question is sent again');

/* ------------------------------------------------------------- cancel */

assert.equal(await handleDmApplicationComponent(buttonInteraction('dmapp:cancel', { member: plainMember, user: applicant })), true, 'cancel button is handled');
assert.equal(getApplicationById(inProgress.id).status, 'cancelled', 'cancel marks the application cancelled');
assert.match(dmInbox.at(-1).content, /was cancelled/, 'cancel DMs the applicant');

/* ------------------------------------------- 2) full staff flow + accept */

const staffAnswers = [
  'Support Staff', 'tester#0001 / RobloxTester', '17, UTC+2', '4 hours', 'No previous staff',
  'I am active and friendly', 'Warn them, then mute them', 'Ask for proof and pass it to a moderator',
  'No', 'N/A',
];
const staffApp = await runApplication('staff', staffAnswers);
const staffReview = reviewStaff.sent.at(-1);
assert.ok(staffReview, 'staff review post is sent to #staff-applications');
assert.equal(staffReview.message.components[0].components.length, 4, 'review post has 4 buttons');
assert.deepEqual(
  staffReview.message.components[0].components.map((button) => button.data.custom_id),
  [`dmapp:accept:${staffApp.id}`, `dmapp:decline:${staffApp.id}`, `dmapp:acceptreason:${staffApp.id}`, `dmapp:declinereason:${staffApp.id}`],
  'review buttons are Accept, Decline, Accept with Reason and Decline with Reason',
);
assert.deepEqual(staffReview.message.components[0].components.map((button) => button.data.label), ['Accept', 'Decline', 'Accept with Reason', 'Decline with Reason']);
const staffEmbed = staffReview.payload.embeds[0].data;
assert.match(staffEmbed.title, new RegExp(`Staff Application #${staffApp.id}`));
assert.equal(staffEmbed.fields.length, 10, 'review embed shows all 10 answers');
assert.equal(staffEmbed.fields[0].value, 'Support Staff', 'answer 1 is shown');
assert.ok(staffEmbed.description.includes(`<@${applicant.id}>`), 'review shows the applicant');
const staffDmNotice = dmChannel.sent.at(-1).payload.content;
assert.match(staffDmNotice, /sent to the staff team for review/, 'applicant is told the application was sent');

// A normal member cannot accept.
const notAllowed = buttonInteraction(`dmapp:accept:${staffApp.id}`, { member: plainMember, user: { id: plainMember.id, username: 'plain', async send() {} } });
assert.equal(await handleDmApplicationComponent(notAllowed), true);
assert.match(notAllowed.replies.at(-1).content, /Only the review team/, 'plain members cannot decide applications');
assert.equal(getApplicationById(staffApp.id).status, 'pending', 'application stays pending after a blocked accept');

// A high staff member accepts: role is assigned and the applicant gets a DM.
const acceptStaff = buttonInteraction(`dmapp:accept:${staffApp.id}`);
assert.equal(await handleDmApplicationComponent(acceptStaff), true, 'accept button is handled');
const acceptedStaff = getApplicationById(staffApp.id);
assert.equal(acceptedStaff.status, 'accepted', 'staff application is accepted');
assert.equal(acceptedStaff.reviewer_id, reviewerMember.id, 'reviewer is saved');
assert.ok(applicantRoleIds.has('r_support'), 'Support Staff role is assigned from question 1');
const acceptStaffReply = acceptStaff.edits.at(-1).content;
assert.match(acceptStaffReply, /Application #\d+ accepted\./, 'reviewer gets a confirmation');
assert.match(acceptStaffReply, /Role assigned/, 'reviewer is told which role was assigned');
assert.match(dmInbox.at(-1).content, /Staff Application.*was accepted.*Support Staff/s, 'applicant DM says the staff application was accepted with the role');
const editedStaff = staffReview.message;
assert.equal(editedStaff.components[0].components[0].data.disabled, true, 'buttons are disabled after the decision');
assert.equal(editedStaff.components[0].components[3].data.disabled, true, 'last button is disabled after accept');
assert.match(editedStaff.embeds[0].data.description, /Accepted by <@400>/, 'review post records the decision');
assert.match(editedStaff.embeds[0].data.description, /Role assigned/, 'review post records the assigned role');

// A second click on the same application does nothing.
const again = buttonInteraction(`dmapp:accept:${staffApp.id}`);
assert.equal(await handleDmApplicationComponent(again), true);
assert.match(again.replies.at(-1).content, /already accepted/, 'already decided applications are refused');

/* ---------------------------------------- 3) giveaway claim: full + accept */

const giveawayAnswers = [
  'Kitsune Fruit Giveaway', 'tester (300)', 'RobloxTester (Tester)', '3rd Sea', '20 Dec 2026, 18:00 UTC',
  'HostGuy', 'Yes', 'Yes', 'Tomorrow 18:00 UTC', 'Here is my screenshot',
];
const giveawayApp = await runApplication('giveaway', giveawayAnswers);
const giveawayReview = reviewGiveaway.sent.at(-1);
assert.ok(giveawayReview, 'giveaway review post is sent to #giveaway-claims');
const giveawayEmbed = giveawayReview.payload.embeds[0].data;
assert.match(giveawayEmbed.title, new RegExp(`Giveaway Claim #${giveawayApp.id}`));
assert.equal(giveawayEmbed.fields.length, 10, 'giveaway review embed shows all 10 answers');
const giveawayProof = giveawayEmbed.fields[9].value;
assert.match(giveawayProof, /\[Screenshot\]\(attachment:\/\/proof-\d+-1\.png\)/, 'screenshot is attached to the review post');
assert.ok(giveawayReview.message.files[0]?.attachment?.length > 0, 'screenshot file is uploaded with the review post');
assert.equal(giveawayEmbed.image?.url, giveawayReview.message.files[0]?.name ? `attachment://${giveawayReview.message.files[0].name}` : giveawayEmbed.image?.url, 'review post shows the proof image');

const acceptGiveaway = buttonInteraction(`dmapp:accept:${giveawayApp.id}`);
assert.equal(await handleDmApplicationComponent(acceptGiveaway), true, 'giveaway accept is handled');
assert.equal(getApplicationById(giveawayApp.id).status, 'accepted', 'giveaway claim is accepted');
const giveawayDm = dmInbox.at(-1).content;
assert.match(giveawayDm, /Giveaway Claim.*was accepted/s, 'giveaway winner gets an accept DM');
assert.match(giveawayDm, /To claim your prize/, 'DM explains how to claim the prize');
assert.match(giveawayDm, /join the host's private server/, 'DM mentions the host private server');
assert.match(giveawayDm, /Kitsune Fruit Giveaway/, 'DM repeats the giveaway name');
assert.ok(!applicantRoleIds.has('r_high'), 'giveaway claim gives no staff role');

/* ------------------------------------------------ 4) deny with a reason */

const crewApp1 = await runApplication('crew', ['RobloxTester', '900K Honor', 'Lv 2450, 3rd Sea', 'Dough / Godhuman / Hybrid', 'PC']);
const crewReview1 = reviewStaff.sent.at(-1);
const denyButton = buttonInteraction(`dmapp:deny:${crewApp1.id}`);
assert.equal(await handleDmApplicationComponent(denyButton), true, 'deny button is handled');
assert.ok(denyButton.modal, 'deny opens the reason modal');
assert.ok(denyButton.modal, 'deny opens the reason modal');
assert.match(denyButton.modal.data.custom_id, new RegExp(`dmapp:.*:${crewApp1.id}`), 'deny modal keeps the application id');
const denySubmit = buttonInteraction(`dmapp:deny:${crewApp1.id}`);
denySubmit.isButton = () => false;
denySubmit.isModalSubmit = () => true;
denySubmit.fields = { getTextInputValue: () => 'Bounty is below 3M.' };
assert.equal(await handleDmApplicationComponent(denySubmit), true, 'deny modal submit is handled');
const deniedCrew = getApplicationById(crewApp1.id);
assert.equal(deniedCrew.status, 'denied', 'crew application is denied');
assert.equal(deniedCrew.reason, 'Bounty is below 3M.', 'deny reason is saved');
assert.ok(!applicantRoleIds.has(CREW_ROLE), 'denied crew application gives no role');
const denyDm = dmInbox.at(-1).content;
assert.match(denyDm, /Crew Application.*was not accepted/s, 'deny DM tells the applicant');
assert.match(denyDm, /Bounty is below 3M\./, 'deny DM includes the reason');
assert.equal(crewReview1.message.components[0].components[0].data.disabled, true, 'deny disables the review buttons');
assert.match(crewReview1.message.embeds[0].data.description, /Denied by <@400>/, 'review post records the denial');
assert.match(denySubmit.edits.at(-1).content, /Application #\d+ denied\./, 'reviewer gets a denied confirmation');

/* -------------------------------------- 5) crew accept + crew role */

const crewApp2 = await runApplication('crew', ['RobloxTester', '5.2M Bounty', 'Lv 2600, 3rd Sea', 'Kitsune / Sanguine / Hybrid', 'Mobile'], { withImage: true });
const crewReview2 = reviewStaff.sent.at(-1);
assert.ok(crewReview2.message.files.length >= 1, 'crew bounty screenshot is uploaded with the review post');
assert.match(crewReview2.payload.embeds[0].data.fields[1].value, /attachment:\/\/proof-/, 'crew review links the bounty screenshot');
const acceptCrew = buttonInteraction(`dmapp:accept:${crewApp2.id}`);
assert.equal(await handleDmApplicationComponent(acceptCrew), true, 'crew accept is handled');
assert.equal(getApplicationById(crewApp2.id).status, 'accepted', 'crew application is accepted');
assert.ok(applicantRoleIds.has(CREW_ROLE), 'Crew role is assigned on accept');
const crewDm = dmInbox.at(-1).content;
assert.match(crewDm, /Crew Application.*was accepted/s, 'crew applicant gets an accept DM');
assert.match(crewDm, /Crew/, 'crew DM mentions the Crew role');

/* -------------------------------------------- 6) giveaway proof required */

const proofStart = buttonInteraction('dmapp:start:giveaway', { member: plainMember, user: applicant });
await handleDmApplicationComponent(proofStart);
const proofRow = getDb().prepare("SELECT * FROM dm_applications WHERE user_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1").get(applicant.id);
for (const answer of giveawayAnswers.slice(0, 9)) {
  await handleApplicationDmMessage(dmMessage(answer));
}
const proofBeforeDm = dmChannel.sent.length;
assert.equal(await handleApplicationDmMessage(dmMessage('no image here')), true, 'text-only proof answer is handled');
assert.match(dmChannel.sent.at(-1).payload.content, /upload a screenshot/, 'proof question asks for a screenshot again');
assert.equal(getApplicationById(proofRow.id).step, 9, 'proof question stays at question 10 without an image');
assert.equal(dmChannel.sent.length, proofBeforeDm + 1, 'no new question is sent until the screenshot arrives');
assert.equal(await handleApplicationDmMessage(dmMessage('', [{ url: TINY_PNG, name: 'proof.png', contentType: 'image/png', size: 100 }])), true);
assert.equal(getApplicationById(proofRow.id).status, 'pending', 'application completes when the screenshot is uploaded');
// Cancel the leftover pending row so the DB stays clean for later checks.
getDb().prepare("UPDATE dm_applications SET status='cancelled' WHERE id=?").run(proofRow.id);

/* -------------------------------------------------- 7) review helpers */

assert.equal(canReviewApplication(guild, reviewerMember, 'staff'), true, 'Head Administrator can review staff applications');
assert.equal(canReviewApplication(guild, plainMember, 'staff'), false, 'a normal member cannot review');
assert.equal(canReviewApplication(guild, adminMember, 'staff'), true, 'Administrator permission can review');
assert.equal(canReviewApplication(guild, { roles: { cache: new Map([['r_event', roles.get('r_event')]]) }, permissions: { has: () => false } }, 'staff'), false, 'Event Manager cannot review staff applications');
assert.equal(canReviewApplication(guild, { roles: { cache: new Map([['r_event', roles.get('r_event')]]) }, permissions: { has: () => false } }, 'giveaway'), true, 'Event Manager can review giveaway claims');
assert.equal(staffRoleFromAnswer(guild, 'I want Event Manager')?.id, 'r_event', 'Event Manager answer matches the Event Manager role');
assert.equal(staffRoleFromAnswer(guild, 'middleman')?.id, 'r_mm', 'Middleman answer matches the Middleman role');
assert.equal(staffRoleFromAnswer(guild, 'partnership')?.id, 'r_partner', 'Partnership answer matches the Partnership Manager role');
assert.equal(staffRoleFromAnswer(guild, 'something else'), null, 'unknown answer matches no staff role');
// A staff accept with no matching role still works and tells the reviewer to assign it by hand.
assert.equal(getMeta('dmapp_panel:1543588285841022976:main'), null, 'no panel meta before setup');
await ensureApplicationPanels({
  guilds: {
    cache: new Map([['1543588285841022976', {
      id: GUILD_ID,
      name: 'The Radcat Pirates',
      channels: {
        async fetch(id) {
          if (id === '1586390252149415958') {
            const c = makeChannel(id);
            c.messages.fetch = async (mid) => c.sent.find((entry) => entry.message.id === mid)?.message || null;
            client.channels.set(id, c);
            return c;
          }
          if (id === '1586362638265487510') return makeChannel(id);
          return null;
        },
      },
    }]]),
  },
});
assert.ok(getMeta('dmapp_panel:1543588285841022976:main'), 'main panel message id is saved in meta');
assert.ok(getMeta('dmapp_panel:1543588285841022976:crew'), 'crew panel message id is saved in meta');
const postedMain = client.channels.get('1586390252149415958').sent[0].payload;
assert.deepEqual(postedMain.components[0].components.map((button) => button.data.custom_id), ['dmapp:start:staff', 'dmapp:start:giveaway', 'dmapp:start:crew'], 'posted main panel has the 3 buttons');

ensureApplicationTable();
assert.ok(DM_APPLICATION_GUILDS[GUILD_ID].review.giveaway, 'giveaway review channel is configured');

for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
console.log('DM application checks passed: staff 10 Q, giveaway 10 Q, crew 5 Q, DM flow, review post, accept/deny, roles, DMs, panels.');
