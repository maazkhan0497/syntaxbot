import crypto from 'node:crypto';
import express from 'express';
import session from 'express-session';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { config, assertConfig, isPrivateMode } from '../lib/config.js';
import { isGuildAllowed } from '../lib/guild-access.js';
import { botInviteUrl } from '../lib/invite.js';
import { verifyMember } from '../lib/verification.js';
import { logger } from '../lib/logger.js';
import { activeChannels, resetChannelTimer } from '../lib/autogen.js';
import {
  addFilter,
  corpusStats,
  createPremiumKey,
  deleteWelcomeSettings,
  getBoosterSettings,
  getGuildSettings,
  getModerationStats,
  getWelcomeSettings,
  globalStats,
  guildStats,
  isPremiumGuild,
  listChannelSettings,
  listFilters,
  listLearnedChannels,
  listPremiumKeys,
  redeemPremiumKey,
  removeFilter,
  saveWelcomeSettings,
  updateBoosterSettings,
  updateGuildSettings,
  upsertChannelSettings,
  wipeChannel,
  wipeGuild,
  wipeImages,
  wipeUser,
} from '../lib/store.js';
import {
  XP_ICONS,
  changeXP,
  deleteLevelReward,
  getXPLeaderboard,
  getXPSettings,
  listLevelRewards,
  setLevelReward,
  setXPBoost,
  updateXPSettings,
} from '../lib/xp.js';
import {
  getLeaderboardSettings,
  isValidTimeZone,
  leaderboardRange,
  leaderboardRows,
  nextReset,
  updateLeaderboardSettings,
} from '../lib/leaderboards.js';
import {
  DEFAULT_PROMOTION_TEMPLATE,
  getStaffSettings,
  listStaffRanks,
  removeStaffRank,
  setStaffRank,
  updateStaffSettings,
} from '../lib/staff.js';
import {
  getVouchSettings,
  markVouchRemoved,
  updateVouchSettings,
  vouchLeaderboard,
} from '../lib/vouches.js';
import {
  addBotOwner,
  isBotOwner,
  listBotOwners,
  listOwnerOnlyCommands,
  removeBotOwner,
  setOwnerOnlyCommands,
} from '../lib/owners.js';

import { listBoosterRoles, listModerationActions, listPromotions, recentGuildVouches } from './queries.js';
import { limitsFor, PREMIUM_LIMITS } from '../lib/premium.js';
import { GENERATION_TYPES } from '../lib/generator.js';
import { SqliteSessionStore } from './session-store.js';
import {
  buildAuthUrl,
  createState,
  exchangeCode,
  fetchGuilds,
  fetchIdentity,
  guildIconUrl,
  loginReadiness,
  normalizeUser,
  refreshLoginReadiness,
} from './auth.js';
import {
  DASHBOARD_CSS,
  adminPage,
  automationPage,
  channelsPage,
  errorPage,
  filtersPage,
  guildPicker,
  landingPage,
  layout,
  loginSetupPage,
  overviewPage,
  premiumPage,
  settingsPage,
  statsPage,
} from './views.js';
import { COMMANDS_JS, commandsPage, guildCommandsPage, shopPreviewPage } from './views-commands.js';
import { buildCatalog, categoryCounts } from './commands-data.js';
import {
  clearCommandOverrides,
  getCommandOverrides,
  setCommandDescription,
  setCommandEnabled,
} from '../lib/command-overrides.js';
import { clearCommandRename, getCommandRenames, setCommandRename } from '../lib/command-names.js';
import { HELP_CATEGORIES } from '../lib/help-menu.js';
import * as rpgFeatureConfig from '../lib/rpg-feature-config.js';
import { compressionMiddleware, memoizeTtl } from './perf.js';
import { escapeHtml } from './html.js';
import {
  boostersPage,
  dataPage,
  leaderboardsPage,
  levelingPage,
  moderationPage,
  staffPage,
  vouchesPage,
  welcomePage,
  rpgControlCenterPage,
} from './views-modules.js';

const log = logger.child('dashboard');

// The owner panel lists every registered command. Loading the registry pulls in
// the image renderers, so a broken native canvas build must never stop the
// dashboard from starting: fall back to an empty list instead.
let registeredCommands = [];
let commandRegistry = null;
let canonicalPayloadList = [];
try {
  commandRegistry = await import('../commands/index.js');
  registeredCommands = commandRegistry.commandPayload;
  canonicalPayloadList = commandRegistry.canonicalPayloads();
} catch (error) {
  log.warn(`could not load the command registry for the owner panel: ${error.message}`);
}

/** The dashboard catalogue: every command with its overrides applied. */
function commandCatalog() {
  return buildCatalog({
    payloads: canonicalPayloadList,
    renames: getCommandRenames(),
    overrides: getCommandOverrides(),
    ownerOnly: new Set(listOwnerOnlyCommands()),
    categories: HELP_CATEGORIES,
  });
}

/**
 * Rebuild the registration payload and push it to every served guild, so a
 * rename, description change or on/off toggle takes effect immediately instead
 * of on the next restart.
 */
async function syncCommandRegistration(bot) {
  if (!commandRegistry) return { ok: false, reason: 'The command registry did not load, so Discord was not updated.' };
  commandRegistry.refreshCommandPayload();
  if (!bot?.isReady?.()) return { ok: true, reason: '' };
  let updated = 0;
  for (const guild of bot.guilds.cache.values()) {
    if (!isGuildAllowed(guild.id)) continue;
    try {
      await guild.commands.set(commandRegistry.commandsForGuild(guild.id));
      updated += 1;
    } catch (error) {
      log.warn(`could not register commands in ${guild.name} (${guild.id}): ${error.message}`);
    }
  }
  return { ok: updated > 0, reason: updated ? '' : 'The bot is not in a served server yet, so Discord was not updated.' };
}

const FLASH_KEY = 'flash';
const STATE_KEY = 'oauthState';

// These read counts over the message and markov tables. They are only shown as
// headline numbers, so a short cache removes the repeated table scans without
// anyone noticing the delay.
const cachedGlobalStats = memoizeTtl(() => globalStats(), 120_000);
const cachedCorpusStats = memoizeTtl((guildId) => corpusStats(guildId), 120_000);

function flash(req, type, message) {
  req.session[FLASH_KEY] = { type, message };
}

function takeFlash(req) {
  const value = req.session?.[FLASH_KEY] || null;
  if (req.session) delete req.session[FLASH_KEY];
  return value;
}

function botGuilds(client) {
  return new Set(
    client?.guilds?.cache ? [...client.guilds.cache.keys()].filter((id) => isGuildAllowed(id)) : [],
  );
}

/**
 * Re-check Manage Server against the live guild, not the OAuth snapshot stored
 * in the session at login time. Without this a removed admin keeps dashboard
 * access for the whole 7-day session.
 *
 * The guild member lookup is a Discord API round-trip and used to run on every
 * single dashboard request, which made page navigation feel slow. Results are
 * reused for a minute; a revoked admin loses access at most that much later.
 */
