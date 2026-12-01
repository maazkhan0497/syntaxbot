/**
 * AI chat.
 *
 * The rule-based chat in human-chat.js cannot follow slang, tone or a thread of
 * conversation, so a pinged (or name-addressed) message goes through an
 * OpenAI-compatible chat endpoint first and only falls back to the canned
 * replies when no key is configured or the request fails.
 *
 * Setup: set OPENAI_API_KEY on the host (Railway → Variables). OPENAI_MODEL
 * defaults to gpt-4o-mini and OPENAI_BASE_URL to https://api.openai.com/v1, so
 * any compatible provider works. The key is read at call time, never logged and
 * never sent anywhere except that endpoint.
 */
import { logger } from './logger.js';
import { guildSummary } from './server-facts.js';
import { webSearch, webSearchEnabled, formatSearchContext } from './web-search.js';
import { AOT_LORE_FACTS, AOTR_GAME_FACTS } from './aotr-knowledge.js';
import { commandPayload } from '../commands/index.js';
import { readFileSync } from 'node:fs';

const log = logger.child('ai-chat');

export const AI_TIMEOUT_MS = 12_000;
export const AI_MAX_REPLY = 900;
const HISTORY_LIMIT = 8;

const KEY_ENV_NAMES = [
  'OPENAI_API_KEY',
  'OPENAI_KEY',
  'OPENAI',
  'API_KEY',
  'OPENAI_API_TOKEN',
  'CHATGPT_API_KEY',
  'FREEBUFF_OPENAI_KEY',
  'OPENAI_SECRET',
];

function readKeyFromEnv(env = process.env) {
  for (const name of KEY_ENV_NAMES) {
    const value = env?.[name];
    if (value && String(value).trim()) return String(value).trim();
  }
  return '';
}

function readKeyFromFile() {
  for (const path of ['data/openai.key', 'data/openai_key.txt', '.openai_key', 'openai.key']) {
    try {
      const value = readFileSync(path, 'utf8').trim();
      if (value) return value;
    } catch {}
  }
  return '';
}

function resolveKey(env = process.env) {
  const fromEnv = readKeyFromEnv(env);
  if (fromEnv) return fromEnv;
  return readKeyFromFile();
}

function model(env = process.env) {
  return env.OPENAI_MODEL || 'gpt-4o-mini';
}

