/**
 * Owner flex GIFs: the handful of car / aura edits the real bot owner gets when
 * reputation or aura is used on them, and when they look at their own rank card.
 *
 * The owner is the account named in BOT_OWNER_IDS (not owners added later with
 * /botowner), so the flex stays unique to them. One is picked at random each
 * time so it does not get stale.
 */
import { EmbedBuilder } from 'discord.js';
import { isPrimaryOwner } from './owners.js';

export const OWNER_FLEX_GIFS = [
  'https://static2.klipy.com/ii/2f34308bfc69e8c858753b83566e3ab4/51/34/POIYVevpeEDnw0jiC8.gif',
  'https://static2.klipy.com/ii/806058dc2bb1252215f5013346b7dd2c/e5/5e/oVaeG8LDPzraYbzTg9St.gif',
  'https://static2.klipy.com/ii/806058dc2bb1252215f5013346b7dd2c/fa/59/OJX99QDYR290TUSUvpaT.gif',
  'https://static2.klipy.com/ii/806058dc2bb1252215f5013346b7dd2c/eb/54/PPyocPPmv1hALxW.gif',
  'https://static2.klipy.com/ii/806058dc2bb1252215f5013346b7dd2c/c9/5f/LZzo8BQoI3zJk4wO.gif',
  'https://static2.klipy.com/ii/2fd1ee858360694ebc7272832a866c2b/fb/a5/l6kFVRqNFwM4pIrPoQT.gif',
  'https://static2.klipy.com/ii/935d7ab9d8c6202580a668421940ec81/7b/56/kjuWvUS6.gif',
  'https://static2.klipy.com/ii/4493325008d34b7bf8cd6813cd5c1619/5f/2f/hScjzj0EYE5boUvNUshq.gif',
];

/** True for the real owner account(s) in BOT_OWNER_IDS. */
export function isRealOwner(userId) {
  if (!userId) return false;
  try {
    return isPrimaryOwner(userId);
  } catch {
    return false;
  }
}

export function ownerFlexGif() {
  return OWNER_FLEX_GIFS[Math.floor(Math.random() * OWNER_FLEX_GIFS.length)];
}

/** A standalone card carrying one of the flex GIFs. */
export function ownerFlexEmbed({ headline = null, footer = null } = {}) {
  const builder = new EmbedBuilder().setColor(0xffd83d).setImage(ownerFlexGif());
  if (headline) builder.setTitle(headline.slice(0, 256));
  if (footer) builder.setFooter({ text: footer.slice(0, 2048) });
  return builder;
}
