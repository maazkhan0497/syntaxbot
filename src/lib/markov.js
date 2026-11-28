/**
 * Markov-chain text generation over a per-channel corpus.
 *
 * Transition counts live in SQLite (`markov` table) so memory stays bounded and
 * restarts keep everything learned. A small LRU cache keeps hot channels fast;
 * learning marks a channel dirty and the next generation rebuilds its chain.
 */

import { getMarkovRows, addMarkovTransitions } from './store.js';
import { tokenize } from './filters.js';

const BOS = '\u0002';
const EOS = '\u0003';
export const MAX_DEPTH = 2;

const MAX_CACHED_CHANNELS = 200;
const cache = new Map(); // key -> { map2, map1, starts, builtAt }
const dirty = new Set();

function keyFor(guildId, channelId) {
  return `${guildId}:${channelId}`;
}

export function markDirty(guildId, channelId) {
  if (channelId) dirty.add(keyFor(guildId, channelId));
  else {
    for (const key of cache.keys()) if (key.startsWith(`${guildId}:`)) dirty.add(key);
  }
}

export function invalidateAll() {
  cache.clear();
  dirty.clear();
}

/** Build transitions (prefix|token|count) from a token list. */
export function transitionsFor(tokens) {
  const transitions = new Map();
  for (let i = MAX_DEPTH; i < tokens.length; i += 1) {
    const prefix = `${tokens[i - 2]} ${tokens[i - 1]}`;
    const token = tokens[i];
    const mapKey = `${prefix}\u0001${token}`;
    transitions.set(mapKey, (transitions.get(mapKey) || 0) + 1);
  }
  return transitions;
}

export function tokensForLearning(text) {
  const words = tokenize(text);
  if (words.length < 2) return null;
  return [BOS, BOS, ...words, EOS];
}

/** Learn a single message: persist message row + chain transitions. */
export function learnText(guildId, channelId, text) {
  const tokens = tokensForLearning(text);
  if (!tokens) return 0;
  const transitions = transitionsFor(tokens);
  if (!transitions.size) return 0;
  const rows = [];
  for (const [mapKey, count] of transitions) {
    const [prefix, token] = mapKey.split('\u0001');
    rows.push([prefix, token, count]);
  }
  addMarkovTransitions(guildId, channelId, rows);
  markDirty(guildId, channelId);
  return rows.length;
}

function emptyChain() {
  return { map2: new Map(), map1: new Map(), starts: [], total: 0 };
}

function addToChain(chain, prefix, token, count) {
  let continuations = chain.map2.get(prefix);
  if (!continuations) {
    continuations = new Map();
    chain.map2.set(prefix, continuations);
  }
  continuations.set(token, (continuations.get(token) || 0) + count);

  const lastWord = prefix.slice(prefix.lastIndexOf(' ') + 1);
  let backoff = chain.map1.get(lastWord);
  if (!backoff) {
    backoff = new Map();
    chain.map1.set(lastWord, backoff);
  }
  backoff.set(token, (backoff.get(token) || 0) + count);

  chain.total += count;
  if (prefix === `${BOS} ${BOS}`) chain.starts.push([token, count]);
}

function buildFromRows(rows) {
  const chain = emptyChain();
  for (const row of rows) addToChain(chain, row.prefix, row.token, row.count);
  return chain;
}

/** Build a chain from in-memory texts (used for /dialog personas). */
export function buildChainFromTexts(texts) {
  const chain = emptyChain();
  for (const text of texts) {
    const tokens = tokensForLearning(text);
    if (!tokens) continue;
    for (let i = MAX_DEPTH; i < tokens.length; i += 1) {
      addToChain(chain, `${tokens[i - 2]} ${tokens[i - 1]}`, tokens[i], 1);
    }
  }
  return chain;
}

function getChain(guildId, channelId) {
  const key = keyFor(guildId, channelId);
  if (cache.has(key) && !dirty.has(key)) {
    const entry = cache.get(key);
    cache.delete(key);
    cache.set(key, entry); // LRU bump
    return entry.chain;
  }
  const chain = buildFromRows(getMarkovRows(guildId, channelId));
  cache.set(key, { chain, builtAt: Date.now() });
  dirty.delete(key);
  while (cache.size > MAX_CACHED_CHANNELS) cache.delete(cache.keys().next().value);
  return chain;
}

function weightedPick(entries, random) {
  if (!entries.length) return null;
  let total = 0;
  for (const [, count] of entries) total += count;
  if (total <= 0) return entries[Math.floor(random() * entries.length)][0];
  let roll = random() * total;
  for (const [token, count] of entries) {
    roll -= count;
    if (roll <= 0) return token;
  }
  return entries[entries.length - 1][0];
}

function entriesOf(map) {
  return map ? [...map.entries()] : [];
}

const NO_SPACE_BEFORE = new Set(['.', ',', '!', '?', ';', ':', '…', ')', ']', '»', '%']);

