/**
 * Job positions for `/job promote`.
 *
 * Every profession climbs the same ladder. The promotion message shows the
 * new position, for example "Manager Blacksmith", with the next one after it.
 */

export const JOB_RANKS = [
  { minLevel: 1, label: 'Apprentice', emoji: '🪶' },
  { minLevel: 3, label: 'Journeyman', emoji: '🧰' },
  { minLevel: 5, label: 'Expert', emoji: '🎖️' },
  { minLevel: 7, label: 'Master', emoji: '🏅' },
  { minLevel: 9, label: 'Manager', emoji: '💼' },
  { minLevel: 11, label: 'Director', emoji: '🎩' },
  { minLevel: 14, label: 'Executive', emoji: '🏛️' },
];

/** The position for a job level. Returns the first position for level 1. */
export function jobRank(level) {
  const value = Math.max(1, Math.trunc(Number(level) || 1));
  let found = JOB_RANKS[0];
  for (const rank of JOB_RANKS) {
    if (value >= rank.minLevel) found = rank;
  }
  return found;
}

/** "💼 Manager Blacksmith" */
export function jobRankTitle(level, professionLabel) {
  const rank = jobRank(level);
  return `${rank.emoji} ${rank.label} ${professionLabel}`;
}

/** The next position above this level, or null at the top. */
export function nextJobRank(level) {
  const value = Math.max(1, Math.trunc(Number(level) || 1));
  return JOB_RANKS.find((rank) => rank.minLevel > value) || null;
}
