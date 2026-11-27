import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AttachmentBuilder, EmbedBuilder } from 'discord.js';
import { XP_ICON_NAMES, levelForXP, xpForNextLevel } from './xp.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// One accent colour per design keeps every embed recognisable at a glance and
// matches the artwork that ships in assets/xp.
export const XP_ICON_COLORS = {
  star: 0xffb703,
  crystal: 0xa855f7,
  energy: 0xffd60a,
  hex: 0x3b82f6,
  aot: 0x94a3b8,
};

export function xpIconFile(iconType) {
  return path.join(root, 'assets', 'xp', `${iconType}.png`);
}

export function xpIconColor(iconType) {
  return XP_ICON_COLORS[iconType] ?? XP_ICON_COLORS.star;
}

/** Same accent colour as a CSS hex string, for the canvas cards. */
export function xpAccentHex(iconType) {
  return `#${xpIconColor(iconType).toString(16).padStart(6, '0')}`;
}

export function xpIconAttachment(iconType) {
  const filename = xpIconFile(iconType);
  if (!fs.existsSync(filename)) return null;
  return new AttachmentBuilder(filename, { name: 'xp-icon.png' });
}

export function buildXPEmbed({ guild, user, totalXP, iconType, title = 'XP rank' }) {
  const level = levelForXP(totalXP);
  const currentLevelXP = level ** 2 * 100;
  const nextLevelXP = xpForNextLevel(level);
  const progress = Math.max(0, totalXP - currentLevelXP);
  const needed = Math.max(0, nextLevelXP - totalXP);
  const barSize = 15;
  const filled = Math.min(barSize, Math.floor((progress / Math.max(1, nextLevelXP - currentLevelXP)) * barSize));
  const bar = `${'▰'.repeat(filled)}${'▱'.repeat(barSize - filled)}`;
  const iconLabel = XP_ICON_NAMES[iconType] || XP_ICON_NAMES.star;
  const card = new EmbedBuilder()
    .setColor(xpIconColor(iconType))
    .setAuthor({ name: iconLabel })
    .setTitle(`${title} · ${user.username}`)
    .addFields(
      { name: iconLabel, value: totalXP.toLocaleString(), inline: true },
      { name: 'Level', value: String(level), inline: true },
      { name: 'Next level', value: `${needed.toLocaleString()} XP`, inline: true },
      { name: 'Progress', value: `${bar}  ${progress.toLocaleString()} / ${(nextLevelXP - currentLevelXP).toLocaleString()} XP` },
    )
    .setFooter({ text: `${guild.name} · Level ${level}` });
  const icon = xpIconAttachment(iconType);
  if (icon) card.setThumbnail('attachment://xp-icon.png');
  return { embeds: [card], files: icon ? [icon] : [], allowedMentions: { parse: [] } };
}
