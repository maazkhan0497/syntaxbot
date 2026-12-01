/**
 * Human-style chat replies.
 *
 * The bot already learns how each channel talks. This module turns that corpus
 * into short, casual replies when someone talks to the bot directly, instead of
 * opening a command menu every time. It deliberately keeps replies lowercase,
 * short and imperfect: no assistant phrasing, no paragraphs and no "as an AI".
 *
 * If someone asks whether the bot is human it answers honestly. The goal is a
 * natural chat style, not pretending to be a person.
 */
import { generateContinuation } from './markov.js';
import { normalizeContent, sanitizeOutput, tokenize } from './filters.js';

export const CHAT_COOLDOWN_MS = 4_000;

export const CHAT_GIFS = [
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif',
  'https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/giphy.gif',
  'https://media.giphy.com/media/3oriO0OEd9QIDdllqo/giphy.gif',
  'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
  'https://media.giphy.com/media/26BRuo6sLetdllPAQ/giphy.gif',
  'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/giphy.gif',
  'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/giphy.gif',
  'https://media.giphy.com/media/26tPplGWjN0xLybiU/giphy.gif',
  'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif',
  'https://media.giphy.com/media/l0MYC0LajbaPoEADu/giphy.gif',
  'https://media.giphy.com/media/l46Cy1rHbQ92uuLXa/giphy.gif',
  'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif',
];

export function randomChatGif(random = Math.random) {
  return CHAT_GIFS[Math.floor(random() * CHAT_GIFS.length)] || CHAT_GIFS[0];
}

const MAX_REPLY_LENGTH = 120;
const MAX_RECENT_REPLIES = 10;

const cooldowns = new Map();
const recentReplies = new Map();

const GREETINGS = ['hey! what’s up?', 'hello! how can i help?', 'yo! you good?'];
const HOW_ARE_YOU = ['good, u?', 'not bad, u?', 'alright, u?', 'tired tbh'];
const ABOUT_YOU = ['im good, u?', 'doing alright, u?', 'cant complain, u?', 'just chillin, u?'];
const THANKS = ['you’re welcome!', 'no problem!', 'anytime!'];
const GOODBYES = ['bye, take care!', 'see you, take care!', 'later, take care!'];
const GOODNIGHTS = ['goodnight! have a good rest.', 'night, sleep well!'];
const LAUGHS = ['could you clarify what you mean?', 'not sure what you mean — what’s up?'];
const CHUCKLES = ['lol', '😂', 'haha'];
const IDENTITY = ['im a bot', 'yeah, im a bot', 'bot here', 'im path, a bot'];
const NAMES = ['path', 'im path', 'path here'];
const AGES = ['no idea', 'not sure'];
const COMPLIMENTS = ['thanks', 'ty', 'appreciate it'];
const INSULTS = ['ok', 'fair', 'lol'];
const AGREEMENTS = ['fair', 'true', 'yeah', 'lol'];
const QUESTION_REPLIES = [
  'not sure on that one — ask me about aotr, the anime, builds or values',
  'i don’t know that; try /help to see what i can do',
];
const CONFUSION_REPLIES = ['i mean i’m not sure — ask me about aotr or the anime and i’ll answer properly'];
const POSITIVE_REPLIES = ['nice', 'lets go', 'gg', 'clean', 'nice 🔥', 'lets go 🚀', 'gg 👏'];
const NEGATIVE_REPLIES = ['damn', 'oof', 'that sucks', 'rough', 'oof 😔', 'rough 💀'];
const GENERIC_REPLIES = ['ok', 'fair enough', 'gotcha', 'lol', 'lol 😂'];
const BORED_REPLIES = [
  'same, wanna play aotr?',
  'bored? try /hunt or /fish',
  'same here, what do you usually do?',
  'go touch some grass lol',
  'try /explore or /scavenge',
];

const HELP_REQUEST =
  /^(help|commands?|aotr|help ?desk|support|usage)$|^(how (do|can|should) i|what can you do|what commands|show (me )?(the )?commands)\b/i;

