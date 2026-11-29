#!/usr/bin/env node
/**
 * Knowledge checks: the questions people actually type must get a real answer
 * even when no model is configured. This is the path that used to reply
 * "dunno" / "gotcha" / "restock?".
 */
import assert from 'node:assert/strict';
import { KNOWLEDGE_TOPICS, answerKnowledge } from '../src/lib/aotr-knowledge.js';
import { buildHumanReply } from '../src/lib/human-chat.js';

const ask = (text) => answerKnowledge(text) || '';

/* ------------------------------------------------------- questions from chat */

const aotrAbout = ask('Tell me something about aotr');
assert.match(aotrAbout, /Roblox action-RPG/i, '"tell me something about aotr" explains the game');
assert.match(aotrAbout, /Survey Corps/i);

const anime = ask('Tell me something about aot anime');
assert.match(anime, /manga|anime/i, 'the anime question is answered about the series');
assert.doesNotMatch(anime, /Roblox/i, 'the anime answer is not the game');

assert.match(ask('what is aotr'), /Roblox/i);
assert.match(ask('what is attack on titan revolution'), /Roblox/i, '"attack on titan revolution" is the game, not the anime');
assert.match(ask('what is attack on titan'), /manga/i, 'the bare series name is the anime');

assert.match(ask('what can u do for me paths'), /answer|aotr/i, 'capability questions get a capability answer');
assert.match(ask('how do i get a titan serum'), /serum/i);
assert.match(ask('how does titan shifting work'), /serum|Titan/i);
assert.match(ask('what are the families'), /Family|Clan/i);
assert.match(ask('what are classes'), /Family|Clan/i, 'classes are explained as families');
assert.match(ask('what do perks do'), /passive/i);
assert.match(ask('how do i move'), /WASD|left click/i);
assert.match(ask('what is aberrant mode'), /A-grade|crawlers/i);
assert.match(ask('can i trade items with players'), /no official/i);
assert.match(ask('who is eren'), /Attack Titan|Eren/i);
assert.match(ask('who is mikasa'), /Mikasa/i);
assert.match(ask('who is levi'), /Levi/i);
assert.match(ask('what are the walls'), /Maria|Rose|Sina/i);
assert.match(ask('what are the nine titans'), /Nine Titans|Attack, Colossal/i);
assert.match(ask('how do i get more gold'), /Gold|Gems/i);
assert.match(ask('i cant do any damage'), /damage stat|hit Titans/i, 'a vague damage complaint asks what they mean');

assert.equal(ask('what time is it'), '', 'unrelated messages are not forced into an AOTR answer');
assert.equal(ask(''), '');
for (const topic of KNOWLEDGE_TOPICS) {
  assert.ok(topic.answer.length <= 400, 'every canned answer fits a short reply');
  assert.ok(topic.answer.length > 20, 'no canned answer is a stub');
  assert.match(topic.answer, /^[A-Z]/, 'answers read as sentences');
}

/* ------------------------------------------------- fallbacks without a model */

// The old fallbacks that made the bot look broken.
const junk = /^(dunno|gotcha|fair|ok|restock\?)$/i;
const reply = (text) => buildHumanReply({ guildId: 'g', channelId: 'c', content: text, random: () => 0 });

for (const text of ['what time is it', 'do you like pizza?', 'wdym u donno']) {
  const answer = reply(text);
  assert.doesNotMatch(answer, junk, `"${text}" must not be answered with "${answer}"`);
  assert.ok(answer.length > 0);
}
assert.match(reply('wdym u donno'), /not sure|ask me about aotr/i, 'confusion gets a real explanation');
assert.match(reply('do you like pizza?'), /not sure|help/i, 'unknown questions are honest, not Markov noise');

console.log(`knowledge checks passed (${KNOWLEDGE_TOPICS.length} topics)`);
