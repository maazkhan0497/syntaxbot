#!/usr/bin/env node
/**
 * Renders the five built-in XP icons as 512×512 transparent PNGs.
 * Every icon uses the same canvas, glow treatment and silhouette size so the
 * set looks consistent in Discord embeds on desktop and mobile.
 *
 *   npm run generate:xp-icons
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'assets', 'xp');
const SIZE = 512;
const CENTER = SIZE / 2;

const rgba = (hex, alpha) => {
  const value = hex.replace('#', '');
  const n = parseInt(value.length === 3 ? value.split('').map((c) => c + c).join('') : value, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

function surface() {
  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { canvas, ctx };
}

/** Soft coloured halo behind the emblem, fading fully to transparent. */
function halo(ctx, color, strength = 0.4) {
  const gradient = ctx.createRadialGradient(CENTER, CENTER, 30, CENTER, CENTER, 245);
  gradient.addColorStop(0, rgba(color, strength));
  gradient.addColorStop(0.5, rgba(color, strength * 0.42));
  gradient.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 246, 0, Math.PI * 2);
  ctx.fill();
}

function glow(ctx, color, blur = 42) {
  ctx.shadowColor = rgba(color, 0.85);
  ctx.shadowBlur = blur;
}

function noGlow(ctx) {
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}

