const CUSTOM_EMOJI = /^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/;
const UNICODE_EMOJI = /^[\p{Extended_Pictographic}\uFE0F\u200D\p{Emoji_Modifier}\p{Emoji_Component}]+$/u;
const KEYCAP_EMOJI = /^[0-9#*]\uFE0F?\u20E3$/;
const FLAG_EMOJI = /^\p{Regional_Indicator}{2}$/u;

export const MAX_AUTO_RULES = 20;
export const MAX_AUTO_REACTIONS_PER_MESSAGE = 3;

/** Triggers are matched case-insensitively with collapsed whitespace. */
export function normalizeAutoTrigger(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Short single-word triggers get word boundaries so "cat" does not match
 * "catch". Multi-word phrases and punctuation-containing triggers are matched
 * as literal substrings.
 */
function phraseMatches(normalizedContent, normalizedTrigger) {
  if (!normalizedContent || !normalizedTrigger) return false;
  if (!/[^\p{L}\p{N}_]/u.test(normalizedTrigger)) {
    return new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRegExp(normalizedTrigger)}(?=$|[^\\p{L}\\p{N}_])`, 'iu').test(
      normalizedContent,
    );
  }
  return normalizedContent.includes(normalizedTrigger);
}

function ruleApplies(rule, normalizedContent, channelId) {
  if (rule.channel_id && rule.channel_id !== channelId) return false;
  return phraseMatches(normalizedContent, rule.trigger_norm);
}

export function findAutoResponder(rules, content, channelId) {
  const normalizedContent = normalizeAutoTrigger(content);
  return rules.find((rule) => ruleApplies(rule, normalizedContent, channelId)) || null;
}

export function findAutoReactions(rules, content, channelId) {
  const normalizedContent = normalizeAutoTrigger(content);
  return rules
    .filter((rule) => ruleApplies(rule, normalizedContent, channelId))
    .slice(0, MAX_AUTO_REACTIONS_PER_MESSAGE);
}

export function isValidAutoEmoji(value) {
  const emoji = String(value || '').trim();
  if (!emoji) return false;
  if (CUSTOM_EMOJI.test(emoji)) return true;
  if (!UNICODE_EMOJI.test(emoji)) return false;
  return /\p{Extended_Pictographic}/u.test(emoji) || KEYCAP_EMOJI.test(emoji) || FLAG_EMOJI.test(emoji);
}
