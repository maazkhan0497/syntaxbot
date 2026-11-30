import session from 'express-session';
import { getDb } from '../lib/db.js';

/** express-session store backed by the bot's SQLite database. */
export class SqliteSessionStore extends session.Store {
  constructor() {
    super();
    this.cleanup = setInterval(() => this.prune(), 15 * 60 * 1000);
    this.cleanup.unref?.();
  }

  get(sid, callback) {
    try {
      const row = getDb().prepare('SELECT sess, expire FROM sessions WHERE sid = ?').get(sid);
      if (!row || row.expire < Date.now()) {
        callback(null, null);
        return;
      }
      callback(null, JSON.parse(row.sess));
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback) {
    try {
      const expire = value?.cookie?.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + 7 * 24 * 60 * 60 * 1000;
      getDb()
        .prepare(
          `INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)
           ON CONFLICT (sid) DO UPDATE SET sess = excluded.sess, expire = excluded.expire`,
        )
        .run(sid, JSON.stringify(value), expire);
      callback?.(null);
    } catch (error) {
      callback?.(error);
    }
  }

  touch(sid, value, callback) {
    try {
      const expire = value?.cookie?.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + 7 * 24 * 60 * 60 * 1000;
      // rolling sessions call touch on every request. Writing the row each
      // time serialises every page load on SQLite, so persist the new expiry
      // at most once an hour per session; the cookie still slides immediately.
      const row = getDb().prepare('SELECT expire FROM sessions WHERE sid = ?').get(sid);
      if (row && expire >= row.expire && expire - row.expire < 60 * 60 * 1000) {
        callback?.(null);
        return;
      }
      getDb().prepare('UPDATE sessions SET expire = ? WHERE sid = ?').run(expire, sid);
      callback?.(null);
    } catch (error) {
      callback?.(error);
    }
  }

  destroy(sid, callback) {
    try {
      getDb().prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      callback?.(null);
    } catch (error) {
      callback?.(error);
    }
  }

  prune() {
    try {
      getDb().prepare('DELETE FROM sessions WHERE expire < ?').run(Date.now());
    } catch {
      /* database may be closing */
    }
  }
}
