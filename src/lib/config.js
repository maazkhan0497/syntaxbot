import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function int(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function publicUrl() {
  const raw = (process.env.PUBLIC_URL || `http://localhost:${process.env.DASHBOARD_PORT || 3000}`).trim();
  return raw.replace(/\/+$/, '');
}

export const config = {
  root,
  token: process.env.DISCORD_TOKEN || '',
  clientId: process.env.DISCORD_CLIENT_ID || '',
  clientSecret: process.env.DISCORD_CLIENT_SECRET || '',
  devGuildId: process.env.DISCORD_DEV_GUILD_ID || '',
  publicUrl: publicUrl(),
  sessionSecret: process.env.SESSION_SECRET || 'insecure-development-secret-change-me',
  dashboard: {
    enabled: bool(process.env.DASHBOARD_ENABLED, true),
    port: int(process.env.DASHBOARD_PORT, 3000),
    host: process.env.DASHBOARD_HOST || '0.0.0.0',
    trustProxy: bool(process.env.TRUST_PROXY, false),
  },
  adminUserIds: (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
  databasePath: path.resolve(root, process.env.DATABASE_PATH || './data/syntaxbot.db'),
  logLevel: process.env.LOG_LEVEL || 'info',
  colors: {
    brand: 0x5865f2,
    success: 0x57f287,
    danger: 0xed4245,
    warn: 0xfee75c,
    muted: 0x2b2d31,
  },
};

export function assertConfig({ requireToken, requireOAuth }) {
  const missing = [];
  if (requireToken && !config.token) missing.push('DISCORD_TOKEN');
  if (requireToken && !config.clientId) missing.push('DISCORD_CLIENT_ID');
  if (requireOAuth && !config.clientSecret) missing.push('DISCORD_CLIENT_SECRET');
  if (requireOAuth && !config.clientId) missing.push('DISCORD_CLIENT_ID');
  if (requireOAuth && !config.publicUrl) missing.push('PUBLIC_URL');
  if (requireOAuth && config.sessionSecret === 'insecure-development-secret-change-me') {
    missing.push('SESSION_SECRET (set a long random value)');
  }
  if (missing.length) {
    throw new Error(
      `Missing required configuration: ${missing.join(', ')}. Copy .env.example to .env and fill it in.`,
    );
  }
}
