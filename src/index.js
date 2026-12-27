import { Client, Events, GatewayIntentBits, Partials, ActivityType, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { config, assertConfig, dashboardConfigIssues, isPrivateMode } from './lib/config.js';
import { logger } from './lib/logger.js';
import { openDatabase, closeDatabase } from './lib/db.js';
import {
  getGuildSettings, listGuilds, bumpStat, recordMessageCount, getMessageCounts, getWelcomeSettings,
  listAutoResponders, listAutoReactions, getMeta, setMeta, updateBoosterSettings,
} from './lib/store.js';
import { findAutoResponder, findAutoReactions } from './lib/auto.js';
import { learnMessage } from './lib/learning.js';
import { noteMessage, startScheduler, stopScheduler, triggerEvent } from './lib/autogen.js';
import { startLeaderboardScheduler, stopLeaderboardScheduler } from './lib/leaderboards.js';
import { getCommand, commandPayload, refreshCommandPayload, commandsForGuild, commandsForDm } from './commands/index.js';
import { isSimpleMode, isSimpleCommand, setSimpleModeExempt } from './lib/simple-mode.js';
import { isDmCommand, scopeInteraction } from './lib/dm.js';
import { handleLegacyCommand } from './commands/legacy.js';
import { matchPrefix } from './lib/prefix.js';
import { handleAotrComponent } from './lib/aotr-help.js';
import { handleHelpComponent } from './lib/help-menu.js';
import { handleHoneypotComponent } from './lib/honeypot.js';
import { handleServerInfoComponent } from './lib/server-info.js';
import { handleStaffHelpComponent } from './lib/staff-help.js';
import { handleCarryComponent } from './lib/carry.js';
import { handleVouchComponent } from './lib/vouches-ui.js';
import { handleLeaderboardComponent } from './lib/leaderboard-ui.js';
import { isPathsMessage, claimPathsCooldown, pathsGreeting } from './lib/paths-help.js';
import {
  claimCommandHelpCooldown, commandHelpEmbed, commandListPayload, findCommandQuestion,
} from './lib/command-help.js';
import { findServerFact } from './lib/server-facts.js';
import { aiChatReply, channelHistory } from './lib/ai-chat.js';
import { answerKnowledge, spoilerGate } from './lib/aotr-knowledge.js';
import { handleRpgComponent } from './lib/rpg-ui.js';
import { handleGiveComponent } from './commands/give.js';
import { handleTradeComponent } from './commands/trade.js';
import { handleBoostGiftComponent } from './lib/xp-boost-gift.js';
import { handleSetupStaffRolesComponent } from './commands/setupstaffroles.js';
import { handleSetupChannelsComponent } from './commands/setupchannels.js';
import { handleSetupPermissionsComponent } from './commands/setuppermissions.js';
import { startRpgScheduler, stopRpgScheduler } from './lib/rpg-scheduler.js';
import { syncGuildCardRoles } from './lib/rpg-roles.js';
import { setBoosterRewardState } from './lib/rpg-db.js';
import { tradingAnswer } from './lib/aotr-answers.js';
import { botWasPinged, claimAotrHelpCooldown } from './lib/ping.js';
import {
  claimChatCooldown, sendHumanReply, stripBotAddress, randomChatGif,
} from './lib/human-chat.js';
import { requiresBotOwner, isBotOwner } from './lib/owners.js';
import { cleanupBoosterRole } from './commands/booster.js';
import { renderWelcomeEmbed } from './commands/welcome.js';
import { assignUnverifiedOnJoin, handleVerificationButton } from './lib/verification.js';
import { sendOnboarding } from './lib/onboarding.js';
import { handleRepCommand } from './lib/rep.js';
import { handleAuraCommand } from './lib/aura.js';
import { sendBoostAnnouncement, updateBoostMessageSettings } from './lib/boost-message.js';
import { noteVoiceState } from './lib/voice.js';
import { applyUwuRewrite } from './lib/uwu-lock.js';
import { identifyInviteJoin, noteInviteCreated, noteInviteDeleted, refreshInviteSnapshot } from './lib/invites.js';
import { ensureQuotaRanks, recordVerifiedInvite, startStaffStrikeScheduler } from './lib/staff-quota.js';
import { applyCommandRenames, canonicalCommandName } from './lib/command-names.js';
import { applyCommandOverrides, isCommandEnabled } from './lib/command-overrides.js';
import { allowedGuildIds, isGuildAllowed, addAllowedGuild, seedAllowedGuild } from './lib/guild-access.js';
import { askForManageRolesPermission } from './lib/invite.js';
import { enforceCommandChannel, enforceMessageCommandChannel } from './lib/command-channel.js';
import { awardMessageXP, updateXPSettings } from './lib/xp.js';
import { ensureInitialLevelRewards } from './lib/level-roles.js';
import { announceLevelUp } from './lib/level-up.js';
import { langOf, respond } from './commands/util.js';
import { clearAfkOnMessage, replyToAfkMentions } from './lib/afk.js';
import { handleSnipeMessage, recordDeletedMessage, recordDeletedMessages } from './lib/snipe.js';
import { handlePermissionMessage, syncChannelVisibilityOnce } from './lib/channel-visibility.js';
import { handleJailMessage } from './lib/jail.js';
import { handleHoneypotMessage } from './lib/honeypot.js';
import { setupProtection } from './lib/protection.js';
import { handleWordFilterMessage } from './lib/word-filter.js';
import { handleSecurityComponent } from './lib/security-approval.js';
import { handleLockMessage } from './lib/channel-lock.js';
import { isBotPaused } from './lib/stop.js';
import {
  handleGiveawayEntryComponent, handleGiveawayMessage, handleGiveawayReaction, handleGiveawayReactionRemove, startGiveawayScheduler,
  createGiveaway,
} from './lib/giveaway.js';
import { handleGiveawayPanelComponent, handleGiveawayPanelMessage } from './lib/giveaway-panel.js';
import { startScheduleScheduler } from './lib/giveaway-schedules.js';
import { handleTicketPanelMessage, handleTicketPanelComponent } from './lib/ticket-panel.js';
import { handleSupportMessage, handleSupportComponent, handleTicketTextCommand, closeTicketCommand, closeTicket, getTicketByChannel, touchTicket, runAutoclose, handleMemberLeave } from './lib/support-tickets.js';
import { handleApplicationMessage, handleApplicationComponent } from './lib/applications.js';
import { handleApplicationDmMessage, handleDmApplicationComponent, ensureApplicationPanels } from './lib/dm-applications.js';
import { handleTicketCenterComponent, ensureTicketCenterPanel } from './lib/ticket-center.js';
import { handleRpgMessageCommand } from './lib/rpg-message-router.js';
import { handleChannelDesignMessage, handleChannelDesignComponent } from './lib/channel-designs.js';
import { handleBloxPanelComponent } from './lib/blox-panel.js';
import { handleButtonRoleComponent } from './lib/button-roles.js';

const log = logger.child('bot');
// Global kill switch for AI/chat replies. Flip to false to re-enable AI.
const AI_GLOBALLY_DISABLED = true;
const startedAt = Date.now();
const AMBIENT_COOLDOWN_MS = 12_000;
const ambientCooldowns = new Map();
const PROACTIVE_COOLDOWN_MS = 40_000;
const proactiveCooldowns = new Map();

// Command registration runs on every boot unless it is explicitly turned off.
// Registering on boot is what makes new commands appear right after a restart;
// the old opt-in default left servers staring at an empty slash list.
const AUTO_DEPLOY_ENABLED = !['0', 'false', 'no', 'off'].includes(
  String(process.env.AUTO_DEPLOY_COMMANDS ?? '').trim().toLowerCase(),
);

async function registerCommands(client) {
  if (!AUTO_DEPLOY_ENABLED) {
    log.warn('automatic command registration is disabled (AUTO_DEPLOY_COMMANDS=false) — run `npm run deploy-commands` after changing commands');
    return;
  }
  try {
    if (isPrivateMode()) {
      // Private mode wins over DISCORD_DEV_GUILD_ID. The dev guild is often not
      // on the allowlist, and registering only there would leave the real
      // servers with no commands at all (deploy.js already behaves this way).
      // Global commands are what Discord shows in a DM with the bot. Register
      // only the DM-safe commands there, so economy also works in DMs.
      const dmPayload = commandsForDm();
      await client.application.commands.set(dmPayload).catch((error) => log.warn('could not register DM commands', error.message));
      for (const guildId of allowedGuildIds()) {
        const guild = await client.guilds.fetch(guildId).catch(() => null);
        if (!guild) {
          log.warn(`cannot register commands: the bot is not a member of guild ${guildId}`);
          continue;
        }
        const guildPayload = commandsForGuild(guildId);
        await guild.commands.set(guildPayload);
        log.info(`registered ${guildPayload.length} commands in ${guild.name} (${guild.id})${isSimpleMode(guildId) ? ' · simple mode' : ''}`);
      }
    } else if (config.devGuildId) {
      const guild = await client.guilds.fetch(config.devGuildId);
      await guild.commands.set(commandPayload);
      log.info(`registered ${commandPayload.length} commands in dev guild ${guild.name}`);
      // Global commands cover DMs; guild commands do not show there.
      const dmPayload = commandsForDm();
      await client.application.commands.set(dmPayload)
        .then(() => log.info(`registered ${dmPayload.length} DM commands globally`))
        .catch((error) => log.warn('could not register DM commands', error.message));
    } else {
      await client.application.commands.set(commandPayload);
      log.info(`registered ${commandPayload.length} global commands`);
    }
  } catch (error) {
    // 30032 is Discord's 100-command cap, which says nothing about scopes and
    // is the easiest way to break every command at once.
    const hint = error?.code === 30032
      ? `Discord allows at most 100 guild commands and this build has ${commandPayload.length}; merge or drop commands before deploying`
      : 'check that the bot was invited with the applications.commands scope, then run `npm run deploy-commands`';
    log.error(`automatic command registration failed — ${hint}`, error);
  }
}

async function main() {
  assertConfig({ requireToken: true });
  openDatabase();
  // Migrate any fixed allowlist entries into the runtime (botjoin) list so the
  // bot can run in "botjoin only" mode without losing its current servers.
  for (const id of config.allowedGuildIds) {
    try { seedAllowedGuild(id); } catch (error) { log.warn(`could not migrate allowed guild ${id}`, error?.message); }
  }
  // Owner renames live in the database, so the payload is rebuilt once it is open.
  applyCommandRenames();
  applyCommandOverrides();
  refreshCommandPayload();

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.Reaction],
  });

  client.once(Events.ClientReady, async (ready) => {
    log.info(`logged in as ${ready.user.tag} in ${ready.guilds.cache.size} guilds`);
    ready.user.setPresence({
      activities: [{ name: '/help', type: ActivityType.Watching }],
      status: 'online',
    });

    const boosterMessageSeedKey = 'boost_message_seed:blox-fruits-rewards-v1';
    if (getMeta(boosterMessageSeedKey) !== '1') {
      updateBoostMessageSettings('1571249248761028638', {
        enabled: 1,
        channel_id: '1581646084042662001',
        title: '💎 {name} just boosted {server}!',
        description: [
          "Thank you so much for boosting **{server}**, {user}! You've unlocked exclusive rewards and helped keep the server growing! 🏴‍☠️✨",
          '',
          '**🎁 Booster Rewards Unlocked**',
          '▸ ⚡ **200% XP Boost** *(2× leveling speed)*',
          '▸ 💎 **200% Shard Boost** *(2× shards earned)*',
          '▸ 🪪 **Special Booster Rank Card**',
          '▸ 🎉 **+3 Extra Entries** on all bonus giveaways',
          '▸ 🎨 **2 Custom Roles** + **4 Custom Role Setups**',
          '',
          '**📊 Server Boost Status**',
          '> 🚀 **Total Boosts:** `{count}`',
          '> ⭐ **Boost Level:** `Level {level}`',
        ].join('\n'),
        color: '#f47fff',
        thumbnail: null,
      });
      setMeta(boosterMessageSeedKey, '1');
    }
    const boosterRoleSeedKey = 'booster_roles_seed:blox-fruits-v1';
    if (getMeta(boosterRoleSeedKey) !== '1') {
      updateBoosterSettings('1571249248761028638', { enabled: 1, default_color: '#F47FFF' });
      setMeta(boosterRoleSeedKey, '1');
    }

    try {
      const rewardGuild = ready.guilds.cache.get('1571249248761028638')
        || await ready.guilds.fetch('1571249248761028638').catch(() => null);
      if (rewardGuild) {
        const members = await rewardGuild.members.fetch({ limit: 1000 }).catch(() => null);
        for (const member of members?.values?.() || []) {
          if (!member.premiumSince || member.user.bot) continue;
          setBoosterRewardState(rewardGuild.id, member.id, true);
          if (!member.roles.cache.has('1586730398363295766')) {
            await member.roles.add('1586730398363295766', 'Sync active server booster rewards').catch((error) => {
              log.warn(`could not sync booster role for ${member.id}: ${error.message}`);
            });
          }
        }
      }
    } catch (error) {
      log.warn(`Blox Fruits booster reward sync failed: ${error.message}`);
    }

    // One-time profile update for the requested server.
    try {
      const targetGuildId = '1571249248761028638';
      const targetName = 'Membermax2 bot';
      const targetAvatarUrl = 'https://cdn.discordapp.com/icons/1571249248761028638/1743deecfa896687fbc23795c60df2d9.webp?size=2048';
      const guild = ready.guilds.cache.get(targetGuildId) || await ready.guilds.fetch(targetGuildId).catch(() => null);
      if (guild) {
        const me = guild.members.me || await guild.members.fetch(ready.user.id).catch(() => null);
        if (me) await me.setNickname(targetName).catch((error) => log.warn(`could not set nickname in ${guild.id}: ${error?.message || error}`));
      }
      const avatarResponse = await fetch(targetAvatarUrl);
      if (avatarResponse.ok) {
        const avatarBuffer = Buffer.from(await avatarResponse.arrayBuffer());
        await ready.user.setAvatar(avatarBuffer).catch((error) => log.warn(`could not set avatar: ${error?.message || error}`));
      }
    } catch (error) {
      log.warn(`profile update failed: ${error?.message || error}`);
    }

    // One-time Mammoth Fruit giveaway for Membermax 2.
    try {
      const giveawaySeedKey = 'giveaway_seed:mammoth-fruit';
      if (getMeta(giveawaySeedKey) !== '1') {
        const seedGuild = ready.guilds.cache.get('1571249248761028638')
          || await ready.guilds.fetch('1571249248761028638').catch(() => null);
        if (seedGuild) {
          if (!seedGuild.members.me) await seedGuild.members.fetch(ready.user.id).catch(() => null);
          const seedChannel = await seedGuild.channels.fetch('1581646081622679603').catch(() => null);
          if (seedChannel?.isTextBased?.()) {
            const seeded = await createGiveaway({
              guild: seedGuild,
              hostId: seedGuild.ownerId || ready.user.id,
              parsed: {
                channel: seedChannel,
                duration: 10 * 24 * 60 * 60,
                winners: 1,
                prize: 'Mammoth Fruit',
                requiredRoleId: null,
                requiredLevel: 0,
                prizeCode: null,
                imageUrl: 'https://raw.githubusercontent.com/maazkhan0497/syntaxbot/main/assets/giveaways/mammoth-fruit.png',
              },
            });
            if (seeded.ok) {
              setMeta(giveawaySeedKey, '1');
              log.info(`seeded Mammoth Fruit giveaway ${seeded.messageId} in ${seedGuild.name}`);
            } else {
              log.warn(`could not seed the Mammoth Fruit giveaway: ${seeded.reason}`);
            }
          }
        }
      }
    } catch (error) {
      log.warn(`giveaway seed failed: ${error?.message || error}`);
    }

    // One-time level-up channel for The Radcat Pirates: post level-ups in Rank.
    try {
      const rankSeedKey = 'level_channel_seed:1543588285841022976';
      if (getMeta(rankSeedKey) !== '1') {
        const rankGuildId = '1543588285841022976';
        const rankGuild = ready.guilds.cache.get(rankGuildId)
          || await ready.guilds.fetch(rankGuildId).catch(() => null);
        const rankChannel = rankGuild
          ? await rankGuild.channels.fetch('1586042547443073095').catch(() => null)
          : null;
        if (rankChannel?.isTextBased?.()) {
          updateXPSettings(rankGuildId, { level_channel_id: rankChannel.id });
          setMeta(rankSeedKey, '1');
          log.info(`level-up messages in ${rankGuild.name} now go to #${rankChannel.name} (${rankChannel.id})`);
        }
      }
    } catch (error) {
      log.warn(`level channel seed failed: ${error?.message || error}`);
    }

    // One-time level-up channel for KIZ JR GAMING HUB: post level-ups in Rank.
    try {
      const kizRankSeedKey = 'level_channel_seed:1543699030687617214';
      if (getMeta(kizRankSeedKey) !== '1') {
        const kizRankGuildId = '1543699030687617214';
        const kizRankGuild = ready.guilds.cache.get(kizRankGuildId)
          || await ready.guilds.fetch(kizRankGuildId).catch(() => null);
        const kizRankChannel = kizRankGuild
          ? await kizRankGuild.channels.fetch('1586487731373084792').catch(() => null)
          : null;
        if (kizRankChannel?.isTextBased?.()) {
          updateXPSettings(kizRankGuildId, { level_channel_id: kizRankChannel.id });
          setMeta(kizRankSeedKey, '1');
          log.info(`level-up messages in ${kizRankGuild.name} now go to #${kizRankChannel.name} (${kizRankChannel.id})`);
        }
      }
    } catch (error) {
      log.warn(`KIZ rank channel seed failed: ${error?.message || error}`);
    }

    // One-time approval + full command registration for The Radcat Pirates.
    try {
      const joinSeedKey = 'guild_join_seed:1543588285841022976';
      if (getMeta(joinSeedKey) !== '2') {
        const joinGuildId = '1543588285841022976';
        const joinGuild = ready.guilds.cache.get(joinGuildId)
          || await ready.guilds.fetch(joinGuildId).catch(() => null);
        if (joinGuild) {
          addAllowedGuild(joinGuildId);
          getGuildSettings(joinGuildId);
          setSimpleModeExempt(joinGuildId, true);
          await refreshInviteSnapshot(joinGuild).catch(() => {});
          const joinPayload = commandsForGuild(joinGuildId);
          await joinGuild.commands.set(joinPayload);
          setMeta(joinSeedKey, '2');
          log.info(`approved and registered ${joinPayload.length} commands in ${joinGuild.name} (${joinGuildId})`);
        }
      }
    } catch (error) {
      log.warn(`join seed failed: ${error?.message || error}`);
    }

    // One-time approval + full command registration for KIZ JR GAMING HUB.
    // The visibility pass is marked done so the hand-made channel layout stays as set.
    try {
      const kizSeedKey = 'guild_join_seed:1543699030687617214';
      if (getMeta(kizSeedKey) !== '1') {
        const kizGuildId = '1543699030687617214';
        const kizGuild = ready.guilds.cache.get(kizGuildId)
          || await ready.guilds.fetch(kizGuildId).catch(() => null);
        if (kizGuild) {
          addAllowedGuild(kizGuildId);
          getGuildSettings(kizGuildId);
          setSimpleModeExempt(kizGuildId, true);
          setMeta(`channel_visibility_v2:${kizGuildId}`, String(Date.now()));
          await refreshInviteSnapshot(kizGuild).catch(() => {});
          const kizPayload = commandsForGuild(kizGuildId);
          await kizGuild.commands.set(kizPayload);
          setMeta(kizSeedKey, '1');
          log.info(`approved and registered ${kizPayload.length} commands in ${kizGuild.name} (${kizGuildId})`);
        }
      }
    } catch (error) {
      log.warn(`KIZ join seed failed: ${error?.message || error}`);
    }

    // DM application panels: post them once and keep them alive.
    await ensureApplicationPanels(ready).catch((error) => log.warn(`applications panel setup failed: ${error?.message || error}`));

    // Support ticket center panel in 『🎫』tickets: post it once and keep it alive.
    await ensureTicketCenterPanel(ready).catch((error) => log.warn(`ticket center panel setup failed: ${error?.message || error}`));

    if (isPrivateMode()) log.info(`private mode (botjoin only): ${allowedGuildIds().length} server(s) served`);
    for (const guild of ready.guilds.cache.values()) {
      getGuildSettings(guild.id); // ensure a settings row exists for the dashboard
      if (!isGuildAllowed(guild.id)) {
        log.warn(`guild ${guild.name} (${guild.id}) is not approved yet — run /botjoin server_id:${guild.id} to serve it`);
        continue;
      }
      await refreshInviteSnapshot(guild);
      // Seed the configured staff ladder before the strike scheduler starts.
      try {
        ensureQuotaRanks(guild);
      } catch (error) {
        log.warn(`staff quota setup failed in ${guild.name}`, error.message);
      }
      // Resolve the ten initial level roles once; later edits live in the DB.
      try {
        const seeded = ensureInitialLevelRewards(guild);
        if (seeded.seeded?.length) log.info(`seeded ${seeded.seeded.length} level reward(s) in ${guild.name}`);
        if (seeded.missing?.length) log.warn(`level roles not found in ${guild.name}: ${seeded.missing.join(', ')}`);
      } catch (error) {
        log.warn(`level reward setup failed in ${guild.name}`, error.message);
      }
      // The roles `/shop roles` advertises should exist in the server, not only
      // after the first member buys one.
      syncGuildCardRoles(guild).catch((error) => log.warn(`shop role sync failed in ${guild.name}`, error.message));
      // One-time channel visibility pass: public except Logs, Staff Central,
      // Applications and the jail cell. Later runs need `syncperms`.
      syncChannelVisibilityOnce(guild).catch((error) => log.warn(`channel visibility sync failed in ${guild.name}`, error.message));
    }
    startScheduler(ready);
    startLeaderboardScheduler(ready);
    startStaffStrikeScheduler(ready);
    startRpgScheduler();
    startGiveawayScheduler(ready);
    startScheduleScheduler(ready);
    setInterval(() => runAutoclose(ready).catch(() => {}), 10 * 60 * 1000);
    log.info(`help desk ready: ${commandPayload.length} commands, ping the bot for it`);
    await registerCommands(ready);

    if (config.dashboard.enabled) {
      const missing = dashboardConfigIssues();
      if (missing.length) {
        log.warn(
          `dashboard skipped — missing ${missing.join(', ')}. ` +
            'The bot keeps running without it; add the values to .env (or set DASHBOARD_ENABLED=false) and restart to enable the web dashboard.',
        );
      } else {
        const { startDashboard } = await import('./dashboard/server.js');
        startDashboard(ready).catch((error) => log.error('dashboard failed to start', error));
      }
    }
    log.info(`ready in ${Date.now() - startedAt} ms`);
  });

  /** AI chat first, then the canned replies when no key or the request fails. */
  const answerChat = async (message, text, owner, { spoilerApproved = false } = {}) => {
    // `stop` pauses AI/chat replies so a flooding bot can be silenced without
    // turning off slash commands, XP or message learning.
    if (AI_GLOBALLY_DISABLED) return;
    if (isBotPaused(message.guild.id)) return;
    // Major story spoilers need a yes/no first; the gate also handles the reply.
    // After "yes" the original question is answered, not the bare "yes" — and
    // that re-entry must not warn a second time.
    if (!spoilerApproved) {
      const gate = spoilerGate({ guildId: message.guild.id, userId: message.author.id, text });
      if (gate) {
        if (gate.release) {
          await answerChat(gate.release, owner, { spoilerApproved: true });
          return;
        }
        await message
          .reply({ content: gate.message, allowedMentions: { parse: [], repliedUser: false } })
          .catch((error) => log.error(`could not send the spoiler warning to ${message.author.tag}`, error));
        return;
      }
    }
    if (!claimChatCooldown(message.guild.id, message.author.id, Date.now(), owner)) return;
    let history = [];
    try {
      history = await channelHistory(message);
    } catch {
      history = [];
    }
    const ai = await aiChatReply({ message, guild: message.guild, content: text, history }).catch(() => null);
    if (ai) {
      const finalAi = Math.random() < 0.2 ? `${ai}\n${randomChatGif()}` : ai;
      await message.reply({ content: finalAi, allowedMentions: { parse: [] } }).catch((error) => {
        log.error(`could not send the AI reply to ${message.author.tag}`, error);
      });
      return;
    }
    // No model configured, or the request failed: answer the common AOTR and
    // Attack on Titan questions from the built-in knowledge instead of "dunno".
    const known = answerKnowledge(text);
    if (known) {
      await message.reply({ content: known, allowedMentions: { parse: [] } }).catch((error) => {
        log.error(`could not send the knowledge reply to ${message.author.tag}`, error);
      });
      return;
    }
    await sendHumanReply(message, text).catch((error) => {
      log.error(`could not chat with ${message.author.tag}`, error);
    });
  };

  // Snipe keeps a short per-channel cache of deleted messages; the `snipe`
  // text trigger below reads it without adding a slash command.
  client.on(Events.MessageDelete, (message) => {
    try {
      recordDeletedMessage(message);
    } catch (error) {
      log.warn('could not cache a deleted message', error.message);
    }
  });
  // Giveaway entry is the 🎉 reaction; removing it takes the entry back.
  client.on(Events.MessageReactionAdd, (reaction, user) => {
    handleGiveawayReaction(reaction, user)
      .catch((error) => log.warn('giveaway entry failed', error.message));
  });
  client.on(Events.MessageReactionRemove, (reaction, user) => {
    handleGiveawayReactionRemove(reaction, user)
      .catch((error) => log.warn('giveaway entry removal failed', error.message));
  });

  client.on(Events.MessageBulkDelete, (messages) => {
    try {
      recordDeletedMessages(messages);
    } catch (error) {
      log.warn('could not cache bulk-deleted messages', error.message);
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    if (message.author?.bot || message.system) return;
    if (!message.guild) {
      // DM answers for the Staff, Giveaway Claim and Crew applications.
      try {
        await handleApplicationDmMessage(message);
      } catch (error) {
        log.warn(`application DM handling failed: ${error?.message || error}`);
      }
      return;
    }
    if (!isGuildAllowed(message.guild.id)) return;
    try {
      // Speaking clears an AFK note, even if /uwulock is about to rewrite it.
      await clearAfkOnMessage(message);
      // A honeypot channel catches spammers and compromised accounts before
      // anything else sees the message.
      if (await handleHoneypotMessage(message)) return;
      // Bad-word protection deletes slurs and strong profanity before anything
      // else sees the message.
      if (await handleWordFilterMessage(message)) return;
      // A member under /uwulock has their message rewritten before anything
      // else sees it, so bot replies never answer the pre-UwU text.
      if (await applyUwuRewrite(message)) return;
      recordMessageCount(message.guild.id, message.author.id, message.createdTimestamp);
      // Touch ticket activity for autoclose tracking (both modes).
      try { touchTicket(message.channel.id); } catch {}
      // Simple mode: slash commands only. Typed commands, bare-text triggers
      // and chat replies are skipped here. Message counts and XP still run.
      const simple = isSimpleMode(message.guild.id);
      if (!simple) {
      if (await handlePermissionMessage(message)) return;
      if (await handleSnipeMessage(message)) return;
      if (await handleJailMessage(message)) return;
      if (await handleLockMessage(message)) return;
      if (await handleGiveawayMessage(message)) return;
      if (await handleGiveawayPanelMessage(message)) return;
      if (await handleTicketPanelMessage(message)) return;
      if (await handleSupportMessage(message)) return;
      if (await handleApplicationMessage(message)) return;
      // Bare-text ticket commands (claim, add, rename, close, ...).
      if (await handleTicketTextCommand(message)) return;
      if (await handleRpgMessageCommand(message)) return;
      if (await handleChannelDesignMessage(message)) return;
      // Text commands: the guild's prefix (whatever /prefix set, `!` by
      // default), plus the universal `,`. The adapter runs the same execute()
      // as the slash command, so permission gates and cooldowns are identical.
      const legacyPrefix = matchPrefix(message.content, getGuildSettings(message.guild.id).prefix);
      if (legacyPrefix && (await handleLegacyCommand(message, legacyPrefix))) return;
      // Server-configured automatic replies and reactions run before the chat
      // handlers. They used to sit at the very end of this listener, so any
      // message the chat/help blocks handled (or silently skipped) — which is
      // every message in a channel named chat, general, talk or lounge — never
      // got its auto reply.
      const autoResponder = findAutoResponder(
        listAutoResponders(message.guild.id),
        message.content,
        message.channel.id,
      );
      if (autoResponder) {
        await message
          .reply({
            content: autoResponder.response,
            allowedMentions: { parse: [], repliedUser: false },
          })
          .catch((error) => {
            log.error(`could not send an auto reply in ${message.guild.name} (${message.guild.id})`, error);
          });
      }

      for (const reaction of findAutoReactions(listAutoReactions(message.guild.id), message.content, message.channel.id)) {
        await message.react(reaction.emoji).catch((error) => {
          log.warn(`could not add auto reaction ${reaction.emoji} in ${message.guild.name} (${message.guild.id})`, error.message);
        });
      }
      if (message.content.trim().toLowerCase() === 'testlevel') {
        try {
          const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
          const result = await announceLevelUp({
            guild: message.guild,
            member,
            user: message.author,
            previousLevel: 0,
            level: 1,
            totalXP: 100,
            fallbackChannel: message.channel,
            now: message.createdTimestamp,
            logger: log,
          });
          await message.reply({ content: result?.sent ? `✅ Test level message posted to <#${result.channelId}>.` : `❌ Not sent (channel: ${result?.channelId || 'none'}). Check bot permissions / level channel config.`, allowedMentions: { parse: [] } }).catch(() => {});
        } catch (e) {
          await message.reply({ content: `❌ testlevel failed: ${e?.message || e}`, allowedMentions: { parse: [] } }).catch(() => {});
        }
        return;
      }
      if (/^g\.m(?:\s|$)/i.test(message.content.trim())) {
        if (!(await enforceMessageCommandChannel(message))) return;
        const target = message.mentions.users.first() || message.author;
        const member = message.mentions.members?.first() || (target.id === message.author.id ? message.member : null);
        const counts = getMessageCounts(message.guild.id, target.id);
        // No forced extension: Discord returns the animated .gif URL when the
        // member has an animated avatar, and a still image otherwise.
        const avatar = target.displayAvatarURL({ size: 256 });
        const name = member?.displayName || target.username;
        const number = (value) => Number(value || 0).toLocaleString('en-US');
        const card = new EmbedBuilder()
          .setColor(0x8b5cf6)
          .setAuthor({ name: `${name}'s Messages`, iconURL: avatar })
          .setDescription([
            '**Messages Sent:**',
            '',
            `Today: **${number(counts.today)}**`,
            `This Week: **${number(counts.week)}**`,
            `This Month: **${number(counts.month)}**`,
            `Total: **${number(counts.total)}**`,
          ].join('\n'))
          .setThumbnail(avatar)
          .setFooter({ text: `${client.user.username} | <t:${Math.floor(Date.now() / 1000)}:f>` });
        await message.channel.send({ embeds: [card], allowedMentions: { parse: [] } });
        return;
      }
            // rep / aura live in their own modules so the card layout and the
      // good/bad reaction GIFs stay identical everywhere.
      if (/^rep(?:[+-]|\s|$)/i.test(message.content.trim())) {
        if (!(await enforceMessageCommandChannel(message))) return;
        await handleRepCommand(message);
        return;
      }
      if (/^aura(?:\s|$)/i.test(message.content.trim())) {
        if (!(await enforceMessageCommandChannel(message))) return;
        await handleAuraCommand(message);
        return;
      }
      if (await replyToAfkMentions(message)) return;
      const pinged = botWasPinged(message, client);
      const address = stripBotAddress(message.content, client.user.id);
      // Talk without a mention/ping: address the bot by name, or in a chat-like
      // channel (named chat/general/talk/lounge, or listed in AMBIENT_CHAT_CHANNELS).
      const botName = (client.user?.username || '').toLowerCase();
      const nameTriggered = botName && address.toLowerCase().includes(botName);
      const ambientChannels = String(process.env.AMBIENT_CHAT_CHANNELS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const ambient =
        ambientChannels.includes(message.channel.id) ||
        /chat|general|talk|lounge/i.test(String(message.channel?.name || ''));
      // Avoid replying to every single message in ambient channels: per-channel
      // cooldown so a busy chat does not spam AI calls.
      let ambientAllowed = true;
      if (ambient && !pinged && !nameTriggered) {
        const key = `ambient:${message.guild.id}:${message.channel.id}`;
        const last = ambientCooldowns.get(key) || 0;
        if (Date.now() - last < AMBIENT_COOLDOWN_MS) ambientAllowed = false;
        else ambientCooldowns.set(key, Date.now());
      }
      const addressed = (pinged || nameTriggered || (ambient && ambientAllowed)) && address.trim().length > 0;
      const owner = isBotOwner(message.author.id);
      const saidPaths = isPathsMessage(address);

      // "what does rank do" / "how do i use the shop" — the real usage.
      const commandQuestion = findCommandQuestion(address, { pinged });
      if (commandQuestion) {
        if (claimCommandHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) {
          const payload = commandQuestion.entry
            ? { embeds: [commandHelpEmbed(commandQuestion.entry)], allowedMentions: { parse: [] } }
            : commandListPayload();
          await message.reply(payload).catch((error) => {
            log.error(`could not explain a command to ${message.author.tag}`, error);
          });
          return;
        }
      }
      // Server and economy questions are answered in words, never an embed.
      const fact = findServerFact(address, message.guild, { pinged });
      if (fact) {
        if (claimAotrHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) {
          await message.reply({ content: fact, allowedMentions: { parse: [] } }).catch((error) => {
            log.error(`could not answer ${message.author.tag}'s server question`, error);
          });
          return;
        }
      }

      if (addressed) {
        // A value question gets one short, casual answer; a bare ping or an
        // explicit help request opens the help desk embed. Everything else is chat.
        const answer = tradingAnswer(address);
        if (answer) {
          if (!claimAotrHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) return;
          await message.reply({ content: answer, allowedMentions: { parse: [] } }).catch((error) => {
            log.error(`could not answer ${message.author.tag}'s value question`, error);
          });
          return;
        }
        await answerChat(message, address, owner);
        return;
      }

      // "path" / "paths" on its own asks what they need, in plain text.
      if (saidPaths) {
        const rest = address.replace(/\bpaths?\b/gi, ' ').replace(/\s+/g, ' ').trim();
        if (rest.length < 2) {
          if (!claimPathsCooldown(message.guild.id, message.author.id, Date.now(), owner)) return;
          await message.reply({ content: pathsGreeting(), allowedMentions: { parse: [] } }).catch((error) => {
            log.error(`could not greet ${message.author.tag}`, error);
          });
          return;
        }
        await answerChat(message, address, owner);
        return;
      }

      // Replying to one of the bot's messages keeps the conversation going.
      if (message.mentions?.repliedUser?.id === client.user.id) {
        await answerChat(message, address, owner);
        return;
      }

      // Proactive chat: occasionally reply to ordinary messages without being
      // addressed. Questions are routed to server knowledge first, then web
      // search; otherwise a short casual reply. A per-channel cooldown keeps it
      // from becoming spam.
      const chanKey = `pro:${message.guild.id}:${message.channel.id}`;
      const lastPro = proactiveCooldowns.get(chanKey) || 0;
      const canProactive = Date.now() - lastPro >= PROACTIVE_COOLDOWN_MS;
      const isQuestionMsg = /\?/.test(message.content) || /^(what|who|when|where|why|how|is|are|does|do|can|could|would|should)\b/i.test(message.content.trim());
      if (
        canProactive &&
        !AI_GLOBALLY_DISABLED &&
        !isBotPaused(message.guild.id) &&
        message.content.trim().length >= 4 &&
        !message.content.trim().startsWith(config.prefix || '!') &&
        Math.random() < (isQuestionMsg ? 0.55 : 0.12)
      ) {
        proactiveCooldowns.set(chanKey, Date.now());
        const owner = isBotOwner(message.author.id);
        if (isQuestionMsg) {
          const commandQuestion = findCommandQuestion(address, { pinged: false });
          if (commandQuestion) {
            if (claimCommandHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) {
              const payload = commandQuestion.entry
                ? { embeds: [commandHelpEmbed(commandQuestion.entry)], allowedMentions: { parse: [] } }
                : commandListPayload();
              await message.reply(payload).catch(() => {});
            }
          } else {
            const fact = findServerFact(address, message.guild, { pinged: false });
            if (fact) {
              if (claimAotrHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) {
                await message.reply({ content: fact, allowedMentions: { parse: [] } }).catch(() => {});
              }
            } else {
              const valueAnswer = tradingAnswer(address);
              if (valueAnswer) {
                if (claimAotrHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) {
                  await message.reply({ content: valueAnswer, allowedMentions: { parse: [] } }).catch(() => {});
                }
              } else {
                const known = answerKnowledge(address);
                if (known) {
                  await message.reply({ content: known, allowedMentions: { parse: [] } }).catch(() => {});
                } else {
                  await answerChat(message, address, owner);
                }
              }
            }
          }
        } else if (Math.random() < 0.45) {
          await sendHumanReply(message, address).catch(() => {});
        }
      }

      }

      const activeBloxBooster = message.guild.id === '1571249248761028638'
        && message.member?.roles?.cache?.has('1586730398363295766');
      const xpAward = awardMessageXP({ guildId: message.guild.id, userId: message.author.id, content: message.content, now: message.createdTimestamp, booster: activeBloxBooster });
      if (xpAward.awarded && xpAward.leveledUp) {
        const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
        // Configured channel first, then the channel where the level-up
        // happened. A level-up is never silent: failures are logged in the helper.
        const levelResult = await announceLevelUp({
          guild: message.guild,
          member,
          user: message.author,
          previousLevel: xpAward.previousLevel,
          level: xpAward.level,
          totalXP: xpAward.totalXP,
          fallbackChannel: message.channel,
          now: message.createdTimestamp,
          logger: log,
        });
        if (!levelResult?.sent) {
          log.warn(`level-up announcement not sent for ${message.author.tag} in ${message.guild.name} (channel: ${levelResult?.channelId || 'none'})`);
        }
      }
      const learned = await learnMessage(message);
      if (learned) noteMessage(message.guild.id, message.channel.id);
    } catch (error) {
      log.error('message handling failed', error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    // A DM has no server. DM interactions use one shared scope id so economy
    // commands and their buttons read and write the same wallet.
    const inDm = !interaction.guildId;
    if (inDm) scopeInteraction(interaction);
    if (await handleSecurityComponent(interaction)) return;
    if (await handleVerificationButton(interaction)) return;
    if (await handleHelpComponent(interaction)) return;
    if (await handleBloxPanelComponent(interaction)) return;
    if (await handleButtonRoleComponent(interaction)) return;
    if ((interaction.isStringSelectMenu() || interaction.isButton()) && (await handleAotrComponent(interaction))) return;
    if (interaction.isButton() && await handleGiveawayEntryComponent(interaction)) return;
    if (await handleHoneypotComponent(interaction)) return;
    if (await handleServerInfoComponent(interaction)) return;
    if (await handleStaffHelpComponent(interaction)) return;
    if (await handleCarryComponent(interaction)) return;
    if (await handleVouchComponent(interaction)) return;
    if (await handleLeaderboardComponent(interaction)) return;
    if (await handleRpgComponent(interaction)) return;
    if (await handleChannelDesignComponent(interaction)) return;
    if (await handleGiveComponent(interaction)) return;
    if (await handleTradeComponent(interaction)) return;
    if (await handleBoostGiftComponent(interaction)) return;
    if (await handleSetupStaffRolesComponent(interaction)) return;
    if (await handleSetupChannelsComponent(interaction)) return;
    if (await handleSetupPermissionsComponent(interaction)) return;
    if (await handleGiveawayPanelComponent(interaction)) return;
    if (await handleTicketPanelComponent(interaction)) return;
    if (await handleTicketCenterComponent(interaction)) return;
    if (await handleSupportComponent(interaction)) return;
    if (await handleApplicationComponent(interaction)) return;
    if (await handleDmApplicationComponent(interaction)) return;
    if (interaction.isAutocomplete()) {
      const command = getCommand(interaction.commandName);
      if (command?.autocomplete) {
        try {
          await command.autocomplete(interaction);
        } catch (error) {
          log.warn(`autocomplete /${interaction.commandName} failed: ${error.message}`);
        }
      }
      return;
    }
    if (!interaction.isChatInputCommand()) return;
    // Owner renames change the registered name, so resolve it back to the command.
    const commandName = canonicalCommandName(interaction.commandName);
    // In a DM only the DM command list answers: economy and personal commands.
    if (inDm && !isDmCommand(commandName)) {
      await respond(interaction, {
        content: 'This command only works inside a server. Use /help in a server to see it.',
        ephemeral: true,
      }).catch(() => {});
      return;
    }
    // `/help` is public: it works in DMs and in any server, even when the bot is
    // running in private mode, so people can always look up how to use it.
    const publicCommand = commandName === 'help';
    if (!inDm && !publicCommand && !isGuildAllowed(interaction.guildId)) {
      await respond(interaction, {
        content: 'This bot is private and only works inside its own server.',
        ephemeral: true,
      }).catch(() => {});
      return;
    }
    // Normal members may only command in the bot-commands channel; staff can
    // use any channel. DMs are left to the command's own guild checks.
    if (interaction.guild && isGuildAllowed(interaction.guildId)) {
      if (!(await enforceCommandChannel(interaction))) return;
    }
    // Simple mode: only the simple command list answers, even if an old
    // command is still visible in Discord until the next sync.
    if (!inDm && interaction.guildId && isSimpleMode(interaction.guildId) && !isSimpleCommand(commandName)) {
      await respond(interaction, {
        content: 'Simple mode is on in this server. Use /help to see the commands.',
        ephemeral: true,
      }).catch(() => {});
      return;
    }
    const command = getCommand(interaction.commandName);
    if (!command) return;
    if (!isCommandEnabled(commandName)) {
      await respond(interaction, {
        content: 'That command is turned off. A server manager can switch it back on from the dashboard.',
        ephemeral: true,
      }).catch(() => {});
      return;
    }
    const subcommand = commandName === 'premium'
      ? interaction.options.getSubcommand(false)
      : null;
    if (requiresBotOwner(commandName, subcommand) && !isBotOwner(interaction.user.id)) {
      await respond(interaction, {
        content: 'This command is restricted to the bot owner.',
        ephemeral: true,
      }).catch(() => {});
      return;
    }
    try {
      await command.execute(interaction);
      if (!inDm && interaction.guildId) bumpStat(interaction.guildId, 'commands');
    } catch (error) {
      log.error(`/${interaction.commandName} failed`, error);
      try {
        const lang = !inDm && interaction.guildId ? langOf(interaction) : 'en';
        await respond(interaction, {
          content: lang === 'ru' ? 'Команда не удалась. Ошибка записана в журнал.' : 'That command failed. The error has been logged.',
          ephemeral: true,
        });
      } catch {
        /* interaction already closed */
      }
    }
  });

  client.on(Events.GuildCreate, async (guild) => {
    // The bot never leaves on its own: the owner adds it wherever they want it.
    log.info(`joined guild ${guild.name} (${guild.id})`);
    getGuildSettings(guild.id);
    await refreshInviteSnapshot(guild).catch(() => {});
    // The invite asks for Manage Roles, but a member can deselect it. Ask on
    // every new server, including ones still waiting for /botjoin approval, so
    // the permission is granted before any role command can fail.
    await askForManageRolesPermission(guild)
      .catch((error) => log.warn(`could not ask for Manage Roles in ${guild.name}`, error.message));
    if (!isGuildAllowed(guild.id)) {
      log.warn(`guild ${guild.name} (${guild.id}) is not approved yet — run /botjoin server_id:${guild.id} to serve it`);
      return;
    }
    try {
      const seeded = ensureInitialLevelRewards(guild);
      if (seeded.seeded?.length) log.info(`seeded ${seeded.seeded.length} level reward(s) in ${guild.name}`);
    } catch (error) {
      log.warn(`level reward setup failed in ${guild.name}`, error.message);
    }
    if (AUTO_DEPLOY_ENABLED) {
      const payload = commandsForGuild(guild.id);
      await guild.commands
        .set(payload)
        .then(() => log.info(`registered ${payload.length} commands in new guild ${guild.name}${isSimpleMode(guild.id) ? ' · simple mode' : ''}`))
        .catch((error) => log.warn(`could not register commands in ${guild.name}`, error.message));
    }
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    if (member.user.bot || !isGuildAllowed(member.guild.id)) return;
    // The permission gate already hides the server, but the Unverified role is
    // what makes the state visible to moderators and lets us clean it up after
    // verification. A failure here is logged and the member can still verify.
    await assignUnverifiedOnJoin(member).catch((error) => log.error('could not assign the Unverified role', error.message));
    await sendOnboarding(member).catch((error) => log.error('onboarding guide failed', error.message));
    // Identify the invite exactly once per join: the welcome message and the
    // weekly staff invite quota both read this one delta.
    const joined = await identifyInviteJoin(member.guild).catch(() => null);
    recordVerifiedInvite(joined, member);
    try {
      const settings = getWelcomeSettings(member.guild.id);
      if (settings) {
        const channel = await member.guild.channels.fetch(settings.channel_id).catch(() => null);
        if (channel?.isTextBased()) {
          const now = Date.now();
          await channel.send({
            embeds: [renderWelcomeEmbed(member, settings, now, joined?.user || null, joined?.invites ?? null, joined?.vanityUrl || null)],
            allowedMentions: { users: [member.id], parse: [] },
          });
        }
      }
    } catch (error) {
      log.error('welcome message failed', error);
    }
    await triggerEvent(member.guild, 'member_join').catch((error) => log.error('member_join event failed', error));
  });

  client.on(Events.InviteCreate, noteInviteCreated);
  client.on(Events.InviteDelete, noteInviteDeleted);

  // VOICE minutes on the rank cards are real: bank each session as it ends.
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    try {
      noteVoiceState(oldState, newState);
    } catch (error) {
      log.warn('voice tracking failed', error.message);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    if (member.user?.bot || !isGuildAllowed(member.guild.id)) return;
    if (member.guild.id === '1571249248761028638') setBoosterRewardState(member.guild.id, member.id, false);
    await cleanupBoosterRole(member, 'Remove the member’s personal booster role after they leave')
      .catch((error) => log.error('could not clean up the departing member’s booster role', error));
    await handleMemberLeave(member).catch((error) => log.error('ticket leave handling failed', error));
    await triggerEvent(member.guild, 'member_leave').catch((error) => log.error('member_leave event failed', error));
  });

  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    if (!isGuildAllowed(newMember.guild.id)) return;
    if (newMember.guild.id === '1571249248761028638') {
      const boosterRoleId = '1586730398363295766';
      if (newMember.premiumSince) {
        setBoosterRewardState(newMember.guild.id, newMember.id, true);
        if (!newMember.roles.cache.has(boosterRoleId)) {
          await newMember.roles.add(boosterRoleId, 'Grant active server booster rewards').catch((error) => {
            log.warn(`could not add the booster reward role in ${newMember.guild.id}: ${error.message}`);
          });
        }
      } else if (oldMember.premiumSince) {
        setBoosterRewardState(newMember.guild.id, newMember.id, false);
        if (newMember.roles.cache.has(boosterRoleId)) {
          await newMember.roles.remove(boosterRoleId, 'Revoke server booster rewards after the boost ended').catch((error) => {
            log.warn(`could not remove the booster reward role in ${newMember.guild.id}: ${error.message}`);
          });
        }
      }
    }
    if (!oldMember.premiumSince && newMember.premiumSince) {
      await sendBoostAnnouncement(newMember).catch((error) => log.error('boost announcement failed', error));
      await triggerEvent(newMember.guild, 'boost').catch((error) => log.error('boost event failed', error));
    }
    if (oldMember.premiumSince && !newMember.premiumSince) {
      await cleanupBoosterRole(newMember, 'Remove the personal booster role after the member stops boosting', {
        preserveOwnerOverride: true,
      }).catch((error) => log.error('could not clean up the former booster’s role', error));
    }
  });

  client.on(Events.Error, (error) => log.error('client error', error));
  client.on(Events.Warn, (message) => log.warn(message));

  const shutdown = async (signal) => {
    log.info(`${signal} received — shutting down`);
    stopScheduler();
    stopLeaderboardScheduler();
    stopRpgScheduler();
    try {
      await client.destroy();
    } catch {
      /* ignore */
    }
    closeDatabase();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => log.error('unhandled rejection', reason));
  process.on('uncaughtException', (error) => {
    log.error('uncaught exception', error);
  });

  setupProtection(client);
  await client.login(config.token);
}

main().catch((error) => {
  log.error('fatal startup error', error);
  process.exit(1);
});
