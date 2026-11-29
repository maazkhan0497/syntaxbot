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

/* ----------------------------------------------------------------- answers */

/**
 * Direct answers for when no model is configured (or the request fails).
 *
 * The bot must never answer "tell me about aotr" with "dunno" or a Markov
 * sentence, so the common questions are answered from the same facts the model
 * gets. Each entry is one or two sentences and stays well under a message.
 * Order matters: specific topics come before general ones.
 */
export const KNOWLEDGE_TOPICS = [
  {
    keys: [/\bwhat can (?:you|u) (?:do|help)|what do you do\b|what are you (?:good at|for)\b|how can you help|what can i ask/i],
    answer:
      'I can answer AOTR and Attack on Titan questions, check item prices with `/aotr value`, show verified builds with `/builds`, and help with `/shop`, `/rank` or `/help`. Ask me anything about the game or the anime.',
  },
  {
    keys: [/\b(?:titan )?serum\b/i, /\bbecome (?:a )?titan\b/i, /\btitan shift(?:ing|er)?\b/i, /\bshift(?:ing)? into (?:a )?titan\b/i],
    answer:
      'Titan Shifting needs a Titan-capable family plus a Titan Serum, which raids can drop. While shifted you use the Titan skill tree and an Awakening meter instead of ODM gear.',
  },
  {
    keys: [/\b(?:families|family|clans?)\b/i, /\breroll\b/i, /\bclasses\b/i],
    answer:
      'There are no fixed classes in AOTR — you roll a Family (Clan) with its own buffs and up to three family skills, and rarity runs from Common up to Mythic, with a few Secret families.',
  },
  {
    keys: [/\bperks?\b/i],
    answer:
      'Perks are passive bonuses in Core, Offense, Defense and Support slots. Core perks mostly cut cooldowns and improve core stats; the rest boost damage, crits, defence and regen.',
  },
  {
    keys: [/\bskill ?trees?\b/i, /\bskill points?\b/i],
    answer:
      'Skill points come from levels and quests and go into the Offense, Defense, Support and Family trees, plus a separate tree while you are shifted as a Titan.',
  },
  {
    keys: [/\braids?\b/i, /\bshifter boss\b/i],
    answer:
      'Raids take up to 10 players and end with a Shifter boss, which is the main source of Titan Serum and high-tier rewards.',
  },
  {
    keys: [/\b(?:gold|gems?|spins?|emperor keys?|memory scrolls?|prestige scrolls?)\b/i, /\bcurrenc(?:y|ies)\b/i],
    answer:
      'Gold buys upgrades, Gems are the premium currency, Spins are gacha rolls, and Emperor Keys, Memory Scrolls and Prestige Scrolls come from harder content — a Prestige resets you to level 1 for bonus perk points.',
  },
  {
    keys: [/\bprestige\b/i],
    answer:
      'At max level a Prestige Scroll lets you reset to level 1 in exchange for bonus perk points and a better Gold-to-Gem conversion.',
  },
  {
    keys: [/\bcontrols?\b/i, /\bkey ?binds?\b/i, /\bhow do i (?:move|fly|grapple|slash)\b/i],
    answer:
      'On PC: WASD to move, left click to slash, Q and E to grapple, Space to jump and boost gas, R to reload blades, number keys for skills. All of it is rebindable in settings.',
  },
  {
    keys: [/\baberrant\b/i, /\bhardest (?:mission|mode)\b/i],
    answer:
      'Aberrant Mode is the A-grade difficulty mission: tougher Titan variants like crawlers and jumpers, but the best XP, Gold and rare drops.',
  },
  {
    keys: [/\btrad(?:e|ing)\b/i, /\bsell (?:items?|stuff) to (?:players?|people)\b/i],
    answer:
      'AOTR has no official player-to-player item trading — Regiments are just the social clans. For bot trades use `/market` or `/bracket`.',
  },
  {
    keys: [/\bhow do i (?:get|earn) (?:more )?(?:gold|gems?|money|shards?)\b/i],
    answer:
      'Missions, dailies and raids are the main Gold source, Gems come rarely or from purchases, and in this server `/daily`, `/work` and `/hunt` earn Titan Shards.',
  },
  {
    keys: [/\b(?:better|more|increase|raise) (?:my )?damage\b/i, /\bcan.?t do (?:any )?damage\b/i, /\bno damage\b/i],
    answer:
      'Usually that is gear or aim: are you asking how to raise your damage stat (ODM blades, perks, family), or how to actually hit Titans? Tell me which and I’ll go deeper.',
  },
  {
    keys: [/\beren\b/i],
    answer:
      'In Attack on Titan, Eren Yeager is the hot-headed recruit who discovers he can turn into the Attack Titan; he and Mikasa and Armin join the Survey Corps after Wall Maria falls.',
  },
  {
    keys: [/\bmikasa\b/i],
    answer:
      'Mikasa Ackerman is Eren’s adoptive sister and one of humanity’s strongest soldiers, famous for her scarf and her combat skill.',
  },
  {
    keys: [/\barmin\b/i],
    answer:
      'Armin Arlert is Eren and Mikasa’s best friend — the tactical thinker of the group rather than the strongest fighter.',
  },
  {
    keys: [/\blevi\b/i],
    answer:
      'Levi Ackerman is the Survey Corps captain and humanity’s strongest soldier, known for his speed with the blades.',
  },
  {
    keys: [/\bsurvey corps\b/i],
    answer:
      'The Survey Corps is the branch that fights Titans outside the walls; the Garrison guards the Walls and the Military Police protect the nobility.',
  },
  {
    keys: [/\b(?:nine|9) titans\b/i],
    answer:
      'There are Nine Titans, each with its own ability — Attack, Colossal, Armored, Female, Beast, Jaw, War Hammer, Cart and Founding.',
  },
  {
    keys: [/\bwalls?\b/i, /\bwall maria\b/i],
    answer:
      'Humanity lives behind three concentric Walls — Maria, Rose and Sina — built to keep the man-eating Titans out.',
  },
  {
    keys: [/\btell me (?:something )?about (?:aotr|the game|attack on titan revolution)\b/i, /\bwhat is (?:aotr|attack on titan revolution)\b/i, /\bwhat(?:'s| is) aotr\b/i, /^aotr\??$/i, /\babout (?:aotr|the game)\b/i],
    answer:
      'Attack on Titan Revolution is a Roblox action-RPG by AoTR [PI]: you join the Survey Corps and fight Titans with ODM gear and blades, rolling a family, equipping perks, running missions and raids, and shifting into a Titan with a serum.',
  },
  {
    keys: [/\b(?:aot|attack on titan|shingeki no kyojin)\b.*\b(?:anime|manga|story|lore|plot)\b/i, /\b(?:anime|manga)\b.*\b(?:aot|attack on titan)\b/i, /\btell me (?:something )?about (?:aot|attack on titan)\b/i, /\bwhat is attack on titan\b/i],
    answer:
      'Attack on Titan is Hajime Isayama’s manga (2009–2021), adapted into an anime (2013–2023): humanity hides behind three Walls and fights man-eating Titans, following Eren, Mikasa and Armin in the Survey Corps.',
  },
];

/** A direct answer for a knowledge question, or null when nothing matches. */
export function answerKnowledge(text) {
  const value = String(text || '').trim();
  if (value.length < 2) return null;
  for (const topic of KNOWLEDGE_TOPICS) {
    if (topic.keys.some((pattern) => pattern.test(value))) return topic.answer;
  }
  return null;
}
