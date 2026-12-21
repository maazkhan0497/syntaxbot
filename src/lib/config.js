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

// Managed hosts (Render, Railway, Fly) assign the HTTP port through PORT.
function dashboardPort() {
  return int(process.env.DASHBOARD_PORT || process.env.PORT, 3000);
}

function publicUrl() {
  // RENDER_EXTERNAL_URL is set automatically by Render, so a blueprint deploy
  // gets a correct OAuth callback URL without hand-copying the service URL.
  // Railway sets RAILWAY_PUBLIC_DOMAIN for services with a public domain; use
  // it so verification and OAuth links never fall back to localhost there.
  const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
  const raw = (
    process.env.PUBLIC_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    (railwayDomain ? `https://${railwayDomain}` : '') ||
    `http://localhost:${dashboardPort()}`
  ).trim();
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
    port: dashboardPort(),
    host: process.env.DASHBOARD_HOST || '0.0.0.0',
    trustProxy: bool(process.env.TRUST_PROXY, false),
  },
  adminUserIds: (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
  // Bot owners may run destructive or bot-wide commands (/deploy, /premium,
  // /wipe, /botowner). The default is the bot's maintainer; more can be added
  // with /botowner or by extending BOT_OWNER_IDS.
  ownerIds: (process.env.BOT_OWNER_IDS || '1241262207795331106')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
  // Simple mode switch for every server: a small clean slash command list.
  // A server can also switch it on alone with /config simple or the dashboard.
  simpleMode: bool(process.env.SIMPLE_MODE, false),
  // Private-bot allowlist. When non-empty the bot only serves these guilds:
  // it leaves every other guild, ignores their messages and interactions, and
  // their dashboard pages are unreachable.
  allowedGuildIds: (process.env.ALLOWED_GUILD_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
  // When true the bot is private even with an empty ALLOWED_GUILD_IDS: only
  // servers approved with /botjoin are served. Use this for "botjoin only" mode.
  privateBot: bool(process.env.PRIVATE_BOT, false),
  databasePath: path.resolve(root, process.env.DATABASE_PATH || './data/syntaxbot.db'),
  imageCachePath: path.resolve(root, process.env.IMAGE_CACHE_DIR || './data/images'),
  logLevel: process.env.LOG_LEVEL || 'info',
  colors: {
    brand: 0x5865f2,
    success: 0x57f287,
    danger: 0xed4245,
    warn: 0xfee75c,
    muted: 0x2b2d31,
  },
};

/** True when the guild may use the bot. An empty allowlist means public mode. */
export function isAllowedGuild(guildId) {
  if (!config.allowedGuildIds.length && !config.privateBot) return true;
  return config.allowedGuildIds.includes(String(guildId || ''));
}

/** True when the bot runs in private mode (fixed allowlist or PRIVATE_BOT). */
export function isPrivateMode() {
  return config.allowedGuildIds.length > 0 || config.privateBot;
}

/**
 * Settings the web dashboard needs on top of the bot token. The bot itself
 * runs without them; only the OAuth login does. Returns an empty array when
 * the dashboard is fully configured.
 */
export function dashboardConfigIssues() {
  const missing = [];
  if (!config.clientSecret) missing.push('DISCORD_CLIENT_SECRET');
  if (!config.clientId) missing.push('DISCORD_CLIENT_ID');
  if (!config.publicUrl) missing.push('PUBLIC_URL');
  if (config.sessionSecret === 'insecure-development-secret-change-me') {
    missing.push('SESSION_SECRET (set a long random value)');
  }
  return missing;
}

export function assertConfig({ requireToken, requireOAuth }) {
  const missing = [];
  if (requireToken && !config.token) missing.push('DISCORD_TOKEN');
  if (requireToken && !config.clientId) missing.push('DISCORD_CLIENT_ID');
  if (requireOAuth) missing.push(...dashboardConfigIssues());
  if (missing.length) {
    throw new Error(
      `Missing required configuration: ${missing.join(', ')}. Copy .env.example to .env and fill it in.`,
    );
  }
}
