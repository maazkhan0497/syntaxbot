/**
 * AOTR / Attack on Titan knowledge used by the chat persona.
 *
 * The facts here are deliberately terse: they are injected into the system
 * prompt, where every token costs a request. They are written so the model can
 * tell the Roblox game apart from the manga/anime, and so it never has to guess
 * a value, price or story detail.
 */
export const AOTR_GAME_FACTS = [
  'Attack on Titan Revolution (AOTR) is a Roblox action-RPG by AoTR [PI]: you join the Survey Corps and fight Titans with ODM gear and blades.',
  'The loop is missions (Shiganshina, Trost, Outskirts, Giant Forest; Normal to Aberrant A-grade), XP and levels, Gold and Gems, gear upgrades, raids and prestige.',
  'Raids are up to 10 players and end in a Shifter boss (Attack, Colossal, Armored, Female, Beast, Jaw, War Hammer, Cart, Founding); they can drop Titan Serum.',
  'Shifting needs a Titan-capable family plus a Titan Serum; while shifted you use the Titan skill tree and an Awakening meter instead of ODM gear.',
  'There are no fixed classes: players roll a Family/Clan (Common to Mythic, some Secret) with its own buffs and up to three family skills.',
  'Perks are passive bonuses in Core, Offense, Defense and Support slots; Core perks mostly cut cooldowns and improve core stats.',
  'Skill trees are Offense, Defense, Support, Family and Titan-specific; points come from levels and quests.',
  'Titans: Pure (common), Abnormal (unpredictable), plus Crawler and Jumper variants in high-difficulty modes; killing one usually means slashing the shoulders or head, so aiming matters.',
  'Currencies and items: Gold, Gems, Spins (gacha rolls), Emperor Keys, Memory Scrolls, seasonal tokens, Prestige Scrolls (reset to level 1 for bonus perk points).',
  'PC controls: WASD move, left click slash, Q/E grapple, Space jump and gas boost, R reload blades, number keys use skills; all rebindable.',
  'The game has no official player-to-player item trading; Regiments are the social clans.',
  'AOTR is actively updated, so exact new titans, families and balance numbers change; tell people to check patch notes rather than stating them as fact.',
];

export const AOT_LORE_FACTS = [
  'Attack on Titan (Shingeki no Kyojin) is Hajime Isayama’s manga (2009–2021), adapted as an anime (2013–2023).',
  'Humanity lives behind the concentric Walls Maria, Rose and Sina; Titans are giant humanoids that eat humans.',
  'Eren Yeager, Mikasa Ackerman and Armin Arlert join the military; the Survey Corps fights outside the walls, the Garrison guards them and the Military Police protect the nobility.',
  'ODM (omni-directional mobility) gear uses gas and grapple hooks plus blades to kill Titans.',
  'Eren is a Titan Shifter (Attack Titan); there are Nine Titans, each with its own ability.',
  'Later arcs widen the world to Eldians and Marley and their Warrior shifters; those details are story spoilers.',
];

/**
 * Story questions that need a spoiler warning first. Kept to genuinely major
 * reveals so ordinary lore questions are answered straight away.
 */
const SPOILER_PATTERNS = [
  /\brumbling\b/i,
  /\bfounding titan\b/i,
  /\battack titan(?:'s|s)? (?:power|ability|final|true)\b/i,
  /\beren(?:'s|s)? (?:plan|goal|death|motives?)\b/i,
  /\bhow does eren\b/i,
  /\b(?:ending|end) of (?:attack on titan|aot|the series|the story)\b/i,
  /\bhow does (?:attack on titan|aot) end\b/i,
  /\bwho (?:dies|kills|survives)\b/i,
  /\bthe paths\b/i,
  /\bymir(?:'s|s)? (?:curse|deal|power)\b/i,
  /\bmarley(?:'s|s)? (?:plan|war|attack)\b/i,
];

const AFFIRMATIVE = /^(?:yes|yeah|yep|yup|sure|ok|okay|go ahead|tell me|please do|continue|do it|y|spoil me)\b/i;
const NEGATIVE = /^(?:no|nah|nope|dont|don't|spoiler[- ]free|keep it spoiler[- ]free|no thanks)\b/i;

export const SPOILER_WARNING =
  '⚠️ **Spoiler alert:** that covers major Attack on Titan story events. Want the full explanation? Reply **yes** for the real answer, or **no** for a spoiler-free summary.';

export const SPOILER_DECLINED = 'No problem — staying spoiler-free. Ask me anything about the setting or the game instead.';

const PENDING_TTL_MS = 10 * 60 * 1000;
// key -> { at, question }: the answer to "yes" needs the question that caused
// the warning, because "yes" on its own says nothing to the model.
const pending = new Map();

export function isSpoilerQuestion(text) {
  const value = String(text || '');
  if (!SPOILER_PATTERNS.some((pattern) => pattern.test(value))) return false;
  // "what is the rumbling" is a spoiler; "is the rumbling in aotr" is a game
  // question and gets answered normally.
  return !/\b(aotr|roblox|in[- ]game|game|update|serum)\b/i.test(value);
}

/**
 * Decide whether a message needs the spoiler warning.
 *
 * Returns { message } when the bot should say something instead of answering,
 * `{ release: <the original question> }` when a "yes" releases it (the caller
 * answers that question, not the bare "yes"), or null to carry on normally.
 */
export function spoilerGate({ guildId, userId, text, now = Date.now() }) {
  const key = `${guildId || 'dm'}:${userId || 'unknown'}`;
  const waiting = pending.get(key);
  const active = waiting && now - waiting.at < PENDING_TTL_MS;
  const value = String(text || '').trim();

  if (active && AFFIRMATIVE.test(value)) {
    pending.delete(key);
    return { release: waiting.question };
  }
  if (active && NEGATIVE.test(value)) {
    pending.delete(key);
    return { message: SPOILER_DECLINED };
  }
  if (!isSpoilerQuestion(value)) return null;

  pending.set(key, { at: now, question: value });
  if (pending.size > 5000) {
    for (const [entry, item] of pending) {
      if (now - item.at > PENDING_TTL_MS) pending.delete(entry);
    }
  }
  return { message: SPOILER_WARNING, question: value };
}

export function resetSpoilerState() {
  pending.clear();
}
