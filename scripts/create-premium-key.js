#!/usr/bin/env node
/**
 * Mint a premium activation key.
 *   npm run premium-key -- --days 30 --note "community event"
 */
import crypto from 'node:crypto';
import { openDatabase, closeDatabase } from '../src/lib/db.js';
import { createPremiumKey } from '../src/lib/store.js';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

openDatabase();
const days = Number.parseInt(arg('days', '30'), 10);
const note = arg('note', null);
if (!Number.isFinite(days) || days < 1 || days > 3650) {
  console.error('--days must be between 1 and 3650');
  process.exit(1);
}

const key = `SB-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
createPremiumKey({ key, days, note });
closeDatabase();

console.log(`Premium key created (${days} days): ${key}`);
console.log('Redeem it in Discord with /premium redeem key:<key> or on the dashboard premium page.');
