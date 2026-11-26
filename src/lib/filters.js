/** Text hygiene shared by the learning pipeline, generator and renderer. */

const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;
const CUSTOM_EMOJI_RE = /<a?:([\w~]+):\d+>/g;
const USER_MENTION_RE = /<@!?(\d+)>/g;
const ROLE_MENTION_RE = /<@&(\d+)>/g;
const CHANNEL_MENTION_RE = /<#(\d+)>/g;
const TIMESTAMP_RE = /<t:\d+(?::[tTdDfFR])?>/g;
const CODE_BLOCK_RE = /```[\s\S]*?```/g;
const INLINE_CODE_RE = /`[^`\n]*`/g;
const SPOILER_RE = /\|\|([\s\S]*?)\|\|/g;
const MARKDOWN_RE = /[*_~>`#|]/g;

/** Normalize a raw Discord message into plain learnable text. */
export function normalizeContent(raw, { keepLinks = false, maxLength = 500 } = {}) {
  let text = String(raw || '');
  text = text.replace(CODE_BLOCK_RE, ' ').replace(INLINE_CODE_RE, ' ');
  text = text.replace(CUSTOM_EMOJI_RE, ' ');
  text = text.replace(USER_MENTION_RE, ' ').replace(ROLE_MENTION_RE, ' ').replace(CHANNEL_MENTION_RE, ' ');
  text = text.replace(TIMESTAMP_RE, ' ');
  text = text.replace(SPOILER_RE, '$1');
  if (!keepLinks) text = text.replace(URL_RE, ' ');
  text = text.replace(/[\u200b-\u200f\u202a-\u202e]/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  return text.slice(0, maxLength);
}

/** Text that is basically noise: only emoji, only punctuation, too short. */
export function isLowValue(text, { minLength = 3 } = {}) {
  const plain = text.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]/gu, '');
  if (plain.replace(/[^\p{L}\p{N}]/gu, '').length < minLength) return true;
  if (/^(lol|ok|okay|yes|no|да|нет|ага|ну)$/i.test(plain.trim())) return true;
  return false;
}

export function containsFilteredWord(text, words) {
  if (!words?.length) return false;
  const lower = ` ${text.toLowerCase()} `;
  return words.some((word) => word && lower.includes(` ${word.toLowerCase()} `));
}

/** Make generated text safe: neutralize mentions and links unless allowed. */
export function sanitizeOutput(text, { allowMentions = false, allowLinks = false, maxLength = 1500 } = {}) {
  let out = String(text || '');
  if (!allowMentions) {
    out = out
      .replace(/@(everyone|here)/gi, (m) => m.replace('@', '@\u200b'))
      .replace(/<@!?(\d+)>/g, '')
      .replace(/<@&(\d+)>/g, '');
  }
  if (!allowLinks) {
    out = out.replace(URL_RE, (url) => url.replace(/\./g, '\u200b.'));
  }
  out = out.replace(/\s+/g, ' ').trim();
  return out.slice(0, maxLength);
}

/** Plain-text version for canvas rendering (no markdown, no custom emoji tags). */
export function plainText(raw) {
  return String(raw || '')
    .replace(CUSTOM_EMOJI_RE, '$1')
    .replace(CODE_BLOCK_RE, ' ')
    .replace(MARKDOWN_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text) {
  return normalizeContent(text, { keepLinks: false })
    .toLowerCase()
    .replace(/([!?.,;:…»«"()\[\]])/g, ' $1 ')
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .slice(0, 120);
}

export function truncate(text, max) {
  const value = String(text || '');
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`;
}

/** Split long text into lines that fit a canvas width. */
export function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}
