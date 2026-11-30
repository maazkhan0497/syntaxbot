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
let DISPLAY = 'sans-serif';

function ensureFonts() {
  if (fontsReady) return;
  fontsReady = true;
  const bold = path.join(root, 'assets', 'fonts', 'Lato-Bold.ttf');
  const regular = path.join(root, 'assets', 'fonts', 'Lato-Regular.ttf');
  const display = path.join(root, 'assets', 'fonts', 'Anton-Regular.ttf');
  try {
    if (fs.existsSync(display)) {
      GlobalFonts.registerFromPath(display, 'XpCardDisplay');
      DISPLAY = '"XpCardDisplay", sans-serif';
    }
  } catch { /* keep the system fallback */ }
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
  if (!DISPLAY.startsWith('"')) DISPLAY = BOLD;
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

/** Shortens text with an ellipsis until it fits inside `maxWidth`. */
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${text.slice(0, low)}…` : '…';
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
  cash = null,
  shards = null,
  voiceMinutes = null,
  reputation = null,
  aura = null,
  accent = '#35c1c4',
}) {
  ensureFonts();
  const W = 960;
  const statStrip = [cash, shards, voiceMinutes, reputation, aura].some((value) => value !== null && value !== undefined);
  const H = statStrip ? 340 : 300;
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
    ['Rank:', rank ? `${rank}${totalMembers ? ` / ${compactNumber(totalMembers)}` : ''}` : '—'],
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
  const remaining = Math.max(0, xpNeeded - xp);
  ctx.fillText(`${compactNumber(xp)} / ${compactNumber(xpNeeded)} XP · ${compactNumber(remaining)} to level ${Number(level) + 1}`, 56, 258);
  const trailing = `Total ${compactNumber(totalXP)} XP`;
  ctx.fillStyle = '#8b93a1';
  ctx.fillText(trailing, W - 56 - ctx.measureText(trailing).width, 258);

  if (statStrip) {
    // The extra data the bot already tracks: wallet, voice, reputation, aura.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(56, 282);
    ctx.lineTo(W - 56, 282);
    ctx.stroke();
    const parts = [
      cash !== null && cash !== undefined ? `Shards ${compactNumber(cash)}` : null,
      shards !== null && shards !== undefined ? `Net worth ${compactNumber(shards)}` : null,
      voiceMinutes !== null && voiceMinutes !== undefined ? `Voice ${compactNumber(voiceMinutes)}m` : null,
      reputation !== null && reputation !== undefined ? `Rep ${compactNumber(reputation)}` : null,
      aura !== null && aura !== undefined ? `Aura ${compactNumber(aura)}` : null,
    ].filter(Boolean);
    ctx.font = `20px ${BOLD}`;
    ctx.fillStyle = '#a7aeba';
    ctx.fillText(fitText(ctx, parts.join('  ·  '), W - 112), 56, 312);
  }

  return canvas.encode('png');
}

/* ------------------------------------------------------ Leaderboard card */

const LEADERBOARD_ROWS = 10;
const PAD = 32;
const ROW_H = 66;
const ROW_GAP = 10;
const VIEWER_BAND_H = 56;

/** Pins the command runner's own position under the board rows. */
function drawViewerBand(ctx, { x, y, w, h, viewer, accent }) {
  const mid = y + h / 2;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  roundRect(ctx, x, y, 5, h, 2.5);
  ctx.fillStyle = accent;
  ctx.fill();

  let cursor = x + 24;
  ctx.font = `17px ${BOLD}`;
  const pill = 'YOU';
  const pillWidth = ctx.measureText(pill).width + 24;
  roundRect(ctx, cursor, mid - 15, pillWidth, 30, 8);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = '#14161c';
  ctx.textBaseline = 'middle';
  ctx.fillText(pill, cursor + 12, mid - 1);
  ctx.textBaseline = 'alphabetic';
  cursor += pillWidth + 16;

  const place = viewer.rank ? `You're #${viewer.rank}` : "You're not ranked yet";
  ctx.font = `23px ${BOLD}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(place, cursor, mid + 8);
  cursor += ctx.measureText(place).width + 12;

  const sign = viewer.earned && Number(viewer.xp) > 0 ? '+' : '';
  const amount = `${sign}${compactNumber(viewer.xp)} XP ${viewer.window}`;
  ctx.font = `20px ${REG}`;
  ctx.fillStyle = '#a7aeba';
  ctx.fillText(`· ${amount}`, cursor, mid + 7);
}

/**
 * rows: [{ username, avatarURL, level, ratio, earnedXP? }]
 *
 * `level` and `ratio` always describe the member's lifetime progress; pass
 * `earnedXP` to also print the XP earned inside the board's period.
 *
 * `viewer` adds a band at the bottom for the member who ran the command:
 * { rank: number|null, xp: number, earned: boolean, window: string }.
 */
export async function renderLeaderboardCard({
  guildName = 'Server',
  boardLabel = 'Overall XP',
  rows = [],
  accent = '#35c1c4',
  viewer = null,
}) {
  ensureFonts();
  const shown = rows.slice(0, LEADERBOARD_ROWS);
  const W = 1000;
  const top = 118;
  const rowBlock = top + Math.max(1, shown.length) * (ROW_H + ROW_GAP);
  const bandY = rowBlock + 6;
  const H = (viewer ? bandY + VIEWER_BAND_H : rowBlock) + 30;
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

  const paintViewer = () => {
    if (!viewer) return;
    drawViewerBand(ctx, { x: PAD, y: bandY, w: W - PAD * 2, h: VIEWER_BAND_H, viewer, accent });
  };

  if (!shown.length) {
    ctx.fillStyle = '#9aa2b1';
    ctx.font = `24px ${REG}`;
    ctx.fillText('Nobody has earned XP yet — start chatting to claim the top spot.', PAD + 16, top + 40);
    paintViewer();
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

    const levelText = `LVL: ${row.level}`;
    ctx.font = `24px ${BOLD}`;
    const levelWidth = ctx.measureText(levelText).width;
    const levelX = W - PAD - 22 - levelWidth;

    // Period boards show the earned XP beside the member's lifetime level.
    const earnedXP = Number(row.earnedXP);
    let nameLimit = levelX;
    if (Number.isFinite(earnedXP) && row.earnedXP !== null && earnedXP > 0) {
      const earnedText = `+${compactNumber(earnedXP)} XP`;
      ctx.font = `22px ${BOLD}`;
      const earnedWidth = ctx.measureText(earnedText).width;
      nameLimit = levelX - 22 - earnedWidth;
      ctx.fillStyle = accent;
      ctx.fillText(earnedText, nameLimit, y + 39);
    }

    // The name is the only flexible column: shorten it before it reaches the
    // earned-XP / LVL group instead of drawing over it.
    ctx.font = `24px ${BOLD}`;
    ctx.fillStyle = '#ffffff';
    const name = fitText(ctx, `@${row.username}`, nameLimit - (avatarX + 30) - 16);
    ctx.fillText(name, avatarX + 30, y + 39);
    ctx.fillText(levelText, levelX, y + 39);

    drawProgressBar(ctx, {
      x: avatarX - 18,
      y: y + ROW_H - 13,
      w: W - PAD - 22 - (avatarX - 18),
      h: 4,
      ratio: row.ratio,
      accent,
    });
  });

  paintViewer();
  return canvas.encode('png');
}

/* --------------------------------------------- Titan Ghouls owner card */

/**
 * The owner-only "Titan Ghouls" community card. It replaces the standard rank
 * card for the primary bot owner; every other member, including owners added
 * with /botowner, keeps the regular card. All numbers arrive from the caller.
 */
const OWNER_CARD_ASSETS = {
  samurai: path.join(root, 'assets', 'rank', 'samurai.jpg'),
  coin: path.join(root, 'assets', 'rank', 'coin.jpg'),
};

let ownerCardArt = null;

async function loadOwnerCardArt() {
  if (!ownerCardArt) {
    const read = async (file) => {
      try {
        return fs.existsSync(file) ? await loadImage(fs.readFileSync(file)) : null;
      } catch {
        return null;
      }
    };
    ownerCardArt = { samurai: await read(OWNER_CARD_ASSETS.samurai), coin: await read(OWNER_CARD_ASSETS.coin) };
  }
  return ownerCardArt;
}

/** Straight-edged panel with clipped corners, like the card's metal frame. */
function chamferRect(ctx, x, y, w, h, cut) {
  const c = Math.min(cut, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

/** Letter-spaced text: canvas letterSpacing is not portable across builds. */
function drawTracked(ctx, text, x, y, spacing) {
  let cursor = x;
  for (const char of text) {
    ctx.fillText(char, cursor, y);
    cursor += ctx.measureText(char).width + spacing;
  }
}

function starPath(ctx, cx, cy, outer, inner, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI / points) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Badge artwork for the four bottom stat cells, all drawn with paths. */
function drawStatBadge(ctx, kind, cx, cy, radius = 27) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 220, 230, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = '#c9ced8';
  ctx.fillStyle = '#c9ced8';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'level') {
    for (const dy of [-8, 6]) {
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy + dy + 6);
      ctx.lineTo(cx, cy + dy - 4);
      ctx.lineTo(cx + 10, cy + dy + 6);
      ctx.stroke();
    }
  } else if (kind === 'messages') {
    for (const [dx, height] of [[-11, 10], [-4, 20], [3, 26], [10, 14]]) {
      ctx.beginPath();
      ctx.lineWidth = 4.5;
      ctx.moveTo(cx + dx, cy - height / 2);
      ctx.lineTo(cx + dx, cy + height / 2);
      ctx.stroke();
    }
  } else if (kind === 'reputation') {
    starPath(ctx, cx, cy, 14, 6, 5);
    ctx.lineWidth = 3.5;
    ctx.stroke();
  } else if (kind === 'voice') {
    // Microphone: capsule head, cradle and stand.
    ctx.beginPath();
    roundRect(ctx, cx - 5, cy - 13, 10, 18, 5);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - 1, 10, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy + 9);
    ctx.lineTo(cx, cy + 15);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 15);
    ctx.bezierCurveTo(cx + 12, cy - 5, cx + 9, cy + 14, cx, cy + 14);
    ctx.bezierCurveTo(cx - 9, cy + 14, cx - 12, cy + 3, cx - 4, cy - 3);
    ctx.bezierCurveTo(cx - 2, cy + 4, cx + 3, cy + 5, cx + 1, cy - 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Brushed-gold compass star that marks the rank row. */
function drawGoldStar(ctx, cx, cy, radius) {
  const gold = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius);
  gold.addColorStop(0, '#ffe9a8');
  gold.addColorStop(0.5, '#d9a43a');
  gold.addColorStop(1, '#845c15');
  ctx.save();
  ctx.shadowColor = 'rgba(240, 195, 90, 0.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = gold;
  starPath(ctx, cx, cy, radius, radius * 0.32, 8);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff2c9';
  starPath(ctx, cx, cy, radius * 0.52, radius * 0.15, 4);
  ctx.fill();
}

function drawOwnerCardFrame(ctx, W, H) {
  const silver = ctx.createLinearGradient(0, 0, W, H);
  silver.addColorStop(0, '#f2f5f9');
  silver.addColorStop(0.45, '#8f959f');
  silver.addColorStop(1, '#dfe4ea');
  chamferRect(ctx, 12, 12, W - 24, H - 24, 44);
  ctx.strokeStyle = silver;
  ctx.lineWidth = 3;
  ctx.stroke();
  chamferRect(ctx, 23, 23, W - 46, H - 46, 36);
  ctx.strokeStyle = 'rgba(210, 216, 224, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Thicker corner brackets keep the frame reading as ornate metal.
  ctx.save();
  ctx.strokeStyle = 'rgba(238, 242, 248, 0.85)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'square';
  const marks = [
    [34, 96, 34, 34, 96, 34],
    [W - 96, 34, W - 34, 34, W - 34, 96],
    [W - 34, H - 96, W - 34, H - 34, W - 96, H - 34],
    [96, H - 34, 34, H - 34, 34, H - 96],
  ];
  for (const [ax, ay, bx, by, cx, cy] of marks) {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cy);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderTitanGhoulsCard({
  username = 'owner',
  cash = 0,
  netWorth = 0,
  rank = null,
  totalMembers = null,
  level = 0,
  messages = 0,
  reputation = 0,
  aura = 0,
} = {}) {
  ensureFonts();
  const art = await loadOwnerCardArt();
  const W = 1600;
  const H = 900;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#08080a';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(1180, 420, 40, 1180, 420, 560);
  glow.addColorStop(0, 'rgba(150, 160, 180, 0.14)');
  glow.addColorStop(1, 'rgba(150, 160, 180, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Faint crossing hairlines, the backdrop the artwork sits on.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1.5;
  for (const [x1, y1, x2, y2] of [
    [0, 520, 980, 0], [0, 760, 1180, 0], [430, H, 1330, 0], [700, H, 1600, 250],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();

  if (art.samurai) {
    const artH = H;
    const artW = Math.round((art.samurai.width / art.samurai.height) * artH);
    const layer = createCanvas(artW, artH);
    const lc = layer.getContext('2d');
    lc.drawImage(art.samurai, 0, 0, artW, artH);
    // Fade the figure out towards the text column and into the stat panel.
    lc.globalCompositeOperation = 'destination-in';
    const sideFade = lc.createLinearGradient(0, 0, artW, 0);
    sideFade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    sideFade.addColorStop(0.18, 'rgba(0, 0, 0, 0.55)');
    sideFade.addColorStop(0.46, 'rgba(0, 0, 0, 1)');
    sideFade.addColorStop(1, 'rgba(0, 0, 0, 1)');
    lc.fillStyle = sideFade;
    lc.fillRect(0, 0, artW, artH);
    const bottomFade = lc.createLinearGradient(0, artH * 0.74, 0, artH);
    bottomFade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    bottomFade.addColorStop(1, 'rgba(0, 0, 0, 0.2)');
    lc.fillStyle = bottomFade;
    lc.fillRect(0, 0, artW, artH);
    ctx.globalAlpha = 0.94;
    ctx.drawImage(layer, W - artW + 46, 0);
    ctx.globalAlpha = 1;
  }

  // Title block.
  const titleFill = ctx.createLinearGradient(0, 60, 0, 140);
  titleFill.addColorStop(0, '#ffffff');
  titleFill.addColorStop(0.6, '#d9dee6');
  titleFill.addColorStop(1, '#9aa0ab');
  ctx.font = `62px ${DISPLAY}`;
  ctx.fillStyle = titleFill;
  drawTracked(ctx, 'THE TITAN GHOULS', 96, 128, 5);

  ctx.font = `19px ${BOLD}`;
  ctx.fillStyle = '#9aa0aa';
  drawTracked(ctx, 'COMMUNITY CARD', 98, 168, 7);

  ctx.font = `17px ${REG}`;
  ctx.fillStyle = '#71767f';
  ctx.fillText(`@${username}`, 98, 196);

  // Coin + signal waves.
  const coinX = 140;
  const coinY = 318;
  const coinR = 58;
  if (art.coin) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(coinX, coinY, coinR, 0, Math.PI * 2);
    ctx.clip();
    const scale = Math.max((coinR * 2) / art.coin.width, (coinR * 2) / art.coin.height);
    const cw = art.coin.width * scale;
    const ch = art.coin.height * scale;
    ctx.drawImage(art.coin, coinX - cw / 2, coinY - ch / 2, cw, ch);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(coinX, coinY, coinR + 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 226, 166, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.30)';
  ctx.lineCap = 'round';
  for (const [radius, width] of [[26, 5], [42, 5], [58, 5]]) {
    ctx.beginPath();
    ctx.lineWidth = width;
    ctx.arc(coinX + 58, coinY, radius, -0.62, 0.62);
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = `19px ${BOLD}`;
  ctx.fillStyle = '#c9ced6';
  drawTracked(ctx, 'CASH BALANCE', 96, 414, 5);

  ctx.font = `78px ${DISPLAY}`;
  ctx.fillStyle = '#ffffff';
  const cashText = fitText(ctx, Math.max(0, Math.round(Number(cash) || 0)).toLocaleString('en-US'), 560);
  ctx.fillText(cashText, 94, 492);

  ctx.fillStyle = '#9b86e0';
  starPath(ctx, 106, 527, 9, 4, 4);
  ctx.fill();
  ctx.font = `18px ${BOLD}`;
  ctx.fillStyle = '#c3c8d2';
  drawTracked(ctx, 'TITAN SHARDS', 126, 534, 4);

  ctx.font = `42px ${DISPLAY}`;
  ctx.fillStyle = '#eef1f5';
  ctx.fillText(
    fitText(ctx, Math.max(0, Math.round(Number(netWorth) || 0)).toLocaleString('en-US'), 520),
    94,
    592,
  );

  ctx.font = `17px ${BOLD}`;
  ctx.fillStyle = '#9aa0aa';
  drawTracked(ctx, 'RANK', 96, 642, 5);

  chamferRect(ctx, 96, 658, 664, 50, 16);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(206, 212, 222, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawGoldStar(ctx, 136, 683, 21);
  ctx.font = `26px ${BOLD}`;
  ctx.fillStyle = '#f3f5f8';
  const rankText = rank
    ? `#${rank}${totalMembers ? ` of ${Number(totalMembers).toLocaleString('en-US')}` : ''}`
    : 'UNRANKED';
  ctx.fillText(rankText, 180, 692);

  // Bottom stat panels.
  const panelY = 762;
  const panelH = 104;
  const panels = [[56, 716], [800, 744]];
  for (const [x, w] of panels) {
    chamferRect(ctx, x, panelY, w, panelH, 26);
    ctx.fillStyle = 'rgba(12, 12, 15, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(206, 212, 222, 0.40)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w / 2, panelY + 20);
    ctx.lineTo(x + w / 2, panelY + panelH - 20);
    ctx.strokeStyle = 'rgba(206, 212, 222, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const stats = [
    { type: 'level', label: 'LEVEL', value: String(level), iconX: 145 },
    { type: 'messages', label: 'MESSAGES', value: compactNumber(messages), iconX: 503 },
    { type: 'reputation', label: 'REPUTATION', value: compactNumber(reputation), iconX: 889 },
    { type: 'aura', label: 'AURA', value: compactNumber(aura), iconX: 1267 },
  ];
  const statY = panelY + panelH / 2;
  for (const stat of stats) {
    drawStatBadge(ctx, stat.type, stat.iconX, statY);
    ctx.font = `17px ${BOLD}`;
    ctx.fillStyle = '#9aa0aa';
    drawTracked(ctx, stat.label, stat.iconX + 46, statY - 10, 3);
    ctx.font = `38px ${DISPLAY}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(stat.value, stat.iconX + 45, statY + 34);
  }

  drawOwnerCardFrame(ctx, W, H);
  return canvas.encode('png');
}

/* -------------------------------------------------- Purchasable rank cards */

const themeArtCache = new Map();

async function loadThemeArt(file) {
  const full = path.isAbsolute(file) ? file : path.join(root, file);
  if (!themeArtCache.has(full)) {
    let image = null;
    try {
      if (fs.existsSync(full)) image = await loadImage(fs.readFileSync(full));
    } catch {
      image = null;
    }
    themeArtCache.set(full, image);
  }
  return themeArtCache.get(full);
}

function drawThemeFrame(ctx, W, H, accent) {
  chamferRect(ctx, 18, 18, W - 36, H - 36, 44);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  chamferRect(ctx, 31, 31, W - 62, H - 62, 38);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.lineCap = 'square';
  const marks = [
    [40, 104, 40, 40, 104, 40],
    [W - 104, 40, W - 40, 40, W - 40, 104],
    [W - 40, H - 104, W - 40, H - 40, W - 104, H - 40],
    [104, H - 40, 40, H - 40, 40, H - 104],
  ];
  for (const [ax, ay, bx, by, cx, cy] of marks) {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cy);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A bought rank card: the theme's artwork fills the card and every value is
 * drawn live, so the card always states the member's real numbers —
 * cash, Titan Shards, server rank, level, voice minutes, reputation and aura.
 */
export async function renderRankThemeCard({
  theme,
  guildName = 'Server',
  username = 'member',
  cash = 0,
  shards = 0,
  rank = null,
  totalMembers = null,
  level = 0,
  voiceMinutes = 0,
  reputation = 0,
  aura = 0,
} = {}) {
  ensureFonts();
  const W = 1600;
  const H = 900;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const accent = theme?.accent || '#d4af37';

  ctx.fillStyle = '#060608';
  ctx.fillRect(0, 0, W, H);

  const art = theme?.art ? await loadThemeArt(theme.art) : null;
  if (art) {
    const scale = Math.max(W / art.width, H / art.height);
    const dw = art.width * scale;
    const dh = art.height * scale;
    ctx.drawImage(art, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  // Scrim so the text column is readable over any artwork.
  const scrim = ctx.createLinearGradient(0, 0, 1180, 0);
  scrim.addColorStop(0, 'rgba(0, 0, 0, 0.94)');
  scrim.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
  scrim.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);
  const floor = ctx.createLinearGradient(0, H - 260, 0, H);
  floor.addColorStop(0, 'rgba(0, 0, 0, 0)');
  floor.addColorStop(1, 'rgba(0, 0, 0, 0.85)');
  ctx.fillStyle = floor;
  ctx.fillRect(0, H - 260, W, 260);

  const coinArt = await loadOwnerCardArt();

  // Title block.
  const titleFill = ctx.createLinearGradient(0, 60, 0, 150);
  titleFill.addColorStop(0, '#ffffff');
  titleFill.addColorStop(0.62, '#e8e8ea');
  titleFill.addColorStop(1, '#a8a8ae');
  ctx.font = `62px ${DISPLAY}`;
  ctx.fillStyle = titleFill;
  drawTracked(ctx, fitText(ctx, String(guildName).toUpperCase(), 980), 96, 128, 5);

  ctx.font = `19px ${BOLD}`;
  ctx.fillStyle = accent;
  drawTracked(ctx, 'COMMUNITY CARD', 98, 168, 7);

  ctx.font = `17px ${REG}`;
  ctx.fillStyle = '#8f8f98';
  ctx.fillText(`@${username}`, 98, 196);

  // Coin + signal waves.
  const coinX = 140;
  const coinY = 318;
  const coinR = 58;
  if (coinArt.coin) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(coinX, coinY, coinR, 0, Math.PI * 2);
    ctx.clip();
    const scale = Math.max((coinR * 2) / coinArt.coin.width, (coinR * 2) / coinArt.coin.height);
    const cw = coinArt.coin.width * scale;
    const ch = coinArt.coin.height * scale;
    ctx.drawImage(coinArt.coin, coinX - cw / 2, coinY - ch / 2, cw, ch);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(coinX, coinY, coinR + 2, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
  ctx.lineCap = 'round';
  for (const [radius, width] of [[26, 5], [42, 5], [58, 5]]) {
    ctx.beginPath();
    ctx.lineWidth = width;
    ctx.arc(coinX + 58, coinY, radius, -0.62, 0.62);
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = `19px ${BOLD}`;
  ctx.fillStyle = '#cfcfd6';
  drawTracked(ctx, 'CASH BALANCE', 96, 414, 5);

  ctx.font = `78px ${DISPLAY}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(fitText(ctx, Math.max(0, Math.round(Number(cash) || 0)).toLocaleString('en-US'), 620), 94, 492);

  ctx.fillStyle = accent;
  starPath(ctx, 106, 527, 9, 4, 4);
  ctx.fill();
  ctx.font = `18px ${BOLD}`;
  ctx.fillStyle = '#c9c9d2';
  drawTracked(ctx, 'TITAN SHARDS', 126, 534, 4);

  ctx.font = `42px ${DISPLAY}`;
  ctx.fillStyle = '#f2f2f5';
  ctx.fillText(fitText(ctx, Math.max(0, Math.round(Number(shards) || 0)).toLocaleString('en-US'), 560), 94, 592);

  ctx.font = `17px ${BOLD}`;
  ctx.fillStyle = '#a2a2ab';
  drawTracked(ctx, 'RANK', 96, 642, 5);

  chamferRect(ctx, 96, 658, 664, 50, 16);
  ctx.fillStyle = 'rgba(10, 10, 12, 0.72)';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawGoldStar(ctx, 136, 683, 21);
  ctx.font = `26px ${BOLD}`;
  ctx.fillStyle = '#f6f6f8';
  const rankText = rank
    ? `#${rank}${totalMembers ? ` of ${Number(totalMembers).toLocaleString('en-US')}` : ''}`
    : 'UNRANKED';
  ctx.fillText(rankText, 180, 692);

  // Bottom stat panels: LEVEL · VOICE · REPUTATION · AURA.
  const panelY = 762;
  const panelH = 104;
  for (const [x, w] of [[56, 716], [800, 744]]) {
    chamferRect(ctx, x, panelY, w, panelH, 26);
    ctx.fillStyle = 'rgba(8, 8, 10, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w / 2, panelY + 20);
    ctx.lineTo(x + w / 2, panelY + panelH - 20);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const stats = [
    { type: 'level', label: 'LEVEL', value: String(level), iconX: 145 },
    { type: 'voice', label: 'VOICE', value: `${compactNumber(voiceMinutes)}m`, iconX: 503 },
    { type: 'reputation', label: 'REPUTATION', value: compactNumber(reputation), iconX: 889 },
    { type: 'aura', label: 'AURA', value: compactNumber(aura), iconX: 1267 },
  ];
  const statY = panelY + panelH / 2;
  for (const stat of stats) {
    drawStatBadge(ctx, stat.type, stat.iconX, statY);
    ctx.font = `17px ${BOLD}`;
    ctx.fillStyle = '#a2a2ab';
    drawTracked(ctx, stat.label, stat.iconX + 46, statY - 10, 3);
    ctx.font = `38px ${DISPLAY}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(stat.value, stat.iconX + 45, statY + 34);
  }

  drawThemeFrame(ctx, W, H, accent);

  // Theme signature in the corner so the card is identifiable.
  ctx.font = `15px ${BOLD}`;
  ctx.fillStyle = accent;
  const mark = String(theme?.name || 'RANK CARD').toUpperCase();
  drawTracked(ctx, mark, W - 96 - ctx.measureText(mark).width, 738, 3);

  return canvas.encode('png');
}
