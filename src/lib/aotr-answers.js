/**
 * Short, casual trading answers for the value database.
 *
 * The bot replies in one or two sentences, the way a person in the server
 * would — no paragraphs, no formal tone. Every number comes straight from the
 * PDF-derived database; when the PDF has no value the answer says so instead
 * of guessing.
 */
import {
  VALUE_ITEM_INDEX,
  displayDemand,
  displayTax,
  displayTrend,
  displayValue,
  findValueItem,
  valueToNumber,
} from './aotr-value-db.js';

const INTENT =
  /\b(worth|value|values|price|prices|cost|how much|demand|trend|tax|trade|trading|compare|better|cheaper|expensive|pricecheck|pc)\b/i;

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Remove mentions, channel links and prefix noise before reading the message. */
function cleanMessage(content) {
  return String(content || '')
    .replace(/<@!?\d+>/g, ' ')
    .replace(/<@&\d+>/g, ' ')
    .replace(/<#\d+>/g, ' ')
    .replace(/[*_`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mentionedItems(text) {
  const haystack = ` ${normalize(text)} `;
  const found = new Map();
  for (const item of VALUE_ITEM_INDEX) {
    const needle = normalize(item.name);
    if (!needle || needle.length < 3) continue;
    if (!haystack.includes(` ${needle} `)) continue;
    // Duplicate PDF rows (e.g. two Founder's Blessing entries) exist; keep the
    // first only so the answer stays one short line.
    if (!found.has(needle)) found.set(needle, item);
  }
  return [...found.values()];
}

function oneLiner(item) {
  return [
    `${item.name}: **${displayValue(item.value)}**`,
    `demand ${displayDemand(item.demand)}`,
    displayTrend(item.trend).toLowerCase(),
    `tax ${displayTax(item.tax)}`,
  ].join(' · ');
}

function compareLine(a, b) {
  const left = valueToNumber(a.value);
  const right = valueToNumber(b.value);
  if (left !== null && right !== null) {
    const winner = left === right ? null : left > right ? a : b;
    const loser = winner === a ? b : a;
    if (!winner) return `${a.name} and ${b.name} are both **${displayValue(a.value)}** 🤝`;
    return `${winner.name} (**${displayValue(winner.value)}**) beats ${loser.name} (**${displayValue(loser.value)}**).`;
  }
  return `${a.name} is **${displayValue(a.value)}**, ${b.name} is **${displayValue(b.value)}**.`;
}

const OPENERS = ['yep —', 'quick one:', 'gotchu —', 'here ya go:', ''];


/**
 * Returns a short reply when the pinged message is a value question, otherwise
 * null so the normal help menu is posted.
 */
export function tradingAnswer(content, { random = Math.random } = {}) {
  const text = cleanMessage(content);
  if (!text) return null;

  const intent = INTENT.test(text);
  const items = mentionedItems(text);
  const bareItem = !intent && items.length === 1 && normalize(text) === normalize(items[0].name);

  if (!intent && !bareItem) return null;

  if (items.length >= 2) {
    return `${compareLine(items[0], items[1])} Want the full cards? \`/values\` 👀`;
  }

  if (items.length === 1) {
    const opener = OPENERS[Math.floor(random() * OPENERS.length)];
    const prefix = opener ? `${opener} ` : '';
    return `${prefix}${oneLiner(items[0])} · \`/values\` for the card`;
  }

  // Intent but nothing matched — say it plainly instead of inventing a price.
  const stop = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'what', 'whats', "what's", 'how', 'much', 'many',
    'worth', 'value', 'values', 'price', 'cost', 'demand', 'trend', 'tax', 'trade', 'trading',
    'better', 'cheaper', 'expensive', 'compare', 'for', 'of', 'and', 'or', 'in', 'on', 'me',
    'my', 'this', 'that', 'these', 'those', 'you', 'your', 'please', 'pls', 'plz', 'pc', 'pricecheck',
  ]);
  const guess = text
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !stop.has(word))
    .slice(-2)
    .join(' ');
  return `Don't see ${guess ? `**${guess}**` : 'that'} in the PDF list, so it's not listed. Try \`/values\` 📚`;
}

/** Direct lookup used by `/values`-style questions and tests. */
export function answerItem(query) {
  const item = findValueItem(query);
  return item ? oneLiner(item) : null;
}
