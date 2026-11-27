/**
 * Canvas renderers for the /rank card and the XP leaderboard image.
 *
 * Presentation only: every number arrives from the caller, so this module has
 * no database or Discord imports and can be rendered from a plain script.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

let fontsReady = false;
let BOLD = 'sans-serif';
let REG = 'sans-serif';

function ensureFonts() {
  if (fontsReady) return;
  fontsReady = true;
  const bold = path.join(root, 'assets', 'fonts', 'Lato-Bold.ttf');
  const regular = path.join(root, 'assets', 'fonts', 'Lato-Regular.ttf');
  try {
    if (fs.existsSync(bold)) {
      GlobalFonts.registerFromPath(bold, 'XpCardBold');
      BOLD = '"XpCardBold", sans-serif';
    }
  } catch { /* keep the system fallback */ }
  try {
    if (fs.existsSync(regular)) {
      GlobalFonts.registerFromPath(regular, 'XpCardRegular');
      REG = '"XpCardRegular", sans-serif';
    } else {
      REG = BOLD;
    }
  } catch { /* keep the system fallback */ }
}

/** 1500 -> "1.5K", 5100 -> "5.1K", 999 -> "999" */
export function compactNumber(value) {
  const n = Math.max(0, Number(value) || 0);
  if (n < 1000) return String(n);
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [size, suffix] of units) {
    if (n >= size) {
      const scaled = n / size;
      const text = scaled >= 100 ? String(Math.round(scaled)) : scaled.toFixed(1).replace(/\.0$/, '');
      return `${text}${suffix}`;
    }
  }
  return String(n);
}

function roundRect(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function loadAvatar(url) {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await loadImage(Buffer.from(await response.arrayBuffer()));
  } catch {
    return null;
  }
}

function drawAvatar(ctx, image, cx, cy, radius, ring = null) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (image) {
    const scale = Math.max((radius * 2) / image.width, (radius * 2) / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.drawImage(image, cx - w / 2, cy - h / 2, w, h);
  } else {
    const fill = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    fill.addColorStop(0, '#3a3f4a');
    fill.addColorStop(1, '#22252b');
    ctx.fillStyle = fill;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }
  ctx.restore();
  if (ring) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    ctx.strokeStyle = ring;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function drawProgressBar(ctx, { x, y, w, h, ratio, accent }) {
  const filled = Math.max(0, Math.min(1, Number(ratio) || 0));
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.fill();
  if (filled <= 0) return;
  const fillWidth = Math.max(h, w * filled);
  roundRect(ctx, x, y, fillWidth, h, h / 2);
  const fill = ctx.createLinearGradient(x, y, x + fillWidth, y);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(1, '#e9fbfc');
  ctx.fillStyle = fill;
  ctx.fill();
  // Accent dot on the left cap keeps the card tied to the guild's XP design.
  ctx.beginPath();
  ctx.arc(x + h / 2, y + h / 2, Math.max(2, h / 2 - 4), 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
}

/* ------------------------------------------------------------- /rank card */

export async function renderRankCard({
  username = 'member',
  avatarURL = null,
  level = 0,
  xp = 0,
  xpNeeded = 100,
  totalXP = 0,
  rank = null,
  totalMembers = null,
  accent = '#35c1c4',
}) {
  ensureFonts();
  const W = 960;
  const H = 300;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const background = ctx.createLinearGradient(0, 0, W, H);
  background.addColorStop(0, '#1b1d22');
  background.addColorStop(1, '#282b33');
  roundRect(ctx, 0, 0, W, H, 22);
  ctx.fillStyle = background;
  ctx.fill();

  // Diagonal accent wedges in the top-right corner, clipped to the card.
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 22);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.20;
  ctx.beginPath();
  ctx.moveTo(W * 0.60, 0);
  ctx.lineTo(W * 0.80, 0);
  ctx.lineTo(W * 0.60, H);
  ctx.lineTo(W * 0.38, H);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.11;
  ctx.beginPath();
  ctx.moveTo(W * 0.84, 0);
  ctx.lineTo(W * 0.92, 0);
  ctx.lineTo(W * 0.72, H);
  ctx.lineTo(W * 0.63, H);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();

  const avatar = await loadAvatar(avatarURL);
  drawAvatar(ctx, avatar, 104, H / 2 - 8, 54, '#ffffff');

  const textX = 186;
  const name = `@${username}`;
  ctx.fillStyle = '#ffffff';
  ctx.font = `44px ${BOLD}`;
  ctx.fillText(name, textX, 92);
  const nameWidth = ctx.measureText(name).width;
  ctx.fillStyle = accent;
  ctx.fillRect(textX, 105, Math.min(nameWidth, W - textX - 70), 3);

  const stats = [
    ['Level:', String(level)],
    ['XP:', `${compactNumber(xp)} / ${compactNumber(xpNeeded)}`],
    ['Rank:', rank ? String(rank) : '—'],
  ];
  let cursor = textX;
  for (const [label, value] of stats) {
    ctx.font = `26px ${BOLD}`;
    ctx.fillStyle = '#a7aeba';
    ctx.fillText(label, cursor, 160);
    cursor += ctx.measureText(label).width + 10;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, cursor, 160);
    cursor += ctx.measureText(value).width + 34;
  }

  drawProgressBar(ctx, { x: 56, y: 206, w: W - 112, h: 20, ratio: xpNeeded > 0 ? xp / xpNeeded : 0, accent });

  ctx.font = `20px ${REG}`;
  ctx.fillStyle = '#8b93a1';
  ctx.fillText(`${compactNumber(Math.max(0, xpNeeded - xp))} XP to level ${Number(level) + 1}`, 56, 258);
  if (rank && totalMembers) {
    const trailing = `Rank ${rank} of ${compactNumber(totalMembers)}`;
    ctx.fillStyle = '#8b93a1';
    ctx.fillText(trailing, W - 56 - ctx.measureText(trailing).width, 258);
  }
  if (totalXP > 0 && !totalMembers) {
    const trailing = `${compactNumber(totalXP)} XP total`;
    ctx.fillStyle = '#8b93a1';
    ctx.fillText(trailing, W - 56 - ctx.measureText(trailing).width, 258);
  }

  return canvas.encode('png');
}

