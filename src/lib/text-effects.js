/**
 * The text effects behind /lisplock, /shakelock and /mock.
 *
 * Mentions, links, code, timestamps and custom emoji are masked before a
 * transform runs and restored afterwards, so a lock can never break a ping or
 * a URL. Every transform stays inside Discord's 2000-character message limit.
 */
const PROTECTED = /(```[\s\S]*?```|`[^`\n]*`|<a?:\w+:\d+>|<@!?\d+>|<@&\d+>|<#\d+>|<t:\d+(?::[tTdDfFR])?>|https?:\/\/\S+)/g;

function maskProtected(source) {
  const held = [];
  const masked = source.replace(PROTECTED, (token) => {
    held.push(token);
    return `\u0000${held.length - 1}\u0000`;
  });
  return { masked, held };
}

function restoreProtected(text, held) {
  return text.replace(/\u0000(\d+)\u0000/g, (_, index) => held[Number(index)] ?? '');
}

function limit(text) {
  return text.length > 2000 ? `${text.slice(0, 1999)}…` : text;
}

function matchCase(original, replacement) {
  if (original.length > 1 && original === original.toUpperCase()) return replacement.toUpperCase();
  if (/^[A-Z]/.test(original)) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}

/** s/sh/z become th, the classic written lisp. */
export function lispify(text) {
  const source = String(text ?? '');
  if (!source.trim()) return source;
  const { masked, held } = maskProtected(source);
  const out = masked.replace(/sh|s|z/gi, (match) => matchCase(match, 'th'));
  return limit(restoreProtected(out, held));
}

/** A combining tilde under every Latin letter gives the shaken look. */
export function shakeify(text) {
  const source = String(text ?? '');
  if (!source.trim()) return source;
  const { masked, held } = maskProtected(source);
  const out = [...masked]
    .map((character) => (/[A-Za-z]/.test(character) ? `${character}\u0330` : character))
    .join('');
  return limit(restoreProtected(out, held));
}

/** Alternating case, the standard SpongeBob mocking voice. */
export function mockify(text) {
  const source = String(text ?? '');
  if (!source.trim()) return source;
  const { masked, held } = maskProtected(source);
  let letters = 0;
  const out = [...masked]
    .map((character) => {
      if (!/[A-Za-z]/.test(character)) return character;
      const next = letters % 2 === 0 ? character.toUpperCase() : character.toLowerCase();
      letters += 1;
      return next;
    })
    .join('');
  return limit(restoreProtected(out, held));
}
