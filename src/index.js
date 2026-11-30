/**
 * SyntaxBot entrypoint: Discord client + optional web dashboard.
 */
import { Client, Events, GatewayIntentBits, Partials, ActivityType, PermissionsBitField } from 'discord.js';
import { config, assertConfig, dashboardConfigIssues, isPrivateMode } from './lib/config.js';
import { logger } from './lib/logger.js';
import { openDatabase, closeDatabase } from './lib/db.js';
import {
  getGuildSettings, listGuilds, bumpStat, recordMessageCount, getMessageCounts, getWelcomeSettings,
  listAutoResponders, listAutoReactions,
} from './lib/store.js';
import { findAutoResponder, findAutoReactions } from './lib/auto.js';
import { learnMessage } from './lib/learning.js';
import { noteMessage, startScheduler, stopScheduler, triggerEvent } from './lib/autogen.js';
import { startLeaderboardScheduler, stopLeaderboardScheduler } from './lib/leaderboards.js';
import { getCommand, commandPayload, refreshCommandPayload } from './commands/index.js';
import { handleLegacyCommand } from './commands/legacy.js';
import { matchPrefix } from './lib/prefix.js';
import { helpPayload, handleAotrComponent } from './lib/aotr-help.js';
import { handleHelpComponent } from './lib/help-menu.js';
import { handleValueComponent } from './lib/aotr-values-ui.js';
import { handleBuildComponent } from './lib/builds-ui.js';
import { handleServerInfoComponent } from './lib/server-info.js';
import { isPathsMessage, claimPathsCooldown, pathsGreeting } from './lib/paths-help.js';
import {
  claimCommandHelpCooldown, commandHelpEmbed, commandListPayload, findCommandQuestion,
} from './lib/command-help.js';
import { findServerFact } from './lib/server-facts.js';
import { aiChatReply, channelHistory } from './lib/ai-chat.js';
import { answerKnowledge, spoilerGate } from './lib/aotr-knowledge.js';
import { handleRpgComponent } from './lib/rpg-ui.js';
import { handleGiveComponent } from './commands/give.js';
import { handleSetupStaffRolesComponent } from './commands/setupstaffroles.js';
import { handleSetupChannelsComponent } from './commands/setupchannels.js';
import { handleSetupPermissionsComponent } from './commands/setuppermissions.js';
import { handleMarketComponent } from './commands/market.js';
import { startRpgScheduler, stopRpgScheduler } from './lib/rpg-scheduler.js';
import { syncGuildCardRoles } from './lib/rpg-roles.js';
import { tradingAnswer } from './lib/aotr-answers.js';
import { botWasPinged, claimAotrHelpCooldown } from './lib/ping.js';
import {
  claimChatCooldown, isHelpRequest, sendHumanReply, stripBotAddress,
} from './lib/human-chat.js';
import { requiresBotOwner, isBotOwner } from './lib/owners.js';
import { cleanupBoosterRole } from './commands/booster.js';
import { renderWelcomeEmbed } from './commands/welcome.js';
import { getVerifySettings } from './lib/verify.js';
import { sendBoostAnnouncement } from './lib/boost-message.js';
import { noteVoiceState } from './lib/voice.js';
import { applyUwuRewrite } from './lib/uwu-lock.js';
import { identifyInviteJoin, noteInviteCreated, noteInviteDeleted, refreshInviteSnapshot } from './lib/invites.js';
import { applyCommandRenames, canonicalCommandName } from './lib/command-names.js';
import { applyCommandOverrides, isCommandEnabled } from './lib/command-overrides.js';
import { allowedGuildIds, isGuildAllowed } from './lib/guild-access.js';
import { awardMessageXP, getXPSettings, rewardsBetweenLevels } from './lib/xp.js';
import { langOf, respond } from './commands/util.js';