function starPath(ctx, cx, cy, outer, inner, points = 5, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / points;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function hexPath(ctx, cx, cy, radius, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = rotation + (i * Math.PI) / 3;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

/* ---------------------------------------------------------------- 1. Star */

function drawStar() {
  const { canvas, ctx } = surface();
  halo(ctx, '#ffcc33', 0.42);

  const gradient = ctx.createLinearGradient(150, 120, 360, 400);
  gradient.addColorStop(0, '#fffbe0');
  gradient.addColorStop(0.35, '#ffe066');
  gradient.addColorStop(0.7, '#ffb703');
  gradient.addColorStop(1, '#e07c00');

  glow(ctx, '#ffb703', 48);
  starPath(ctx, CENTER, CENTER + 6, 208, 84);
  ctx.fillStyle = gradient;
  ctx.fill();
  noGlow(ctx);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#a35a00';
  ctx.stroke();

  // Inner bevel that reads as a polished metal edge.
  starPath(ctx, CENTER, CENTER + 6, 186, 76);
  ctx.strokeStyle = rgba('#fff6bf', 0.85);
  ctx.lineWidth = 7;
  ctx.stroke();

  // Central sparkle.
  const sparkle = ctx.createRadialGradient(CENTER - 12, CENTER - 26, 4, CENTER, CENTER, 120);
  sparkle.addColorStop(0, rgba('#ffffff', 0.95));
  sparkle.addColorStop(1, rgba('#ffffff', 0));
  starPath(ctx, CENTER, CENTER + 6, 122, 50);
  ctx.fillStyle = sparkle;
  ctx.fill();

  // Four-point twinkle highlights.
  for (const [x, y, r] of [[110, 148, 26], [398, 330, 20], [150, 380, 15]]) {
    const twinkle = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
    twinkle.addColorStop(0, rgba('#ffffff', 0.9));
    twinkle.addColorStop(1, rgba('#ffffff', 0));
    ctx.fillStyle = twinkle;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas.encode('png');
}

/* ------------------------------------------------------------- 2. Crystal */

function drawCrystal() {
  const { canvas, ctx } = surface();
  halo(ctx, '#a855f7', 0.45);

  const body = [
    [256, 52],
    [372, 168],
    [372, 318],
    [256, 452],
    [140, 318],
    [140, 168],
  ];
  const gradient = ctx.createLinearGradient(256, 52, 256, 452);
  gradient.addColorStop(0, '#f6ecff');
  gradient.addColorStop(0.28, '#c084fc');
  gradient.addColorStop(0.62, '#9333ea');
  gradient.addColorStop(1, '#5b21b6');

  glow(ctx, '#a855f7', 52);
  polygon(ctx, body);
  ctx.fillStyle = gradient;
  ctx.fill();
  noGlow(ctx);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#3b0f7a';
  ctx.stroke();

  // Facets: each face gets its own light so the gem looks cut, not flat.
  const faces = [
    { points: [[256, 52], [372, 168], [256, 236], [140, 168]], fill: rgba('#ffffff', 0.4) },
    { points: [[256, 236], [372, 168], [372, 318], [256, 452]], fill: rgba('#4c1d95', 0.36) },
    { points: [[256, 236], [140, 168], [140, 318], [256, 452]], fill: rgba('#ffffff', 0.16) },
    { points: [[140, 318], [256, 452], [372, 318]], fill: rgba('#2e1065', 0.28) },
  ];
  for (const face of faces) {
    polygon(ctx, face.points);
    ctx.fillStyle = face.fill;
    ctx.fill();
  }

  ctx.strokeStyle = rgba('#f3e8ff', 0.7);
  ctx.lineWidth = 6;
  polygon(ctx, [[256, 52], [256, 452]]);
  ctx.stroke();
  polygon(ctx, [[140, 168], [256, 236], [372, 168]]);
  ctx.stroke();
  polygon(ctx, [[140, 318], [256, 452], [372, 318]]);
  ctx.stroke();

  // Specular streak along the top-left edge.
  const sheen = ctx.createLinearGradient(150, 90, 300, 330);
  sheen.addColorStop(0, rgba('#ffffff', 0.85));
  sheen.addColorStop(0.5, rgba('#ffffff', 0.12));
  sheen.addColorStop(1, rgba('#ffffff', 0));
  ctx.beginPath();
  ctx.moveTo(256, 60);
  ctx.lineTo(200, 170);
  ctx.lineTo(236, 300);
  ctx.lineTo(268, 170);
  ctx.closePath();
  ctx.fillStyle = sheen;
  ctx.fill();

  return canvas.encode('png');
}

/* -------------------------------------------------------------- 3. Energy */

function drawEnergy() {
  const { canvas, ctx } = surface();
  halo(ctx, '#ffd60a', 0.4);

  const bolt = [
    [318, 44],
    [170, 286],
    [246, 286],
    [196, 468],
    [350, 220],
    [272, 220],
  ];
  const gradient = ctx.createLinearGradient(190, 44, 320, 468);
  gradient.addColorStop(0, '#fffde7');
  gradient.addColorStop(0.3, '#ffe066');
  gradient.addColorStop(0.68, '#ffc300');
  gradient.addColorStop(1, '#e67700');

  glow(ctx, '#ffd60a', 54);
  polygon(ctx, bolt);
  ctx.fillStyle = gradient;
  ctx.fill();
  noGlow(ctx);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#8a4b00';
  ctx.stroke();

  // White-hot core.
  const core = bolt.map(([x, y]) => [CENTER + (x - CENTER) * 0.52, CENTER + (y - CENTER) * 0.86]);
  polygon(ctx, core);
  ctx.fillStyle = rgba('#ffffff', 0.72);
  ctx.fill();

  ctx.strokeStyle = rgba('#fffbe0', 0.9);
  ctx.lineWidth = 6;
  polygon(ctx, [
    [300, 82],
    [196, 264],
    [252, 264],
    [216, 404],
  ]);
  ctx.stroke();

  // Electric arcs flanking the bolt.
  ctx.strokeStyle = rgba('#ffe066', 0.75);
  ctx.lineWidth = 7;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(CENTER + dir * 176, 180);
    ctx.lineTo(CENTER + dir * 148, 236);
    ctx.lineTo(CENTER + dir * 178, 258);
    ctx.lineTo(CENTER + dir * 150, 320);
    ctx.stroke();
  }

  return canvas.encode('png');
}

/* ----------------------------------------------------------------- 4. Hex */

function drawHex() {
  const { canvas, ctx } = surface();
  halo(ctx, '#3b82f6', 0.44);

  const gradient = ctx.createLinearGradient(150, 90, 360, 430);
  gradient.addColorStop(0, '#e8f4ff');
  gradient.addColorStop(0.32, '#60a5fa');
  gradient.addColorStop(0.68, '#2563eb');
  gradient.addColorStop(1, '#1e3a8a');

  glow(ctx, '#3b82f6', 50);
  hexPath(ctx, CENTER, CENTER, 196);
  ctx.fillStyle = gradient;
  ctx.fill();
  noGlow(ctx);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#12275c';
  ctx.stroke();

  // Recessed inner hexagon.
  hexPath(ctx, CENTER, CENTER, 140);
  ctx.strokeStyle = rgba('#dbeafe', 0.9);
  ctx.lineWidth = 9;
  ctx.stroke();

  hexPath(ctx, CENTER, CENTER, 122);
  ctx.fillStyle = rgba('#0b1f4d', 0.28);
  ctx.fill();
  ctx.strokeStyle = rgba('#ffffff', 0.35);
  ctx.lineWidth = 4;
  ctx.stroke();

  // Glossy top bevel.
  const sheen = ctx.createLinearGradient(0, 78, 0, 250);
  sheen.addColorStop(0, rgba('#ffffff', 0.7));
  sheen.addColorStop(1, rgba('#ffffff', 0));
  ctx.beginPath();
  ctx.moveTo(148, 208);
  ctx.lineTo(256, 62);
  ctx.lineTo(364, 208);
  ctx.lineTo(256, 168);
  ctx.closePath();
  ctx.fillStyle = sheen;
  ctx.fill();

  // Core sigil.
  hexPath(ctx, CENTER, CENTER, 58);
  ctx.fillStyle = rgba('#bfdbfe', 0.9);
  ctx.fill();
  ctx.strokeStyle = rgba('#1e3a8a', 0.75);
  ctx.lineWidth = 5;
  ctx.stroke();

  return canvas.encode('png');
}

/* ----------------------------------------------------------------- 5. AOT */
/* Wings of Freedom: two swept wings with three tapered blades each, drawn
 * symmetrically from a central stem so the silhouette stays readable at 40px. */

function feather(ctx, x, y, angle, length, width) {
  const tipX = x + Math.cos(angle) * length;
  const tipY = y + Math.sin(angle) * length;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = Math.cos(angle + Math.PI / 2);
  const ny = Math.sin(angle + Math.PI / 2);
  // A gentle outward bow keeps the blades from reading as a flat fan.
  const bowX = nx * length * 0.07;
  const bowY = ny * length * 0.07;
  ctx.beginPath();
  ctx.moveTo(x + nx * width * 0.2, y + ny * width * 0.2);
  ctx.bezierCurveTo(
    x + dx * length * 0.32 + nx * width + bowX,
    y + dy * length * 0.32 + ny * width + bowY,
    x + dx * length * 0.72 + nx * width * 0.5 + bowX,
    y + dy * length * 0.72 + ny * width * 0.5 + bowY,
    tipX,
    tipY,
  );
  ctx.bezierCurveTo(
    x + dx * length * 0.66 + nx * width * 0.1 + bowX * 0.4,
    y + dy * length * 0.66 + ny * width * 0.1 + bowY * 0.4,
    x + dx * length * 0.3 - nx * width * 0.2,
    y + dy * length * 0.3 - ny * width * 0.2,
    x - nx * width * 0.05,
    y - ny * width * 0.05,
  );
  ctx.closePath();
}

function drawWings() {
  const { canvas, ctx } = surface();
  halo(ctx, '#a5d8ff', 0.35);

  const base = [CENTER, 356];
  const wings = [
    { angle: -1.34, length: 250, width: 34 },
    { angle: -0.98, length: 232, width: 32 },
    { angle: -0.62, length: 196, width: 30 },
  ];

  const paintWing = (dir) => {
    wings.forEach((wing, index) => {
      const angle = dir === 1 ? wing.angle : Math.PI - wing.angle;
      const gradient = ctx.createLinearGradient(
        base[0],
        base[1],
        base[0] + Math.cos(angle) * wing.length,
        base[1] + Math.sin(angle) * wing.length,
      );
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.45, '#e2e8f0');
      gradient.addColorStop(0.8, '#94a3b8');
      gradient.addColorStop(1, '#64748b');

      ctx.save();
      if (index === 0) glow(ctx, '#dbeafe', 34);
      feather(ctx, base[0], base[1], angle, wing.length, wing.width);
      ctx.fillStyle = gradient;
      ctx.fill();
      noGlow(ctx);
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#1e293b';
      ctx.stroke();

      feather(ctx, base[0], base[1] - 6, angle, wing.length * 0.82, wing.width * 0.52);
      ctx.strokeStyle = rgba('#ffffff', 0.75);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    });
  };

  paintWing(1);
  paintWing(-1);

  // Compact crest where both wings meet, plus a short tail band.
  const crest = ctx.createLinearGradient(0, 300, 0, 428);
  crest.addColorStop(0, '#ffffff');
  crest.addColorStop(0.55, '#dbeafe');
  crest.addColorStop(1, '#94a3b8');
  ctx.beginPath();
  ctx.moveTo(CENTER - 30, 344);
  ctx.quadraticCurveTo(CENTER, 316, CENTER + 30, 344);
  ctx.lineTo(CENTER + 22, 396);
  ctx.quadraticCurveTo(CENTER, 424, CENTER - 22, 396);
  ctx.closePath();
  ctx.fillStyle = crest;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  // Shield core.
  ctx.beginPath();
  ctx.arc(CENTER, 350, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(CENTER - 4, 345, 7, 0, Math.PI * 2);
  ctx.fillStyle = rgba('#ffffff', 0.85);
  ctx.fill();

  return canvas.encode('png');
}

/* --------------------------------------------------------------- Rendering */

const icons = {
  star: drawStar,
  crystal: drawCrystal,
  energy: drawEnergy,
  hex: drawHex,
  aot: drawWings,
};

fs.mkdirSync(outDir, { recursive: true });
for (const [name, draw] of Object.entries(icons)) {
  const filename = path.join(outDir, `${name}.png`);
  fs.writeFileSync(filename, await draw());
  console.log(`rendered ${path.relative(root, filename)}`);
}
console.log(`Rendered ${Object.keys(icons).length} XP icons at ${SIZE}×${SIZE} with transparent backgrounds.`);