const MANAGE_CACHE_TTL_MS = 60_000;
const manageCache = new Map();

async function checkManage(guild, userId) {
  const member = guild.members.cache.get(userId) || (await guild.members.fetch(userId));
  if (!member) return false;
  return (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  );
}

async function canStillManage(client, userId, guildId) {
  const guild = client?.guilds?.cache?.get(guildId);
  if (!guild || !userId) return true; // bot not in the guild yet: trust the snapshot
  if (guild.ownerId === userId) return true;
  const key = `${userId}:${guildId}`;
  const cached = manageCache.get(key);
  if (cached && cached.until > Date.now()) return cached.ok;
  try {
    const ok = await checkManage(guild, userId);
    if (manageCache.size > 500) {
      const now = Date.now();
      for (const [entryKey, entry] of manageCache) if (entry.until <= now) manageCache.delete(entryKey);
    }
    manageCache.set(key, { ok, until: Date.now() + MANAGE_CACHE_TTL_MS });
    return ok;
  } catch {
    return false; // member left the server or cannot be fetched
  }
}

function guildView(sessionGuild) {
  return {
    id: sessionGuild.id,
    name: sessionGuild.name,
    icon: guildIconUrl(sessionGuild.id, sessionGuild.icon, 128),
  };
}

function inviteUrl() {
  return botInviteUrl();
}

function textChannels(client, guildId) {
  const guild = client?.guilds?.cache?.get(guildId);
  if (!guild) return [];
  return [...guild.channels.cache.values()]
    .filter((channel) => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)
    .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
    .map((channel) => ({ id: channel.id, name: channel.name }));
}