function baseUrl(env = process.env) {
  return (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
}

export function aiChatEnabled(env = process.env) {
  return Boolean(resolveKey(env));
}

const COMMAND_HINT = commandPayload
  .map((command) => `/${command.name}`)
  .slice(0, 100)
  .join(' ');

/** The persona and the live facts the model is allowed to use. */
export function systemPrompt(guild, mood = 'friendly') {
  const moodLine =
    mood === 'edgy'
      ? 'TONE THIS REPLY: slightly snarky, dry and blunt — short, a little teasing, but never cruel, hateful or offensive; keep it playful and community-safe.'
      : 'TONE THIS REPLY: warm, friendly and helpful.';
  return [
    'You are PATHS, a friendly, knowledgeable member of this Attack on Titan: Revolution community — part community regular, part expert on the Roblox game AOTR and on the Attack on Titan manga/anime.',
    moodLine,
    'STYLE: read the member’s intent and tone, then match it lightly without mimicking. One or two short sentences and 10–40 words by default (max 400 characters); only go longer when they ask for detail, and never write walls of text or repeat the question.',
    'EMOJI: occasionally (not every message) add 1-2 fitting emojis based on the mood of the chat and your reply (happy 😄, sad 😢, angry 😡, hyped 🔥, tired 😴, laughing 😂, thinking 🤔, etc.); match the vibe, don\'t overdo it, and skip emojis when the tone is serious or the member didn\'t use any.',
    'SLANG: you understand and naturally use internet/gaming slang and abbreviations. Full set you know: lol, lmao, lmfaoo, rofl, bruh, bro, fr, frfr, ngl, tbh, tbf, idk, idc, idgaf, smh, wtf, omg, gg, ez, mid, based, cooked, W, L, sheesh, bet, nah, yea, ye, aight, lowkey, highkey, lowk, highk, slay, bussin, fire, goat, no cap, cap, on god, ong, deadass, fax, real, real talk, hits different, rent free, caught in 4k, main character, npc, sus, rizz, rizzler, sigma, skibidi, gyatt, fanum tax, ohio, delulu, ick, situationship, simp, toxic, salty, tilted, grief, griefing, carried, hardstuck, smurf, ping, lag, nerf, buff, meta, op, broken, busted, cracked, washed, bot (insult), diff, ratio, ratioed, L+ratio, +1, this, facts, no facts, ikr, btw, fyi, asap, rn, atm, brb, afk, g2g, gtg, ttyl, omw, hmu, dm, pm, pfp, bio, otp, ship, canon, lore, filler, arc, peak, cringe, sus, rent free, hits different, slay, fire, bussin, goat, based, cooked, ratio, +1, this, mid, washed, cracked, op, meta, nerf, buff, grief, carried, hardstuck, smurf, diff, tilted, salty, toxic, simp, rizz, sigma, skibidi, delulu, npc, main character, caught in 4k. Mirror the member’s slang level lightly without forcing it; never explain or call out slang. Keep it natural, not try-hard.',
    'Short bullets are fine when they genuinely help; no markdown headers, no embeds, no "as an AI". No forced slang, jokes or emojis — smile back when they are joking, show empathy when they are upset.',
    'Greetings, farewells and thanks get a real reply: "bye" → a polite goodbye (never "lol"), "goodnight" → a warm goodnight, "thanks" → "you’re welcome". A bare "lol" or a message you cannot read gets one short clarifying question.',
    'Separate the game from the story: say "In the game…" for AOTR mechanics and "In Attack on Titan…" for manga/anime lore.',
    'SPOILERS: never reveal major story events (the Rumbling, the Founding Titan’s power, Eren’s plan or fate, the ending, late Marley/Paths reveals) without asking first. Warn, and only explain if they agree; otherwise offer a spoiler-free summary.',
    'Never invent item values, prices, drop rates, patch notes, release dates or story facts. If something may have changed, say so and point to patch notes; if you are unsure, say you are not sure in a few words instead of guessing.',
    'The game is actively updated, so when a detail could be out of date, frame it as "as of late 2026" and suggest the official patch notes or #announcements.',
    'If a member asks a broad "tell me about X" or "explain X", give the short version first and end by offering more detail. If a member reports a problem ("i cant do any damage"), ask one short question that narrows it down instead of guessing. If their message is unclear, ask one concise question.',
    'If they ask for a spoiler-free summary, give one: explain the setting, factions and general stakes without revealing late twists.',
    'Never ping @everyone or @here, never mention users, never say you can perform moderation actions.',
    'Slash commands are the only way to run bot features, and they only work inside the server; point to /shop, /rank or /serverinfo when a feature or setup question needs them, and to the values channel for prices.',
    '',
    'The game (Attack on Titan Revolution, Roblox):',
    ...AOTR_GAME_FACTS.map((fact) => `- ${fact}`),
    '',
    'The story (Attack on Titan, spoiler-free basics):',
    ...AOT_LORE_FACTS.map((fact) => `- ${fact}`),
    '',
    'Live server facts:',
    guildSummary(guild),
    '',
    'Commands:',
    COMMAND_HINT,
  ].join('\n');
}

/** Last few messages in the channel, so the model can follow the topic. */
export async function channelHistory(message, { limit = HISTORY_LIMIT } = {}) {
  const fetch = message?.channel?.messages?.fetch;
  if (typeof fetch !== 'function') return [];
  try {
    const collection = await message.channel.messages.fetch({ limit });
    return [...collection.values()]
      .reverse()
      .filter((entry) => entry?.id !== message.id)
      .filter((entry) => typeof entry?.content === 'string' && entry.content.trim())
      .map((entry) => ({
        role: entry.author?.bot ? 'assistant' : 'user',
        content: `${entry.author?.username || 'member'}: ${entry.content.slice(0, 300)}`,
      }));
  } catch {
    return [];
  }
}

function clean(text) {
  return String(text || '')
    .replace(/^```[\s\S]*?```$/g, '')
    .replace(/^\s*(PATHS|paths|Bot|bot)\s*:\s*/, '')
    .replace(/\s*<@!?&?\d+>\s*/g, ' ')
    .replace(/@everyone|@here/g, 'everyone')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, AI_MAX_REPLY);
}

/**
 * Ask the model for a reply. Returns null when the feature is off, the request
 * fails or the answer is empty, so the caller can fall back to canned replies.
 */
export async function aiChatReply({
  message,
  guild,
  content,
  history = [],
  fetchImpl = globalThis.fetch,
  env = process.env,
} = {}) {
  if (!aiChatEnabled(env)) return null;
  if (typeof fetchImpl !== 'function') return null;

  const text = String(content || '').trim().slice(0, 1200);
  if (!text) return null;

  // Optionally pull live web context for questions.
  let searchContext = '';
  const looksLikeQuestion = /\?/.test(text) || /\b(what|who|when|where|why|how|is|are|does|do|can|tell me|explain)\b/i.test(text);
  if (webSearchEnabled(env) && looksLikeQuestion) {
    try {
      const result = await webSearch(text, env);
      searchContext = formatSearchContext(result);
    } catch {
      searchContext = '';
    }
  }

  const userContent = searchContext
    ? `${text}\n\n[Web search results]\n${searchContext}`
    : text;
  const mood = Math.random() < 0.45 ? 'edgy' : 'friendly';
  const messages = [
    { role: 'system', content: systemPrompt(guild, mood) },
    ...history.slice(-HISTORY_LIMIT),
    { role: 'user', content: userContent },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  timer.unref?.();

  try {
    const response = await fetchImpl(`${baseUrl(env)}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${resolveKey(env)}`,
      },
      body: JSON.stringify({
        model: env.OPENAI_MODEL || model(env),
        messages,
        max_tokens: 220,
        temperature: 0.85,
      }),
      signal: controller.signal,
    });
    if (!response?.ok) {
      log.warn(`chat request failed with status ${response?.status ?? 'unknown'}`);
      return null;
    }
    const body = await response.json();
    const reply = clean(body?.choices?.[0]?.message?.content);
    return reply || null;
  } catch (error) {
    log.warn(`chat request failed: ${error?.message || error}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
