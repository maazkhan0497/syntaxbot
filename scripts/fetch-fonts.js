#!/usr/bin/env node
/**
 * Downloads the open-licensed fonts used by the image renderer into assets/fonts.
 * The bot works without them (it falls back to a bundled sans-serif via the
 * canvas library), but the meme output looks much better with them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'assets', 'fonts');
fs.mkdirSync(outDir, { recursive: true });

const FONTS = [
  {
    file: 'Anton-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/anton/Anton-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/anton/Anton-Regular.ttf',
    ],
  },
  {
    file: 'Lato-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/lato/Lato-Regular.ttf',
    ],
  },
  {
    file: 'Lato-Bold.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Bold.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/lato/Lato-Bold.ttf',
    ],
  },
];

async function download(urls, destination) {
  for (const url of urls) {
    try {
      const response = await fetch(url, { redirect: 'follow' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 20_000) throw new Error('suspiciously small file');
      fs.writeFileSync(destination, buffer);
      return buffer.length;
    } catch (error) {
      console.warn(`  ${url} -> ${error.message}`);
    }
  }
  return 0;
}

let failed = 0;
for (const font of FONTS) {
  const destination = path.join(outDir, font.file);
  if (fs.existsSync(destination) && fs.statSync(destination).size > 20_000) {
    console.log(`✓ ${font.file} already present`);
    continue;
  }
  const size = await download(font.urls, destination);
  if (size) console.log(`✓ ${font.file} (${Math.round(size / 1024)} KiB)`);
  else {
    console.error(`✗ could not download ${font.file}`);
    failed += 1;
  }
}

if (failed) {
  console.warn('\nSome fonts are missing. The renderer falls back to system fonts.');
  console.warn('Install fonts manually into assets/fonts (see README) or rerun this script.');
  process.exitCode = 0;
}
