/**
 * Reusable giveaway templates. A template stores the setup that usually stays
 * the same between giveaways (duration, winners, requirements, code, image) so
 * `/giveaway create` only has to ask for the channel and prize.
 */
import { getDb } from './db.js';

const nowSec = () => Math.floor(Date.now() / 1000);

export function listTemplates(guildId) {
  return getDb()
    .prepare('SELECT * FROM giveaway_templates WHERE guild_id=? ORDER BY is_default DESC, name')
    .all(guildId);
}

export function findTemplate(guildId, name) {
  return getDb()
    .prepare('SELECT * FROM giveaway_templates WHERE guild_id=? AND name=? COLLATE NOCASE')
    .get(guildId, String(name || '').trim()) || null;
}

export function defaultTemplate(guildId) {
  return getDb()
    .prepare('SELECT * FROM giveaway_templates WHERE guild_id=? AND is_default=1 ORDER BY id LIMIT 1')
    .get(guildId) || null;
}

export function createTemplate(row) {
  getDb()
    .prepare(`INSERT INTO giveaway_templates
      (guild_id, name, prize, winners, duration_seconds, required_role_id, required_level,
       prize_code, image_url, is_default, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      ON CONFLICT(guild_id, name) DO UPDATE SET
        prize=excluded.prize, winners=excluded.winners,
        duration_seconds=excluded.duration_seconds,
        required_role_id=excluded.required_role_id,
        required_level=excluded.required_level, prize_code=excluded.prize_code,
        image_url=excluded.image_url`)
    .run(
      row.guildId,
      row.name,
      row.prize || null,
      row.winners,
      row.durationSeconds,
      row.requiredRoleId || null,
      row.requiredLevel || 0,
      row.prizeCode || null,
      row.imageUrl || null,
      row.createdBy || null,
      nowSec(),
    );
  return findTemplate(row.guildId, row.name);
}

export function setDefaultTemplate(guildId, name) {
  const template = findTemplate(guildId, name);
  if (!template) return null;
  const db = getDb();
  db.prepare('UPDATE giveaway_templates SET is_default=0 WHERE guild_id=?').run(guildId);
  db.prepare('UPDATE giveaway_templates SET is_default=1 WHERE guild_id=? AND id=?').run(guildId, template.id);
  return findTemplate(guildId, template.name);
}

export function deleteTemplate(guildId, name) {
  const info = getDb()
    .prepare('DELETE FROM giveaway_templates WHERE guild_id=? AND name=? COLLATE NOCASE')
    .run(guildId, String(name || '').trim());
  return info.changes > 0;
}

/** Copy a template's setup into a new name, without changing the original. */
export function duplicateTemplate(guildId, name, newName, createdBy) {
  const source = findTemplate(guildId, name);
  if (!source) return null;
  if (findTemplate(guildId, newName)) return { exists: true };
  return createTemplate({
    guildId,
    name: newName,
    prize: source.prize,
    winners: source.winners,
    durationSeconds: source.duration_seconds,
    requiredRoleId: source.required_role_id,
    requiredLevel: source.required_level,
    prizeCode: source.prize_code,
    imageUrl: source.image_url,
    createdBy,
  });
}
