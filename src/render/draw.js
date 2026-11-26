import fs from 'node:fs';
import path from 'node:path';
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';

const log = logger.child('render');

const fontDir = path.join(config.root, 'assets', 'fonts');
let registered = false;
const families = { display: 'sans-serif', body: 'sans-serif', bodyBold: 'sans-serif' };

function tryRegister(file, family, alias) {
  const full = path.join(fontDir, file);
  if (!fs.existsSync(full)) return null;
  try {
    GlobalFonts.registerFromPath(full, alias);
    return alias;
  } catch (error) {
    log.warn(`could not register font ${file}: ${error.message}`);
    return null;
  }
}

export function ensureFonts() {
  if (registered) return families;
  registered = true;

  const anton = tryRegister('Anton-Regular.ttf', 'Anton', 'SyntaxDisplay');
  if (anton) families.display = 'SyntaxDisplay';

  const lato = tryRegister('Lato-Regular.ttf', 'Lato', 'SyntaxBody');
  if (lato) families.body = 'SyntaxBody';

  const latoBold = tryRegister('Lato-Bold.ttf', 'Lato', 'SyntaxBodyBold');
  if (latoBold) {
    families.bodyBold = 'SyntaxBodyBold';
  } else if (lato) {
    families.bodyBold = families.body;
  }

  // Last resort: whatever the host has installed.
  if (families.body === 'sans-serif') {
    const available = GlobalFonts.families.map((f) => f.family);
    const preferred = ['DejaVu Sans', 'Liberation Sans', 'Arial', 'Helvetica', 'Noto Sans'];
    const found = preferred.find((name) => available.some((a) => a.toLowerCase() === name.toLowerCase()));
    if (found) {
      families.body = found;
      families.bodyBold = found;
    }
    if (families.display === 'sans-serif') families.display = families.body;
  }

  log.debug('font families', families);
  return families;
}

export const FONTS = new Proxy(families, { get: (target, prop) => (ensureFonts(), target[prop]) });

export function makeCanvas(width, height) {
  ensureFonts();
  const canvas = createCanvas(Math.round(width), Math.round(height));
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  return { canvas, ctx };
}

export async function encode(canvas) {
  return canvas.encode('png');
}

/** Download an image (Discord CDN) with a strict size limit. */
export async function fetchImage(url, { maxBytes = 8 * 1024 * 1024 } = {}) {
  if (!url) throw new Error('no image url');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`image fetch failed: HTTP ${response.status}`);
    const type = response.headers.get('content-type') || '';
    if (type && !/image\/(png|jpe?g|webp|gif)/i.test(type)) throw new Error(`unsupported image type ${type}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error('image too large');
    return loadImage(buffer);
  } finally {
    clearTimeout(timeout);
  }
}

/** Decode an already-downloaded image (local cache) without hitting the network. */
export async function loadImageFromBuffer(buffer, fallback = null) {
  if (!buffer || !buffer.length) return fallback;
  try {
    return await loadImage(buffer);
  } catch (error) {
    log.warn('cached image could not be decoded', error.message);
    return fallback;
  }
}

export async function loadImageSafe(url, fallback = null) {
  try {
    return await fetchImage(url);
  } catch (error) {
    log.warn('image load failed', error.message);
    return fallback;
  }
}

export function fitImage(img, maxWidth, maxHeight) {
  const scale = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  return { width: Math.round(img.width * scale), height: Math.round(img.height * scale), scale };
}

export function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export function drawContain(ctx, img, x, y, w, h) {
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export function roundRect(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function clipCircle(ctx, cx, cy, radius) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
}

export function wrapLines(ctx, text, maxWidth) {
  const paragraphs = String(text).split('\n');
  const lines = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Shrink font until the text fits the given box; returns {fontSize, lines}. */
export function fitText(ctx, text, { family, weight = '400', maxWidth, maxHeight, maxSize = 90, minSize = 14, lineHeight = 1.15 }) {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px "${family}"`;
    const lines = wrapLines(ctx, text, maxWidth);
    const totalHeight = lines.length * size * lineHeight;
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width), 0);
    if (totalHeight <= maxHeight && widest <= maxWidth) return { fontSize: size, lines };
    size -= 2;
  }
  ctx.font = `${weight} ${minSize}px "${family}"`;
  return { fontSize: minSize, lines: wrapLines(ctx, text, maxWidth) };
}

export function drawLines(ctx, lines, { x, y, size, lineHeight = 1.15, align = 'center', font, fill = '#fff', stroke = null, strokeWidth = 0, shadow = null }) {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  if (shadow) {
    ctx.shadowColor = shadow.color || 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = shadow.blur || 12;
    ctx.shadowOffsetY = shadow.y || 4;
  }
  lines.forEach((line, index) => {
    const ly = y + index * size * lineHeight;
    if (stroke) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokeWidth || Math.max(2, size * 0.12);
      ctx.strokeText(line, x, ly);
    }
    ctx.fillStyle = fill;
    ctx.fillText(line, x, ly);
  });
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

export function verticalGradient(ctx, x, y, w, h, from, to) {
  const gradient = ctx.createLinearGradient(x, y, x, y + h);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);
}

/** Deterministic pastel color from a string, used for fallback art. */
export function colorFromString(value) {
  let hash = 0;
  for (const char of String(value)) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return `hsl(${hash}, 55%, 42%)`;
}