/** Roles usable in dashboard selects: every role except @everyone, most senior first. */
function guildRoles(client, guildId) {
  const guild = client?.guilds?.cache?.get(guildId);
  if (!guild) return [];
  return [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((a, b) => (b.rawPosition ?? 0) - (a.rawPosition ?? 0))
    .map((role) => ({ id: role.id, name: role.name }));
}

/**
 * A channel must really live in this guild, so a crafted form cannot point a
 * setting at another server's channel. When the bot is not in the guild yet
 * there is nothing to validate against, so only the id shape is checked.
 */
function channelBelongs(client, guildId, channelId) {
  if (!/^\d{5,32}$/.test(String(channelId || ''))) return false;
  const known = textChannels(client, guildId);
  return known.length ? known.some((channel) => channel.id === channelId) : true;
}

/** Same rule for roles. */
function roleBelongs(client, guildId, roleId) {
  if (!/^\d{5,32}$/.test(String(roleId || ''))) return false;
  const known = guildRoles(client, guildId);
  return known.length ? known.some((role) => role.id === roleId) : true;
}

function optionalChannel(client, guildId, value, req) {
  const id = String(value || '').trim();
  if (!id) return { ok: true, value: null };
  if (!channelBelongs(client, guildId, id)) {
    flash(req, 'error', 'That channel does not belong to this server.');
    return { ok: false };
  }
  return { ok: true, value: id };
}

function optionalRole(client, guildId, value, req) {
  const id = String(value || '').trim();
  if (!id) return { ok: true, value: null };
  if (!roleBelongs(client, guildId, id)) {
    flash(req, 'error', 'That role does not belong to this server.');
    return { ok: false };
  }
  return { ok: true, value: id };
}

function bool(value) {
  return value === '1' || value === 'on' || value === 'true' ? 1 : 0;
}

function toInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function render(res, html) {
  res.type('html').send(html);
}

export function createApp(client) {
  assertConfig({ requireOAuth: true });

  const app = express();
  app.disable('x-powered-by');
  if (config.dashboard.trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' https://cdn.discordapp.com data:; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'self'",
    );
    next();
  });

  // Installed before the session store so static CSS does not touch SQLite.
  // The CSRF form wrapper below still runs first when a page is sent, so HTML
  // is injected and then compressed.
  app.use(compressionMiddleware());

  app.get('/app.css', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.type('text/css').send(DASHBOARD_CSS);
  });

  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(
    session({
      name: 'syntaxbot.sid',
      secret: config.sessionSecret,
      store: new SqliteSessionStore(),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.publicUrl.startsWith('https://'),
        maxAge: 7 * 24 * 60 * 60 * 1000,
      },
    }),
  );

  // CSRF token per session, checked on every state-changing request.
  app.use((req, res, next) => {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
    res.locals.csrf = req.session.csrf;
    if (req.method === 'POST') {
      const token = req.body?._csrf;
      if (!token || token !== req.session.csrf) {
        res.status(403);
        render(res, errorPage({ user: req.session.user, loginUrl: '/auth/login', title: 'Session expired', message: 'Your form token was missing or stale. Reload the page and try again.', status: 403 }));
        return;
      }
    }
    next();
  });

  // Inject the per-session CSRF token into every rendered POST form so views
  // never have to thread it through by hand.
  app.use((req, res, next) => {
    const originalSend = res.send.bind(res);
    res.send = (body) => {
      if (typeof body === 'string' && req.session?.csrf && body.includes('<form method="post"')) {
        // Keep every attribute that follows method="post" (action, style, class):
        // inserting the token after the bare `post"` used to close the tag early
        // and spill `action="...">` onto the page as text.
        body = body.replace(
          /<form method="post"([^>]*)>/g,
          `<form method="post"$1><input type="hidden" name="_csrf" value="${req.session.csrf}">`,
        );
      }
      return originalSend(body);
    };
    next();
  });

  const loginUrl = '/auth/login';
  // The owner panel is for bot owners (BOT_OWNER_IDS, /botowner) as well as the
  // legacy ADMIN_USER_IDS operators. The flag travels on the rendered user so
  // every page's nav can show the panel link without threading a new prop.
  const isOperator = (userId) =>
    Boolean(userId) && (config.adminUserIds.includes(String(userId)) || isBotOwner(userId));
  const viewBase = (req) => ({
    user: req.session.user
      ? { ...req.session.user, owner: isOperator(req.session.user.id) }
      : null,
    loginUrl,
    flash: takeFlash(req),
  });

  const requireAuth = (req, res, next) => {
    if (!req.session.user) {
      req.session.returnTo = req.originalUrl;
      res.redirect(loginUrl);
      return;
    }
    next();
  };

  const requireGuild = async (req, res, next) => {
    try {
      if (!isGuildAllowed(req.params.guildId)) {
        res.status(403);
        render(res, errorPage({ ...viewBase(req), title: 'Private bot', message: 'This bot is private and only serves its own server.', status: 403 }));
        return;
      }
      const guild = (req.session.guilds || []).find((entry) => entry.id === req.params.guildId);
      if (!guild || !(await canStillManage(client, req.session.user?.id, guild.id))) {
        res.status(403);
        render(res, errorPage({ ...viewBase(req), title: 'No access', message: 'You do not have Manage Server on that server, or your session is out of date. Sign in again.', status: 403 }));
        return;
      }
      req.guildMeta = guild;
      req.guild = guildView(guild);
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireAdmin = (req, res, next) => {
    if (!isOperator(req.session.user?.id)) {
      res.status(403);
      render(
        res,
        errorPage({
          ...viewBase(req),
          title: 'Owners only',
          message: 'The owner panel is limited to bot owners (BOT_OWNER_IDS, /botowner) and operator accounts in ADMIN_USER_IDS.',
          status: 403,
        }),
      );
      return;
    }
    next();
  };

  app.get('/healthz', (req, res) => {
    res.json({ ok: true, uptime: Math.round(process.uptime()), bot: client?.user?.tag || null });
  });

  app.get('/commands.js', (req, res) => {
    // Static asset: let the browser reuse it instead of refetching on every page.
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('application/javascript').send(COMMANDS_JS);
  });

  app.get('/commands', (req, res) => {
    const catalog = commandCatalog();
    render(
      res,
      commandsPage({
        ...viewBase(req),
        catalog,
        categories: categoryCounts(catalog, HELP_CATEGORIES),
      }),
    );
  });

  app.get('/shop', (req, res) => {
    render(res, shopPreviewPage({ ...viewBase(req) }));
  });

  app.get('/', (req, res) => {
    const privateMode = isPrivateMode();
    // Public landing page: show the real servers only when this instance is not
    // restricted to an allowlist. Sorting by size keeps the busiest ones first.
    const liveGuilds = privateMode
      ? []
      : [...(client?.guilds?.cache?.values() ?? [])].filter((guild) => isGuildAllowed(guild.id));
    const rail = liveGuilds
      .sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0))
      .slice(0, 10)
      .map((guild) => ({
        name: guild.name,
        members: guild.memberCount || 0,
        icon: guild.iconURL({ size: 64, extension: 'png' }) || null,
      }));
    const stats = cachedGlobalStats();
    render(
      res,
      landingPage({
        ...viewBase(req),
        stats,
        privateMode,
        loginStatus: loginReadiness(),
        invite: privateMode ? null : inviteUrl(),
        rail,
        network: {
          servers: liveGuilds.length || stats.guilds,
          members: liveGuilds.reduce((sum, guild) => sum + (guild.memberCount || 0), 0),
        },
      }),
    );
  });

  app.get('/verify/start', async (req, res) => {
    const guildId = String(req.query.guild || '');
    if (!req.session.user) {
      req.session.returnTo = req.originalUrl;
      return req.session.save(() => res.redirect('/auth/login'));
    }
    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      return render(res, errorPage({
        user: req.session.user,
        loginUrl: '/auth/login',
        title: 'Server not found',
        message: 'The bot is not in that server, or the verification link is stale.',
        status: 404,
      }));
    }
    try {
      const result = await verifyMember(guild, req.session.user.id);
      const message = result.already
        ? `You already had <strong>${escapeHtml(result.role.name)}</strong> in <strong>${escapeHtml(guild.name)}</strong>.`
        : `You now have <strong>${escapeHtml(result.role.name)}</strong> in <strong>${escapeHtml(guild.name)}</strong>.`;
      const body = `<main><h1>✅ Verified</h1><p class="lead">${message}</p><p><a class="btn" href="https://discord.com/channels/${guild.id}">Return to Discord</a></p></main>`;
      render(res, layout({ title: 'Verified', user: req.session.user, loginUrl: '/auth/login', body }));
    } catch (error) {
      render(res, errorPage({
        user: req.session.user,
        loginUrl: '/auth/login',
        title: 'Verification failed',
        message: error.message || 'Discord rejected the verification.',
        status: 400,
      }));
    }
  });

  app.get('/auth/login', async (req, res) => {
    // Re-check on every attempt while it is not ready, so registering the
    // redirect URL in the portal takes effect on the next click, not in 5 min.
    const status = await refreshLoginReadiness({ force: !loginReadiness().ok });
    if (!status.ok && status.confirmedMissing) {
      // Discord would reject the callback before the bot saw it, so explain the
      // one-time redirect registration instead of bouncing to Discord.
      return render(res, loginSetupPage({ ...viewBase(req), loginStatus: status }));
    }
    const state = createState();
    req.session[STATE_KEY] = state;
    req.session.save(() => res.redirect(buildAuthUrl(state)));
  });

  app.get('/auth/callback', async (req, res) => {
    const { code, state, error, error_description: errorDescription } = req.query;
    if (error) {
      // Discord's own reason (invalid_scope, access_denied, …) is far more
      // useful than a generic "denied" message.
      const detail = String(errorDescription || '').trim();
      flash(
        req,
        'error',
        detail
          ? `Discord did not complete the sign-in: ${String(error)} — ${detail}`
          : `Discord did not complete the sign-in (${String(error)}).`,
      );
      return res.redirect('/');
    }
    if (!code || !state || state !== req.session[STATE_KEY]) {
      flash(req, 'error', 'Login state did not match. Please try again.');
      return res.redirect('/');
    }
    delete req.session[STATE_KEY];
    try {
      const token = await exchangeCode(String(code));
      const [identity, guilds] = await Promise.all([fetchIdentity(token.access_token), fetchGuilds(token.access_token)]);
      const user = normalizeUser(identity);
      const returnTo = req.session.returnTo;
      req.session.regenerate((regenerateError) => {
        if (regenerateError) {
          flash(req, 'error', 'Could not start your session.');
          return res.redirect('/');
        }
        req.session.user = user;
        req.session.guilds = guilds;
        req.session.csrf = crypto.randomBytes(24).toString('hex');
        req.session.save(() => res.redirect(returnTo || '/dashboard'));
      });
    } catch (loginError) {
      log.warn('login failed', loginError.message);
      const known = /CLIENT_SECRET|redirect|Discord rejected|rejected the login/i.test(loginError.message);
      flash(req, 'error', known ? loginError.message : 'Login failed. Please try again.');
      res.redirect('/');
    }
  });

  app.get('/auth/logout', (req, res) => {
    req.session.destroy(() => {
      res.clearCookie('syntaxbot.sid');
      res.redirect('/');
    });
  });

  app.get('/dashboard', requireAuth, (req, res) => {
    const guilds = (req.session.guilds || [])
      .filter((guild) => isGuildAllowed(guild.id))
      .map((guild) => ({
        ...guild,
        icon: guildIconUrl(guild.id, guild.icon, 128),
      }));
    render(res, guildPicker({ ...viewBase(req), guilds, botGuilds: botGuilds(client) }));
  });

  app.get('/dashboard/:guildId', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const settings = getGuildSettings(guildId);
    const premium = isPremiumGuild(guildId);
    const stats = cachedCorpusStats(guildId);
    const daily = guildStats(guildId, 14);
    const present = botGuilds(client).has(guildId);
    render(
      res,
      overviewPage({
        ...viewBase(req),
        guild: req.guild,
        guildMeta: { invite: inviteUrl() },
        settings,
        stats,
        daily,
        channels: activeChannels(guildId).length,
        premium,
        limits: limitsFor(premium),
        botPresent: present,
      }),
    );
  });

  app.get('/dashboard/:guildId/commands', requireAuth, requireGuild, (req, res) => {
    const catalog = commandCatalog();
    render(
      res,
      guildCommandsPage({
        ...viewBase(req),
        guild: req.guild,
        catalog,
        categories: categoryCounts(catalog, HELP_CATEGORIES),
        loginStatus: loginReadiness(),
      }),
    );
  });

  app.post('/dashboard/:guildId/commands/:command', requireAuth, requireGuild, async (req, res) => {
    const guildId = req.guildMeta.id;
    const canonical = String(req.params.command || '').toLowerCase();
    const action = String(req.body.action || '');
    const knownNames = commandRegistry
      ? commandRegistry.canonicalCommandNames
      : new Set(canonicalPayloadList.map((payload) => payload.name));
    if (!knownNames.has(canonical)) {
      flash(req, 'error', 'That command does not exist.');
      return res.redirect(`/dashboard/${guildId}/commands`);
    }
    try {
      if (action === 'rename') {
        const name = String(req.body.name || '').trim().toLowerCase();
        if (name === canonical) {
          const cleared = clearCommandRename(canonical);
          flash(req, 'ok', cleared ? `/${canonical} is back to its original name.` : `/${canonical} already uses its original name.`);
        } else {
          setCommandRename(canonical, name, knownNames);
          flash(req, 'ok', `Renamed to /${getCommandRenames()[canonical] || name}.`);
        }
      } else if (action === 'description') {
        const text = String(req.body.description || '').trim();
        setCommandDescription(canonical, text);
        flash(req, 'ok', text ? `Description saved for /${canonical}.` : `Description for /${canonical} reset to the one written in code.`);
      } else if (action === 'disable') {
        if (canonical === 'help') {
          flash(req, 'error', '/help cannot be turned off: it is the public command that explains the bot.');
          return res.redirect(`/dashboard/${guildId}/commands`);
        }
        setCommandEnabled(canonical, false);
        flash(req, 'ok', `/${canonical} is turned off and removed from Discord. It can be turned back on here at any time.`);
      } else if (action === 'enable') {
        setCommandEnabled(canonical, true);
        flash(req, 'ok', `/${canonical} is turned on again.`);
      } else if (action === 'reset') {
        clearCommandOverrides(canonical);
        flash(req, 'ok', `/${canonical} is back to its shipped name and description.`);
      } else {
        flash(req, 'error', 'Unknown command action.');
        return res.redirect(`/dashboard/${guildId}/commands`);
      }
    } catch (error) {
      flash(req, 'error', error.message);
      return res.redirect(`/dashboard/${guildId}/commands`);
    }
    const sync = await syncCommandRegistration(client);
    if (!sync.ok && sync.reason) flash(req, 'error', sync.reason);
    res.redirect(`/dashboard/${guildId}/commands`);
  });

  app.get('/dashboard/:guildId/settings', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      settingsPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getGuildSettings(guildId),
        premium,
        limits: limitsFor(premium),
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/settings', requireAuth, requireGuild, async (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    const limits = limitsFor(premium);
    const current = getGuildSettings(guildId);

    const language = ['en', 'ru'].includes(req.body.language) ? req.body.language : current.language;
    const prefixRaw = String(req.body.prefix || '').trim();
    if (prefixRaw && (prefixRaw.length > 3 || /\s/.test(prefixRaw) || prefixRaw.includes('/'))) {
      flash(req, 'error', 'Prefix must be at most 3 characters and cannot contain spaces or “/”.');
      return res.redirect(`/dashboard/${guildId}/settings`);
    }

    const every = clamp(toInt(req.body.autogen_every, current.autogen_every), limits.minAutogenEvery, 10000);
    let intervalMin = clamp(toInt(req.body.interval_min, 0), 0, 1440);
    let intervalMax = clamp(toInt(req.body.interval_max, 0), 0, 1440);
    if (intervalMin > 0 && intervalMin < limits.minIntervalMinutes) intervalMin = limits.minIntervalMinutes;
    if (intervalMax < intervalMin) intervalMax = intervalMin;

    const requestedTypes = Array.isArray(req.body.types) ? req.body.types : req.body.types ? [req.body.types] : [];
    const types = requestedTypes.filter((type) => GENERATION_TYPES.includes(type) && limits.autogenTypes.includes(type));
    const allowedTypes = types.length ? types : ['text'];

    updateGuildSettings(guildId, {
      language,
      prefix: prefixRaw,
      read_enabled: bool(req.body.read_enabled),
      autogen_enabled: bool(req.body.autogen_enabled),
      autogen_every: every,
      interval_min: intervalMin,
      interval_max: intervalMax,
      mentions_enabled: bool(req.body.mentions_enabled),
      links_enabled: bool(req.body.links_enabled),
      simple_mode: bool(req.body.simple_mode),
      autogen_types: JSON.stringify(allowedTypes),
    });
    for (const channel of activeChannels(guildId)) resetChannelTimer(guildId, channel.channel_id);
    // Simple mode changes the Discord slash list, so sync it right away.
    const sync = await syncCommandRegistration(client);
    flash(req, 'ok', 'Settings saved.');
    if (!sync.ok && sync.reason) flash(req, 'error', sync.reason);
    res.redirect(`/dashboard/${guildId}/settings`);
  });

  app.get('/dashboard/:guildId/channels', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      channelsPage({
        ...viewBase(req),
        guild: req.guild,
        channels: textChannels(client, guildId),
        overrides: listChannelSettings(guildId),
        premium,
        limits: limitsFor(premium),
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/channels/:channelId', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const channelId = req.params.channelId;
    if (!/^\d{5,32}$/.test(channelId)) {
      flash(req, 'error', 'Invalid channel id.');
      return res.redirect(`/dashboard/${guildId}/channels`);
    }
    // Only channels that really live in this guild may be configured, so a
    // crafted form cannot create settings rows for another server's channel.
    const knownChannels = textChannels(client, guildId);
    if (knownChannels.length && !knownChannels.some((channel) => channel.id === channelId)) {
      flash(req, 'error', 'That channel does not belong to this server.');
      return res.redirect(`/dashboard/${guildId}/channels`);
    }
    const premium = isPremiumGuild(guildId);
    const limits = limitsFor(premium);
    const autogenEnabled = bool(req.body.autogen_enabled);
    const existing = activeChannels(guildId);
    const alreadyActive = existing.some((row) => row.channel_id === channelId);
    if (autogenEnabled && !alreadyActive && existing.length >= limits.maxAutogenChannels) {
      flash(req, 'error', `Your plan allows automatic generation in ${limits.maxAutogenChannels} channels.`);
      return res.redirect(`/dashboard/${guildId}/channels`);
    }

    const patch = {
      read_enabled: bool(req.body.read_enabled),
      autogen_enabled: autogenEnabled,
    };
    const every = toInt(req.body.autogen_every, 0);
    if (every > 0) patch.autogen_every = clamp(every, limits.minAutogenEvery, 10000);
    upsertChannelSettings(guildId, channelId, patch);
    if (autogenEnabled) updateGuildSettings(guildId, { autogen_enabled: 1 });
    resetChannelTimer(guildId, channelId);
    flash(req, 'ok', `Channel ${req.body.name ? `#${req.body.name} ` : ''}saved.`);
    res.redirect(`/dashboard/${guildId}/channels`);
  });

  app.get('/dashboard/:guildId/automation', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    const names = new Map(textChannels(client, guildId).map((channel) => [channel.id, channel.name]));
    const active = activeChannels(guildId).map((row) => ({
      id: row.channel_id,
      name: names.get(row.channel_id) || row.channel_id,
    }));
    render(
      res,
      automationPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getGuildSettings(guildId),
        activeChannels: active,
        premium,
        limits: limitsFor(premium),
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/automation', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    const limits = limitsFor(premium);
    const current = getGuildSettings(guildId);
    let intervalMin = clamp(toInt(req.body.interval_min, 0), 0, 1440);
    let intervalMax = clamp(toInt(req.body.interval_max, 0), 0, 1440);
    if (intervalMin > 0 && intervalMin < limits.minIntervalMinutes) intervalMin = limits.minIntervalMinutes;
    if (intervalMax < intervalMin) intervalMax = intervalMin;
    const events = (Array.isArray(req.body.events) ? req.body.events : req.body.events ? [req.body.events] : []).filter((name) =>
      ['member_join', 'member_leave', 'boost', 'daily'].includes(name),
    );

    updateGuildSettings(guildId, {
      autogen_enabled: bool(req.body.autogen_enabled),
      randomize_interval: bool(req.body.randomize_interval),
      interval_min: intervalMin,
      interval_max: intervalMax,
      autogen_every: clamp(toInt(req.body.autogen_every, current.autogen_every), limits.minAutogenEvery, 10000),
      event_types: JSON.stringify(events),
    });
    flash(req, 'ok', 'Automation saved.');
    res.redirect(`/dashboard/${guildId}/automation`);
  });

  app.post('/dashboard/:guildId/automation/channels/:channelId', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    if (req.body.action === 'remove') {
      upsertChannelSettings(guildId, req.params.channelId, { autogen_enabled: 0 });
      flash(req, 'ok', 'Channel removed from automation.');
    }
    res.redirect(`/dashboard/${guildId}/automation`);
  });

  app.get('/dashboard/:guildId/filters', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      filtersPage({
        ...viewBase(req),
        guild: req.guild,
        filters: listFilters(guildId),
        premium,
        limits: limitsFor(premium),
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/filters', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    const limits = limitsFor(premium);
    const action = req.body.action;

    if (action === 'add') {
      const word = String(req.body.word || '').trim().toLowerCase();
      if (!/^[\p{L}\p{N}_'-]{1,40}$/u.test(word)) {
        flash(req, 'error', 'Filters must be a single word up to 40 characters.');
      } else if (listFilters(guildId).length >= limits.maxFilters) {
        flash(req, 'error', `Your plan allows ${limits.maxFilters} filters.`);
      } else {
        addFilter(guildId, word, req.session.user.id);
        flash(req, 'ok', `Filter “${word}” added.`);
      }
    } else if (action === 'remove') {
      removeFilter(guildId, String(req.body.word || ''));
      flash(req, 'ok', 'Filter removed.');
    }
    res.redirect(`/dashboard/${guildId}/filters`);
  });

  app.get('/dashboard/:guildId/stats', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      statsPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getGuildSettings(guildId),
        stats: cachedCorpusStats(guildId),
        daily: guildStats(guildId, 14),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  /* ------------------------------------------------------------ welcome */

  app.get('/dashboard/:guildId/welcome', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      welcomePage({
        ...viewBase(req),
        guild: req.guild,
        settings: getWelcomeSettings(guildId),
        channels: textChannels(client, guildId),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/welcome', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    if (req.body.action === 'disable') {
      const removed = deleteWelcomeSettings(guildId);
      flash(req, removed ? 'ok' : 'error', removed ? 'Welcome messages turned off.' : 'There was no welcome embed to turn off.');
      return res.redirect(`/dashboard/${guildId}/welcome`);
    }
    const channelId = String(req.body.channel_id || '').trim();
    if (!channelBelongs(client, guildId, channelId)) {
      flash(req, 'error', 'Choose a text channel from this server.');
      return res.redirect(`/dashboard/${guildId}/welcome`);
    }
    const title = String(req.body.title || '').trim().slice(0, 256) || 'Welcome to {server}!';
    const description = String(req.body.description || '').trim().slice(0, 2000);
    if (!description) {
      flash(req, 'error', 'The welcome message cannot be empty.');
      return res.redirect(`/dashboard/${guildId}/welcome`);
    }
    const banner = String(req.body.banner_url || '').trim();
    if (banner && !/^https?:\/\/\S+$/i.test(banner)) {
      flash(req, 'error', 'The banner must be an http(s) image URL, or left empty.');
      return res.redirect(`/dashboard/${guildId}/welcome`);
    }
    const rawColor = String(req.body.color || '').trim();
    if (rawColor && !/^#[0-9a-f]{6}$/i.test(rawColor)) {
      flash(req, 'error', 'The embed colour must be a hex value like #3498DB, or left empty.');
      return res.redirect(`/dashboard/${guildId}/welcome`);
    }
    const layout = req.body.layout === 'message' ? 'message' : 'card';
    saveWelcomeSettings({ guildId, channelId, title, description, bannerUrl: banner || null, color: rawColor || null, layout });
    flash(req, 'ok', 'Welcome embed saved.');
    res.redirect(`/dashboard/${guildId}/welcome`);
  });

  /* ----------------------------------------------------------- leveling */

  app.get('/dashboard/:guildId/leveling', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      levelingPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getXPSettings(guildId),
        rewards: listLevelRewards(guildId),
        top: getXPLeaderboard(guildId, 10),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/leveling', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const current = getXPSettings(guildId);
    const minXP = clamp(toInt(req.body.min_xp, current.min_xp), 0, 1000);
    const maxXP = clamp(toInt(req.body.max_xp, current.max_xp), 0, 1000);
    const icon = XP_ICONS.includes(req.body.icon_type) ? req.body.icon_type : current.icon_type;
    updateXPSettings(guildId, {
      enabled: bool(req.body.enabled),
      cooldown_seconds: clamp(toInt(req.body.cooldown_seconds, current.cooldown_seconds), 0, 3600),
      min_xp: Math.min(minXP, maxXP),
      max_xp: Math.max(minXP, maxXP),
      daily_goal: clamp(toInt(req.body.daily_goal, current.daily_goal), 0, 1000),
      daily_bonus: clamp(toInt(req.body.daily_bonus, current.daily_bonus), 0, 5000),
      icon_type: icon,
    });
    flash(req, 'ok', 'XP settings saved.');
    res.redirect(`/dashboard/${guildId}/leveling`);
  });

  app.post('/dashboard/:guildId/leveling/boost', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    if (req.body.action === 'stop') {
      setXPBoost(guildId, 1, 0);
      flash(req, 'ok', 'XP boost stopped.');
      return res.redirect(`/dashboard/${guildId}/leveling`);
    }
    const multiplier = Math.min(10, Math.max(1, Number.parseFloat(req.body.multiplier) || 1));
    const minutes = clamp(toInt(req.body.minutes, 60), 1, 10080);
    setXPBoost(guildId, multiplier, minutes);
    flash(req, 'ok', `XP boost set to ${multiplier}× for ${minutes} minutes.`);
    res.redirect(`/dashboard/${guildId}/leveling`);
  });

  app.post('/dashboard/:guildId/leveling/rewards', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    if (req.body.action === 'remove') {
      deleteLevelReward(guildId, clamp(toInt(req.body.level, 0), 0, 1000));
      flash(req, 'ok', 'Level reward removed.');
      return res.redirect(`/dashboard/${guildId}/leveling`);
    }
    const level = clamp(toInt(req.body.level, 0), 1, 1000);
    const roleId = String(req.body.role_id || '').trim();
    if (!level || !roleBelongs(client, guildId, roleId)) {
      flash(req, 'error', 'Give a level between 1 and 1000 and a role from this server.');
      return res.redirect(`/dashboard/${guildId}/leveling`);
    }
    setLevelReward(guildId, level, roleId);
    flash(req, 'ok', `Level ${level} now grants that role.`);
    res.redirect(`/dashboard/${guildId}/leveling`);
  });

  app.post('/dashboard/:guildId/leveling/member', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const userId = String(req.body.user_id || '').trim();
    const operation = String(req.body.operation || '');
    if (!/^\d{5,32}$/.test(userId) || !['add', 'remove', 'set', 'reset'].includes(operation)) {
      flash(req, 'error', 'Enter a valid member id and operation.');
      return res.redirect(`/dashboard/${guildId}/leveling`);
    }
    const amount = operation === 'reset' ? 0 : clamp(toInt(req.body.amount, 0), 0, 10_000_000);
    const total = changeXP(guildId, userId, operation, amount);
    flash(req, 'ok', `Member ${userId} now has ${total.toLocaleString('en-US')} XP.`);
    res.redirect(`/dashboard/${guildId}/leveling`);
  });

  /* -------------------------------------------------------- leaderboards */

  function leaderboardOptions(settings) {
    return {
      timeZone: settings.timezone || 'UTC',
      resetHour: settings.reset_hour,
      weekStart: settings.week_start,
      monthDay: settings.month_day,
    };
  }

  app.get('/dashboard/:guildId/leaderboards', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const settings = getLeaderboardSettings(guildId);
    const premium = isPremiumGuild(guildId);
    const range = leaderboardRange('weekly', leaderboardOptions(settings));
    const preview = leaderboardRows(guildId, 'levels', range, 10).map((row) => ({ user_id: row.user_id, value: row.xp }));
    render(
      res,
      leaderboardsPage({
        ...viewBase(req),
        guild: req.guild,
        settings,
        channels: textChannels(client, guildId),
        preview,
        nextResets: {
          weekly: new Date(nextReset('weekly', settings)).toLocaleString(),
          monthly: new Date(nextReset('monthly', settings)).toLocaleString(),
        },
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/leaderboards', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const current = getLeaderboardSettings(guildId);
    const enabled = bool(req.body.enabled);
    const channel = optionalChannel(client, guildId, req.body.channel_id, req);
    if (!channel.ok) return res.redirect(`/dashboard/${guildId}/leaderboards`);
    if (enabled && !channel.value) {
      flash(req, 'error', 'Choose a channel before enabling automatic leaderboards.');
      return res.redirect(`/dashboard/${guildId}/leaderboards`);
    }
    const timezone = String(req.body.timezone || 'UTC').trim().slice(0, 60) || 'UTC';
    if (!isValidTimeZone(timezone)) {
      flash(req, 'error', `“${timezone}” is not a known time zone. Use an IANA name such as Europe/London.`);
      return res.redirect(`/dashboard/${guildId}/leaderboards`);
    }
    updateLeaderboardSettings(guildId, {
      enabled,
      channel_id: channel.value || current.channel_id,
      weekly: bool(req.body.weekly),
      monthly: bool(req.body.monthly),
      levels: bool(req.body.levels),
      messages: bool(req.body.messages),
      reset_hour: clamp(toInt(req.body.reset_hour, current.reset_hour), 0, 23),
      timezone,
      week_start: clamp(toInt(req.body.week_start, current.week_start), 1, 7),
      month_day: clamp(toInt(req.body.month_day, current.month_day), 1, 28),
    });
    flash(req, 'ok', 'Leaderboard settings saved.');
    res.redirect(`/dashboard/${guildId}/leaderboards`);
  });

  /* --------------------------------------------------------------- staff */

  app.get('/dashboard/:guildId/staff', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      staffPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getStaffSettings(guildId),
        ranks: listStaffRanks(guildId),
        promotions: listPromotions(guildId, 20),
        channels: textChannels(client, guildId),
        roles: guildRoles(client, guildId),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/staff', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    if (req.body.action === 'template_reset') {
      updateStaffSettings(guildId, { message_template: DEFAULT_PROMOTION_TEMPLATE });
      flash(req, 'ok', 'Announcement template restored.');
      return res.redirect(`/dashboard/${guildId}/staff`);
    }
    const announce = optionalChannel(client, guildId, req.body.announcement_channel_id, req);
    if (!announce.ok) return res.redirect(`/dashboard/${guildId}/staff`);
    const logChannel = optionalChannel(client, guildId, req.body.log_channel_id, req);
    if (!logChannel.ok) return res.redirect(`/dashboard/${guildId}/staff`);
    const template = String(req.body.message_template || '').trim().slice(0, 2000);
    updateStaffSettings(guildId, {
      announcement_channel_id: announce.value,
      log_channel_id: logChannel.value,
      announce_default: bool(req.body.announce_default),
      ping_default: bool(req.body.ping_default),
      message_template: template || DEFAULT_PROMOTION_TEMPLATE,
    });
    flash(req, 'ok', 'Staff settings saved.');
    res.redirect(`/dashboard/${guildId}/staff`);
  });

  app.post('/dashboard/:guildId/staff/ranks', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const roleId = String(req.body.role_id || '').trim();
    if (!/^\d{5,32}$/.test(roleId)) {
      flash(req, 'error', 'Choose a role from this server.');
      return res.redirect(`/dashboard/${guildId}/staff`);
    }
    if (req.body.action === 'remove') {
      // A rank whose role was deleted in Discord must still be removable here.
      const removed = removeStaffRank(guildId, roleId);
      flash(req, removed ? 'ok' : 'error', removed ? 'Rank removed from the ladder.' : 'That role is not on the ladder.');
      return res.redirect(`/dashboard/${guildId}/staff`);
    }
    if (!roleBelongs(client, guildId, roleId)) {
      flash(req, 'error', 'Choose a role from this server.');
      return res.redirect(`/dashboard/${guildId}/staff`);
    }
    setStaffRank(guildId, {
      roleId,
      label: String(req.body.label || '').trim().slice(0, 60),
      position: clamp(toInt(req.body.position, 0), 0, 1000),
      weeklyQuota: clamp(toInt(req.body.weekly_quota, 0), 0, 100_000),
      monthlyQuota: clamp(toInt(req.body.monthly_quota, 0), 0, 1_000_000),
      monthlyTicketQuota: clamp(toInt(req.body.monthly_ticket_quota, 0), 0, 100_000),
      metric: req.body.metric === 'xp' ? 'xp' : 'messages',
    });
    flash(req, 'ok', 'Rank saved.');
    res.redirect(`/dashboard/${guildId}/staff`);
  });

  /* ------------------------------------------------------------- vouches */

  app.get('/dashboard/:guildId/vouches', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      vouchesPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getVouchSettings(guildId),
        leaderboard: vouchLeaderboard(guildId, 10),
        recent: recentGuildVouches(guildId, 25),
        channels: textChannels(client, guildId),
        roles: guildRoles(client, guildId),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/vouches', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const current = getVouchSettings(guildId);
    const vouchChannel = optionalChannel(client, guildId, req.body.vouch_channel_id, req);
    if (!vouchChannel.ok) return res.redirect(`/dashboard/${guildId}/vouches`);
    const logChannel = optionalChannel(client, guildId, req.body.log_channel_id, req);
    if (!logChannel.ok) return res.redirect(`/dashboard/${guildId}/vouches`);
    const requiredRole = optionalRole(client, guildId, req.body.required_role_id, req);
    if (!requiredRole.ok) return res.redirect(`/dashboard/${guildId}/vouches`);
    const color = /^#[0-9a-f]{6}$/i.test(String(req.body.color || '').trim()) ? String(req.body.color).trim() : current.color;
    updateVouchSettings(guildId, {
      vouch_channel_id: vouchChannel.value,
      log_channel_id: logChannel.value,
      cooldown_hours: clamp(toInt(req.body.cooldown_hours, current.cooldown_hours), 0, 720),
      min_account_age_days: clamp(toInt(req.body.min_account_age_days, current.min_account_age_days), 0, 3650),
      required_role_id: requiredRole.value,
      color,
    });
    flash(req, 'ok', 'Vouch settings saved.');
    res.redirect(`/dashboard/${guildId}/vouches`);
  });

  app.post('/dashboard/:guildId/vouches/:vouchId/remove', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const vouchId = Number.parseInt(req.params.vouchId, 10);
    if (!Number.isFinite(vouchId)) {
      flash(req, 'error', 'Invalid vouch.');
      return res.redirect(`/dashboard/${guildId}/vouches`);
    }
    const reason = String(req.body.reason || '').trim().slice(0, 200) || 'removed from the dashboard';
    const removed = markVouchRemoved(guildId, vouchId, req.session.user.id, reason);
    flash(req, removed ? 'ok' : 'error', removed ? 'Vouch removed; it stops counting immediately.' : 'That vouch was already removed.');
    res.redirect(`/dashboard/${guildId}/vouches`);
  });

  /* ---------------------------------------------------------- moderation */

  app.get('/dashboard/:guildId/moderation', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      moderationPage({
        ...viewBase(req),
        guild: req.guild,
        stats: getModerationStats(guildId),
        recent: listModerationActions(guildId, 25),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  /* ------------------------------------------------------------ boosters */

  app.get('/dashboard/:guildId/boosters', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      boostersPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getBoosterSettings(guildId),
        tracked: listBoosterRoles(guildId),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/boosters', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const current = getBoosterSettings(guildId);
    const color = /^#[0-9a-f]{6}$/i.test(String(req.body.default_color || '').trim())
      ? String(req.body.default_color).trim()
      : current.default_color;
    updateBoosterSettings(guildId, { enabled: bool(req.body.enabled), default_color: color });
    flash(req, 'ok', 'Booster role settings saved.');
    res.redirect(`/dashboard/${guildId}/boosters`);
  });

  /* ---------------------------------------------------------------- data */

  app.get('/dashboard/:guildId/data', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      dataPage({
        ...viewBase(req),
        guild: req.guild,
        stats: cachedCorpusStats(guildId),
        channels: textChannels(client, guildId),
        learnedChannels: listLearnedChannels(guildId).map((row) => ({
          channel_id: row.channel_id,
          messages: row.weight,
        })),
        premium,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/data', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const back = `/dashboard/${guildId}/data`;
    if (String(req.body.confirm || '').trim().toUpperCase() !== 'DELETE') {
      flash(req, 'error', 'Type DELETE in the confirmation box to run a deletion.');
      return res.redirect(back);
    }
    const action = String(req.body.action || '');
    if (action === 'channel') {
      const channelId = String(req.body.channel_id || '').trim();
      if (!/^\d{5,32}$/.test(channelId)) {
        flash(req, 'error', 'Choose a channel to clear.');
        return res.redirect(back);
      }
      wipeChannel(guildId, channelId);
      flash(req, 'ok', 'That channel\'s learned text and images were deleted.');
    } else if (action === 'user') {
      const userId = String(req.body.user_id || '').trim();
      if (!/^\d{5,32}$/.test(userId)) {
        flash(req, 'error', 'Enter a valid member id.');
        return res.redirect(back);
      }
      wipeUser(guildId, userId);
      flash(req, 'ok', 'Stored messages for that member were deleted.');
    } else if (action === 'images') {
      const result = wipeImages(guildId);
      flash(req, 'ok', `${result.removed} collected image${result.removed === 1 ? '' : 's'} deleted.`);
    } else if (action === 'all') {
      wipeGuild(guildId);
      flash(req, 'ok', 'The learned corpus was wiped. The server starts fresh.');
    } else {
      flash(req, 'error', 'Unknown deletion type.');
    }
    cachedGlobalStats.clear();
    cachedCorpusStats.clear();
    res.redirect(back);
  });

  /* ------------------------------------------------------------- RPG control center */

  app.get('/dashboard/:guildId/rpg', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const { listFeatureConfigs, recentActivity, recentTransactions } = rpgFeatureConfig;
    const configs = listFeatureConfigs(guildId);
    const activity = recentActivity(guildId, 25);
    const transactions = recentTransactions(guildId, 25);
    const channels = textChannels(client, guildId);
    const roles = guildRoles(client, guildId);
    render(res, rpgControlCenterPage({ ...viewBase(req), guild: req.guild, configs, activity, transactions, channels, roles }));
  });

  app.post('/dashboard/:guildId/rpg/:featureKey', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const featureKey = String(req.params.featureKey || '').toLowerCase();
    const { listFeatureConfigs, updateFeatureConfig } = rpgFeatureConfig;
    const configs = listFeatureConfigs(guildId);
    if (!configs.some((c) => c.featureKey === featureKey)) {
      flash(req, 'error', 'Unknown RPG feature.');
      return res.redirect(`/dashboard/${guildId}/rpg`);
    }
    const aliases = String(req.body.aliases || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    const allowedChannels = Array.isArray(req.body.allowed_channels) ? req.body.allowed_channels : (req.body.allowed_channels ? [req.body.allowed_channels] : []);
    const allowedRoles = Array.isArray(req.body.allowed_roles) ? req.body.allowed_roles : (req.body.allowed_roles ? [req.body.allowed_roles] : []);
    const settingsRaw = String(req.body.settings_json || '').trim();
    let settings;
    if (settingsRaw) { try { settings = JSON.parse(settingsRaw); } catch { settings = undefined; } }
    updateFeatureConfig(guildId, featureKey, {
      enabled: bool(req.body.enabled),
      trigger: String(req.body.trigger || '').trim().toLowerCase(),
      aliases,
      cooldownSeconds: toInt(req.body.cooldown_seconds, 0),
      rewardAmount: toInt(req.body.reward_amount, 0),
      rewardItem: String(req.body.reward_item || '').trim() || null,
      cost: toInt(req.body.cost, 0),
      itemRequirement: String(req.body.item_requirement || '').trim() || null,
      allowedChannels,
      allowedRoles,
      permissions: {
        use: req.body.perm_use !== '0',
        admin: req.body.perm_admin === '1',
      },
      ...(settings !== undefined ? { settings } : {}),
    });
    flash(req, 'ok', `RPG feature ${featureKey} updated.`);
    res.redirect(`/dashboard/${guildId}/rpg`);
  });

  app.get('/dashboard/:guildId/premium', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const premium = isPremiumGuild(guildId);
    render(
      res,
      premiumPage({
        ...viewBase(req),
        guild: req.guild,
        settings: getGuildSettings(guildId),
        premium,
        limits: PREMIUM_LIMITS.premium,
        freeLimits: PREMIUM_LIMITS.free,
        botPresent: botGuilds(client).has(guildId),
      }),
    );
  });

  app.post('/dashboard/:guildId/premium/redeem', requireAuth, requireGuild, (req, res) => {
    const guildId = req.guildMeta.id;
    const key = String(req.body.key || '').trim();
    const result = redeemPremiumKey(key, guildId, req.session.user.id);
    if (result.ok) flash(req, 'ok', `Premium activated for ${result.days} days.`);
    else flash(req, 'error', result.reason === 'redeemed' ? 'That key has already been used.' : 'That key does not exist.');
    res.redirect(`/dashboard/${guildId}/premium`);
  });

  app.get('/admin', requireAuth, requireAdmin, (req, res) => {
    render(
      res,
      adminPage({
        ...viewBase(req),
        keys: listPremiumKeys(50),
        stats: globalStats(),
        owners: listBotOwners(),
        ownerOnly: listOwnerOnlyCommands(),
        commands: registeredCommands.map((command) => ({ name: command.name, description: command.description })),
        adminUserIds: config.adminUserIds,
        bot: {
          tag: client?.user?.tag || 'not connected',
          guilds: client?.guilds?.cache?.size ?? 0,
          ping: Number.isFinite(client?.ws?.ping) ? client.ws.ping : null,
          uptimeSeconds: Math.round(process.uptime()),
        },
      }),
    );
  });

  app.post('/admin/owners', requireAuth, requireAdmin, (req, res) => {
    const userId = String(req.body.user_id || '').trim();
    if (!/^\d{5,32}$/.test(userId)) {
      flash(req, 'error', 'Bot owners are identified by their Discord user id.');
      return res.redirect('/admin');
    }
    try {
      if (req.body.action === 'remove') {
        const removed = removeBotOwner(userId);
        flash(req, removed ? 'ok' : 'error', removed ? `Removed ${userId} from the bot owners.` : 'That account is not an added owner.');
      } else {
        const added = addBotOwner(userId, req.session.user.id);
        flash(req, added ? 'ok' : 'error', added ? `${userId} can now run bot-owner commands.` : 'That account is already a bot owner.');
      }
    } catch (error) {
      flash(req, 'error', error.message);
    }
    res.redirect('/admin');
  });

  app.post('/admin/commands', requireAuth, requireAdmin, (req, res) => {
    const known = new Set(registeredCommands.map((command) => command.name));
    const selected = Array.isArray(req.body.commands)
      ? req.body.commands
      : req.body.commands
        ? [req.body.commands]
        : [];
    const names = selected.map((name) => String(name)).filter((name) => known.has(name));
    const saved = setOwnerOnlyCommands(names);
    flash(
      req,
      'ok',
      `Owner-only commands saved: ${saved.map((name) => `/${name}`).join(', ') || 'none'}.`,
    );
    res.redirect('/admin');
  });

  app.post('/admin/keys', requireAuth, requireAdmin, (req, res) => {
    const days = clamp(toInt(req.body.days, 30), 1, 3650);
    const note = String(req.body.note || '').slice(0, 120) || null;
    const key = `SB-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    createPremiumKey({ key, days, note });
    flash(req, 'ok', `Key created: ${key}`);
    res.redirect('/admin');
  });

  app.use((req, res) => {
    res.status(404);
    render(res, errorPage({ ...viewBase(req), title: 'Page not found', message: 'That page does not exist.', status: 404 }));
  });

  app.use((error, req, res, next) => {
    log.error('unhandled dashboard error', error);
    if (res.headersSent) return next(error);
    res.status(500);
    render(res, errorPage({ ...viewBase(req), title: 'Server error', message: 'Something broke while rendering that page. The error was logged.', status: 500 }));
  });

  return app;
}

let server = null;

export async function startDashboard(client) {
  if (server) return server;
  // Check the OAuth2 application once at boot so the landing page can explain a
  // missing redirect URL instead of people hitting Discord's error page.
  await refreshLoginReadiness().catch(() => {});
  const app = createApp(client);
  await new Promise((resolve, reject) => {
    server = app.listen(config.dashboard.port, config.dashboard.host, (error) => {
      if (error) reject(error);
      else resolve();
    });
    server.on('error', reject);
  });
  log.info(`dashboard listening on http://${config.dashboard.host}:${config.dashboard.port}`);
  return server;
}

export function stopDashboard() {
  if (server) {
    server.close();
    server = null;
  }
}
