import crypto from 'node:crypto';
import { config, dashboardConfigIssues } from '../lib/config.js';
import { logger } from '../lib/logger.js';

const log = logger.child('oauth');

const API = 'https://discord.com/api/v10';
const SCOPES = ['identify', 'guilds'];
const READINESS_TTL = 5 * 60 * 1000;

export const MANAGE_GUILD = 0x20n;
export const ADMINISTRATOR = 0x8n;

export function redirectUri() {
  return `${config.publicUrl}/auth/callback`;
}

/** The Developer Portal page where the redirect URL has to be registered. */
export function oauthPortalUrl() {
  return `https://discord.com/developers/applications/${config.clientId}/oauth2`;
}

/**
 * Discord only sends the login back to a redirect URL that is registered on the
 * application, and it cannot be registered through the API — so the dashboard
 * checks the app and tells the owner the exact URL to paste in the portal
 * instead of bouncing people to Discord's generic error page.
 */
const baseReadiness = () => ({
  checked: false,
  ok: false,
  // `confirmedMissing` means Discord answered and the callback URL is not on
  // the application, so attempting a login can only end in Discord's error
  // page. Unknown failures keep it false so login is still attempted.
  confirmedMissing: false,
  redirectUri: redirectUri(),
  clientId: config.clientId,
  publicUrl: config.publicUrl,
  registered: [],
  problem: 'Login has not been checked yet.',
  checkedAt: 0,
});

let readiness = baseReadiness();

export function loginReadiness() {
  return readiness;
}

export async function refreshLoginReadiness({ force = false } = {}) {
  if (!force && readiness.checked && Date.now() - readiness.checkedAt < READINESS_TTL) return readiness;
  const redirect = redirectUri();
  const missing = dashboardConfigIssues();
  if (missing.length) {
    readiness = {
      ...baseReadiness(),
      checked: true,
      confirmedMissing: true,
      problem: `Login is not configured yet: ${missing.join(', ')}.`,
      checkedAt: Date.now(),
    };
    return readiness;
  }
  try {
    const response = await fetch(`${API}/oauth2/applications/@me`, {
      headers: { Authorization: `Bot ${config.token}` },
    });
    if (!response.ok) throw new Error(`Discord returned ${response.status}`);
    const application = await response.json();
    const registered = Array.isArray(application.redirect_uris) ? application.redirect_uris : [];
    const ok = registered.includes(redirect);
    readiness = {
      ...baseReadiness(),
      checked: true,
      ok,
      confirmedMissing: !ok,
      registered,
      problem: ok
        ? null
        : `Discord does not have ${redirect} registered as an OAuth2 redirect URL, so it refuses to send people back to the dashboard.`,
      checkedAt: Date.now(),
    };
  } catch (error) {
    log.warn(`could not check the OAuth2 application: ${error.message}`);
    readiness = {
      ...baseReadiness(),
      checked: true,
      ok: false,
      problem: `Could not check the Discord application: ${error.message}`,
      checkedAt: Date.now(),
    };
  }
  return readiness;
}

export function createState() {
  return crypto.randomBytes(24).toString('hex');
}

export function buildAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES.join(' '),
    state,
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export async function exchangeCode(code) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
  });
  const response = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) {
    const text = await response.text();
    log.warn(`token exchange failed: ${response.status} ${text.slice(0, 200)}`);
    let detail = '';
    try {
      const parsed = JSON.parse(text);
      detail = String(parsed.error_description || parsed.message || parsed.error || '');
    } catch {
      /* non-JSON body */
    }
    if (/redirect/i.test(detail)) {
      throw new Error(`Discord rejected the redirect URL ${redirectUri()}. Add it under OAuth2 → Redirects in the Developer Portal.`);
    }
    throw new Error(
      detail
        ? `Discord rejected the login: ${detail}`
        : 'Discord rejected the login. Check DISCORD_CLIENT_SECRET and the redirect URL.',
    );
  }
  return response.json();
}

async function apiGet(path, accessToken) {
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`Discord API ${path} returned ${response.status}`);
  return response.json();
}

export async function fetchIdentity(accessToken) {
  return apiGet('/users/@me', accessToken);
}

export async function fetchGuilds(accessToken) {
  const guilds = await apiGet('/users/@me/guilds', accessToken);
  return guilds
    .map((guild) => {
      const permissions = BigInt(guild.permissions ?? '0');
      const canManage = guild.owner || (permissions & ADMINISTRATOR) === ADMINISTRATOR || (permissions & MANAGE_GUILD) === MANAGE_GUILD;
      return {
        id: guild.id,
        name: guild.name,
        icon: guild.icon,
        owner: Boolean(guild.owner),
        permissions: guild.permissions,
        manageable: canManage,
      };
    })
    .filter((guild) => guild.manageable);
}

export function normalizeUser(user) {
  const avatar = user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
    : `https://cdn.discordapp.com/embed/avatars/${Number(user.discriminator || 0) % 5}.png`;
  return {
    id: user.id,
    username: user.global_name || user.username,
    avatar,
  };
}

export function guildIconUrl(guildId, icon, size = 128) {
  if (!icon) return null;
  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${icon.startsWith('a_') ? 'gif' : 'png'}?size=${size}`;
}
