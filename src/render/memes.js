/**
 * Meme / comic / poster renderers.
 * Everything is drawn from scratch with vector primitives, so the bot ships
 * without any third-party image assets.
 */

import { FONTS, clipCircle, drawContain, drawCover, drawLines, encode, fitText, makeCanvas, roundRect, verticalGradient, wrapLines, colorFromString } from './draw.js';
import { plainText, truncate } from '../lib/filters.js';

const WATERMARK = 'syntaxbot';

const PALETTES = [
  ['#141e30', '#243b55'],
  ['#2b1055', '#7597de'],
  ['#0f2027', '#2c5364'],
  ['#42275a', '#734b6d'],
  ['#1f1c2c', '#928dab'],
  ['#16222a', '#3a6073'],
];

function hashOf(value) {
  let hash = 0;
  for (const char of String(value || '')) hash = (hash * 33 + char.charCodeAt(0)) % 997;
  return hash;
}

function fallbackBackground(ctx, width, height, seed) {
  const palette = PALETTES[hashOf(seed) % PALETTES.length];
  verticalGradient(ctx, 0, 0, width, height, palette[0], palette[1]);
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 40; i += 1) {
    const x = (hashOf(`${seed}-${i}`) * 37) % width;
    const y = (hashOf(`${seed}-y-${i}`) * 53) % height;
    ctx.beginPath();
    ctx.arc(x, y, 2 + (i % 4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function watermark(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.font = `500 18px "${FONTS.body}"`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`@${WATERMARK}`, width - 14, height - 10);
  ctx.restore();
}

/* ------------------------------------------------------------------ *
 * Impact-style memes
 * ------------------------------------------------------------------ */

export async function renderImpact({ image, top = '', bottom = '', seed = 'impact' }) {
  const baseW = image ? Math.min(1000, Math.max(600, image.width)) : 900;
  const ratio = image ? image.height / image.width : 1;
  const baseH = Math.max(500, Math.min(1200, Math.round(baseW * ratio)));
  const { canvas, ctx } = makeCanvas(baseW, baseH);

  if (image) drawCover(ctx, image, 0, 0, baseW, baseH);
  else fallbackBackground(ctx, baseW, baseH, seed);

  const band = Math.round(baseH * 0.09);
  if (top) {
    const fitted = fitText(ctx, top.toUpperCase(), {
      family: FONTS.display,
      maxWidth: baseW * 0.92,
      maxHeight: baseH * 0.34,
      maxSize: Math.round(baseW * 0.11),
      minSize: 22,
    });
    drawLines(ctx, fitted.lines, {
      x: baseW / 2,
      y: Math.max(12, band - fitted.fontSize * 0.2),
      size: fitted.fontSize,
      font: `${fitted.fontSize}px "${FONTS.display}"`,
      fill: '#ffffff',
      stroke: '#000000',
      strokeWidth: Math.max(4, fitted.fontSize * 0.13),
    });
  }

  if (bottom) {
    const fitted = fitText(ctx, bottom.toUpperCase(), {
      family: FONTS.display,
      maxWidth: baseW * 0.92,
      maxHeight: baseH * 0.34,
      maxSize: Math.round(baseW * 0.11),
      minSize: 22,
    });
    const blockHeight = fitted.lines.length * fitted.fontSize * 1.15;
    drawLines(ctx, fitted.lines, {
      x: baseW / 2,
      y: baseH - blockHeight - Math.max(16, band * 0.6),
      size: fitted.fontSize,
      font: `${fitted.fontSize}px "${FONTS.display}"`,
      fill: '#ffffff',
      stroke: '#000000',
      strokeWidth: Math.max(4, fitted.fontSize * 0.13),
    });
  }

  watermark(ctx, baseW, baseH);
  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * "bruh" reaction memes (avatar or uploaded image)
 * ------------------------------------------------------------------ */

export async function renderBruh({ image, caption = 'bruh', author = '' }) {
  const size = 800;
  const capHeight = 200;
  const { canvas, ctx } = makeCanvas(size, size + capHeight);
  ctx.fillStyle = '#111214';
  ctx.fillRect(0, 0, size, size + capHeight);

  if (image) drawContain(ctx, image, 20, 20, size - 40, size - 40);
  else fallbackBackground(ctx, size, size, 'bruh');

  // subtle vignette
  const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size * 0.8);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const fitted = fitText(ctx, plainText(caption).toUpperCase() || 'BRUH', {
    family: FONTS.display,
    maxWidth: size - 80,
    maxHeight: capHeight - 70,
    maxSize: 96,
    minSize: 28,
  });
  const blockHeight = fitted.lines.length * fitted.fontSize * 1.1;
  drawLines(ctx, fitted.lines, {
    x: size / 2,
    y: size + (capHeight - blockHeight) / 2 - 12,
    size: fitted.fontSize,
    lineHeight: 1.1,
    font: `${fitted.fontSize}px "${FONTS.display}"`,
    fill: '#ffffff',
  });

  if (author) {
    ctx.font = `500 26px "${FONTS.body}"`;
    ctx.fillStyle = '#9aa4b2';
    ctx.textAlign = 'center';
    ctx.fillText(truncate(author, 42), size / 2, size + capHeight - 46);
  }
  watermark(ctx, size, size + capHeight);
  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * Demotivational poster
 * ------------------------------------------------------------------ */

export async function renderDemotivator({ image, title = '', subtitle = '', seed = 'poster' }) {
  const width = 900;
  const padding = 50;
  const photoW = width - padding * 2;
  const photoH = Math.round(photoW * 0.72);
  const titleSize = 46;
  const textSection = 250;
  const height = padding + photoH + textSection;

  const { canvas, ctx } = makeCanvas(width, height);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(padding - 8, padding - 8, photoW + 16, photoH + 16);
  if (image) {
    drawCover(ctx, image, padding, padding, photoW, photoH);
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.rect(padding, padding, photoW, photoH);
    ctx.clip();
    fallbackBackground(ctx, width, height, seed);
    ctx.restore();
  }
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  ctx.strokeRect(padding + 3, padding + 3, photoW - 6, photoH - 6);

  const titleTop = padding + photoH + 48;
  const fittedTitle = fitText(ctx, title.toUpperCase(), {
    family: FONTS.display,
    maxWidth: width - 100,
    maxHeight: 70,
    maxSize: titleSize,
    minSize: 20,
  });
  drawLines(ctx, fittedTitle.lines.slice(0, 2), {
    x: width / 2,
    y: titleTop,
    size: fittedTitle.fontSize,
    font: `${fittedTitle.fontSize}px "${FONTS.display}"`,
    fill: '#ffffff',
  });

  if (subtitle) {
    ctx.font = `400 26px "${FONTS.body}"`;
    const lines = wrapLines(ctx, plainText(subtitle), width - 140).slice(0, 4);
    drawLines(ctx, lines, {
      x: width / 2,
      y: titleTop + fittedTitle.fontSize + 18,
      size: 26,
      lineHeight: 1.3,
      font: `400 26px "${FONTS.body}"`,
      fill: '#d7d7d7',
    });
  }

  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * Quote card ("jacque")
 * ------------------------------------------------------------------ */

export async function renderQuote({ image, quote, author = '', seed = 'quote' }) {
  const size = 1080;
  const { canvas, ctx } = makeCanvas(size, size);

  if (image) {
    drawCover(ctx, image, 0, 0, size, size);
    ctx.fillStyle = 'rgba(8,10,14,0.62)';
    ctx.fillRect(0, 0, size, size);
  } else {
    verticalGradient(ctx, 0, 0, size, size, '#101418', '#1c2530');
  }

  // thin frame
  ctx.strokeStyle = 'rgba(212,175,55,0.75)';
  ctx.lineWidth = 4;
  ctx.strokeRect(40, 40, size - 80, size - 80);
  ctx.strokeStyle = 'rgba(212,175,55,0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(54, 54, size - 108, size - 108);

  ctx.fillStyle = 'rgba(212,175,55,0.85)';
  ctx.font = `700 190px "${FONTS.display}"`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('“', 92, 92);

  const text = plainText(quote) || '…';
  const fitted = fitText(ctx, text, {
    family: FONTS.body,
    weight: '400',
    maxWidth: size - 220,
    maxHeight: size - 380,
    maxSize: 54,
    minSize: 24,
    lineHeight: 1.38,
  });
  const blockHeight = fitted.lines.length * fitted.fontSize * 1.38;
  drawLines(ctx, fitted.lines, {
    x: size / 2 - 10,
    y: (size - blockHeight) / 2 - 10,
    size: fitted.fontSize,
    lineHeight: 1.38,
    font: `italic 400 ${fitted.fontSize}px "${FONTS.body}"`,
    fill: '#f3f1ea',
    shadow: { color: 'rgba(0,0,0,0.55)', blur: 18, y: 6 },
  });

  if (author) {
    ctx.font = `700 30px "${FONTS.bodyBold}"`;
    ctx.fillStyle = '#d4af37';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`— ${truncate(author, 40)}`, size / 2, size - 165);
  }

  ctx.font = `500 20px "${FONTS.body}"`;
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.textAlign = 'right';
  ctx.fillText(`@${WATERMARK}`, size - 64, size - 66);

  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * "lobster" — decorative framed text
 * ------------------------------------------------------------------ */

function drawLobsterMark(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.05);
  // body
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.16, size * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  // claws
  ctx.beginPath();
  ctx.arc(-size * 0.3, -size * 0.28, size * 0.13, 0, Math.PI * 2);
  ctx.arc(size * 0.3, -size * 0.28, size * 0.13, 0, Math.PI * 2);
  ctx.stroke();
  // antennae
  ctx.beginPath();
  ctx.moveTo(-size * 0.05, -size * 0.3);
  ctx.quadraticCurveTo(-size * 0.4, -size * 0.66, -size * 0.5, -size * 0.5);
  ctx.moveTo(size * 0.05, -size * 0.3);
  ctx.quadraticCurveTo(size * 0.4, -size * 0.66, size * 0.5, -size * 0.5);
  ctx.stroke();
  // tail
  ctx.beginPath();
  ctx.moveTo(-size * 0.12, size * 0.3);
  ctx.lineTo(0, size * 0.5);
  ctx.lineTo(size * 0.12, size * 0.3);
  ctx.stroke();
  ctx.restore();
}

export async function renderLobster({ image, text, seed = 'lobster' }) {
  const size = 1000;
  const { canvas, ctx } = makeCanvas(size, size);
  if (image) {
    drawCover(ctx, image, 0, 0, size, size);
    const shade = ctx.createLinearGradient(0, size * 0.45, 0, size);
    shade.addColorStop(0, 'rgba(0,0,0,0.05)');
    shade.addColorStop(1, 'rgba(0,0,0,0.82)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, size, size);
  } else {
    verticalGradient(ctx, 0, 0, size, size, '#1a0f0a', '#3a1c12');
    ctx.save();
    ctx.globalAlpha = 0.07;
    drawLobsterMark(ctx, size / 2, size / 2, size * 2.2, '#f3c98b');
    ctx.restore();
  }

  // double gold frame + corner flourishes
  ctx.strokeStyle = 'rgba(240,199,117,0.9)';
  ctx.lineWidth = 5;
  ctx.strokeRect(34, 34, size - 68, size - 68);
  ctx.strokeStyle = 'rgba(240,199,117,0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(50, 50, size - 100, size - 100);

  const corners = [
    [50, 50, 1, 1],
    [size - 50, 50, -1, 1],
    [50, size - 50, 1, -1],
    [size - 50, size - 50, -1, -1],
  ];
  ctx.strokeStyle = 'rgba(240,199,117,0.85)';
  ctx.lineWidth = 3;
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * 44);
    ctx.quadraticCurveTo(cx, cy, cx + sx * 44, cy);
    ctx.stroke();
  }

  const fitted = fitText(ctx, plainText(text || 'fancy that') , {
    family: FONTS.display,
    maxWidth: size - 200,
    maxHeight: size * 0.45,
    maxSize: 96,
    minSize: 26,
  });
  const blockHeight = fitted.lines.length * fitted.fontSize * 1.18;
  drawLines(ctx, fitted.lines.map((l) => l.toUpperCase()), {
    x: size / 2,
    y: (size - blockHeight) / 2 - 20,
    size: fitted.fontSize,
    font: `${fitted.fontSize}px "${FONTS.display}"`,
    fill: '#f8e3b0',
    stroke: 'rgba(60,25,10,0.85)',
    strokeWidth: Math.max(3, fitted.fontSize * 0.09),
  });

  ctx.fillStyle = 'rgba(240,199,117,0.75)';
  ctx.font = `italic 400 24px "${FONTS.body}"`;
  ctx.textAlign = 'center';
  ctx.fillText('bon appétit', size / 2, size - 96);
  drawLobsterMark(ctx, size / 2, size - 175, 54, 'rgba(240,199,117,0.8)');

  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * Drawn reaction faces for rage panels
 * ------------------------------------------------------------------ */

export function drawFace(ctx, kind, cx, cy, radius) {
  const r = radius;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(3, r * 0.055);
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineCap = 'round';

  const faceColor = kind === 'rage' ? '#f04a3c' : kind === 'cringe' ? '#f4e7c3' : '#ffd93b';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = faceColor;
  ctx.fill();
  ctx.stroke();

  const eyeY = -r * 0.22;
  const eyeX = r * 0.34;

  const eyes = {
    rage: 'angry',
    lol: 'x',
    wow: 'wide',
    cringe: 'squint',
    based: 'shades',
    shock: 'wide',
  }[kind] || 'dots';

  if (eyes === 'angry') {
    ctx.beginPath();
    ctx.moveTo(-eyeX - r * 0.16, eyeY - r * 0.18);
    ctx.lineTo(-eyeX + r * 0.14, eyeY - r * 0.02);
    ctx.moveTo(eyeX + r * 0.16, eyeY - r * 0.18);
    ctx.lineTo(eyeX - r * 0.14, eyeY - r * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(-eyeX, eyeY + r * 0.06, r * 0.09, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY + r * 0.06, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else if (eyes === 'x') {
    const s = r * 0.12;
    ctx.beginPath();
    for (const ex of [-eyeX, eyeX]) {
      ctx.moveTo(ex - s, eyeY - s);
      ctx.lineTo(ex + s, eyeY + s);
      ctx.moveTo(ex + s, eyeY - s);
      ctx.lineTo(ex - s, eyeY + s);
    }
    ctx.stroke();
  } else if (eyes === 'wide') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-eyeX, eyeY, r * 0.19, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY, r * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(-eyeX, eyeY, r * 0.08, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (eyes === 'squint') {
    ctx.beginPath();
    ctx.moveTo(-eyeX - r * 0.14, eyeY);
    ctx.lineTo(-eyeX + r * 0.14, eyeY);
    ctx.moveTo(eyeX - r * 0.14, eyeY);
    ctx.lineTo(eyeX + r * 0.14, eyeY);
    ctx.stroke();
  } else if (eyes === 'shades') {
    ctx.fillStyle = '#1a1a1a';
    ctx.strokeStyle = '#1a1a1a';
    for (const ex of [-eyeX, eyeX]) {
      roundRect(ctx, ex - r * 0.26, eyeY - r * 0.14, r * 0.52, r * 0.28, r * 0.1);
      ctx.fill();
    }
    ctx.lineWidth = Math.max(3, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(-eyeX + r * 0.26, eyeY);
    ctx.lineTo(eyeX - r * 0.26, eyeY);
    ctx.stroke();
    // temple arms
    ctx.beginPath();
    ctx.moveTo(-eyeX - r * 0.26, eyeY - r * 0.02);
    ctx.lineTo(-r * 0.86, eyeY - r * 0.12);
    ctx.moveTo(eyeX + r * 0.26, eyeY - r * 0.02);
    ctx.lineTo(r * 0.86, eyeY - r * 0.12);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(-eyeX, eyeY, r * 0.08, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  // mouth
  const mouthY = r * 0.3;
  if (kind === 'lol' || kind === 'based') {
    ctx.beginPath();
    ctx.arc(0, mouthY - r * 0.05, r * 0.34, 0.15, Math.PI - 0.15);
    ctx.fillStyle = '#5a1010';
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'rage') {
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, -r * 0.32, mouthY - r * 0.04, r * 0.64, r * 0.2, r * 0.04);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    for (let i = -2; i <= 2; i += 1) {
      ctx.moveTo(i * r * 0.12, mouthY - r * 0.04);
      ctx.lineTo(i * r * 0.12, mouthY + r * 0.16);
    }
    ctx.lineWidth = Math.max(2, r * 0.02);
    ctx.stroke();
  } else if (kind === 'wow' || kind === 'shock') {
    ctx.beginPath();
    ctx.ellipse(0, mouthY + r * 0.06, r * 0.16, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3a1010';
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, mouthY + r * 0.12);
    ctx.quadraticCurveTo(0, mouthY - r * 0.16, r * 0.24, mouthY + r * 0.12);
    ctx.stroke();
  }

  ctx.restore();
}

const FACE_KINDS = ['rage', 'lol', 'wow', 'cringe', 'based', 'shock'];

/* ------------------------------------------------------------------ *
 * Rage comic
 * ------------------------------------------------------------------ */

export async function renderRage({ panels = [] }) {
  const list = panels.slice(0, 4);
  while (list.length < 2) list.push({ text: '', face: FACE_KINDS[list.length % FACE_KINDS.length] });

  const cols = list.length <= 1 ? 1 : 2;
  const rows = Math.ceil(list.length / cols);
  const cell = 460;
  const gap = 8;
  const width = cols * cell + gap * (cols + 1);
  const height = rows * cell + gap * (rows + 1);
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, 0, width, height);

  list.forEach((panel, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = gap + col * (cell + gap);
    const y = gap + row * (cell + gap);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, cell, cell);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, cell, cell);

    const caption = plainText(panel.text || '').toUpperCase();
    let faceTop = y + 16;
    if (caption) {
      const fitted = fitText(ctx, caption, {
        family: FONTS.display,
        maxWidth: cell - 36,
        maxHeight: 120,
        maxSize: 40,
        minSize: 16,
      });
      const lines = fitted.lines.slice(0, 3);
      drawLines(ctx, lines, {
        x: x + cell / 2,
        y: y + 14,
        size: fitted.fontSize,
        lineHeight: 1.1,
        font: `${fitted.fontSize}px "${FONTS.display}"`,
        fill: '#000000',
      });
      faceTop = y + 26 + lines.length * fitted.fontSize * 1.1;
    }

    const face = FACE_KINDS.includes(panel.face) ? panel.face : FACE_KINDS[index % FACE_KINDS.length];
    const available = y + cell - faceTop - 20;
    const radius = Math.max(40, Math.min((cell - 60) / 2, available / 2 - 6));
    drawFace(ctx, face, x + cell / 2, faceTop + available / 2, radius);
  });

  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * Multi-panel comic from a conversation
 * ------------------------------------------------------------------ */

function drawBubble(ctx, { x, y, width, height, text, tailX }) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 4;
  roundRect(ctx, x, y, width, height, 22);
  ctx.fill();
  ctx.stroke();
  // tail
  ctx.beginPath();
  ctx.moveTo(tailX - 18, y + height - 2);
  ctx.lineTo(tailX, y + height + 30);
  ctx.lineTo(tailX + 18, y + height - 2);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#111111';
  ctx.stroke();

  const fitted = fitText(ctx, plainText(text), {
    family: FONTS.body,
    weight: '500',
    maxWidth: width - 44,
    maxHeight: height - 40,
    maxSize: 36,
    minSize: 15,
  });
  drawLines(ctx, fitted.lines, {
    x: x + width / 2,
    y: y + (height - fitted.lines.length * fitted.fontSize * 1.2) / 2,
    size: fitted.fontSize,
    lineHeight: 1.2,
    font: `500 ${fitted.fontSize}px "${FONTS.body}"`,
    fill: '#121212',
  });
  ctx.restore();
}

export async function renderComic({ panels = [] }) {
  const list = panels.slice(0, 4);
  if (!list.length) list.push({ text: '…', author: 'nobody' });

  const width = 900;
  const panelH = 340;
  const height = list.length * panelH + 30;
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.fillStyle = '#f4f1e8';
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < list.length; i += 1) {
    const panel = list[i];
    const y = 15 + i * panelH;
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 5;
    ctx.strokeRect(15, y, width - 30, panelH - 16);

    // halftone corner decoration
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#111111';
    for (let d = 0; d < 46; d += 1) {
      ctx.beginPath();
      ctx.arc(width - 60 - (d % 7) * 12, y + 30 + Math.floor(d / 7) * 12, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const hasAvatar = Boolean(panel.avatar);
    const avatarCx = hasAvatar ? 120 : 0;

    if (hasAvatar) {
      ctx.save();
      clipCircle(ctx, 120, y + 110, 58);
      drawCover(ctx, panel.avatar, 62, y + 52, 116, 116);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(120, y + 110, 58, 0, Math.PI * 2);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.font = `700 22px "${FONTS.bodyBold}"`;
      ctx.fillStyle = '#111111';
      ctx.textAlign = 'center';
      ctx.fillText(truncate(plainText(panel.author || 'anon'), 16), 120, y + 190);
    }

    const bubbleX = hasAvatar ? 205 : 50;
    const bubbleW = width - bubbleX - 50;
    const bubbleH = panelH - 80;
    drawBubble(ctx, {
      x: bubbleX,
      y: y + 32,
      width: bubbleW,
      height: bubbleH,
      text: panel.text || '',
      tailX: bubbleX + 50,
    });
  }

  ctx.font = `700 20px "${FONTS.bodyBold}"`;
  ctx.fillStyle = '#8a8577';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`@${WATERMARK}`, width - 24, height - 8);

  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * Emoji tile image (premium)
 * ------------------------------------------------------------------ */

const EMOJI_FACES = ['lol', 'wow', 'based', 'rage', 'cringe', 'shock'];

export async function renderEmojiImage({ text, faces = 4 }) {
  const clean = plainText(text).slice(0, 40) || 'hello';
  const letters = [...clean];
  const cell = 104;
  const gap = 10;
  const perRow = Math.min(8, Math.max(3, Math.ceil(Math.sqrt(letters.length))));
  const rows = Math.ceil(letters.length / perRow);
  const faceRowHeight = 170;
  const width = perRow * cell + gap * (perRow + 1);
  const height = rows * (cell + gap) + gap + faceRowHeight;

  const { canvas, ctx } = makeCanvas(width, height);
  verticalGradient(ctx, 0, 0, width, height, '#111827', '#1f2937');

  letters.forEach((letter, index) => {
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    const x = gap + col * (cell + gap);
    const y = gap + row * (cell + gap);
    const hue = (index * 47 + letter.charCodeAt(0) * 3) % 360;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    roundRect(ctx, x, y, cell, cell, 22);
    const gradient = ctx.createLinearGradient(x, y, x + cell, y + cell);
    gradient.addColorStop(0, `hsl(${hue}, 78%, 58%)`);
    gradient.addColorStop(1, `hsl(${(hue + 40) % 360}, 72%, 44%)`);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();

    ctx.font = `700 ${Math.round(cell * 0.6)}px "${FONTS.bodyBold}"`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter === ' ' ? '·' : letter, x + cell / 2, y + cell / 2 + 4);
  });

  const faceBaseY = rows * (cell + gap) + gap;
  const count = Math.max(1, Math.min(6, faces));
  const usable = width - gap * 2;
  const spacing = usable / count;
  const radius = Math.max(24, Math.min(46, spacing / 2 - 6));
  for (let i = 0; i < count; i += 1) {
    drawFace(ctx, EMOJI_FACES[i % EMOJI_FACES.length], gap + spacing * (i + 0.5), faceBaseY + faceRowHeight / 2, radius);
  }

  return encode(canvas);
}

/* ------------------------------------------------------------------ *
 * Dispatcher used by automatic generation
 * ------------------------------------------------------------------ */

export async function renderByType(type, options) {
  switch (type) {
    case 'impact':
      return renderImpact(options);
    case 'bruh':
      return renderBruh(options);
    case 'demotivator':
      return renderDemotivator(options);
    case 'jacque':
      return renderQuote(options);
    case 'lobster':
      return renderLobster(options);
    case 'rage':
      return renderRage({ panels: options.panels });
    case 'comics':
      return renderComic({ panels: options.panels });
    case 'emoji':
      return renderEmojiImage(options);
    default:
      return null;
  }
}

export { colorFromString, FACE_KINDS };