const log = logger.child('bot');
const startedAt = Date.now();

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
      // Clear any global commands left over from a public run so they never
      // show up in other servers.
      await client.application.commands.set([]).catch((error) => log.warn('could not clear global commands', error.message));
      for (const guildId of allowedGuildIds()) {
        const guild = await client.guilds.fetch(guildId).catch(() => null);
        if (!guild) {
          log.warn(`cannot register commands: the bot is not a member of guild ${guildId}`);
          continue;
        }
        await guild.commands.set(commandPayload);
        log.info(`registered ${commandPayload.length} commands in ${guild.name} (${guild.id})`);
      }
    } else if (config.devGuildId) {
      const guild = await client.guilds.fetch(config.devGuildId);
      await guild.commands.set(commandPayload);
      log.info(`registered ${commandPayload.length} commands in dev guild ${guild.name}`);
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
    ],
    partials: [Partials.Channel, Partials.Message],
  });

  client.once(Events.ClientReady, async (ready) => {
    log.info(`logged in as ${ready.user.tag} in ${ready.guilds.cache.size} guilds`);
    ready.user.setPresence({
      activities: [{ name: '/help', type: ActivityType.Watching }],
      status: 'online',
    });

    if (isPrivateMode()) log.info(`private mode: only guilds ${config.allowedGuildIds.join(', ')} are served`);
    for (const guild of ready.guilds.cache.values()) {
      getGuildSettings(guild.id); // ensure a settings row exists for the dashboard
      if (!isGuildAllowed(guild.id)) {
        log.warn(`guild ${guild.name} (${guild.id}) is not approved yet — run /botjoin server_id:${guild.id} to serve it`);
        continue;
      }
      await refreshInviteSnapshot(guild);
      // The roles `/shop roles` advertises should exist in the server, not only
      // after the first member buys one.
      syncGuildCardRoles(guild).catch((error) => log.warn(`shop role sync failed in ${guild.name}`, error.message));
    }
    startScheduler(ready);
    startLeaderboardScheduler(ready);
    startRpgScheduler();
    log.info(`AOTR help desk ready: ${commandPayload.length} commands, ping the bot or use /aotr`);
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
    // Major story spoilers need a yes/no first; the gate also handles the reply.
    // After "yes" the original question is answered, not the bare "yes" — and
    // that re-entry must not warn a second time.
    if (!spoilerApproved) {
      const gate = spoilerGate({ guildId: message.guild.id, userId: message.author.id, text });
      if (gate) {
        if (gate.release) {
          await answerChat(message, gate.release, owner, { spoilerApproved: true });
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
      await message.reply({ content: ai, allowedMentions: { parse: [] } }).catch((error) => {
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

  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot || message.system) return;
    if (!isGuildAllowed(message.guild.id)) return;
    try {
      // A member under /uwulock has their message rewritten before anything
      // else sees it, so bot replies never answer the pre-UwU text.
      if (await applyUwuRewrite(message)) return;
      recordMessageCount(message.guild.id, message.author.id, message.createdTimestamp);
      if (/^g\.m(?:\s|$)/i.test(message.content.trim())) {
        const target = message.mentions.users.first() || message.author;
        const counts = getMessageCounts(message.guild.id, target.id);
        await message.reply(`Message count for ${target}: **${counts.total}** total · **${counts.today}** today · **${counts.week}** this week · **${counts.month}** this month.`);
        return;
      }
      const settings = getGuildSettings(message.guild.id);
      const prefix = matchPrefix(message.content, settings.prefix);
      if (prefix) {
        const handled = await handleLegacyCommand(message, prefix);
        if (handled) return;
      }
      const pinged = botWasPinged(message, client);
      const address = stripBotAddress(message.content, client.user.id);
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

      if (pinged) {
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
        if (isHelpRequest(address)) {
          if (!claimAotrHelpCooldown(message.guild.id, message.author.id, Date.now(), owner)) return;
          log.info(`AOTR help desk opened for ${message.author.tag} in ${message.guild.name} (${message.guild.id})`);
          await message.reply(helpPayload()).catch((error) => {
            log.error(`could not reply to ${message.author.tag}'s ping — check View Channel, Send Messages and Embed Links`, error);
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

      const xpAward = awardMessageXP({ guildId: message.guild.id, userId: message.author.id, content: message.content, now: message.createdTimestamp });
      if (xpAward.awarded && xpAward.leveledUp) {
        const xpSettings = getXPSettings(message.guild.id);
        if (xpSettings.level_channel_id) {
          const levelChannel = await message.guild.channels.fetch(xpSettings.level_channel_id).catch(() => null);
          if (levelChannel?.isTextBased?.()) {
            await levelChannel.send({
              content: `🎉 ${message.author} reached **level ${xpAward.level}**!`,
              allowedMentions: { parse: [] },
            }).catch((error) => log.warn(`could not post the level-up message in ${message.guild.name}`, error.message));
          }
        }
        const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
        if (member) {
          for (const reward of rewardsBetweenLevels(message.guild.id, xpAward.previousLevel, xpAward.level)) {
            const role = await message.guild.roles.fetch(reward.role_id).catch(() => null);
            const me = message.guild.members.me;
            if (role && !role.managed && me?.permissions.has(PermissionsBitField.Flags.ManageRoles) && me.roles.highest.comparePositionTo(role) > 0) {
              await member.roles.add(role, `Reached XP level ${reward.level}`).catch((error) => log.warn(`could not grant level ${reward.level} role`, error.message));
            }
          }
        }
      }
      const learned = await learnMessage(message);
      if (learned) noteMessage(message.guild.id, message.channel.id);
    } catch (error) {
      log.error('message handling failed', error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isButton() && interaction.customId.startsWith('verify:')) {
      const [, guildId, legacyRoleId] = interaction.customId.split(':');
      if (!interaction.inGuild() || interaction.guildId !== guildId || interaction.message.author.id !== interaction.client.user.id) {
        await interaction.reply({ content: 'This verification button is invalid for this server.', ephemeral: true }).catch(() => {});
        return;
      }
      // The role lives in the guild settings, so changing it in /verify also
      // updates messages that were posted before the change. Role ids kept in
      // old button ids are still honoured as a fallback.
      const roleId = getVerifySettings(guildId).role_id || legacyRoleId;
      try {
        const role = await interaction.guild.roles.fetch(roleId);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const me = interaction.guild.members.me;
        if (!role || role.id === interaction.guildId || role.managed || !me?.permissions.has(PermissionsBitField.Flags.ManageRoles) || me.roles.highest.comparePositionTo(role) <= 0) {
          await interaction.reply({ content: 'The verification role is no longer assignable. Please contact a server moderator.', ephemeral: true });
          return;
        }
        if (member.roles.cache.has(role.id)) {
          await interaction.reply({ content: 'You are already verified in this server.', ephemeral: true });
          return;
        }
        await member.roles.add(role, 'Member completed the server verification button');
        await interaction.reply({ content: `You are verified in this server and received **${role.name}**.`, ephemeral: true });
      } catch (error) {
        log.error('verification role assignment failed', error);
        await interaction.reply({ content: 'Verification could not be completed. Please contact a server moderator.', ephemeral: true }).catch(() => {});
      }
      return;
    }
    if (await handleHelpComponent(interaction)) return;
    if (interaction.isStringSelectMenu() && (await handleAotrComponent(interaction))) return;
    if (await handleBuildComponent(interaction)) return;
    if (await handleServerInfoComponent(interaction)) return;
    if (await handleRpgComponent(interaction)) return;
    if (await handleMarketComponent(interaction)) return;
    if (await handleGiveComponent(interaction)) return;
    if (await handleSetupStaffRolesComponent(interaction)) return;
    if (await handleSetupChannelsComponent(interaction)) return;
    if (await handleSetupPermissionsComponent(interaction)) return;
    if (await handleValueComponent(interaction)) return;
    if (!interaction.isChatInputCommand()) return;
    // `/help` is public: it works in DMs and in any server, even when the bot is
    // running in private mode, so people can always look up how to use it.
    const publicCommand = canonicalCommandName(interaction.commandName) === 'help';
    if (!publicCommand && !isGuildAllowed(interaction.guildId)) {
      await respond(interaction, {
        content: 'This bot is private and only works inside its own server.',
        ephemeral: true,
      }).catch(() => {});
      return;
    }
    // Owner renames change the registered name, so resolve it back to the command.
    const commandName = canonicalCommandName(interaction.commandName);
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
      if (interaction.guildId) bumpStat(interaction.guildId, 'commands');
    } catch (error) {
      log.error(`/${interaction.commandName} failed`, error);
      try {
        const lang = interaction.guildId ? langOf(interaction) : 'en';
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
    if (!isGuildAllowed(guild.id)) {
      log.warn(`guild ${guild.name} (${guild.id}) is not approved yet — run /botjoin server_id:${guild.id} to serve it`);
      return;
    }
    if (AUTO_DEPLOY_ENABLED) {
      await guild.commands
        .set(commandPayload)
        .then(() => log.info(`registered ${commandPayload.length} commands in new guild ${guild.name}`))
        .catch((error) => log.warn(`could not register commands in ${guild.name}`, error.message));
    }
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    if (member.user.bot || !isGuildAllowed(member.guild.id)) return;
    try {
      const settings = getWelcomeSettings(member.guild.id);
      if (settings) {
        const channel = await member.guild.channels.fetch(settings.channel_id).catch(() => null);
        if (channel?.isTextBased()) {
          const now = Date.now();
          const joined = await identifyInviteJoin(member.guild);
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
    await cleanupBoosterRole(member, 'Remove the member’s personal booster role after they leave')
      .catch((error) => log.error('could not clean up the departing member’s booster role', error));
    await triggerEvent(member.guild, 'member_leave').catch((error) => log.error('member_leave event failed', error));
  });

  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    if (!isGuildAllowed(newMember.guild.id)) return;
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

  await client.login(config.token);
}

main().catch((error) => {
  log.error('fatal startup error', error);
  process.exit(1);
});

export { listGuilds };
