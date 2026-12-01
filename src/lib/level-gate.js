/**
 * Rep and aura are reserved for established members: level 5 or higher on the
 * server's levelling system. The bot owner always has access.
 */
import { getXPBalance, levelForXP } from './xp.js';
import { isBotOwner } from './owners.js';

export const REP_AURA_MIN_LEVEL = 5;

/** The member's current server level. */
export function serverLevel(guildId, userId) {
  return levelForXP(getXPBalance(guildId, userId));
}

/** True when the member may use rep and aura. */
export function meetsRepAuraGate(guildId, userId) {
  if (isBotOwner(userId)) return true;
  return serverLevel(guildId, userId) >= REP_AURA_MIN_LEVEL;
}

export function repAuraGateMessage(level) {
  return `You need to be at least **level ${REP_AURA_MIN_LEVEL}** on this server to use that command. You are level **${level}**.`;
}