export function joinTokens(tokens) {
  let out = '';
  for (const token of tokens) {
    if (!out) out = token;
    else if (NO_SPACE_BEFORE.has(token)) out += token;
    else out += ` ${token}`;
  }
  return out;
}

function finish(tokens) {
  let text = joinTokens(tokens).trim();
  if (!text) return '';
  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (!/[.!?…"»)]$/.test(text)) text += '…';
  return text;
}

/**
 * Generate text from a chain.
 * @param {object} opts
 * @param {object} [opts.chain] pre-built chain (otherwise loaded from DB)
 * @param {string} opts.guildId
 * @param {string} opts.channelId
 * @param {string[]} [opts.seed] words to continue from (for /string begin)
 * @param {number} [opts.maxWords]
 * @param {number} [opts.minWords]
 * @param {() => number} [opts.random]
 */
export function generateFromChain(chain, opts = {}) {
  const { maxWords = 28, minWords = 5, random = Math.random } = opts;
  if (!chain || !chain.map2.size) return '';

  const seed = (opts.seed || []).map((word) => String(word).toLowerCase()).filter(Boolean);
  let context;
  if (seed.length >= 2) context = seed.slice(-2);
  else if (seed.length === 1) context = [BOS, seed[0]];
  else {
    const start = weightedPick(chain.starts, random);
    if (!start) {
      const anyPrefix = chain.map2.keys().next().value;
      context = anyPrefix ? anyPrefix.split(' ') : [BOS, BOS];
    } else {
      context = [BOS, start];
    }
  }

  const produced = [...seed];
  let guard = 0;
  while (produced.length < maxWords && guard < maxWords * 4) {
    guard += 1;
    const prefix = `${context[context.length - 2]} ${context[context.length - 1]}`;
    let entries = entriesOf(chain.map2.get(prefix));
    if (!entries.length) {
      entries = entriesOf(chain.map1.get(context[context.length - 1]?.toLowerCase()));
    }
    if (!entries.length) {
      // Random restart keeps output varied instead of a dead end.
      const start = weightedPick(chain.starts, random);
      if (!start) break;
      produced.push(start);
      context = [BOS, start];
      continue;
    }
    const token = weightedPick(entries, random);
    if (!token || token === EOS) {
      if (produced.length >= minWords) break;
      const start = weightedPick(chain.starts, random);
      if (!start) break;
      produced.push(start);
      context = [BOS, start];
      continue;
    }
    if (token === BOS) break;
    produced.push(token);
    context = [context[context.length - 1], token];
  }

  const trimmed = produced.length > maxWords ? produced.slice(0, maxWords) : produced;
  return finish(trimmed);
}

export function generateText(opts) {
  const chain = opts.chain || getChain(opts.guildId, opts.channelId);
  return generateFromChain(chain, opts);
}

/**
 * Continue from a phrase without ever restarting at a random sentence.
 * Used for chat replies: when the channel has no natural continuation we return
 * an empty string so the caller can choose a short fallback instead of saying
 * something unrelated.
 */
export function generateContinuation({
  guildId, channelId, seed = [], maxWords = 16, minWords = 2, random = Math.random,
}) {
  const chain = getChain(guildId, channelId);
  if (!chain?.map2?.size) return '';

  const words = seed
    .map((word) => String(word || '').toLowerCase())
    .filter(Boolean);
  if (!words.length) return '';

  let context = words.slice(-2);
  if (context.length === 1) context = [BOS, context[0]];

  const produced = [];
  let guard = 0;
  while (produced.length < maxWords && guard < maxWords * 6) {
    guard += 1;
    const prefix = `${context[context.length - 2]} ${context[context.length - 1]}`;
    let entries = entriesOf(chain.map2.get(prefix));
    if (!entries.length) {
      entries = entriesOf(chain.map1.get(context[context.length - 1]?.toLowerCase()));
    }
    if (!entries.length) break;

    const token = weightedPick(entries, random);
    if (!token || token === EOS || token === BOS) break;
    produced.push(token);
    context = [context[context.length - 1], token];
  }

  if (produced.length < minWords) return '';
  return finish(produced);
}

/** Continue a user-supplied phrase using the channel corpus. */
export function continueText(guildId, channelId, phrase, opts = {}) {
  const words = tokenize(phrase);
  if (!words.length) return '';
  const chain = getChain(guildId, channelId);
  const continuation = generateFromChain(chain, { ...opts, seed: words });
  if (!continuation) return '';
  // The generated string already includes the seed as its prefix.
  return continuation;
}

export function chainSize(guildId, channelId) {
  const chain = getChain(guildId, channelId);
  return chain.total;
}

/** Total stored transitions for a channel (read from the chain cache). */
export function markovTokenCount(guildId, channelId) {
  return chainSize(guildId, channelId);
}
