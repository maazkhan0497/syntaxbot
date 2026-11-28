import { checkCooldown } from '../lib/cooldown.js';
import { isPremiumGuild } from '../lib/store.js';
import { cooldownFor } from '../lib/premium.js';
import { isBotOwner } from '../lib/owners.js';
import { c } from '../lib/i18n.js';
import { respond } from './util.js';

export function isPremium(interaction) {
  return interaction.guildId ? isPremiumGuild(interaction.guildId) : false;
}

/** Returns true when the command may continue; replies itself when throttled. */
export async function cooldownGate(interaction, commandName, lang) {
  // Bot owners are exempt from every command cooldown, including the legacy
  // ones that are not RPG earning commands.
  if (isBotOwner(interaction.user?.id)) return true;
  const premium = isPremium(interaction);
  const seconds = cooldownFor(premium);
  const result = checkCooldown({
    userId: interaction.user.id,
    guildId: interaction.guildId || 'dm',
    command: commandName,
    seconds,
  });
  if (result.ok) return true;
  await respond(interaction, { content: c(lang, 'cooldown', { seconds: result.remaining }), ephemeral: true });
  return false;
}

export async function requirePremium(interaction, lang) {
  const premium = isPremium(interaction);
  if (premium) return true;
  await respond(interaction, { content: c(lang, 'premiumOnly'), ephemeral: true });
  return false;
}
