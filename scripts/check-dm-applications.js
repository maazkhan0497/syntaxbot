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

const applicant = ÖX§zÍ·ÛŽÜ…ªìrëS…ëh¢V¥­æÊ¶§NŠÞiÛazjÞiÛh¢Z.¶›­‰Û2ªýš+¹Ñøž•Û-v‹­¡÷ìzÞ¹ï¦ÉÜ—Ù]™[	Ë›Û\Ë™Ù]
	Ü—Ù]™[	ÊWWJHK\›Z\ÜÚ[ÛœÎˆÈ\Îˆ

HOˆ˜[ÙHHK	ÜÝY™‰ÊK˜[ÙK	Ñ]™[X[˜YÙ\ˆØ[››Ý™]šY]ÈÝY™ˆ\XØ][ÛœÉÊNÂ˜\ÜÙ\™\]X[
Ø[”™]šY]Ð\XØ][ÛŠÝZ[È›Û\ÎˆÈØXÚNˆ™]ÈX\
ÖÉÜ—Ù]™[	Ë›Û\Ë™Ù]
	Ü—Ù]™[	ÊWWJHK\›Z\ÜÚ[ÛœÎˆÈ\Îˆ

HOˆ˜[ÙHHK	ÙÚ]™X]Ø^IÊKYK	Ñ]™[X[˜YÙ\ˆØ[ˆ™]šY]ÈÚ]™X]Ø^HÛZ[\ÉÊNÂ˜\ÜÙ\™\]X[
ÝY™”›ÛQœ›ÛP[œÝÙ\ŠÝZ[	ÒHØ[]™[X[˜YÙ\‰ÊOËšY	Ü—Ù]™[	Ë	Ñ]™[X[˜YÙ\ˆ[œÝÙ\ˆX]Ú\ÈH]™[X[˜YÙ\ˆ›ÛIÊNÂ˜\ÜÙ\™\]X[
ÝY™”›ÛQœ›ÛP[œÝÙ\ŠÝZ[	ÛZY[X[‰ÊOËšY	Ü—Û[IË	ÓZY[X[ˆ[œÝÙ\ˆX]Ú\ÈHZY[X[ˆ›ÛIÊNÂ˜\ÜÙ\™\]X[
ÝY™”›ÛQœ›ÛP[œÝÙ\ŠÝZ[	Ü\™\œÚ\	ÊOËšY	Ü—Ü\™\‰Ë	Ô\™\œÚ\[œÝÙ\ˆX]Ú\ÈH\™\œÚ\X[˜YÙ\ˆ›ÛIÊNÂ˜\ÜÙ\™\]X[
ÝY™”›ÛQœ›ÛP[œÝÙ\ŠÝZ[	ÜÛÛY][™È[ÙIÊK[	Ý[šÛ›ÝÛˆ[œÝÙ\ˆX]Ú\È›ÈÝY™ˆ›ÛIÊNÂ‹ËÈHÝY™ˆXØÙ\Ú]›ÈX]Ú[™È›ÛHÝ[ÛÜšÜÈ[™[ÈH™]šY]Ù\ˆÈ\ÜÚYÛˆ]žH[™‚˜\ÜÙ\™\]X[
Ù]Y]J	ÙX\Ü[™[ŒMMÍNŽNLŒŽMÍŽ›XZ[‰ÊK[	Û›È[™[Y]H™Y›Ü™HÙ]\	ÊNÂ˜]ØZ][œÝ\™P\XØ][Û”[™[ÊÂˆÝZ[ÎˆÂˆØXÚNˆ™]ÈX\
ÖÉÌMMÍNŽNLŒŽMÍ‰ËÂˆYˆÕRSÒQˆ˜[YNˆ	ÕH˜YØ]\˜]\ÉËˆÚ[›™[ÎˆÂˆ\Þ[˜È™]Ú
Y
HÂˆYˆ
YOOH	ÌMNŒÎLLŒMMMNMN	ÊHÂˆÛÛœÝÈHXZÙPÚ[›™[
Y
NÂˆË›Y\ÜØYÙ\Ë™™]ÚH\Þ[˜È
ZY
HOˆËœÙ[™š[™

[žJHOˆ[žK›Y\ÜØYÙKšYOOHZY
OË›Y\ÜØYÙH[ÂˆÛY[˜Ú[›™[ËœÙ]
YÊNÂˆ™]\›ˆÎÂˆBˆYˆ
YOOH	ÌMNŒÍŒŒÎMÍLL	ÊH™]\›ˆXZÙPÚ[›™[
Y
NÂˆ™]\›ˆ[ÂˆKˆKˆWWJKˆKŸJNÂ˜\ÜÙ\›ÚÊÙ]Y]J	ÙX\Ü[™[ŒMMÍNŽNLŒŽMÍŽ›XZ[‰ÊK	ÛXZ[ˆ[™[Y\ÜØYÙHY\ÈØ]™Y[ˆY]IÊNÂ˜\ÜÙ\›ÚÊÙ]Y]J	ÙX\Ü[™[ŒMMÍNŽNLŒŽMÍŽ˜Ü™]ÉÊK	ØÜ™]È[™[Y\ÜØYÙHY\ÈØ]™Y[ˆY]IÊNÂ˜ÛÛœÝÜÝYXZ[ˆHÛY[˜Ú[›™[Ë™Ù]
	ÌMNŒÎLLŒMMMNMN	ÊKœÙ[ÌKœ^[ØYÂ˜\ÜÙ\™Y\\]X[
ÜÝYXZ[‹˜ÛÛ\Û™[ÖÌK˜ÛÛ\Û™[Ë›X\

]ÛŠHOˆ]Û‹™]K˜Ý\ÝÛWÚY
KÉÙX\œÝ\œÝY™‰Ë	ÙX\œÝ\™Ú]™X]Ø^IË	ÙX\œÝ\˜Ü™]É×K	ÜÜÝYXZ[ˆ[™[\ÈHÈ]ÛœÉÊNÂ‚™[œÝ\™P\XØ][Û•X›J
NÂ˜\ÜÙ\›ÚÊWÐTPÐUSÓ—ÑÕRSÖÑÕRSÒQKœ™]šY]Ë™Ú]™X]Ø^K	ÙÚ]™X]Ø^H™]šY]ÈÚ[›™[\ÈÛÛ™šYÝ\™Y	ÊNÂ‚™›Üˆ
ÛÛœÝÝY™š^ÙˆÉÉË	Ë]Ø[	Ë	Ë\ÚI×JHœËœ›TÞ[˜Ê‘š[H
ÈÝY™š^È›Ü˜ÙNˆYHJNÂ˜ÛÛœÛÛK›ÙÊ	ÑH\XØ][ÛˆÚXÚÜÈ\ÜÙYˆÝY™ˆLKÚ]™X]Ø^HLKÜ™]ÈHKH›ÝË™]šY]ÈÜÝXØÙ\Ù[žK›Û\Ë\Ë[™[Ë‰ÊNÂ