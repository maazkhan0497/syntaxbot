import crypto from 'node:crypto';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';

const log = logger.child('oauth');

const API = 'https://discord.com/api/v10';
const SCOPES = ['identify', 'guilds'];

export const MANAGE_GUILD = 0x20n;
export const ADMINISTRATOR = 0x8n;

export function redirectUri() {
  return `${config.publicUrl}/auth/callback`;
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
    prompt: 'none',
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
    throw new Error('Discord rejected the login. Check DISCORD_CLIENT_SECRET and the redirect URL.');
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
