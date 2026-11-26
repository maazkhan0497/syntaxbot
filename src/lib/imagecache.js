/**
 * Disk cache for images collected from channels.
 *
 * Discord CDN attachment links are signed and expire, so a URL stored in the
 * database is not durable meme material on its own. Whenever an image is
 * collected (or first used) the bytes are copied into `data/images/` and the
 * file name is stored next to the URL. Memes then load the local copy and keep
 * working after the original link dies; a dead link is dropped instead of being
 * retried forever.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { logger } from './logger.js';
import { setImageLocalPath } from './store.js';

const log = logger.child('images');

const MAX_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_CONCURRENT = 2;
const MAX_QUEUE = 200;
const KNOWN_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
// Statuses that will not start working again on retry (expired signature,
// deleted message, wrong permissions). Network errors and timeouts are not
// included: those are temporary and the row should survive them.
const PERMANENT_STATUS = new Set([400, 401, 403, 404, 410, 415]);

const queue = [];
const queued = new Set();
let active = 0;

export function imageCacheDir() {
  return config.imageCachePath;
}

/** Stable, filesystem-safe file name for one guild's copy of an image URL. */
export function cachedFileName(guildId, url) {
  const hash = crypto.createHash('sha256').update(`${guildId}\u0000${url}`).digest('hex').slice(0, 40);
  let ext = '';
  try {
    ext = path.extname(new URL(url).pathname).toLowerCase();
  } catch {
    ext = '';
  }
  if (!KNOWN_EXT.has(ext)) ext = '.img';
  return `${hash}${ext}`;
}

/** Resolve a stored cache name, rejecting anything that escapes the cache dir. */
function cachePathFor(name) {
  if (!name || typeof name !== 'string') return null;
  if (path.basename(name) !== name) return null;
  return path.join(imageCacheDir(), name);
}

export async function readCachedImage(name) {
  const target = cachePathFor(name);
  if (!target) return null;
  try {
    return await fs.readFile(target);
  } catch {
    return null;
  }
}

export async function deleteCachedImage(name) {
  const target = cachePathFor(name);
  if (!target) return false;
  try {
    await fs.rm(target, { force: true });
    return true;
  } catch {
    return false;
  }
}

export function deleteCachedImages(names) {
  for (const name of names || []) void deleteCachedImage(name);
}

/**
 * Download an image into the cache.
 * @returns {Promise<{name: string} | {error: string, permanent: boolean}>}
 */
export async function downloadToCache(guildId, url) {
  if (!url) return { error: 'missing url', permanent: true };
  const name = cachedFileName(guildId, url);
  const target = cachePathFor(name);
  try {
    const stat = await fs.stat(target);
    if (stat.size > 0) return { name };
  } catch {
    // not cached yet
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let tmp = null;
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      return { error: `HTTP ${response.status}`, permanent: PERMANENT_STATUS.has(response.status) };
    }
    const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (contentType && !contentType.startsWith('image/')) {
      return { error: `not an image (${contentType})`, permanent: true };
    }
    const declared = Number.parseInt(response.headers.get('content-length') || '', 10);
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      return { error: 'image too large', permanent: true };
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length) return { error: 'empty response', permanent: true };
    if (buffer.length > MAX_BYTES) return { error: 'image too large', permanent: true };

    await fs.mkdir(imageCacheDir(), { recursive: true });
    tmp = path.join(imageCacheDir(), `.${name}.${process.pid}.${Date.now()}.tmp`);
    await fs.writeFile(tmp, buffer);
    await fs.rename(tmp, target);
    return { name };
  } catch (error) {
    if (tmp) await fs.rm(tmp, { force: true }).catch(() => {});
    return { error: error.message, permanent: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Download and remember the cache file on the image row. */
export async function ensureCached(guildId, url) {
  const result = await downloadToCache(guildId, url);
  if (!result.name) return result;
  try {
    const updated = setImageLocalPath(guildId, url, result.name);
    if (!updated) {
      // The row was wiped while the download was running.
      await deleteCachedImage(result.name);
      return { error: 'image row removed', permanent: true };
    }
  } catch (error) {
    log.warn(`could not store cache path: ${error.message}`);
  }
  return result;
}

/** Queue a background download so learning never waits on the CDN. */
export function cacheImageSoon(guildId, url) {
  if (!url) return;
  const key = `${guildId}\u0000${url}`;
  // Collecting the same history twice must not queue duplicate downloads.
  if (queued.has(key) || queue.length >= MAX_QUEUE) return;
  queued.add(key);
  queue.push({ guildId, url, key });
  pump();
}

function pump() {
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    active += 1;
    ensureCached(job.guildId, job.url)
      .catch((error) => log.warn(`could not cache image: ${error.message}`))
      .finally(() => {
        queued.delete(job.key);
        active -= 1;
        pump();
      });
  }
}
