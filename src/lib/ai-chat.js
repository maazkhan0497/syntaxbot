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
import { commandPayload } from '../commands/index.js';

const log = logger.child('ai-chat');

export const AI_TIMEOUT_MS = 12_000;
export const AI_MAX_REPLY = 900;
const HISTORY_LIMIT = 8;

function model() {
  return process.env.OPENAI_MODEL || 'gpt-4o-mini';
}

function baseUrl(env = process.env) {
  return (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
}

export function aiChatEnabled(env = process.env) {
  return Boolean(env.OPENAI_API_KEY);
}

const COMMAND_HINT = commandPayload
  .map((command) => `/${command.name}`)
  .slice(0, 100)
  .join(' ');

/** The persona and the live facts the model is allowed to use. */
export function systemPrompt(guild) {
  return [
    'You are PATHS, the Discord bot for this Attack on Titan: Revolution community.',
    'Reply like a helpful member of the server: casual, lowercase-friendly, one or two short sentences (max 400 characters), no markdown headers, no embeds, no bullet lists, no "as an AI".',
    'Answer in the language and slang the member uses. If they are joking, joke back briefly.',
    'Never invent item values, prices or drop rates. If you are unsure, say so in a few words and point to /values, /aotr value, /builds or /serverinfo.',
    'Never ping @everyone or @here, never mention users, never say you can perform moderation actions.',
    'Slash commands are the only way to run bot features, and they only work inside the server.',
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

  const messages = [
    { role: 'system', content: systemPrompt(guild) },
    ...history.slice(-HISTORY_LIMIT),
    { role: 'user', content: text },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  timer.unref?.();

  try {
    const response = await fetchImpl(`${baseUrl(env)}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.OPENAI_MODEL || model(),
        messages,
        max_tokens: 220,
        temperature: 0.7,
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
