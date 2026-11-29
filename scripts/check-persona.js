#!/usr/bin/env node
/**
 * Persona checks: the chat prompt carries the AOTR/lore knowledge and the
 * behaviour rules, common small talk gets a polite canned reply, and major
 * story spoilers are gated behind a yes/no.
 */
import assert from 'node:assert/strict';
import { aiChatReply, systemPrompt } from '../src/lib/ai-chat.js';
import { buildHumanReply } from '../src/lib/human-chat.js';
import {
  AOT_LORE_FACTS,
  AOTR_GAME_FACTS,
  SPOILER_DECLINED,
  SPOILER_WARNING,
  isSpoilerQuestion,
  resetSpoilerState,
  spoilerGate,
} from '../src/lib/aotr-knowledge.js';

const reply = (content) => buildHumanReply({ guildId: 'g', channelId: 'c', content, random: () => 0 });

/* --------------------------------------------------------------- small talk */

assert.match(reply('bye'), /bye|take care|see you/i, 'a goodbye gets a goodbye');
assert.match(reply('goodnight'), /goodnight|night|sleep/i, 'goodnight gets a goodnight');
assert.match(reply('thanks'), /welcome|no problem|anytime/i, 'thanks is acknowledged');
assert.match(reply('lol'), /clarify|not sure what you mean/i, 'a bare laugh asks for clarification');
assert.doesNotMatch(reply('haha'), /clarify/i, 'a real laugh is laughed back at, not questioned');
assert.doesNotMatch(reply('bye'), /^lol$/, 'a goodbye is never answered with lol');
assert.ok(reply('hey'), 'greetings still get a greeting');

/* ------------------------------------------------------------- the prompt */

const prompt = systemPrompt({ name: 'The Titan Ghouls', memberCount: 288, ownerId: '1' });
assert.match(prompt, /Attack on Titan: Revolution/i);
assert.match(prompt, /never invent/i, 'the no-fabrication rule is in the prompt');
assert.match(prompt, /one or two short sentences/i, 'the brevity rule is in the prompt');
assert.match(prompt, /spoiler/i, 'the spoiler rule is in the prompt');
assert.match(prompt, /In the game/i);
assert.match(prompt, /In Attack on Titan/i);
assert.match(prompt, /never ping/i);
assert.match(prompt, /clarifying question/i);
assert.match(prompt, /as of late 2026/i, 'changing details are framed with the date');
assert.match(prompt, /spoiler-free summary/i);
assert.ok(prompt.includes(AOTR_GAME_FACTS[0].slice(0, 40)), 'AOTR facts are in the prompt');
assert.ok(prompt.includes(AOT_LORE_FACTS[0].slice(0, 30)), 'lore facts are in the prompt');
assert.ok(prompt.length < 9000, `the system prompt is too big for a chat request (${prompt.length} chars)`);
assert.ok(AOTR_GAME_FACTS.length >= 10 && AOT_LORE_FACTS.length >= 4, 'the knowledge base is populated');

await (async () => {
  let body = null;
  await aiChatReply({
    message: {},
    guild: { name: 'The Titan Ghouls', memberCount: 288, ownerId: '1' },
    content: 'what is aotr?',
    env: { OPENAI_API_KEY: 'k', OPENAI_BASE_URL: 'https://example.test/v1' },
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'a roblox action-rpg' } }] }) };
    },
  });
  assert.match(body.messages[0].content, /Titan Serum/, 'the model receives the game knowledge');
})();

/* ----------------------------------------------------------- spoiler gate */

resetSpoilerState();
const user = { guildId: 'g1', userId: 'u1', now: 1_000_000 };
assert.equal(isSpoilerQuestion('what is attack on titan revolution'), false, 'game questions are not spoilers');
assert.equal(isSpoilerQuestion('is there a founding titan serum in aotr'), false, 'game mechanics are not spoilers');
assert.equal(isSpoilerQuestion('what is the rumbling'), true);

assert.equal(spoilerGate({ ...user, text: 'what is aotr?' }), null, 'ordinary questions answer immediately');

const question = 'how does eren use the attack titan’s power?';
const warn = spoilerGate({ ...user, text: question });
assert.equal(warn?.message, SPOILER_WARNING, 'a major spoiler question is warned about');
assert.equal(warn?.question, question, 'the warning remembers what was asked');
assert.equal(spoilerGate({ ...user, text: question })?.message, SPOILER_WARNING, 'asking twice still warns');

const agreed = spoilerGate({ ...user, text: 'yes', now: 1_010_000 });
assert.equal(agreed?.release, question, 'yes releases the original question, not the bare yes');
assert.equal(spoilerGate({ ...user, text: 'what happens in the ending of attack on titan', now: 1_020_000 })?.message, SPOILER_WARNING, 'the next spoiler question warns again');

const declined = spoilerGate({ ...user, text: 'no', now: 1_030_000 });
assert.equal(declined?.message, SPOILER_DECLINED, 'no cancels the spoiler answer');

assert.equal(spoilerGate({ ...user, text: 'yes', now: 1_040_000 }), null, 'a stray yes is not treated as consent');
assert.equal(spoilerGate({ ...user, text: 'what is a serum', now: 1_050_000 }), null, 'normal questions keep working after a decline');
resetSpoilerState();

console.log('persona checks passed');