/* ------------------------------------------------------ Leaderboard card */

const LEADERBOARD_ROWS = 10;
const PAD = 32;
const ROW_H = 66;
const ROW_GAP = 10;

/**
 * rows: [{ username, avatarURL, level, ratio, earnedXP? }]
 *
 * `level` and `ratio` always describe the member's lifetime progress; pass
 * `earnedXP` to also print the XP earned inside the board's period.
 */
export async function renderLeaderboardCard({
  guildName = 'Server',
  boardLabel = 'Overall XP',
  rows = [],
  accent = '#35c1c4',
}) {
  ensureFonts();
  const shown = rows.slice(0, LEADERBOARD_ROWS);
  const W = 1000;
  const top = 118;
  const H = top + Math.max(1, shown.length) * (ROW_H + ROW_GAP) + 30;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const background = ctx.createLinearGradient(0, 0, W, H);
  background.addColorStop(0, '#1a1c21');
  background.addColorStop(1, '#24262d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#ffffff';
  ctx.font = `42px ${BOLD}`;
  ctx.fillText(guildName, PAD + 16, 62);
  const titleWidth = Math.min(ctx.measureText(guildName).width, W - PAD * 2 - 32);
  ctx.fillStyle = accent;
  ctx.fillRect(PAD + 16, 74, titleWidth, 3);

  ctx.fillStyle = '#9aa2b1';
  ctx.font = `20px ${REG}`;
  ctx.fillText(boardLabel, PAD + 16, 102);

  if (!shown.length) {
    ctx.fillStyle = '#9aa2b1';
    ctx.font = `24px ${REG}`;
    ctx.fillText('Nobody has earned XP yet — start chatting to claim the top spot.', PAD + 16, top + 40);
    return canvas.encode('png');
  }

  const avatars = await Promise.all(shown.map((row) => loadAvatar(row.avatarURL)));

  shown.forEach((row, index) => {
    const y = top + index * (ROW_H + ROW_GAP);
    roundRect(ctx, PAD, y, W - PAD * 2, ROW_H, 12);
    const rowGradient = ctx.createLinearGradient(PAD, y, PAD, y + ROW_H);
    rowGradient.addColorStop(0, '#30333b');
    rowGradient.addColorStop(1, '#24262c');
    ctx.fillStyle = rowGradient;
    ctx.fill();

    const rankText = `#${index + 1}`;
    ctx.font = `26px ${BOLD}`;
    ctx.fillStyle = index < 3 ? accent : '#ffffff';
    ctx.fillText(rankText, PAD + 22, y + 34);
    const rankWidth = ctx.measureText(rankText).width;

    const avatarX = PAD + 22 + rankWidth + 40;
    drawAvatar(ctx, avatars[index], avatarX, y + 30, 18);

    ctx.font = `24px ${BOLD}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`@${row.username}`, avatarX + 30, y + 39);

    const levelText = `LVL: ${row.level}`;
    const levelWidth = ctx.measureText(levelText).width;

    // Period boards show the earned XP beside the member's lifetime level.
    const earnedXP = Number(row.earnedXP);
    if (Number.isFinite(earnedXP) && row.earnedXP !== null && earnedXP > 0) {
      const earnedText = `+${compactNumber(earnedXP)} XP`;
      ctx.font = `22px ${BOLD}`;
      ctx.fillStyle = accent;
      const earnedWidth = ctx.measureText(earnedText).width;
      ctx.fillText(earnedText, W - PAD - 22 - levelWidth - 22 - earnedWidth, y + 39);
      ctx.font = `24px ${BOLD}`;
      ctx.fillStyle = '#ffffff';
    }

    ctx.fillText(levelText, W - PAD - 22 - levelWidth, y + 39);

    drawProgressBar(ctx, {
      x: avatarX - 18,
      y: y + ROW_H - 13,
      w: W - PAD - 22 - (avatarX - 18),
      h: 4,
      ratio: row.ratio,
      accent,
    });
  });

  return canvas.encode('png');
}
