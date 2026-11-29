/**
 * Small performance helpers for the dashboard.
 *
 * The dashboard renders server-side HTML on every request, so the cheap wins
 * are: compress the response, never call Discord twice for the same
 * permission check, and do not recount large tables on every page view.
 */
import zlib from 'node:zlib';

const COMPRESSIBLE = /^(?:text\/|application\/(?:json|javascript|xml|manifest\+json)|image\/svg\+xml)/i;

/**
 * Gzip text responses when the client asks for it.
 *
 * Express has no compression by default, and the rendered pages carry the whole
 * stylesheet inline, so a 60 KB page becomes ~8 KB on the wire. Installed after
 * the CSRF form-injection wrapper so the body is compressed last.
 */
export function compressionMiddleware({ threshold = 1024 } = {}) {
  return (req, res, next) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (req.method === 'HEAD' || !/\bgzip\b/.test(accept)) {
      next();
      return;
    }
    const send = res.send.bind(res);
    res.send = (body) => {
      const isText = typeof body === 'string' || Buffer.isBuffer(body);
      if (!isText) return send(body);
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
      if (buffer.length < threshold) return send(body);
      if (res.getHeader('Content-Encoding')) return send(body);
      if (!COMPRESSIBLE.test(String(res.getHeader('Content-Type') || ''))) return send(body);
      zlib.gzip(buffer, { level: 6 }, (error, zipped) => {
        if (error) {
          send(body);
          return;
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        send(zipped);
      });
      return res;
    };
    next();
  };
}

/** Caches a synchronous function's result for `ttlMs`, keyed on its arguments. */
export function memoizeTtl(fn, ttlMs, maxEntries = 200) {
  const cache = new Map();
  const memoized = (...args) => {
    const key = args.length ? args.map(String).join('\u0000') : 'default';
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.until > now) return hit.value;
    const value = fn(...args);
    if (cache.size >= maxEntries) {
      for (const [entryKey, entry] of cache) if (entry.until <= now) cache.delete(entryKey);
      if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
    }
    cache.set(key, { value, until: now + ttlMs });
    return value;
  };
  // Wiping data must not leave stale counts on screen for the rest of the TTL.
  memoized.clear = () => cache.clear();
  return memoized;
}