const IDENTITY_QUESTION =
  /\b(are you (a |an )?(bot|robot|ai|human|real|person)|you(?:'re| are) (?:a )?(?:bot|robot|ai)|what are you\??$)/i;
const NAME_QUESTION = /\b(who are you|what(?:'s| is) your name|your name)\b/i;
const AGE_QUESTION = /\b(how old are you|what(?:'s| is) your age)\b/i;
const HOW_ARE_YOU_QUESTION = /\b(how are you|how(?:'s| is) it going|hows it going|what(?:'s| is) up|wyd|what are you (?:doing|up to))\b/i;
const THANKS_MESSAGE = /\b(thanks|thank you|thx|ty|appreciate (?:it|that))\b/i;
const GOODBYE_MESSAGE = /^(bye|bye bye|cya|see ya|see you( later)?|later|peace)[\s!.]*$/i;
const GOODNIGHT_MESSAGE = /^(good ?night|gn|night)[\s!.]*$/i;
const LAUGH_MESSAGE = /^(lol|lmao|lmfao)[\s!.]*$/i;
const CHUCKLE_MESSAGE = /^(haha+|hehe+|😂+|🤣+)[\s!.]*$/i;
const COMPLIMENT_MESSAGE = /\b(good bot|love you|i love you|you(?:'re| are) cool|nice bot|well done|good job)\b/i;
const INSULT_MESSAGE = /\b(stupid|dumb|idiot|shut up|trash bot|useless)\b/i;
const AGREEMENT_MESSAGE = /^(yeah|yes|yep|yup|fr|true|fax|no|nah|nope|ok|okay|k|bet|word)[\s!.]*$/i;
const QUESTION_START = /^(what|why|how|when|where|who|which|do|does|did|can|could|would|should|is|are|am|was|were|will|have|has|had)\b/i;
const CONFUSION_MESSAGE = /\b(wdym|wym|what do you mean|whatchu mean)\b/i;
const POSITIVE_MESSAGE = /\b(fixed|works?|working|won|win|nice|good|great|finally|love|happy|done|finished|upgraded|improved|passed)\b/i;
const NEGATIVE_MESSAGE = /\b(broken|broke|down again|is down|went down|server down|lag(?:ging|gy)?|died|dead|sad|bad|hate|error|bugs?|crash(?:ed)?|lost|failed|failing|rough)\b/i;

function randomFrom(list, random, key) {
  const used = new Set(recentReplies.get(key) || []);
  const fresh = list.filter((entry) => !used.has(entry));
  const pool = fresh.length ? fresh : list;
  return pool[Math.floor(random() * pool.length)] || list[0];
}

function rememberReply(key, reply) {
  const list = recentReplies.get(key) || [];
  list.push(reply);
  while (list.length > MAX_RECENT_REPLIES) list.shift();
  recentReplies.set(key, list);
}

function isQuestion(text) {
  return /\?\s*$/.test(text) || QUESTION_START.test(text);
}

/**
 * Continue the channel's own style from the user's last few words. Returns an
 * empty string when the result is too short, too long or looks like noise.
 */
function generatedReply({ guildId, channelId, content }) {
  const words = tokenize(content)
    .filter((token) => /[\p{L}\p{N}]/u.test(token))
    .slice(-2);
  if (!words.length) return '';
  let text = generateContinuation({
    guildId,
    channelId,
    seed: words,
    minWords: 1,
    maxWords: 12,
  });
  if (!text) return '';

  text = sanitizeOutput(text, { allowMentions: false, allowLinks: false })
    .replace(/[….]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || /^[^\p{L}\p{N}]/u.test(text)) return '';

  const count = text.split(/\s+/).length;
  if (count < 1 || count > 12 || text.length > MAX_REPLY_LENGTH) return '';
  if (/https?:|<@|<#|\|\|/i.test(text)) return '';
  if (text.toLowerCase() === content.toLowerCase()) return '';

  let out = text.charAt(0).toLowerCase() + text.slice(1);
  if (Math.random() < 0.2) out += ' ' + ['😂','🔥','💀','👀','😭','🙂'][Math.floor(Math.random()*6)];
  return out;
}

/** Build the reply text without sending anything. */
export function buildHumanReply({ guildId, channelId, content, random = Math.random }) {
  const text = normalizeContent(content, { maxLength: 500 }).trim();
  if (!text) return '';

  const lower = text.toLowerCase();
  const key = `${guildId}:${channelId}`;
  const short = text.split(/\s+/).length <= 6;

  if (IDENTITY_QUESTION.test(lower) && short) return randomFrom(IDENTITY, random, key);
  if (NAME_QUESTION.test(lower) && short) return randomFrom(NAMES, random, key);
  if (AGE_QUESTION.test(lower) && short) return randomFrom(AGES, random, key);
  if (short && /^(hi|hey|hello|yo|sup|heya|hiya|good (morning|afternoon|evening)|gm)[\s!.]*$/i.test(lower)) {
    return randomFrom(GREETINGS, random, key);
  }
  if (HOW_ARE_YOU_QUESTION.test(lower) && short) return randomFrom(HOW_ARE_YOU, random, key);
  if (short && /\b(what about you|and you\??|how about you)\b/i.test(lower)) return randomFrom(ABOUT_YOU, random, key);
  if (THANKS_MESSAGE.test(lower) && short) return randomFrom(THANKS, random, key);
  if (GOODNIGHT_MESSAGE.test(lower) && short) return randomFrom(GOODNIGHTS, random, key);
  if (GOODBYE_MESSAGE.test(lower) && short) return randomFrom(GOODBYES, random, key);
  if (LAUGH_MESSAGE.test(lower) && short) return randomFrom(LAUGHS, random, key);
  if (CHUCKLE_MESSAGE.test(lower) && short) return randomFrom(CHUCKLES, random, key);
  if (COMPLIMENT_MESSAGE.test(lower) && short) return randomFrom(COMPLIMENTS, random, key);
  if (INSULT_MESSAGE.test(lower) && short) return randomFrom(INSULTS, random, key);
  if (AGREEMENT_MESSAGE.test(lower) && short) return randomFrom(AGREEMENTS, random, key);
  if (CONFUSION_MESSAGE.test(lower) && short) return randomFrom(CONFUSION_REPLIES, random, key);

  // Do not answer a question with a random Markov sentence: a short honest
  // "not sure" is more accurate than inventing an answer. Any question mark
  // counts, not just a message that starts with a question word.
  if (isQuestion(lower) || lower.includes('?')) return randomFrom(QUESTION_REPLIES, random, key);
  if (short && POSITIVE_MESSAGE.test(lower)) return randomFrom(POSITIVE_REPLIES, random, key);
  if (short && NEGATIVE_MESSAGE.test(lower)) return randomFrom(NEGATIVE_REPLIES, random, key);
  if (short && /\bbored\b/i.test(lower)) return randomFrom(BORED_REPLIES, random, key);

  const generated = generatedReply({ guildId, channelId, content: text });
  if (generated) return generated;

  return randomFrom(GENERIC_REPLIES, random, key);
}

/** Strip the bot's own mention while leaving the rest of the message intact. */
export function stripBotAddress(content, botId) {
  if (!content || !botId) return String(content || '').trim();
  return String(content)
    .replace(new RegExp(`<@!?${String(botId)}>`, 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True for messages that should keep using the AOTR help desk. */
export function isHelpRequest(content) {
  const text = normalizeContent(content, { maxLength: 200 }).replace(/[!.?]+$/u, '').trim();
  if (!text) return true;
  return HELP_REQUEST.test(text);
}

/** Separate short chat cooldown; help and value answers keep their own one. */
export function claimChatCooldown(guildId, userId, now = Date.now(), ignore = false) {
  if (ignore) return true;
  const key = `${guildId}:${userId}`;
  const last = cooldowns.get(key) || 0;
  if (now - last < CHAT_COOLDOWN_MS) return false;
  cooldowns.set(key, now);
  if (cooldowns.size > 5000) {
    for (const [entry, timestamp] of cooldowns) {
      if (now - timestamp > CHAT_COOLDOWN_MS) cooldowns.delete(entry);
    }
  }
  return true;
}

export function resetChatState() {
  cooldowns.clear();
  recentReplies.clear();
}

function typingDelay(reply, random) {
  const words = reply.split(/\s+/).length;
  return 300 + Math.min(900, words * 45) + Math.floor(random() * 180);
}

function wait(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

/**
 * Send a chat reply with a human-length typing pause. Returns the reply text, or
 * null when there was nothing worth saying.
 */
export async function sendHumanReply(message, content, { random = Math.random, waitForTyping = true } = {}) {
  const reply = buildHumanReply({
    guildId: message.guild.id,
    channelId: message.channel.id,
    content,
    random,
  });
  if (!reply) return null;

  let finalReply = reply;
  if (random() < 0.25) finalReply = `${reply}\n${randomChatGif(random)}`;

  const key = `${message.guild.id}:${message.channel.id}`;
  rememberReply(key, reply);

  if (waitForTyping) {
    await message.channel.sendTyping().catch(() => {});
    await wait(typingDelay(reply, random));
  }

  await message.reply({
    content: finalReply,
    allowedMentions: { parse: [], repliedUser: false },
  });
  return finalReply;
}
