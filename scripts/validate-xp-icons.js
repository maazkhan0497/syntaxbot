#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const names = ['star', 'crystal', 'energy', 'hex', 'aot'];
const seen = new Set();
let dimensions = null;

for (const name of names) {
  const filename = path.join(root, 'assets', 'xp', `${name}.png`);
  if (!fs.existsSync(filename)) throw new Error(`Missing XP icon: ${filename}`);
  const bytes = fs.readFileSync(filename);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (seen.has(digest)) throw new Error(`XP icon ${name} duplicates another icon`);
  seen.add(digest);
  const image = await loadImage(bytes);
  if (image.width < 512 || image.height < 512) throw new Error(`${name} is smaller than 512×512`);
  if (dimensions && (dimensions.width !== image.width || dimensions.height !== image.height)) {
    throw new Error(`${name} dimensions differ from the other XP icons`);
  }
  dimensions = { width: image.width, height: image.height };
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
  let transparent = 0;
  let visible = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 250) transparent += 1;
    if (pixels[i] > 5) visible += 1;
  }
  if (transparent < image.width * image.height * 0.01) throw new Error(`${name} does not have a meaningful transparent background`);
  if (visible < image.width * image.height * 0.02) throw new Error(`${name} appears blank`);
  console.log(`✓ ${name}: ${image.width}×${image.height} transparent PNG (${Math.round(transparent / (image.width * image.height) * 100)}% transparent)`);
}
console.log(`Validated ${names.length} distinct XP icon assets.`);
